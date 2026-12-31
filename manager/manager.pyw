"""DisplayOS Manager desktop app. Network operations stay in this process."""
from concurrent.futures import ThreadPoolExecutor
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time
from ipaddress import IPv4Address

if not getattr(sys, "frozen", False):
    sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "remote"))
import client
from protocol import read_bundle
from webui import serve


class Fleet:
    def __init__(self):
        self.active = 0
        self.devices = {}
        self.guard = threading.RLock()
        self.wake = threading.Event()
        self.pending = set()
        self.library = client.HOME / "packages"
        self.library.mkdir(parents=True, exist_ok=True)
        self.pairing = {}
        self.events = []
        self.last_seen = time.monotonic()
        self.record("Manager started")
        for path in client.HOME.iterdir():
            if re.fullmatch("[0-9a-f]{64}", path.name):
                name, ip = json.loads(path.read_text())
                self.devices[path.name] = dict(host=path.name, name=name, ip=ip, status="Offline")
        threading.Thread(target=self.listen, daemon=True).start()
        threading.Thread(target=self.refresh, daemon=True).start()

    def record(self, message):
        self.events = [["desktop", message, time.strftime("%H:%M")]] + self.events[:49]

    def listen(self):
        while True:
            try:
                client.listen(self.found)
                return
            except OSError as error:
                self.record("Retrying discovery · " + str(error))
                time.sleep(5)

    def found(self, host, name, ip):
        with self.guard:
            if host not in self.devices:
                if len(self.devices) >= 256:
                    return
                self.devices[host] = dict(host=host, name=name, ip=ip, status="Unpaired")
            device = self.devices[host]
            if device["status"] == "Unpaired":
                device["name"] = name
            elif ip != device["ip"] or device["status"] == "Offline":
                self.wake.set()
            device.update(ip=ip, seen=time.monotonic())

    def refresh(self):
        with ThreadPoolExecutor(max_workers=8) as pool:
            while True:
                self.wake.clear()
                with self.guard:
                    for host, device in list(self.devices.items()):
                        if device["status"] == "Unpaired":
                            if time.monotonic() - device["seen"] > 20:
                                del self.devices[host]
                        elif host not in self.pending:
                            self.pending.add(host)
                            pool.submit(self.probe, host, device, device["ip"])
                self.wake.wait(5)

    def probe(self, host, device, ip):
        try:
            result = dict(client.request(ip, host, {"action": "status"}), status="Online")
        except Exception:
            result = {"status": "Offline"}
        with self.guard:
            self.pending.discard(host)
            # A newer command, pairing or address wins over a delayed probe.
            if self.devices.get(host) is device and device["ip"] == ip:
                device.update(result)

    def send(self, host, payload):
        device = self.devices[host]
        result = client.request(device["ip"], host, payload)
        with self.guard:
            device = self.devices[host] = self.devices[host].copy()
            if result.get("rebooting"):
                device["status"] = "Offline"
            else:
                device.update(result, status="Online")
        action = "Deployed " + payload.name if isinstance(payload, Path) else payload["action"]
        if action != "status":
            self.record(device["name"] + " · " + action)
        return result

    def pair(self, ip, host):
        def show(code):
            self.pairing = {"code": code}
        try:
            host, status = client.pair(ip, show, host)
            with self.guard:
                self.devices[host] = dict(status, host=host, ip=ip, status="Online",
                                          name=status.get("name", status["hostname"]))
            self.record("Paired " + ip)
            self.pairing = {"done": True}
        except Exception as error:
            self.pairing = {"error": str(error)}

    def upload(self, suffix, stream, remaining):
        with tempfile.TemporaryDirectory(dir=self.library) as folder:
            path = Path(folder) / ("import" + suffix)
            with path.open("xb") as out:
                while remaining:
                    chunk = stream.read(min(1024 * 1024, remaining))
                    if not chunk:
                        raise ValueError("Upload interrupted")
                    out.write(chunk)
                    remaining -= len(chunk)
                    self.last_seen = time.monotonic()
            package = read_bundle(path)
            path.replace(self.library / (package["app"] + suffix))
            self.record("Imported " + package["app"])

    def __call__(self, req):
        self.active += 1
        try:
            return self.dispatch(req)
        finally:
            self.last_seen = time.monotonic()
            self.active -= 1

    def dispatch(self, req):
        self.last_seen = time.monotonic()
        op = req["op"]
        if op == "discover":
            self.wake.set()
            return
        if op == "fleet":
            with self.guard:
                devices = [d.copy() for d in self.devices.values()]
            for device in devices:
                device.pop("seen", None)
            return {"devices": devices, "events": self.events,
                    "packages": [p.name for p in sorted(self.library.iterdir()) if p.suffix in (".dapp", ".dplugin")]}
        if op == "pair":
            if "waiting" in self.pairing or "code" in self.pairing:
                raise ValueError("Finish the previous pairing first")
            host = req.get("host")
            ip = str(IPv4Address(self.devices[host]["ip"] if host else req["ip"]))
            self.pairing = {"waiting": True}
            threading.Thread(target=self.pair, args=(ip, host), daemon=True).start()
            return
        if op == "code":
            return self.pairing
        if op == "send":
            payload = req["request"]
            if "file" in payload:
                name = payload["file"]
                if not re.fullmatch(r"[a-zA-Z0-9_-]+\.d(app|plugin)", name):
                    raise ValueError("Invalid package")
                payload = self.library / name
            return self.send(req["host"], payload)
        raise ValueError("Unknown manager action")


def main():
    root = Path(sys._MEIPASS) if getattr(sys, "frozen", False) else Path(__file__).resolve().parents[1]
    fleet = Fleet()
    server, url = serve(root / "frontend", fleet, "manager")
    try:
        edge = next((p for var in ("ProgramFiles(x86)", "ProgramFiles", "LOCALAPPDATA")
                     if (p := Path(os.environ.get(var, "")) / "Microsoft/Edge/Application/msedge.exe").is_file()), None)
        if not edge or not shutil.which("ssh") or not shutil.which("ssh-keygen"):
            raise RuntimeError("Install Microsoft Edge and the Windows OpenSSH Client optional feature.")
        subprocess.Popen([edge, "--app=" + url, "--no-first-run", "--disable-background-mode",
                          "--user-data-dir=" + str(client.HOME / "browser")])
        while fleet.active or time.monotonic() - fleet.last_seen < 90:
            time.sleep(2)
    finally:
        server.shutdown()


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        import ctypes
        ctypes.windll.user32.MessageBoxW(0, str(error), "DisplayOS Manager", 16)
