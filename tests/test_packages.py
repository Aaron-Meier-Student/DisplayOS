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
