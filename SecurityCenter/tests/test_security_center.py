#!/usr/bin/env python3
"""Host tests for the Security Center prototype (no root, no network).

Run: python3 -m unittest discover -s SecurityCenter/tests -v
"""
import hashlib
import importlib.util
import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

SRC = Path(__file__).resolve().parents[1] / "src"


def load(name, filename):
    import importlib.machinery
    loader = importlib.machinery.SourceFileLoader(name, str(SRC / filename))
    spec = importlib.util.spec_from_loader(name, loader)
    module = importlib.util.module_from_spec(spec)
    sys.modules[name] = module
    spec.loader.exec_module(module)
    return module


helper = load("boss_security_helper", "boss-security-helper")
gui = load("boss_security_center", "boss-security-center")

SAMPLE_AUDIT = """\
type=SYSCALL msg=audit(1760000000.100:42): arch=c000003e syscall=257 success=yes pid=4242 ppid=4000 auid=1000 uid=1000 comm="install.sh" exe="/bin/bash" key="bogdanov-os"
type=PATH msg=audit(1760000000.100:42): item=0 name="/etc/cron.d/evil" inode=99
type=SYSCALL msg=audit(1760000001.200:43): arch=c000003e syscall=59 pid=4243 ppid=4242 auid=1000 comm="sshd" exe="/usr/sbin/sshd"
"""


class AuditParseTest(unittest.TestCase):
    def test_groups_by_msg_and_extracts_actor(self):
        events = helper.parse_audit_text(SAMPLE_AUDIT)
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
            for entry in entries:
                if entry["name"] == "evil.desktop":
                    self.assertEqual(entry["scope"], "user")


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
        self.assertEqual(helper.verdict_for(same, same, False),
                         "verified-official")
        self.assertEqual(helper.verdict_for(diff, same, False),
                         "modified-unexplained")
        self.assertEqual(helper.verdict_for(diff, same, True),
                         "modified-config")
        self.assertEqual(helper.verdict_for(None, same, False), "missing")
        self.assertEqual(helper.verdict_for(same, None, False),
                         "not-in-package")


class QuarantineTest(unittest.TestCase):
    def test_roundtrip_in_temp_dir(self):
        with tempfile.TemporaryDirectory() as tmp:
            qdir = Path(tmp) / "q"
            victim = Path(tmp) / "evil.exe"
            victim.write_bytes(b"MZ-evil")
            os.environ["BOSS_SC_QUARANTINE_DIR"] = str(qdir)
            try:
                helper.QUARANTINE_DIR = qdir
                meta = helper.cmd_quarantine(
                    type("A", (), {"path": str(victim)})())
                self.assertFalse(victim.exists())
                self.assertTrue(Path(meta["quarantined_to"]).exists())
                self.assertEqual(meta["sha256"],
                                 hashlib.sha256(b"MZ-evil").hexdigest())
                listed = helper.cmd_quarantine_list(None)
                self.assertEqual(len(listed["items"]), 1)
                helper.cmd_quarantine_restore(
                    type("A", (), {"quarantine_id": meta["id"]})())
                self.assertEqual(victim.read_bytes(), b"MZ-evil")
            finally:
                del os.environ["BOSS_SC_QUARANTINE_DIR"]


class HelperCliTest(unittest.TestCase):
    def test_status_json(self):
        out = subprocess.run([sys.executable, str(SRC / "boss-security-helper"),
                              "status"], capture_output=True, text=True,
                             timeout=60)
        data = json.loads(out.stdout)
        self.assertIn("tools", data)
        self.assertIn("apparmor", data)
        self.assertIn("firewall", data)

    def test_bad_port_rejected(self):
        with self.assertRaises(SystemExit):
            helper._validate_port("99999")
        with self.assertRaises(SystemExit):
            helper._validate_port("22;rm -rf /")
        self.assertEqual(helper._validate_port("8080/tcp"), "8080/tcp")


if __name__ == "__main__":
    unittest.main()
