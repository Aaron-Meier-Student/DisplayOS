import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "remote"))
import systemops
from protocol import read_bundle


class PackageTest(unittest.TestCase):
    def test_packer_roundtrip(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp) / "sample"
            folder.mkdir()
            (folder / "app.json").write_text(json.dumps(dict(id="sample", type="web",
                                                             name="Demo", entry="index.html")))
            (folder / "index.html").write_text("<button>OK</button>")
            subprocess.run([sys.executable, "pack.py", folder, "--output", tmp], check=True,
                           capture_output=True)
            package = read_bundle(Path(tmp) / "sample.dapp")
            self.assertEqual(package["app"], "sample")
            self.assertEqual(package["action"], "deploy")
            self.assertEqual(set(package["files"]), {"app.json", "index.html"})

    def test_scan_only_usb_and_eject(self):
        disk = {"tran": "usb", "children": [{"path": "/dev/sdz1", "fstype": "vfat", "mountpoint": None}]}
        drives = {"blockdevices": [{"tran": "sata", "fstype": "ext4"}, disk]}
        with patch.object(systemops, "run", side_effect=[
                json.dumps(drives), "", json.dumps({"blockdevices": [{"mountpoint": "/media/displayos/TEST"}]}), ""
        ]) as command, patch.object(systemops.os, "walk", return_value=[]):
            usb = systemops.USB()
            self.assertEqual(usb.scan(), [])
            self.assertIn("--tree", command.call_args_list[0].args)
            self.assertIn("ro,noexec", command.call_args_list[1].args)
            self.assertEqual(usb.mounts, {"/dev/sdz1"})
            with patch.object(Path, "exists", return_value=True):
                usb.eject()
            self.assertFalse(usb.mounts)
            self.assertIn("unmount", command.call_args.args)

    def test_pack_large_tree_and_file(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp) / "large"
            folder.mkdir()
            (folder / "app.json").write_text(json.dumps(dict(id="large", type="web",
                                                             name="Large", entry="index.html")))
            (folder / "index.html").write_text("hello")
            for i in range(530):
                (folder / str(i)).touch()
            with (folder / "large.bin").open("wb") as f:
                f.truncate(40 * 1024 * 1024)
            subprocess.run([sys.executable, "pack.py", folder, "--output", tmp], check=True,
                           capture_output=True)
            package = read_bundle(Path(tmp) / "large.dapp")
            self.assertEqual(len(package["files"]), 533)
            self.assertEqual(package["files"]["large.bin"].file_size, 40 * 1024 * 1024)

    def test_scan_deep_usb_tree_with_many_packages(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            folder = root / "a/b/c/d/e/f"
            folder.mkdir(parents=True)
            for i in range(300):
                (folder / f"{i}.dapp").touch()
            (folder / "helper.dplugin").touch()
            (folder / "ignore.txt").touch()
            (folder / "link.dapp").symlink_to(folder / "0.dapp")
            disk = dict(tran="usb", path="/dev/sdz1", fstype="ext4", mountpoint="/media/TEST")
            with (patch.object(systemops, "run", return_value=json.dumps({"blockdevices": [disk]})),
                  patch.object(systemops, "Path", side_effect=lambda p: root if p == "/media/TEST" else Path(p))):
                scanned = systemops.USB().scan()
            self.assertEqual(len(scanned), 301)
            self.assertIn(str(folder / "helper.dplugin"), scanned)
