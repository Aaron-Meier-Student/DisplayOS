"""Device-side pairing, one-way discovery and restricted SSH operations."""
import base64
import io
import zipfile
import json
import os
from pathlib import Path
import shutil
import secrets
import select
import socket
import subprocess
import sys
import tempfile
import time

sys.path.insert(0, str(Path(__file__).resolve().parent))
import launcher
from protocol import (APP_ID, DISCOVERY, inspect_bundle, PAIR, code,
                      key_line, public_key, receive_key)

CONFIG = Path("/etc/displayos")
KEYS = CONFIG / "authorized_keys"
HOST = CONFIG / "host.pub"
SERVICE = "displayos-ssh.service"


def announce():
    identity = public_key(HOST).hex()
    data = json.dumps(["DisplayOS/1", socket.gethostname(), identity]).encode()
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as sock:
        sock.setsockopt(socket.SOL_SOCKET, socket.SO_BROADCAST, 1)
        while True:
            try:
                sock.sendto(data, ("255.255.255.255", DISCOVERY))
            except OSError:
                pass  # NetworkManager may still be bringing up the link.
            time.sleep(5)


def systemctl(*args):
    subprocess.run(["systemctl", *args], check=True)


def pair():
    if not Path("/usr/sbin/sshd").exists():
        sys.exit("Install openssh-server first. See README.md.")
    if not (CONFIG / "host").exists():
        subprocess.run(["ssh-keygen", "-q", "-t", "ed25519", "-N", "",
                        "-f", str(CONFIG / "host")], check=True)
    host = public_key(HOST)
    with socket.create_server(("0.0.0.0", PAIR), family=socket.AF_INET) as server:
        server.settimeout(120)
        systemctl("start", "displayos-discovery.service")
        try:
            print("Select this device in DisplayOS Manager and click Pair within two minutes.")
            subprocess.run(["hostname", "-I"])
            ready, _, _ = select.select([server, sys.stdin], [], [], 120)
            if server not in ready:
                return
            conn, address = server.accept()
            server.close()
            with conn:
                conn.settimeout(10)
                conn.sendall(host)
                client = receive_key(conn)
                print("Manager at", address[0], "  Pairing code", code(host, client), flush=True)
                print("Do all groups match the manager screen? Type yes to approve:", flush=True)
                if not select.select([sys.stdin], [], [], 110)[0] or input() != "yes":
                    return
                # A new pairing replaces the old manager, including open connections.
                systemctl("stop", SERVICE)
                KEYS.write_text("restrict " + key_line(client) + "\n")
                KEYS.chmod(0o644)
                systemctl("enable", "--now", SERVICE)
                print("Paired. Remote management enabled.")
        finally:
            if not KEYS.exists():
                systemctl("stop", "displayos-discovery.service")


def deploy(app, files, plugin=False, archive=None):
    root = launcher.STATE / "plugins" if plugin else launcher.DEPLOYED
    if not APP_ID.fullmatch(app) or (launcher.APPS / app).exists():
        raise ValueError("Invalid or built-in app ID")
    if not isinstance(files, dict) or not files:
        raise ValueError("Invalid file count")
    root.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(dir=root.parent) as temp:
        folder = Path(temp) / app
        for name, encoded in files.items():
            path = Path(name)
            if "\\" in name or path.is_absolute() or ".." in path.parts or not path.name:
                raise ValueError("Invalid app path")
            dest = folder / path
            dest.parent.mkdir(parents=True, exist_ok=True)
            source = archive.open(encoded) if archive else io.BytesIO(base64.b64decode(encoded, validate=True))
            with source, dest.open("xb") as stream:
                shutil.copyfileobj(source, stream, 1024 * 1024)
        manifest = json.loads((folder / ("plugin.json" if plugin else "app.json")).read_text())
        if plugin and (manifest["type"] != "native" or not isinstance(manifest["name"], str)
                       or not manifest["name"].strip() or manifest["id"] != app):
            raise ValueError("Invalid plugin manifest")
        if manifest["type"] == "native":
            entry = (folder / manifest["entry"]).resolve()
            if not entry.is_relative_to(folder) or not entry.is_file():
                raise ValueError("Invalid native executable")
            entry.chmod(0o755)
        if not plugin and app not in launcher.discover([Path(temp)]):
            raise ValueError("Invalid manifest")
        target = root / app
        backup = Path(temp) / ".previous"
        if target.exists():
            target.rename(backup)
        try:
            folder.rename(target)
        except OSError:
            if backup.exists():
                backup.rename(target)
            raise


