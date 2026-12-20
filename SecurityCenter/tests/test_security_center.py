#!/usr/bin/env python3
"""Host tests for the Security Center GUI (no root, no network).

Run: python3 -m unittest discover -s SecurityCenter/tests -v
"""
import hashlib
import importlib.machinery
import importlib.util
import shutil
import sys
import tempfile
import time
import unittest
from unittest.mock import patch
from pathlib import Path
from types import SimpleNamespace

SRC = Path(__file__).resolve().parents[1] / "src"


def load(name, filename):
    loader = importlib.machinery.SourceFileLoader(name, str(SRC / filename))
    spec = importlib.util.spec_from_loader(name, loader)
    module = importlib.util.module_from_spec(spec)
    sys.modules[name] = module
    spec.loader.exec_module(module)
    return module


core = load("security_center_core", "security_center_core.py")


class ArchitectureBoundaryTest(unittest.TestCase):
    def test_core_module_has_no_gui_entrypoint(self):
        self.assertFalse(hasattr(core, "main_gui"))


SAMPLE_AUDIT = """\
type=SYSCALL msg=audit(1760000000.100:42): arch=c000003e syscall=257 success=yes pid=4242 ppid=4000 auid=1000 uid=1000 comm="install.sh" exe="/bin/bash" key="bogdanov-os"
type=PATH msg=audit(1760000000.100:42): item=0 name="/etc/cron.d/evil" inode=99
type=SYSCALL msg=audit(1760000001.200:43): arch=c000003e syscall=59 pid=4243 ppid=4242 auid=1000 comm="sshd" exe="/usr/sbin/sshd"
"""


class AuditParseTest(unittest.TestCase):
    def test_groups_by_msg_and_extracts_actor(self):
        events = core.parse_audit_text(SAMPLE_AUDIT)
        self.assertEqual(len(events), 2)
        first = events[0]
        self.assertEqual(first["auid"], "1000")
        self.assertEqual(first["ppid"], "4000")
        self.assertEqual(first["exe"], "/bin/bash")
        self.assertEqual(first["path"], "/etc/cron.d/evil")


SAMPLE_AUDIT_PARENT_FIRST = """\
type=SYSCALL msg=audit(1760000002.100:44): arch=c000003e syscall=257 pid=111 ppid=110 auid=1000 comm="touch" exe="/usr/bin/touch" key="bogdanov-os"
type=PATH msg=audit(1760000002.100:44): item=0 name="/etc/cron.d/" inode=1 nametype=PARENT
type=PATH msg=audit(1760000002.100:44): item=1 name="/etc/cron.d/sc-probe2" inode=2 nametype=CREATE
"""


class AuditParentPathTest(unittest.TestCase):
    def test_file_path_wins_over_parent_dir(self):
        events = core.parse_audit_text(SAMPLE_AUDIT_PARENT_FIRST)
        self.assertEqual(events[0]["path"], "/etc/cron.d/sc-probe2")


class AuditGroupingTest(unittest.TestCase):
    def test_duplicates_for_same_object_are_collapsed(self):
        events = [
            {"time": 1760000000, "auid": "1000", "pid": "20",
             "ppid": "10", "exe": "/usr/bin/touch", "path": "/etc/x",
             "seq": "1"},
            {"time": 1760000000, "auid": "1000", "pid": "20",
             "ppid": "10", "exe": "/usr/bin/touch", "path": "/etc/x",
             "seq": "1"},
        ]
        grouped = core.group_audit_events(events)
        self.assertEqual(len(grouped), 1)
        self.assertEqual(grouped[0]["records"], 2)


class AuditQueryTest(unittest.TestCase):
    def test_only_bogdanov_security_events_are_shown(self):
        output = SimpleNamespace(
            stdout=SAMPLE_AUDIT, stderr="", returncode=0)
        with patch.object(core, "run_privileged", return_value=output):
            events = core.audit_events()

        self.assertEqual(len(events["events"]), 1)
        self.assertEqual(events["events"][0]["key"], "bogdanov-os")
        self.assertEqual(events["events"][0]["path"], "/etc/cron.d/evil")


