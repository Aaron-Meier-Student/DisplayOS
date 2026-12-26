"""Build the Windows release from the repository root with py manager/build.py."""
import hashlib
from pathlib import Path
import os
import subprocess
import sys

root = Path(__file__).resolve().parents[1]
os.chdir(root)
build = root / "build"
build.mkdir(exist_ok=True)
assets = ["--add-data", str(root / "frontend/assets") + ":frontend/assets"]
for name in ("live.html", "style.css", "model.js", "keyboard.js", "input.js",
             "device.js", "manager.js", "live.js"):
    assets.extend(["--add-data", str(root / "frontend" / name) + ":frontend"])
subprocess.run([sys.executable, "-m", "PyInstaller", "--noconfirm", "--onefile", "--windowed",
                "--name", "DisplayOS-Manager", "--paths", "remote", "--distpath", "build",
                "--workpath", "build/work", "--specpath", "build", *assets,
                "manager/manager.pyw"], check=True)
exe = build / "DisplayOS-Manager.exe"
exe.with_suffix(".exe.sha256").write_text(hashlib.sha256(exe.read_bytes()).hexdigest()
                                         + "  " + exe.name + "\n", newline="\n")
