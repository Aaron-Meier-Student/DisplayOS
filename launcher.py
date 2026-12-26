#!/usr/bin/python3 -I
import argparse
import json
import os
from pathlib import Path
import time
import subprocess
import sys
import tempfile
import webbrowser

BASE = Path(__file__).resolve().parent
sys.path.insert(0, str(BASE))
APPS = Path(__file__).resolve().parent / "apps"
STATE = Path("/var/lib/displayos")
DEPLOYED = STATE / "apps"
DEFAULT = STATE / "default"
LOG = STATE / "session.log"


def discover(roots=None):
    apps = {}
    if roots is None:
        roots = [APPS]
        if (BASE / ".managed").exists() and os.geteuid() != 0:
            roots.append(DEPLOYED)
    for manifest in (m for root in roots for m in sorted(root.glob("*/app.json"))):
        try:
            data = json.loads(manifest.read_text(encoding="utf-8"))
            name = data["name"]
            kind = data["type"]
            folder = manifest.parent.resolve()
            entry = (folder / data["entry"]).resolve()
            if not isinstance(name, str) or not name.strip():
                raise ValueError("Missing app name")
            if not entry.is_relative_to(folder) or not entry.is_file():
                raise ValueError("Invalid entry file")
            if kind == "web":
                command = ["cog", entry.as_uri()]
            elif kind == "native" and os.access(entry, os.X_OK):
                command = [str(entry)]
            else:
                raise ValueError("Expected web or executable native app")
            apps.setdefault(folder.name, (name, command))
        except (OSError, KeyError, TypeError, ValueError) as error:
            print(f"{manifest}: {error}", file=sys.stderr)
    return apps


def selected():
    try:
        with os.fdopen(os.open(DEFAULT, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)) as stream:
            return stream.read(256).strip()
    except (OSError, UnicodeError):
        return "example"


def save(key):
    with tempfile.NamedTemporaryFile(dir=STATE, delete=False, mode="w") as stream:
        stream.write(key + "\n")
        os.chmod(stream.name, 0o644)
    os.replace(stream.name, DEFAULT)


def read_state(name, fallback=""):
    try:
        return (STATE / name).read_text().strip()
    except FileNotFoundError:
        return fallback


def write_state(name, value):
    with tempfile.NamedTemporaryFile(dir=STATE, mode="w", delete=False) as stream:
        stream.write(value)
    os.replace(stream.name, STATE / name)


def launch():
    with LOG.open("w") as log:
        return subprocess.run(["dbus-run-session", "--", "cage", "-s", "--", sys.executable,
                               "-I", str(BASE / "launcher.py"), "session"],
                              stdout=log, stderr=subprocess.STDOUT).returncode


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("mode", choices=["boot", "session", "admin", "list", "preview", "pair",
                                         "unpair", "install", "uninstall", "start", "default",
                                         "enable-plugin", "disable-plugin", "restart-plugin"])
    parser.add_argument("app", nargs="?")
    parser.add_argument("--plugin", action="store_true")
    args = parser.parse_args()
    if args.mode in ("pair", "unpair", "admin"):
        if os.geteuid() != 0:
            parser.error("Use sudo displayos " + args.mode)
        if args.mode == "admin":
            print("Use the touchscreen administrator menu. Run sudo nmtui for network settings.")
            return
        os.execl(sys.executable, sys.executable, "-I", BASE / "remote.py", args.mode)
    if args.mode == "preview":
        apps = discover()
        key = args.app or "example"
        if key not in apps or apps[key][1][0] != "cog" or not webbrowser.open(apps[key][1][1]):
            parser.error("Choose an installed web app and check your browser")
        return
    if args.mode == "boot":
        if os.geteuid() == 0 or os.ttyname(0) != "/dev/tty1":
            parser.error("Boot requires the unprivileged tty1 session")
        while True:
            launch()
            time.sleep(2)
    if args.mode == "session":
        if os.geteuid() == 0 or not os.environ.get("WAYLAND_DISPLAY"):
            parser.error("Session requires an unprivileged Wayland display")
        import kiosk
        return kiosk.run()
    if not (BASE / ".managed").exists():
        if args.mode == "list":
            for key, (name, _) in discover().items():
                print(key, name)
            return
        parser.error("Use on an installed display")
    if os.geteuid() == 0:
        import pwd
        user = pwd.getpwnam("displayos")
        # Open the explicitly selected local archive before dropping privileges.
        archive = open(args.app, "rb") if args.mode == "install" and args.app else None
        os.setgroups([])
        os.setgid(user.pw_gid)
        os.setuid(user.pw_uid)
        if archive:
            import shutil
            with tempfile.NamedTemporaryFile(suffix=Path(args.app).suffix) as tmp:
                shutil.copyfileobj(archive, tmp)
                tmp.flush()
                install_package(Path(tmp.name))
            return
    import remote
    if args.mode == "list":
        if args.app not in (None, "all", "apps", "plugins"):
            parser.error("Choose all, apps or plugins")
        status = remote.status()
        for group, field in (("apps", "names"), ("plugins", "plugins")):
            if args.app in (None, "all", group):
                for key, name in status[field].items():
                    print(group, key, json.dumps(name, ensure_ascii=False))
    elif not args.app:
        parser.error("Specify a package path or ID")
    elif args.mode == "install":
        install_package(Path(args.app))
    else:
        action = ("remove-plugin" if args.plugin else "remove") if args.mode == "uninstall" else args.mode
        remote.execute({"action": action, "app": args.app})


def install_package(path):
    from protocol import read_bundle
    import remote
    remote.execute(read_bundle(path))


if __name__ == "__main__":
    main()
