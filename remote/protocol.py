"""Shared wire formats for the Windows manager and DisplayOS."""
import base64
import hashlib
import re
import struct

DISCOVERY, SSH, PAIR = 48221, 48222, 48223
APP_ID = re.compile(r"[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}")
PREFIX = struct.pack(">I", 11) + b"ssh-ed25519" + struct.pack(">I", 32)


def public_key(path):
    kind, data, *_ = path.read_text().split()
    blob = base64.b64decode(data, validate=True)
    if kind != "ssh-ed25519" or len(blob) != len(PREFIX) + 32 or not blob.startswith(PREFIX):
        raise ValueError("Expected an Ed25519 public key")
    return blob[-32:]


def key_line(key):
    if len(key) != 32:
        raise ValueError("Invalid key length")
    return "ssh-ed25519 " + base64.b64encode(PREFIX + key).decode()


def receive_key(conn):
    data = b""
    while len(data) < 32:
        part = conn.recv(32 - len(data))
        if not part:
            raise ConnectionError("Pairing interrupted")
        data += part
    return data


def code(host, client):
    digest = hashlib.sha256(host + client).hexdigest()[:16].upper()
    return "-".join(digest[i:i+4] for i in range(0, 16, 4))


def inspect_bundle(archive, suffix):
    """Validate paths before unpacking. Payloads stay in the open ZIP."""
    import json
    import stat
    if suffix not in (".dapp", ".dplugin"):
        raise ValueError("Choose a .dapp or .dplugin package")
    plugin = suffix == ".dplugin"
    manifest = "plugin.json" if plugin else "app.json"
    files = {}
    for item in archive.infolist():
        if item.is_dir():
            continue
        name = item.filename
        if (name in files or "\\" in name or any(p in ("", ".", "..") for p in name.split("/"))
                or stat.S_ISLNK(item.external_attr >> 16) or item.compress_type not in (0, 8)
                or item.flag_bits & 1):
            raise ValueError("Invalid package entry")
        files[name] = item
    with archive.open(manifest) as stream:
        info = json.load(stream)
    key = info["id"]
    if not APP_ID.fullmatch(key) or key == "example" or info["entry"] not in files:
        raise ValueError("Invalid package ID or entry")
    return {"action": "deploy-plugin" if plugin else "deploy", "app": key, "files": files}


def read_bundle(path):
    """Validate and return package metadata without buffering the payload."""
    from zipfile import ZipFile
    with ZipFile(path) as archive:
        return inspect_bundle(archive, path.suffix.lower())
