"""DisplayOS Manager. Requires Python 3.11+ and the OpenSSH client."""
import base64
from ipaddress import IPv4Address
import json
from pathlib import Path
import re
import socket
import subprocess
import sys

if not getattr(sys, "frozen", False):
    sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "remote"))
from protocol import (APP_ID, DISCOVERY, PAIR, SSH,
                      code, key_line, public_key, receive_key)

HOME = Path.home() / ".displayos"
KEY = HOME / "manager"
FLAGS = getattr(subprocess, "CREATE_NO_WINDOW", 0)


def identity():
    HOME.mkdir(mode=0o700, exist_ok=True)
    if not KEY.exists():
        subprocess.run(["ssh-keygen", "-q", "-t", "ed25519", "-N", "", "-f", str(KEY)],
                       check=True, stdin=subprocess.DEVNULL, creationflags=FLAGS)
    return public_key(KEY.with_suffix(".pub"))


def announcement(packet):
    version, name, host = json.loads(packet)
    if (version != "DisplayOS/1" or not isinstance(name, str) or
            not re.fullmatch(r"[a-zA-Z0-9._-]{1,64}", name) or
            not re.fullmatch(r"[0-9a-f]{64}", host)):
        raise ValueError("Invalid announcement")
    return name, host


def listen(on_device):
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as sock:
        sock.bind(("", DISCOVERY))
        while True:
            packet, (ip, _) = sock.recvfrom(1024)
            try:
                name, host = announcement(packet)
            except (ValueError, TypeError, RecursionError):
                continue
            on_device(host, name, ip)


def pair(ip, show_code, expected=None):
    client = identity()
    with socket.create_connection((str(IPv4Address(ip)), PAIR), timeout=8) as conn:
        host = receive_key(conn)
        if expected and host.hex() != expected:
            raise ValueError("Device key changed. Check the device before pairing.")
        conn.sendall(client)
        show_code(code(host, client))
        conn.settimeout(120)
        if conn.recv(1):
            raise ValueError("Unexpected pairing reply")
    # A rejected or interrupted pairing cannot pass this authenticated check.
    status = request(ip, host.hex(), {"action": "status"}, pairing=True)
    (HOME / host.hex()).write_text(json.dumps([status["hostname"], ip]))
    return host.hex(), status


def request(ip, host, payload, pairing=False):
    if not re.fullmatch("[0-9a-f]{64}", host):
        raise ValueError("Invalid device ID")
    if not pairing and not (HOME / host).is_file():
        raise ValueError("Pair this device first")
    alias = "displayos-" + host
    pin = HOME / (host + ".known_hosts")
    entry = alias + " " + key_line(bytes.fromhex(host)) + "\n"
    if not pin.exists() or pin.read_text() != entry:
        pin.write_text(entry)
    args = ["ssh", "-F", "none", "-T", "-p", str(SSH), "-i", str(KEY),
            "-o", "BatchMode=yes", "-o", "IdentitiesOnly=yes", "-o", "ConnectTimeout=6",
            "-o", "StrictHostKeyChecking=yes", "-o", "GlobalKnownHostsFile=none",
            "-o", 'UserKnownHostsFile="' + pin.as_posix() + '"',
            "-o", "HostKeyAlias=" + alias, "displayos@" + str(IPv4Address(ip)), "manage"]
    if isinstance(payload, Path):
        if payload.suffix not in (".dapp", ".dplugin"):
            raise ValueError("Invalid package type")
        args[-1] = "install-" + payload.suffix[1:]
        # Bound stalled connections, not the duration of a healthy transfer.
        args[1:1] = ["-o", "ServerAliveInterval=15", "-o", "ServerAliveCountMax=4"]
        with payload.open("rb") as src:
            result = subprocess.run(args, stdin=src, capture_output=True, creationflags=FLAGS)
    else:
        result = subprocess.run(args, input=json.dumps(payload).encode(), capture_output=True,
                                timeout=12 if payload.get("action") == "status" else 90, creationflags=FLAGS)
    if result.returncode:
        raise RuntimeError(result.stderr.decode(errors="replace")[-600:] or "SSH failed")
    return json.loads(result.stdout)


def package(folder, app):
    if not APP_ID.fullmatch(app) or app == "example":
        raise ValueError("Use a new app ID with letters, digits, hyphens or underscores")
    if not (folder / "app.json").is_file():
        raise ValueError("Select a folder containing app.json")
    files = {}
    for path in folder.rglob("*"):
        if path.is_symlink() or not path.resolve().is_relative_to(folder.resolve()):
            raise ValueError("Links are not supported")
        if path.is_dir():
            continue
        if not path.is_file():
            raise ValueError("Use regular files only")
        files[path.relative_to(folder).as_posix()] = base64.b64encode(path.read_bytes()).decode()
    return {"action": "deploy", "app": app, "files": files}
