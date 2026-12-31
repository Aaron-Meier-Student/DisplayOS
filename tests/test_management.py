import base64
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import Mock, patch

import launcher
from manager import client
import remote


class ManagementTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name) / "apps"
        deployed = patch.object(launcher, "DEPLOYED", self.root)
        deployed.start()
        self.addCleanup(deployed.stop)
        self.request = client.package(launcher.APPS / "example", "demo")

    def test_deploy_and_replace(self):
        remote.command(self.request)
        self.assertEqual(list(launcher.discover([self.root])), ["demo"])
        self.request["files"]["index.html"] = base64.b64encode(b"replacement").decode()
        remote.command(self.request)
        self.assertEqual((self.root / "demo/index.html").read_bytes(), b"replacement")

    def test_reject_invalid_updates(self):
        remote.command(self.request)
        before = (self.root / "demo/app.json").read_bytes()
        for name in ["example", "../demo", ".hidden", "/absolute"]:
            with self.assertRaises(ValueError):
                remote.deploy(name, self.request["files"])
        for name in ["../escape", "/absolute", "app.json"]:
            with self.assertRaises(ValueError):
                remote.deploy("demo", {name: "YQ=="})
        self.assertEqual(before, (self.root / "demo/app.json").read_bytes())

    def test_announcement_and_key(self):
        key = bytes(range(32))
        packet = json.dumps(["DisplayOS/1", "kitchen", key.hex()]).encode()
        self.assertEqual(client.announcement(packet), ("kitchen", key.hex()))
        with self.assertRaises(ValueError):
            client.announcement(packet.replace(b"kitchen", b"../bad"))
        connection = Mock()
        connection.recv.side_effect = [key[:3], key[3:], b""]
        self.assertEqual(client.receive_key(connection), key)
        with self.assertRaises(ConnectionError):
            client.receive_key(connection)
        self.assertNotEqual(client.code(key, key), client.code(key, bytes(32)))

    def test_unpaired_commands_blocked(self):
        with patch.object(client, "HOME", self.root), self.assertRaises(ValueError):
            client.request("127.0.0.1", "00" * 32, {"action": "status"})
        with self.assertRaises(ValueError):
            remote.command({"action": "shell"})

    def test_launch_and_default_are_independent(self):
        with (patch.object(launcher, "STATE", self.root.parent),
              patch.object(launcher, "DEFAULT", self.root.parent / "default"),
              patch.object(launcher, "discover", return_value={"one": ("A", []), "two": ("B", [])})):
            remote.command({"action": "launch", "app": "one"})
            revision = launcher.read_state("revision")
            remote.command({"action": "default", "app": "two"})
            self.assertEqual(remote.current(), "one")
            self.assertEqual(launcher.selected(), "two")
            remote.command({"action": "launch", "app": "one"})
            self.assertNotEqual(revision, launcher.read_state("revision"))

    def test_plugin_archive_and_lifecycle(self):
        import zipfile
        from protocol import read_bundle
        path = self.root.parent / "demo.dplugin"
        with zipfile.ZipFile(path, "w") as archive:
            archive.writestr("plugin.json", json.dumps({"id": "demo", "name": "Demo",
                                                       "entry": "service", "type": "native"}))
            archive.writestr("service", "#!/bin/sh\nexit 0\n")
        with patch.object(launcher, "STATE", self.root.parent):
            self.assertEqual(remote.install(path)["plugins"], {"demo": "Demo"})
            for action, disabled in (("disable", ["demo"]), ("enable", []), ("restart", []), ("remove", [])):
                result = remote.execute({"action": action + "-plugin", "app": "demo"})
                self.assertEqual(result["disabled"], disabled)
            self.assertEqual(remote.plugins(), {})
        with zipfile.ZipFile(path, "a") as archive:
            archive.writestr("../escape", "bad")
        with self.assertRaises(ValueError):
            read_bundle(path)

    def test_enrollment_and_scoped_auth(self):
        import kiosk
        with (patch.object(launcher, "STATE", self.root.parent),
              patch.object(kiosk, "CREDENTIAL", self.root.parent / "credential")):
            device = kiosk.Device()
            setup = dict(op="setup", method="pin", password="293851", name="Test")
            with self.assertRaises(ValueError):
                device(dict(setup, password="1234"))
            device(setup)
            self.assertNotIn(setup["password"], kiosk.CREDENTIAL.read_text())
            for op in ("setup", "status", "command", "pair", "package"):
                with self.assertRaises(PermissionError):
                    device(dict(op=op))
            auth = dict(op="unlock", password=setup["password"], terminal=False)
            self.assertEqual(device(auth), "menu")
            with self.assertRaises(ValueError):
                device(dict(op="command", line="true"))
            device(dict(op="lock"))
            self.assertEqual(device(dict(auth, terminal=True)), "terminal")
            with self.assertRaises(PermissionError):
                device(dict(op="status"))
            device(dict(op="lock"))
            with self.assertRaises(ValueError):
                device(dict(auth, password="000000"))
            with self.assertRaisesRegex(ValueError, "Wait"):
                device(auth)

    def test_loopback_requires_origin_and_secret(self):
        import webui
        from urllib.request import Request, urlopen
        from urllib.error import HTTPError
        server, url = webui.serve(self.root.parent, lambda data: "ok", "device")
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        origin, token = url.split("/#")
        auth = {"Authorization": "Bearer " + token}
        for headers in ({}, auth, {"Origin": origin}, dict(auth, Origin="https://example.org")):
            with self.assertRaises(HTTPError) as error:
                urlopen(Request(origin + "/api", data=b"{}", headers=headers), timeout=2)
            self.assertEqual(error.exception.code, 403)
        with urlopen(Request(origin + "/api", data=b"{}", headers=dict(auth, Origin=origin)), timeout=2) as r:
            self.assertEqual(json.load(r)["value"], "ok")

    def test_streamed_manager_package_exceeds_previous_limits(self):
        import io
        import runpy
        import sys
        import zipfile
        with (patch.object(launcher, "STATE", self.root.parent),
              patch.object(client, "HOME", self.root.parent / "manager"),
              patch.dict(sys.modules, {"client": client}),
              patch("threading.Thread.start")):
            fleet = runpy.run_path("manager/manager.pyw")["Fleet"]()
            path = self.root.parent / "large.dapp"
            with zipfile.ZipFile(path, "w") as z:
                z.writestr("app.json", json.dumps(dict(id="large", entry="index.html",
                                                        type="web", name="Large")))
                z.writestr("index.html", "<h1>Large</h1>")
                for i in range(520):
                    z.writestr(f"files/{i}", "data")
                with z.open("video", "w") as stream:
                    for _ in range(50):
                        stream.write(bytes(1024 * 1024))
            with path.open("rb") as src:
                fleet.upload(".dapp", src, path.stat().st_size)
            with (fleet.library / path.name).open("rb") as src:
                remote.receive(src, "install-dapp")
            self.assertEqual((self.root / "large/video").stat().st_size, 50 * 1024 * 1024)
            self.assertEqual((self.root / "large/files/519").read_text(), "data")
            with self.assertRaises(ValueError):
                fleet.upload(".dapp", io.BytesIO(b"partial"), path.stat().st_size)
            with self.assertRaises(zipfile.BadZipFile):
                remote.receive(io.BytesIO(b"partial"), "install-dapp")
            self.assertEqual((self.root / "large/index.html").read_text(), "<h1>Large</h1>")

    def test_manager_refresh_and_stale_results(self):
        import runpy
        import sys
        with (patch.object(client, "HOME", self.root.parent / "manager"),
              patch.dict(sys.modules, {"client": client}),
              patch("threading.Thread.start")):
            fleet = runpy.run_path("manager/manager.pyw")["Fleet"]()
        host = "aa" * 32
        fleet.found(host, "demo", "192.0.2.1")
        snapshot = fleet({"op": "fleet"})
        fleet.found(host, "demo", "192.0.2.1")
        self.assertEqual(snapshot, fleet({"op": "fleet"}))
        device = fleet.devices[host]
        device["status"] = "Offline"
        fleet.found(host, "demo", "192.0.2.2")
        self.assertTrue(fleet.wake.is_set())
        with patch.object(client, "request", return_value={"active": "new"}):
            fleet.send(host, {"action": "launch", "app": "new"})
        with patch.object(client, "request", side_effect=TimeoutError):
            fleet.probe(host, device, "192.0.2.2")
        self.assertEqual(fleet.devices[host]["active"], "new")
        self.assertEqual(fleet.devices[host]["status"], "Online")
        fleet.wake.clear()
        fleet({"op": "discover"})
        self.assertTrue(fleet.wake.is_set())

    def test_unresponsive_display_does_not_block_another(self):
        import runpy
        import sys
        import threading
        with (patch.object(client, "HOME", self.root.parent / "manager"),
              patch.dict(sys.modules, {"client": client}),
              patch("threading.Thread.start")):
            fleet = runpy.run_path("manager/manager.pyw")["Fleet"]()
        for i in (1, 2):
            fleet.devices[i] = dict(ip=f"192.0.2.{i}", status="Offline")
        second_done = threading.Event()

        def request(ip, host, payload):
            if host == 1:
                if not second_done.wait(3):
                    raise TimeoutError()
            else:
                second_done.set()
            return {"active": "example"}

        class EndRefresh(Exception):
            pass

        with (patch.object(client, "request", side_effect=request),
              patch.object(fleet.wake, "wait", side_effect=EndRefresh),
              self.assertRaises(EndRefresh)):
            fleet.refresh()
        self.assertTrue(all(d["status"] == "Online" for d in fleet.devices.values()))
        self.assertFalse(fleet.pending)