class InventoryTest(unittest.TestCase):
    def test_finds_user_autostart_and_shell_rc(self):
        with tempfile.TemporaryDirectory() as tmp:
            home = Path(tmp)
            autostart = home / ".config/autostart"
            autostart.mkdir(parents=True)
            (autostart / "evil.desktop").write_text("[Desktop Entry]\n")
            (home / ".bashrc").write_text("# rc\n")
            entries = core.inventory_startup(home)
            names = {(e["kind"], e["name"]) for e in entries}
            self.assertIn(("XDG Autostart", "evil.desktop"), names)
            self.assertIn(("shell startup", ".bashrc"), names)

    def test_user_autostart_uses_friendly_name_and_hidden_state(self):
        with tempfile.TemporaryDirectory() as tmp:
            home = Path(tmp)
            autostart = home / ".config/autostart"
            autostart.mkdir(parents=True)
            entry = autostart / "friendly.desktop"
            entry.write_text(
                "[Desktop Entry]\nName=Friendly App\nComment=Starts at login\n"
                "Hidden=true\n")
            item = next(item for item in core.inventory_startup(home)
                        if item["name"] == "friendly.desktop")
            self.assertEqual(item["display_name"], "Friendly App")
            self.assertFalse(item["enabled"])


class AutostartEnabledTest(unittest.TestCase):
    def test_enable_hidden_entry_and_disable_again(self):
        with tempfile.TemporaryDirectory() as tmp:
            home = Path(tmp)
            autostart = home / ".config/autostart"
            autostart.mkdir(parents=True)
            entry = autostart / "app.desktop"
            entry.write_text("[Desktop Entry]\nName=Example\nHidden=true\n")
            enabled = core.autostart_set_enabled(entry, True, home=home)
            self.assertEqual(enabled, str(entry))
            self.assertIn("Hidden=false", entry.read_text())
            disabled = core.autostart_set_enabled(entry, False, home=home)
            self.assertTrue(disabled.endswith(".desktop.disabled"))
            self.assertFalse(entry.exists())


class AutostartToggleTest(unittest.TestCase):
    def test_user_scope_roundtrip_and_refusal(self):
        with tempfile.TemporaryDirectory() as tmp:
            home = Path(tmp)
            autostart = home / ".config/autostart"
            autostart.mkdir(parents=True)
            entry = autostart / "app.desktop"
            entry.write_text("[Desktop Entry]\n")
            disabled = core.autostart_toggle(str(entry), home=home)
            self.assertTrue(disabled.endswith(".desktop.disabled"))
            self.assertFalse(entry.exists())
            core.autostart_toggle(disabled, home=home)
            self.assertTrue(entry.exists())
            with self.assertRaises(ValueError):
                core.autostart_toggle(str(home / "etc-passwd"), home=home)


class SsParseTest(unittest.TestCase):
    def test_parse_listeners(self):
        text = ("State Recv-Q Send-Q Local Address:Port Peer Address:Port "
                "Process\n"
                'udp   UNCONN 0      0      0.0.0.0:5353      0.0.0.0:*     '
                'users:(("avahi-da",pid=777,fd=9))\n'
                "tcp   LISTEN  0      4096   0.0.0.0:22        0.0.0.0:*\n")
        rows = core.parse_ss(text)
        self.assertEqual(len(rows), 2)
        self.assertEqual(rows[0]["process"], "avahi-da")
        self.assertEqual(rows[0]["pid"], "777")
        self.assertEqual(rows[1]["local"], "0.0.0.0:22")


class VerdictTest(unittest.TestCase):
    def test_verdict_matrix(self):
        same = hashlib.sha256(b"x").hexdigest()
        diff = hashlib.sha256(b"y").hexdigest()
        self.assertEqual(core.verdict_for(same, same, False),
                         "verified-official")
        self.assertEqual(core.verdict_for(diff, same, False),
                         "modified-unexplained")
        self.assertEqual(core.verdict_for(diff, same, True),
                         "modified-config")
        self.assertEqual(core.verdict_for(None, same, False), "missing")
        self.assertEqual(core.verdict_for(same, None, False),
                         "not-in-package")


