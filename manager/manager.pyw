"""DisplayOS Manager desktop app. Network operations stay in this process."""
import base64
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
        self.devices = {}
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
        try:
            client.listen(self.found)
        except OSError as error:
            self.record("Discovery failed · " + str(error))

    def found(self, host, name, ip):
        if host not in self.devices:
            if len(self.devices) >= 256:
                return
            self.devices[host] = dict(host=host, name=name, ip=ip, status="Unpaired")
        self.devices[host].update(ip=ip, seen=time.monotonic())

    def refresh(self):
        while True:
            for host, device in list(self.devices.items()):
                if device["status"] == "Unpaired":
                    if time.monotonic() - device.get("seen", 0) > 20:
                        self.devices.pop(host, None)
                    continue
                try:
                    self.send(host, {"action": "status"})
                except Exception:
                    device["status"] = "Offline"
            time.sleep(10)

    def send(self, host, payload):
        device = self.devices[host]
        result = client.request(device["ip"], host, payload)
        if result.get("rebooting"):
            device["status"] = "Offline"
        else:
            device.update(result, status="Online")
        if payload["action"] != "status":
            self.record(device["name"] + " · " + payload["action"])
        return result

    def pair(self, ip, host):
        def show(code):
            self.pairing = {"code": code}
        try:
            host, status = client.pair(ip, show, host)
            self.devices[host] = dict(status, host=host, ip=ip, status="Online",
                                      name=status.get("name", status["hostname"]))
            self.record("Paired " + ip)
            self.pairing = {"done": True}
        except Exception as error:
            self.pairing = {"error": str(error)}

    def __call__(self, req):
        self.last_seen = time.monotonic()
        op = req["op"]
        if op == "fleet":
            return {"devices": list(self.devices.values()), "events": self.events,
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
        if op == "import":
            suffix = Path(req["file"]).suffix.lower()
            if suffix not in (".dapp", ".dplugin"):
                raise ValueError("Choose a .dapp or .dplugin")
            with tempfile.TemporaryDirectory(dir=self.library) as folder:
                path = Path(folder) / ("import" + suffix)
                path.write_bytes(base64.b64decode(req["data"], validate=True))
                package = read_bundle(path)
                path.replace(self.library / (package["app"] + suffix))
                self.record("Imported " + package["app"])
            return
        if op == "send":
            payload = req["request"]
            if "file" in payload:
                name = payload["file"]
                if not re.fullmatch(r"[a-zA-Z0-9_-]+\.d(app|plugin)", name):
                    raise ValueError("Invalid package")
                payload = read_bundle(self.library / name)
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
        while time.monotonic() - fleet.last_seen < 90:
            time.sleep(2)
    finally:
        server.shutdown()


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        import ctypes
        ctypes.windll.user32.MessageBoxW(0, str(error), "DisplayOS Manager", 16)
