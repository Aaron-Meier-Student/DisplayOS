"""Run the trusted shell and the selected web app on separate loopback origins."""
import hashlib
import hmac
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import secrets
import signal
import subprocess
import threading
import time
from urllib.parse import urlsplit

import launcher
import remote
import shutil
import systemops
import webui

ASSETS = launcher.BASE / "frontend"
CREDENTIAL = launcher.STATE / "credential"


def derive(password, salt):
    return hashlib.scrypt(password.encode(), salt=bytes.fromhex(salt), n=32768,
                          r=8, p=1, maxmem=64 * 1024 * 1024).hex()


def enroll(method, password):
    if method == "pin":
        if not (len(password) == 6 and password.isascii() and password.isdigit()):
            raise ValueError("Choose six digits")
    elif method != "password" or not 10 <= len(password) <= 64:
        raise ValueError("Choose a password with 10 through 64 characters")
    salt = secrets.token_hex(16)
    launcher.write_state("credential", json.dumps([method, salt, derive(password, salt)]))


def terminate(proc):
    try:
        os.killpg(proc.pid, signal.SIGTERM)
        proc.wait(timeout=2)
    except subprocess.TimeoutExpired:
        os.killpg(proc.pid, signal.SIGKILL)
        proc.wait()
    except ProcessLookupError:
        pass


class Plugins:
    def __init__(self):
        self.running = {}
        self.failed = {}

    def sync(self):
        desired = {key: launcher.read_state("restart-" + key) for key in remote.plugins()
                   if not remote.disabled(key).exists()}
        for key, (revision, proc) in list(self.running.items()):
            if desired.get(key) != revision or proc.poll() is not None:
                if proc.poll() is not None:
                    self.failed[key] = revision
                terminate(proc)
                del self.running[key]
        for key, revision in desired.items():
            if key in self.running or self.failed.get(key) == revision:
                continue
            folder = launcher.STATE / "plugins" / key
            entry = (folder / json.loads((folder / "plugin.json").read_text())["entry"]).resolve()
            if not entry.is_relative_to(folder):
                continue
            try:
                proc = subprocess.Popen([entry], cwd=folder, start_new_session=True,
                                        stdin=subprocess.DEVNULL)
                self.running[key] = (revision, proc)
            except OSError:
                self.failed[key] = revision


class Device:
    def __init__(self):
        self.lock = threading.Lock()
        self.scope = None
        self.expiry = self.retry = self.failures = 0
        self.pair = systemops.Pairing()
        self.usb = systemops.USB()
        self.events = []
        self.record("System started")

    def record(self, text):
        self.events = [["gear", text, time.strftime("%H:%M")]] + self.events[:19]

    def public(self):
        return {"method": json.loads(CREDENTIAL.read_text())[0] if CREDENTIAL.exists() else "",
                "name": launcher.read_state("name", "DisplayOS"),
                "revision": getattr(self, "revision", ""),
                "prefs": json.loads(launcher.read_state("prefs", "{}")),
                "live": Path("/run/live/medium").exists(),
                "url": self.app_url}

    app_url = ""

    def __call__(self, req):
        with self.lock:
            return self.handle(req)

    def handle(self, req):
        op = req["op"]
        now = time.monotonic()
        if op == "public":
            return self.public()
        if op == "lock":
            self.scope = None
            return self.public()
        if op == "setup" and not CREDENTIAL.exists():
            name = req["name"].strip()
            if not 1 <= len(name) <= 35:
                raise ValueError("Enter a device name")
            enroll(req["method"], req["password"])
            launcher.write_state("name", name)
            return self.public()
        if op == "unlock":
            self.scope = None
            if now < self.retry:
                raise ValueError("Wait %d seconds" % (self.retry - now + 1))
            _, salt, expected = json.loads(CREDENTIAL.read_text())
            if not hmac.compare_digest(expected, derive(req["password"], salt)):
                self.failures += 1
                self.retry = now + min(60, 2 ** min(self.failures - 1, 6))
                raise ValueError("Incorrect credential. Try again shortly.")
            self.failures = 0
            self.scope = "terminal" if req["terminal"] else "menu"
            self.expiry = now + 300
            return self.scope
        if not self.scope or now >= self.expiry:
            raise PermissionError("Locked")
        if self.scope == "terminal":
            if op != "command":
                raise PermissionError("Locked")
            self.expiry = now + 300
            return terminal(req["line"])
        if op != "health":
            self.expiry = now + 300
        if op == "status":
            return {**remote.execute({"action": "status"}), **systemops.network(),
                    "paired": remote.KEYS.exists(), "events": self.events,
                    "brightness": systemops.level("brightness"), "volume": systemops.level("volume"),
                    "health": systemops.health(), "failed": list(plugins.failed)}
        if op == "health":
            return systemops.health()
        if op == "prefs":
            launcher.write_state("prefs", json.dumps(req["prefs"]))
        elif op == "name":
            name = req["name"].strip()
            if not 1 <= len(name) <= 35:
                raise ValueError("Enter a device name")
            launcher.write_state("name", name)
        elif op == "credential":
            enroll(req["method"], req["password"])
        elif op == "package":
            result = remote.execute(req["request"])
            self.record(req["request"]["action"] + " · " + req["request"]["app"])
            return result
        elif op == "level":
            return systemops.level(req["key"], min(100, max(0, int(req["value"]))))
        elif op == "network":
            return systemops.wifi(req)
        elif op == "scan":
            return self.usb.scan()
        elif op == "install":
            remote.install(self.usb.files[req["file"]])
        elif op == "eject":
            self.usb.eject()
        elif op == "pair":
            self.pair.start()
        elif op == "code":
            return self.pair.message
        elif op == "answer":
            self.pair.answer(req["approve"])
        elif op == "unpair":
            systemops.run("sudo", "-n", "/usr/local/bin/displayos", "unpair")
        elif op in ("reboot", "poweroff"):
            systemops.run("sudo", "-n", "/usr/bin/systemctl", "--no-block", op)
        else:
            raise ValueError("Unknown command")
        actions = {"answer": "Pairing decision recorded", "unpair": "Manager removed",
                   "credential": "Credential changed", "install": "USB package installed",
                   "name": "Device renamed", "eject": "USB drive ejected"}
        if op in actions:
            self.record(actions[op])