class FileHashTest(unittest.TestCase):
    def test_symlink_hash_uses_link_target(self):
        with tempfile.TemporaryDirectory() as tmp:
            target = Path(tmp) / "target"
            target.write_text("payload")
            link = Path(tmp) / "link"
            link.symlink_to("target")
            expected = hashlib.sha256(b"target").hexdigest()
            self.assertEqual(core._sha256_path(link), expected)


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
            meta = core.quarantine_file(str(victim), runner=fake_runner,
                                       qdir=qdir, base=state_base)
            self.assertFalse(victim.exists())
            self.assertTrue(Path(meta["quarantined_to"]).exists())
            self.assertEqual(meta["sha256"],
                             hashlib.sha256(b"MZ-evil").hexdigest())
            core.quarantine_restore(meta["id"], runner=fake_runner,
                                   base=state_base)
            self.assertEqual(victim.read_bytes(), b"MZ-evil")


class StatusStateTest(unittest.TestCase):
    def test_tray_state_roundtrip(self):
        with tempfile.TemporaryDirectory() as tmp:
            core.write_status_state("high", "1 modified file", base=tmp)
            data = core.read_status_state(tmp)
            self.assertEqual(data["severity"], "high")
            self.assertIn("time", data)


class ScanStateTest(unittest.TestCase):
    def test_scan_results_persist_and_only_clear_matching_findings(self):
        with tempfile.TemporaryDirectory() as tmp, \
                patch.object(core, "status_state_path",
                             return_value=Path(tmp) / "security-status.json"):
            core.write_status_state(
                "high", "Threat detected",
                antivirus_finding={"text": "Threat detected"},
                antivirus_findings=["/tmp/probe/eicar.txt"])
            unrelated = core.record_scan_result(
                "custom", "clean", targets=["/home/user/Documents"])
            self.assertEqual(
                unrelated["findings"], ["/tmp/probe/eicar.txt"])
            self.assertIsNotNone(
                core.read_status_state()["antivirus_finding"])

            resolved = core.record_scan_result(
                "quick", "clean", targets=["/tmp/probe"])
            state = core.read_status_state()
            self.assertEqual(resolved["findings"], [])
            self.assertNotIn("antivirus_finding", state)
            self.assertEqual(state["scans"]["quick"]["outcome"], "clean")

    def test_full_scan_does_not_clear_a_quarantined_finding(self):
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp)
            status_path = base / "security-status.json"
            quarantine_path = base / "quarantine.json"
            with patch.object(core, "status_state_path",
                              return_value=status_path), \
                    patch.object(core, "q_state_path",
                                 return_value=quarantine_path):
                core.write_status_state(
                    "high", "Threat detected",
                    antivirus_finding={"text": "Threat detected"},
                    antivirus_findings=["/tmp/eicar.txt"])
                core._save_qstate({
                    "eicar": {"original": "/tmp/eicar.txt",
                              "quarantined_to": "/var/lib/q/eicar"}})
                result = core.record_scan_result(
                    "full", "clean", targets=["/"])
                self.assertEqual(result["findings"], ["/tmp/eicar.txt"])
                self.assertIn(
                    "antivirus_finding", core.read_status_state())

    def test_incomplete_scan_does_not_clear_a_finding(self):
        with tempfile.TemporaryDirectory() as tmp, \
                patch.object(core, "status_state_path",
                             return_value=Path(tmp) / "security-status.json"):
            core.write_status_state(
                "high", "Threat detected",
                antivirus_finding={"text": "Threat detected"},
                antivirus_findings=["/tmp/eicar.txt"])
            core.record_scan_result(
                "quick", "stopped", targets=["/tmp"])
            state = core.read_status_state()
            self.assertIn("/tmp/eicar.txt", state["antivirus_findings"])
            self.assertIn("antivirus_finding", state)

    def test_partial_scan_keeps_any_detected_threat(self):
        with tempfile.TemporaryDirectory() as tmp, \
                patch.object(core, "status_state_path",
                             return_value=Path(tmp) / "security-status.json"):
            result = core.record_scan_result(
                "quick", "error", infected_paths=["/tmp/eicar.txt"],
                targets=["/tmp"])
            self.assertEqual(result["findings"], ["/tmp/eicar.txt"])


