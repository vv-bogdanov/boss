#!/usr/bin/env python3
"""Host tests for the Security Center GUI (no root, no network).

Run: python3 -m unittest discover -s SecurityCenter/tests -v
"""
import hashlib
import importlib.machinery
import importlib.util
import json
import shutil
import sys
import tempfile
import unittest
from pathlib import Path

SRC = Path(__file__).resolve().parents[1] / "src"


def load(name, filename):
    loader = importlib.machinery.SourceFileLoader(name, str(SRC / filename))
    spec = importlib.util.spec_from_loader(name, loader)
    module = importlib.util.module_from_spec(spec)
    sys.modules[name] = module
    spec.loader.exec_module(module)
    return module


gui = load("boss_security_center", "boss-security-center")

SAMPLE_AUDIT = """\
type=SYSCALL msg=audit(1760000000.100:42): arch=c000003e syscall=257 success=yes pid=4242 ppid=4000 auid=1000 uid=1000 comm="install.sh" exe="/bin/bash" key="bogdanov-os"
type=PATH msg=audit(1760000000.100:42): item=0 name="/etc/cron.d/evil" inode=99
type=SYSCALL msg=audit(1760000001.200:43): arch=c000003e syscall=59 pid=4243 ppid=4242 auid=1000 comm="sshd" exe="/usr/sbin/sshd"
"""


class AuditParseTest(unittest.TestCase):
    def test_groups_by_msg_and_extracts_actor(self):
        events = gui.parse_audit_text(SAMPLE_AUDIT)
        self.assertEqual(len(events), 2)
        first = events[0]
        self.assertEqual(first["auid"], "1000")
        self.assertEqual(first["ppid"], "4000")
        self.assertEqual(first["exe"], "/bin/bash")
        self.assertEqual(first["path"], "/etc/cron.d/evil")


class InventoryTest(unittest.TestCase):
    def test_finds_user_autostart_and_shell_rc(self):
        with tempfile.TemporaryDirectory() as tmp:
            home = Path(tmp)
            autostart = home / ".config/autostart"
            autostart.mkdir(parents=True)
            (autostart / "evil.desktop").write_text("[Desktop Entry]\n")
            (home / ".bashrc").write_text("# rc\n")
            entries = gui.inventory_startup(home)
            names = {(e["kind"], e["name"]) for e in entries}
            self.assertIn(("XDG Autostart", "evil.desktop"), names)
            self.assertIn(("shell startup", ".bashrc"), names)


class AutostartToggleTest(unittest.TestCase):
    def test_user_scope_roundtrip_and_refusal(self):
        with tempfile.TemporaryDirectory() as tmp:
            home = Path(tmp)
            autostart = home / ".config/autostart"
            autostart.mkdir(parents=True)
            entry = autostart / "app.desktop"
            entry.write_text("[Desktop Entry]\n")
            disabled = gui.autostart_toggle(str(entry), home=home)
            self.assertTrue(disabled.endswith(".desktop.disabled"))
            self.assertFalse(entry.exists())
            gui.autostart_toggle(disabled, home=home)
            self.assertTrue(entry.exists())
            with self.assertRaises(ValueError):
                gui.autostart_toggle(str(home / "etc-passwd"), home=home)


class SsParseTest(unittest.TestCase):
    def test_parse_listeners(self):
        text = ("State Recv-Q Send-Q Local Address:Port Peer Address:Port "
                "Process\n"
                'udp   UNCONN 0      0      0.0.0.0:5353      0.0.0.0:*     '
                'users:(("avahi-da",pid=777,fd=9))\n'
                "tcp   LISTEN  0      4096   0.0.0.0:22        0.0.0.0:*\n")
        rows = gui.parse_ss(text)
        self.assertEqual(len(rows), 2)
        self.assertEqual(rows[0]["process"], "avahi-da")
        self.assertEqual(rows[0]["pid"], "777")
        self.assertEqual(rows[1]["local"], "0.0.0.0:22")


class VerdictTest(unittest.TestCase):
    def test_verdict_matrix(self):
        same = hashlib.sha256(b"x").hexdigest()
        diff = hashlib.sha256(b"y").hexdigest()
        self.assertEqual(gui.verdict_for(same, same, False),
                         "verified-official")
        self.assertEqual(gui.verdict_for(diff, same, False),
                         "modified-unexplained")
        self.assertEqual(gui.verdict_for(diff, same, True),
                         "modified-config")
        self.assertEqual(gui.verdict_for(None, same, False), "missing")
        self.assertEqual(gui.verdict_for(same, None, False),
                         "not-in-package")


class QuarantineTest(unittest.TestCase):
    def test_roundtrip_with_local_runner(self):
        def fake_runner(argv):
            shutil.move(argv[2], argv[3])
            return 0

        with tempfile.TemporaryDirectory() as tmp:
            qdir = Path(tmp) / "q"
            qdir.mkdir()
            state_base = Path(tmp) / "state"
            victim = Path(tmp) / "evil.exe"
            victim.write_bytes(b"MZ-evil")
            meta = gui.quarantine_file(str(victim), runner=fake_runner,
                                       qdir=qdir, base=state_base)
            self.assertFalse(victim.exists())
            self.assertTrue(Path(meta["quarantined_to"]).exists())
            self.assertEqual(meta["sha256"],
                             hashlib.sha256(b"MZ-evil").hexdigest())
            gui.quarantine_restore(meta["id"], runner=fake_runner,
                                   base=state_base)
            self.assertEqual(victim.read_bytes(), b"MZ-evil")


class StatusStateTest(unittest.TestCase):
    def test_tray_state_roundtrip(self):
        with tempfile.TemporaryDirectory() as tmp:
            gui.write_status_state("high", "1 modified file", base=tmp)
            data = json.loads(gui.status_state_path(tmp).read_text())
            self.assertEqual(data["severity"], "high")
            self.assertIn("time", data)


class PortValidateTest(unittest.TestCase):
    def test_bad_port_rejected(self):
        with self.assertRaises(ValueError):
            gui._validate_port("99999")
        with self.assertRaises(ValueError):
            gui._validate_port("22;rm -rf /")
        self.assertEqual(gui._validate_port("8080/tcp"), "8080/tcp")


if __name__ == "__main__":
    unittest.main()