def terminal(line):
    import tempfile
    with tempfile.TemporaryFile() as output:
        proc = subprocess.Popen(["/bin/sh", "-c", line], stdin=subprocess.DEVNULL,
                                stdout=output, stderr=subprocess.STDOUT, start_new_session=True)
        try:
            proc.wait(timeout=20)
        except subprocess.TimeoutExpired:
            terminate(proc)
        output.seek(0)
        return output.read(32768).decode(errors="replace") + "\n[" + str(proc.returncode) + "]"


def app_server(folder):
    class App(SimpleHTTPRequestHandler):
        def log_message(self, *args):
            pass

        def do_GET(self):
            path = urlsplit(self.path).path
            if path in ("/.displayos/bridge.js", "/.displayos/keyboard.js", "/.displayos/assets/icons.js",
                        "/.displayos/style.css", "/.displayos/assets/montserrat.woff2"):
                file = ASSETS / path.removeprefix("/.displayos/")
            else:
                self.directory = str(folder)
                file = Path(self.translate_path(path)).resolve()
                if file.is_dir():
                    file = file / "index.html"
                if not file.resolve().is_relative_to(folder) or not file.is_file():
                    return self.send_error(404)
            bridge = b""
            mime = self.guess_type(str(file))
            if mime == "text/html":
                bridge = (b'<script src="/.displayos/assets/icons.js"></script>'
                         b'<script src="/.displayos/bridge.js"></script>'
                         b'<script src="/.displayos/keyboard.js"></script>')
            self.send_response(200)
            self.send_header("Content-Type", mime)
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(file.stat().st_size + len(bridge)))
            self.end_headers()
            with file.open("rb") as src:
                shutil.copyfileobj(src, self.wfile, 1024 * 1024)
            self.wfile.write(bridge)

        def do_HEAD(self):
            self.send_error(405)

    server = ThreadingHTTPServer(("127.0.0.1", 0), App)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server


plugins = Plugins()


def run():
    from urllib.parse import quote
    device = Device()
    key = launcher.selected()
    remote.activate(key if key in launcher.discover() else "example")
    ui, url = webui.serve(ASSETS, device, "device")
    browser = app = native = None
    revision = None
    try:
        while True:
            with (launcher.STATE / "command.lock").open("a") as lock:
                import fcntl
                fcntl.flock(lock, fcntl.LOCK_EX)
                if CREDENTIAL.exists():
                    plugins.sync()
                latest = launcher.read_state("revision")
                if revision != latest or (device.app_url == "" and CREDENTIAL.exists()):
                    if app:
                        app.shutdown()
                        app.server_close()
                        app = None
                    if native:
                        terminate(native)
                        native = None
                    key = remote.current()
                    apps = launcher.discover()
                    if key not in apps:
                        remote.activate("example")
                        continue
                    cmd = apps[key][1]
                    if cmd[0] == "cog":
                        folder = launcher.APPS / key
                        if not folder.exists():
                            folder = launcher.DEPLOYED / key
                        entry = json.loads((folder / "app.json").read_text())["entry"]
                        app = app_server(folder)
                        device.app_url = "http://127.0.0.1:%s/%s" % (app.server_port, quote(entry))
                    elif CREDENTIAL.exists():
                        if browser:
                            terminate(browser)
                            browser = None
                        device.scope = None
                        device.app_url = "native"
                        try:
                            native = subprocess.Popen(cmd, start_new_session=True)
                        except OSError:
                            remote.activate("example")
                            continue
                    revision = latest
                    device.revision = revision
                    device.record("Started " + apps[key][0])
            if native:
                if native.poll() is not None:
                    native = None
                    remote.activate("example")
            elif not browser or browser.poll() is not None:
                device.scope = None
                browser = subprocess.Popen(["cog", url], start_new_session=True,
                                           env=dict(os.environ, LD_PRELOAD="/opt/displayos/cog-pointer.so"))
            time.sleep(.5)
    finally:
        for proc in [browser, native] + [p for _, p in plugins.running.values()]:
            if proc:
                terminate(proc)
        ui.shutdown()