class ScanSummaryTest(unittest.TestCase):
    def test_clean_custom_result_keeps_filename_and_outdated_status(self):
        summary = core.scan_summary(
            "custom",
            {"outcome": "clean", "targets": ["/home/user/Folder/file.txt"],
             "time": 123},
            updater_state="active",
            definitions_state="stale")
        self.assertEqual(summary, {
            "scope": "file.txt",
            "result": "No threats found · definitions are not current",
            "time": 123,
        })

    def test_clean_result_discloses_disabled_signature_updates(self):
        summary = core.scan_summary(
            "quick", {"outcome": "clean"}, updater_state="inactive")
        self.assertEqual(summary["result"],
                         "No threats found · automatic updates are off")

    def test_incomplete_result_is_never_reworded_as_clean(self):
        summary = core.scan_summary(
            "full", {"outcome": "stopped"}, updater_state="active",
            definitions_state="current")
        self.assertEqual(summary["result"], "Stopped")


class SignatureDatabaseTest(unittest.TestCase):
    def test_missing_current_and_stale_states(self):
        with tempfile.TemporaryDirectory() as tmp:
            self.assertEqual(
                core.clamav_database_status(now=1000, db_dir=tmp)["state"],
                "missing")
            database = Path(tmp) / "daily.cvd"
            database.write_text("test")
            now = time.time()
            self.assertEqual(
                core.clamav_database_status(now=now, db_dir=tmp)["state"],
                "current")
            self.assertEqual(
                core.clamav_database_status(
                    now=now + 49 * 60 * 60, db_dir=tmp)["state"],
                "stale")


class SignatureUpdateTest(unittest.TestCase):
    def test_active_service_is_restarted_not_competed_with_freshclam(self):
        current = {"state": "current", "updated": 100}
        journal = SimpleNamespace(
            returncode=0, stdout="Database is up-to-date.\n", stderr="")
        with patch.object(core, "clamav_database_status",
                          side_effect=[current, current]), \
                patch.object(core, "unit_is_active", return_value="active"), \
                patch.object(core, "run_privileged", return_value=(
                    SimpleNamespace(returncode=0, stdout="", stderr=""))) as elevated, \
                patch.object(core, "run", return_value=journal), \
                patch.object(core, "read_status_state", return_value={}), \
                patch.object(core, "write_status_state") as save:
            result = core.signature_update()
        self.assertEqual(result["state"], "current")
        self.assertEqual(
            elevated.call_args.args[0],
            ["/usr/bin/systemctl", "restart", "clamav-freshclam.service"])
        self.assertEqual(
            save.call_args.kwargs["signature_update"]["state"], "current")

    def test_running_manual_updater_prevents_a_second_process(self):
        with patch.object(core, "clamav_database_status",
                          return_value={"state": "current", "updated": 100}), \
                patch.object(core, "unit_is_active", return_value="inactive"), \
                patch.object(core, "run", return_value=SimpleNamespace(
                    returncode=0, stdout="42\n", stderr="")), \
                patch.object(core, "run_privileged") as elevated, \
                patch.object(core, "read_status_state", return_value={}), \
                patch.object(core, "write_status_state"):
            result = core.signature_update()
        self.assertEqual(result["state"], "unknown")
        elevated.assert_not_called()


class HomeSummaryTest(unittest.TestCase):
    def test_missing_or_unavailable_checks_never_aggregate_as_clean(self):
        partial = {"antivirus": {"severity": "ok"}}
        self.assertEqual(
            core.summarize_home_checks(partial)[0], "unknown")
        complete = {
            key: {"severity": "ok"} for key in core.HOME_CHECKS}
        complete["network"] = {"severity": "warning"}
        self.assertEqual(
            core.summarize_home_checks(complete)[0], "warning")