def plugins():
    return {p.parent.name: json.loads(p.read_text())["name"]
            for p in sorted((launcher.STATE / "plugins").glob("*/plugin.json"))}


def disabled(key):
    return launcher.STATE / ("disabled-" + key)


def activate(key):
    launcher.write_state("active", key)
    launcher.write_state("revision", secrets.token_hex(12))


def current():
    return launcher.read_state("active", launcher.selected())


def status():
    apps = launcher.discover()
    services = plugins()
    return {"hostname": socket.gethostname(), "name": launcher.read_state("name", socket.gethostname()),
            "startup": launcher.selected(), "active": current(),
            "apps": sorted(apps), "names": {k: v[0] for k, v in apps.items()},
            "plugins": services, "disabled": [k for k in services if disabled(k).exists()]}


def command(request, archive=None):
    action = request["action"]
    app = request.get("app", "")
    if action == "status":
        return status()
    if action == "reboot":
        subprocess.run(["sudo", "-n", "/usr/bin/systemctl", "--no-block", "reboot"], check=True)
        return {"rebooting": True}
    if not APP_ID.fullmatch(app):
        raise ValueError("Invalid package ID")
    plugin = action.endswith("-plugin")
    if action in ("deploy", "deploy-plugin"):
        deploy(app, request["files"], plugin, archive)
        if plugin:
            launcher.write_state("restart-" + app, secrets.token_hex(8))
        elif app == current():
            activate(app)
    elif app not in (plugins() if plugin else launcher.discover()):
        raise ValueError("Unknown package")
    elif action in ("start", "default", "launch"):
        if action != "launch":
            launcher.save(app)
        if action != "default":
            activate(app)
    elif action in ("enable-plugin", "disable-plugin", "restart-plugin"):
        if action == "disable-plugin":
            disabled(app).touch()
        else:
            disabled(app).unlink(missing_ok=True)
            launcher.write_state("restart-" + app, secrets.token_hex(8))
    elif action in ("remove", "remove-plugin") and app != "example":
        if plugin:
            disabled(app).unlink(missing_ok=True)
            shutil.rmtree(launcher.STATE / "plugins" / app)
        else:
            if launcher.selected() == app:
                launcher.save("example")
            if current() == app:
                activate("example")
            shutil.rmtree(launcher.DEPLOYED / app)
    else:
        raise ValueError("Unknown action")
    return status()


def execute(request, archive=None):
    import fcntl
    with (launcher.STATE / "command.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        return command(request, archive)


def install(path):
    with zipfile.ZipFile(path) as archive:
        return execute(inspect_bundle(archive, path.suffix.lower()), archive)


def receive(stream, operation):
    if operation in ("install-dapp", "install-dplugin"):
        # Spool on the target filesystem, outside the command lock.
        with tempfile.NamedTemporaryFile(dir=launcher.STATE, suffix="." + operation[8:]) as tmp:
            shutil.copyfileobj(stream, tmp, 1024 * 1024)
            tmp.flush()
            return install(Path(tmp.name))
    # Continue accepting the original JSON management protocol.
    return execute(json.load(stream))


if __name__ == "__main__":
    mode = sys.argv[1]
    if mode == "announce":
        announce()
    elif mode == "command" and os.getuid() != 0:
        print(json.dumps(receive(sys.stdin.buffer, os.environ.get("SSH_ORIGINAL_COMMAND"))))
    elif os.getuid() == 0 and mode == "pair":
        pair()
    elif os.getuid() == 0 and mode == "unpair":
        systemctl("disable", "--now", SERVICE)
        systemctl("stop", "displayos-discovery.service")
        KEYS.unlink(missing_ok=True)
