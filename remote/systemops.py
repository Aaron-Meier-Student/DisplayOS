"""Hardware adapters used only by the authenticated local interface."""
import json
import os
from pathlib import Path
import shutil
import subprocess
import threading
import time


def run(*cmd, data=None):
    result = subprocess.run(cmd, text=True, capture_output=True, timeout=35,
                            input=data, env={**os.environ, "LC_ALL": "C.UTF-8"})
    if result.returncode:
        raise ValueError(result.stderr.strip()[:250] or cmd[0] + " failed")
    return result.stdout.strip()


def optional(*cmd):
    try:
        return run(*cmd)
    except (OSError, ValueError, subprocess.TimeoutExpired):
        return ""


def network():
    return {"ip": optional("hostname", "-I").split(" ")[0],
            "network": optional("nmcli", "-g", "NAME", "connection", "show", "--active").split("\n")[0],
            "radio": optional("nmcli", "radio", "wifi") == "enabled"}


def wifi(request):
    if "enabled" in request:
        run("nmcli", "radio", "wifi", "on" if request["enabled"] else "off")
    if "ssid" in request:
        # Supply the passphrase on stdin so it never appears in process listings.
        password = request["password"]
        if "\n" in password:
            raise ValueError("Invalid passphrase")
        run("nmcli", "--ask", "--wait", "25", "device", "wifi", "connect",
            request["ssid"], data=password + "\n")
    names = run("nmcli", "-e", "no", "-g", "SSID", "device", "wifi", "list")
    return {**network(), "ssids": sorted(set(filter(bool, names.splitlines())))}


def level(key, value=None):
    try:
        if key == "brightness":
            if value is not None:
                run("brightnessctl", "-c", "backlight", "set", str(max(5, value)) + "%")
            return round(int(run("brightnessctl", "-c", "backlight", "get")) * 100 / int(run("brightnessctl", "-c", "backlight", "max")))
        if key == "volume":
            if value is not None:
                run("amixer", "sset", "Master", str(value) + "%", "unmute")
            return int(run("amixer", "sget", "Master").split("%]")[0].split("[")[-1])
    except (OSError, ValueError, ZeroDivisionError):
        if value is not None:
            raise ValueError("Control unavailable on this device")


def health():
    def usage():
        ticks = list(map(int, Path("/proc/stat").read_text().splitlines()[0].split()[1:9]))
        return sum(ticks), ticks[3] + ticks[4]
    total, idle = usage()
    memory = {line.split(":")[0]: int(line.split()[1]) for line in Path("/proc/meminfo").read_text().splitlines()}
    disk = shutil.disk_usage("/")
    time.sleep(.15)
    now, wait = usage()
    return [round(100 - 100 * (wait - idle) / max(1, now - total)),
            round(100 - 100 * memory["MemAvailable"] / memory["MemTotal"]),
            round(100 * disk.used / disk.total)]


class USB:
    def __init__(self):
        self.mounts = set()
        self.files = {}

    def scan(self):
        self.files.clear()
        disks = json.loads(run("lsblk", "-J", "--tree", "-o", "PATH,TRAN,FSTYPE,MOUNTPOINT"))["blockdevices"]
        for disk in disks:
            if disk["tran"] != "usb":
                continue
            for part in disk.get("children", [disk]):
                if part["fstype"] not in ("vfat", "exfat", "ntfs", "ext4"):
                    continue
                dev = part["path"]
                mount = part["mountpoint"]
                if not mount:
                    run("udisksctl", "mount", "--no-user-interaction", "-b", dev, "-o", "ro,noexec")
                    self.mounts.add(dev)
                    mount = json.loads(run("lsblk", "-J", "-d", "-o", "MOUNTPOINT", dev))["blockdevices"][0]["mountpoint"]
                if not mount or not mount.startswith(("/media/", "/run/media/")):
                    continue
                root = Path(mount)
                for directory, folders, files in os.walk(root):
                    if len(Path(directory).relative_to(root).parts) >= 4:
                        folders.clear()
                    for name in files:
                        path = Path(directory) / name
                        if (path.suffix.lower() in (".dapp", ".dplugin") and not path.is_symlink()
                                and path.is_file() and path.resolve().is_relative_to(root)):
                            self.files[str(path)] = path
                            if len(self.files) >= 256:
                                return list(self.files)
        return list(self.files)

    def eject(self):
        self.files.clear()
        for dev in list(self.mounts):
            if Path(dev).exists():
                run("udisksctl", "unmount", "--no-user-interaction", "-b", dev)
            self.mounts.remove(dev)


class Pairing:
    def __init__(self):
        self.process = None
        self.message = ""

    def start(self):
        if self.process and self.process.poll() is None:
            raise ValueError("Pairing is already open")
        self.message = "Select this display in Windows Manager within two minutes."
        self.process = subprocess.Popen(["sudo", "-n", "/usr/local/bin/displayos", "pair"],
                                        stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                        stderr=subprocess.STDOUT, text=True)
        threading.Thread(target=self.watch, args=(self.process,), daemon=True).start()

    def watch(self, proc):
        for line in proc.stdout:
            if line.startswith("Manager at "):
                self.message = line.strip()
        if proc is self.process:
            self.message = "Pairing closed" if proc.wait() == 0 else "Pairing timed out or failed"

    def answer(self, approve):
        if approve and not self.message.startswith("Manager at "):
            raise ValueError("Wait for a pairing code")
        if self.process and self.process.poll() is None:
            self.process.stdin.write("yes\n" if approve else "no\n")
            self.process.stdin.flush()
            if approve:
                self.process.wait(timeout=15)