class FirewallRuntimeTest(unittest.TestCase):
    def test_runtime_state_wins_over_config_flag(self):
        active = SimpleNamespace(
            returncode=0, stdout="Status: active\n", stderr="")
        with patch.object(core, "ufw_enabled_setting", return_value="no"), \
                patch.object(core.shutil, "which", return_value="/usr/sbin/ufw"), \
                patch.object(core, "run", return_value=active):
            self.assertEqual(
                core.firewall_runtime_status()["state"], "active")

    def test_numbered_rules_parse_and_selected_rule_is_verified(self):
        output = ("Status: active\n[ 1] 22/tcp ALLOW IN Anywhere\n"
                  "[ 2] 80/tcp DENY IN 192.0.2.0/24\n")
        rules = core.parse_ufw_rules(output)
        self.assertEqual(rules[0]["port"], "22/tcp")
        self.assertEqual(rules[0]["source"], "Anywhere")
        with patch.object(core, "ufw_rules", return_value={"rules": rules}), \
                patch.object(core, "run_privileged", return_value=(
                    SimpleNamespace(returncode=0, stdout="", stderr=""))) as call:
            result = core.fw_remove_number(1, "22/tcp", "Anywhere")
        self.assertEqual(result["returncode"], 0)
        self.assertEqual(
            call.call_args.args[0],
            ["/usr/sbin/ufw", "--force", "delete", "1"])

        with patch.object(core, "ufw_rules", return_value={"rules": rules}), \
                patch.object(core, "run_privileged") as call:
            result = core.fw_remove_number(1, "80/tcp", "Anywhere")
        self.assertNotEqual(result["returncode"], 0)
        call.assert_not_called()


class FirewallEnableTest(unittest.TestCase):
    def test_explicit_enable_installs_missing_ufw_then_enables_fixed_binary(self):
        success = SimpleNamespace(returncode=0, stdout="", stderr="")
        with patch.object(core.Path, "is_file",
                          side_effect=[False, True]), \
                patch.object(core, "run_privileged",
                             side_effect=[success, success]) as elevated:
            result = core.set_firewall_enabled(True)

        self.assertEqual(result["returncode"], 0)
        self.assertEqual(
            elevated.call_args_list[0].args[0],
            ["/usr/bin/apt-get", "install", "-y", "ufw"])
        self.assertEqual(
            elevated.call_args_list[1].args[0],
            [core.UFW_BINARY, "--force", "enable"])
        self.assertEqual(
            [call.kwargs["timeout"] for call in elevated.call_args_list],
            [900, 90])

    def test_failed_ufw_install_never_attempts_to_enable_firewall(self):
        failed = SimpleNamespace(
            returncode=100, stdout="", stderr="Package installation failed")
        with patch.object(core.Path, "is_file", return_value=False), \
                patch.object(core, "run_privileged",
                             return_value=failed) as elevated:
            result = core.set_firewall_enabled(True)

        self.assertEqual(result["returncode"], 100)
        self.assertIn("Package installation failed", result["output"])
        elevated.assert_called_once_with(
            ["/usr/bin/apt-get", "install", "-y", "ufw"], timeout=900)

    def test_installed_ufw_is_enabled_without_package_install(self):
        success = SimpleNamespace(returncode=0, stdout="", stderr="")
        with patch.object(core.Path, "is_file", return_value=True), \
                patch.object(core, "run_privileged",
                             return_value=success) as elevated:
            result = core.set_firewall_enabled(True)

        self.assertEqual(result["returncode"], 0)
        elevated.assert_called_once_with(
            [core.UFW_BINARY, "--force", "enable"], timeout=90)

    def test_disable_never_installs_ufw(self):
        success = SimpleNamespace(returncode=0, stdout="", stderr="")
        with patch.object(core.Path, "is_file") as check, \
                patch.object(core, "run_privileged",
                             return_value=success) as elevated:
            result = core.set_firewall_enabled(False)

        self.assertEqual(result["returncode"], 0)
        check.assert_not_called()
        elevated.assert_called_once_with(
            [core.UFW_BINARY, "--force", "disable"], timeout=90)

    def test_privileged_runner_passes_an_argument_vector_not_a_shell_command(self):
        argv = ["/usr/bin/apt-get", "install", "-y", "ufw"]
        with patch.object(core.subprocess, "run") as subprocess_run:
            core.run_privileged(argv, timeout=900)

        self.assertEqual(
            subprocess_run.call_args.args[0], ["pkexec", *argv])
        self.assertNotIn("shell", subprocess_run.call_args.kwargs)

    def test_firewall_state_argument_must_be_boolean(self):
        with patch.object(core, "run_privileged") as elevated:
            with self.assertRaises(ValueError):
                core.set_firewall_enabled("enable")
        elevated.assert_not_called()


