#!/usr/bin/env python3
"""Pack an application or background plugin for USB, CLI or Windows deployment."""
import argparse
import json
from pathlib import Path
import tempfile
from zipfile import ZIP_DEFLATED, ZipFile

from remote.protocol import APP_ID, MAX_BYTES, MAX_FILES, read_bundle


def pack(source, output):
    source = source.resolve()
    plugin = (source / "plugin.json").is_file()
    if plugin == (source / "app.json").is_file():
        raise ValueError("Include exactly one app.json or plugin.json at the top level")
    manifest = json.loads((source / ("plugin.json" if plugin else "app.json")).read_text(encoding="utf-8"))
    key = manifest["id"]
    if not APP_ID.fullmatch(key) or key == "example":
        raise ValueError("Choose a unique ID. The example ID is reserved.")
    if manifest["type"] not in (("native",) if plugin else ("web", "native")) or not manifest["name"].strip():
        raise ValueError("Invalid type or name")
    if output.resolve().is_relative_to(source):
        raise ValueError("Choose an output directory outside the package")
    output.mkdir(parents=True, exist_ok=True)
    dest = output / (key + (".dplugin" if plugin else ".dapp"))
    with tempfile.TemporaryDirectory(dir=output) as tmp:
        path = Path(tmp) / dest.name
        total = 0
        with ZipFile(path, "w", ZIP_DEFLATED) as archive:
            for file in sorted(source.rglob("*")):
                if file.is_symlink():
                    raise ValueError("Links are not supported")
                if file.is_dir():
                    continue
                total += file.stat().st_size
                if not file.is_file() or total > MAX_BYTES or len(archive.filelist) >= MAX_FILES:
                    raise ValueError("Use up to 512 regular files and 32 MiB")
                archive.write(file, file.relative_to(source))
        read_bundle(path)
        path.replace(dest)
    return dest


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("--output", type=Path, default=Path("build/packages"))
    args = parser.parse_args()
    print(pack(args.folder, args.output))