class HostInstallerFirewallTest(unittest.TestCase):
    def test_installer_installs_ufw_without_enabling_it_by_default(self):
        installer = (
            Path(__file__).resolve().parents[1] / "install-host.sh"
        ).read_text()
        package_install = installer.index("apt-get install -y")
        enable_guard = installer.index("if [[ $enable_firewall == 1 ]]")
        enable_command = installer.index("ufw --force enable")

        self.assertIn("ufw", installer[package_install:enable_guard])
        self.assertLess(enable_guard, enable_command)
        self.assertIn("ufw left as-is", installer)


class ScanCommandTest(unittest.TestCase):
    def test_clamdscan_uses_fdpass_without_unsupported_recursive_option(self):
        self.assertEqual(
            core._scan_command("/home/user/Downloads", "/usr/bin/clamdscan"),
            ["/usr/bin/clamdscan", "--fdpass", "--infected",
             "/home/user/Downloads"])

    def test_clamscan_keeps_recursive_scan_limits(self):
        command = core._scan_command("/home/user/Downloads",
                                    "/usr/bin/clamscan")
        self.assertEqual(command[0], "/usr/bin/clamscan")
        self.assertIn("--recursive", command)
        self.assertIn("--max-scantime=0", command)
        self.assertEqual(command[-1], "/home/user/Downloads")

    def test_full_scan_has_fixed_root_target_and_documented_exclusions(self):
        with patch.object(core, "clamav_database_status",
                          return_value={"state": "current"}), \
                patch.object(core.shutil, "which",
                             return_value="/usr/bin/clamscan"), \
                patch.object(core, "_scan_output",
                             return_value={"outcome": "clean"}) as scan:
            result = core.scan_full()
        self.assertEqual(result["outcome"], "clean")
        args, kwargs = scan.call_args
        command = args[0]
        self.assertEqual(command[-1], "/")
        self.assertTrue(kwargs["privileged"])
        for path in ("/proc", "/sys", "/dev", "/var/lib/clamav",
                     "/var/lib/bogdanov-os/quarantine"):
            self.assertIn(f"--exclude-dir=^{path}", command)
        self.assertIn("--cross-fs", command)
        self.assertIn("--alert-exceeds-max=yes", command)
        self.assertIn("--max-filesize=2048M", command)
        self.assertIn("--max-scansize=0", command)
        self.assertIn("--max-scantime=0", command)
        self.assertIn("--max-dir-recursion=2048", command)

    def test_partial_scan_is_never_reported_as_clean(self):
        complete = {
            "returncode": 0, "stdout": "Infected files: 0\n",
            "stderr": "", "cancelled": False,
        }
        with patch.object(core, "run_foreground", return_value=complete):
            self.assertEqual(
                core._scan_output(["/usr/bin/clamscan", "/tmp"])["outcome"],
                "clean")

        partial = {
            "returncode": 0,
            "stdout": "WARNING: Can't open file /tmp/private: Permission denied\n",
            "stderr": "", "cancelled": False,
        }
        with patch.object(core, "run_foreground", return_value=partial):
            result = core._scan_output(["/usr/bin/clamscan", "/tmp"])
        self.assertEqual(result["outcome"], "error")

    def test_limit_exceeded_is_incomplete_not_a_threat(self):
        limited = {
            "returncode": 1,
            "stdout": ("/mnt/archive.bin: "
                       "Heuristics.Limits.Exceeded.MaxFileSize FOUND\n"),
            "stderr": "", "cancelled": False,
        }
        with patch.object(core, "run_foreground", return_value=limited):
            result = core._scan_output(["/usr/bin/clamscan", "/"])
        self.assertEqual(result["outcome"], "error")
        self.assertEqual(result["infected"], [])


class ForegroundStopTest(unittest.TestCase):
    def test_privileged_scan_uses_pkexec_only_if_user_signal_is_denied(self):
        class FakeProcess:
            pid = 1234

            def poll(self):
                return None

            def wait(self, timeout=None):
                return 0

        with patch.object(core, "_ACTIVE_PROCESS", FakeProcess()), \
                patch.object(core, "_ACTIVE_PRIVILEGED", True), \
                patch.object(core.os, "killpg",
                             side_effect=PermissionError), \
                patch.object(core, "run_privileged", return_value=(
                    SimpleNamespace(returncode=0, stdout="", stderr=""))) as kill:
            self.assertTrue(core.stop_foreground())
        self.assertEqual(
            kill.call_args.args[0],
            ["/usr/bin/kill", "-TERM", "1234"])

    def test_unprivileged_scan_is_stopped_without_authentication(self):
        class FakeProcess:
            pid = 1234

            def poll(self):
                return None

            def wait(self, timeout=None):
                return 0

        with patch.object(core, "_ACTIVE_PROCESS", FakeProcess()), \
                patch.object(core, "_ACTIVE_PRIVILEGED", False), \
                patch.object(core.os, "killpg") as kill, \
                patch.object(core, "run_privileged") as elevated:
            self.assertTrue(core.stop_foreground())
        kill.assert_called_once()
        elevated.assert_not_called()


class ScheduleTest(unittest.TestCase):
    def test_calendar_validation_and_dropin_override(self):
        self.assertEqual(
            core._calendar_for_schedule("weekly", "Sun", 18, 0),
            "Sun *-*-* 18:00")
        self.assertEqual(
            core._calendar_for_schedule("daily", "Tue", 7, 5),
            "*-*-* 07:05")
        with self.assertRaises(ValueError):
            core._calendar_for_schedule("weekly", "Funday", 18, 0)

        with tempfile.TemporaryDirectory() as tmp:
            unit = Path(tmp) / "test.timer"
            unit.write_text("[Timer]\nOnCalendar=Sun *-*-* 18:00\n")
            dropins = Path(tmp) / "test.timer.d"
            dropins.mkdir()
            (dropins / "50-local.conf").write_text(
                "[Timer]\nOnCalendar=\nOnCalendar=*-*-* 07:05\n")
            self.assertEqual(
                core.scan_schedule(unit)["frequency"], "daily")
            schedule = core.scan_schedule(unit)
            self.assertEqual(schedule["hour"], 7)
            self.assertEqual(schedule["minute"], 5)

    def test_failed_schedule_write_restores_last_valid_schedule(self):
        previous = {
            "frequency": "weekly", "weekday": "Sun", "hour": 18,
            "minute": 0,
        }
        failed = {"returncode": 1, "cancelled": False, "output": "failed"}
        restored = {"returncode": 0, "output": ""}
        with patch.object(core, "scan_schedule", return_value=previous), \
                patch.object(core, "_write_scan_calendar",
                             side_effect=[failed, restored]) as write:
            result = core.set_scan_schedule("daily", "Tue", 7, 5)

        self.assertEqual(result, failed)
        self.assertEqual(
            [call.args[0] for call in write.call_args_list],
            ["*-*-* 07:05", "Sun *-*-* 18:00"])

    def test_scheduled_scan_warnings_do_not_look_clean(self):
        timer = {"ActiveState": "active", "UnitFileState": "enabled",
                 "NextElapseUSecRealtime": "n/a", "LastTriggerUSec": "n/a"}
        service = {"Result": "success", "ExecMainStatus": "0",
                   "ExecMainStartTimestamp": "Sun 2026-12-20 18:00:00 +05",
                   "ExecMainExitTimestamp": "Sun 2026-12-20 18:01:00 +05"}
        journal = SimpleNamespace(
            returncode=0,
            stdout="WARNING: Can't open file /tmp/private\nInfected files: 0\n",
            stderr="")
        with patch.object(core, "_systemd_properties",
                          side_effect=[timer, service]), \
                patch.object(core, "run", return_value=journal):
            status = core.scan_timer_status()
        self.assertEqual(status["last_result"], "review")


class AntivirusAggregationTest(unittest.TestCase):
    def test_scan_finding_survives_open_and_clears_after_clean_scan(self):
        with tempfile.TemporaryDirectory() as tmp:
            state_path = Path(tmp) / "security-status.json"
            checks = {
                name: (lambda: {"severity": "ok", "text": "OK"})
                for name in core.HOME_CHECKS}
            def antivirus(include_finding=True):
                finding = (core.read_status_state().get("antivirus_finding")
                           if include_finding else None)
                return {
                    "severity": "high" if finding else "ok",
                    "state": "finding" if finding else "ready",
                    "text": finding["text"] if finding else "Ready",
                }
            with patch.object(core, "status_state_path",
                              return_value=state_path), \
                    patch.object(core, "tool_status", return_value={}), \
                    patch.object(core, "HOME_CHECKS", checks), \
                    patch.object(core, "home_antivirus_status",
                                 side_effect=antivirus), \
                    patch.object(core, "failed_units_count", return_value=0), \
                    patch.object(core.Path, "exists", return_value=False):
                finding = {"text": "Threat detected in the last scan"}
                detected = core.aggregate_status(
                    antivirus_finding=finding)
                reopened = core.aggregate_status()
                cleared = core.aggregate_status(antivirus_finding=None)

            self.assertEqual(detected["severity"], "high")
            self.assertEqual(reopened["severity"], "high")
            self.assertEqual(
                reopened["home_checks"]["antivirus"]["text"],
                "Threat detected in the last scan")
            self.assertEqual(cleared["severity"], "ok")
            self.assertIsNone(
                core.read_status_state(tmp).get("antivirus_finding"))


class AggregateStatusTest(unittest.TestCase):
    def test_failed_units_are_diagnostics_not_a_finding(self):
        checks = {
            name: (lambda: {"severity": "ok", "text": "OK"})
            for name in core.HOME_CHECKS}
        checks["integrity"] = lambda: {
            "severity": "ok", "text": "OK",
            "debsums": {"count": 0, "skipped": 0}}
        with patch.object(core, "tool_status", return_value={}), \
                patch.object(core, "HOME_CHECKS", checks), \
                patch.object(core, "home_antivirus_status",
                             return_value={"severity": "ok", "text": "Ready"}), \
                patch.object(core, "failed_units_count", return_value=7), \
                patch.object(core, "write_status_state"), \
                patch.object(core.Path, "exists", return_value=False):
            status = core.aggregate_status()

        self.assertEqual(status["failed_units"], 7)
        self.assertEqual(status["severity"], "ok")
        self.assertEqual(status["text"], "No actions needed")


class DebsumsClassifyTest(unittest.TestCase):
    def test_permission_lines_are_skips_not_findings(self):
        text = ("debsums: changed file /usr/bin/x (from x package)\n"
                "debsums: can't open chrony file /usr/share/chrony/"
                "chrony.keys (Permission denied)\n")
        lines, skipped = core._debsums_classify(text)
        self.assertEqual(len(lines), 1)
        self.assertEqual(skipped, 1)


class PortValidateTest(unittest.TestCase):
    def test_bad_port_rejected(self):
        with self.assertRaises(ValueError):
            core.validate_port("99999")
        with self.assertRaises(ValueError):
            core.validate_port("22;rm -rf /")
        self.assertEqual(core.validate_port("8080/tcp"), "8080/tcp")


if __name__ == "__main__":
    unittest.main()
