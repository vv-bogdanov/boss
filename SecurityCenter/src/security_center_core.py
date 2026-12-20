"""Testable Security Center operations over stock Ubuntu components.

This module deliberately has no GTK/Adwaita dependency.
"""
import configparser
import hashlib
import json
import os
import re
import shutil
import signal
import subprocess
import tarfile
import tempfile
import threading
import time
from pathlib import Path

QUARANTINE_DIR = Path("/var/lib/bogdanov-os/quarantine")
UFW_BINARY = "/usr/sbin/ufw"
_PROCESS_LOCK = threading.Lock()
_ACTIVE_PROCESS = None
_ACTIVE_PRIVILEGED = False


def run(argv, timeout=180, cwd=None):
    return subprocess.run(argv, capture_output=True, text=True,
                          timeout=timeout, cwd=cwd)


def run_privileged(argv, timeout=600, input_text=None):
    """Elevate one fixed-argument stock-binary call via pkexec."""
    return subprocess.run(["pkexec", *argv], capture_output=True, text=True,
                          timeout=timeout, input=input_text)


def run_foreground(argv, timeout=1800, privileged=False):
    """Run one cancellable foreground command; only one may run at once."""
    global _ACTIVE_PROCESS, _ACTIVE_PRIVILEGED
    with _PROCESS_LOCK:
        if _ACTIVE_PROCESS is not None:
            return {"error": "Another long-running check is already active"}
        command = ["pkexec", *argv] if privileged else argv
        process = subprocess.Popen(
            command, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
            text=True, start_new_session=True)
        _ACTIVE_PROCESS = process
        _ACTIVE_PRIVILEGED = privileged
    try:
        stdout, stderr = process.communicate(timeout=timeout)
        return {"returncode": process.returncode, "stdout": stdout,
                "stderr": stderr, "cancelled": False}
    except subprocess.TimeoutExpired:
        stop_foreground()
        stdout, stderr = process.communicate()
        return {"returncode": process.returncode, "stdout": stdout,
                "stderr": stderr, "cancelled": True,
                "error": "The operation exceeded its time limit"}
    finally:
        with _PROCESS_LOCK:
            if _ACTIVE_PROCESS is process:
                _ACTIVE_PROCESS = None
                _ACTIVE_PRIVILEGED = False


def stop_foreground():
    """Stop only the active foreground command and its process group."""
    with _PROCESS_LOCK:
        process = _ACTIVE_PROCESS
        privileged = _ACTIVE_PRIVILEGED
    if process is None or process.poll() is not None:
        return False

    def signal_process(sig):
        try:
            os.killpg(process.pid, sig)
            return True
        except ProcessLookupError:
            return True
        except PermissionError:
            if not privileged:
                return False
            sig_name = "TERM" if sig == signal.SIGTERM else "KILL"
            result = run_privileged(
                ["/usr/bin/kill", f"-{sig_name}", str(process.pid)],
                timeout=30)
            return result.returncode == 0

    try:
        if not signal_process(signal.SIGTERM):
            return False
        process.wait(timeout=5)
    except subprocess.TimeoutExpired:
        if not signal_process(signal.SIGKILL):
            return False
        try:
            process.wait(timeout=5)
        except subprocess.TimeoutExpired:
            return False
    return True


def _version(binary):
    try:
        out = run([binary, "--version"], timeout=10)
        lines = (out.stdout or out.stderr).strip().splitlines()
        return lines[0] if lines else ""
    except Exception:  # noqa: BLE001
        return ""


def ufw_enabled_setting():
    try:
        for line in Path("/etc/ufw/ufw.conf").read_text().splitlines():
            if line.startswith("ENABLED="):
                return line.split("=", 1)[1].strip().lower()
    except OSError:
        pass
    return "unknown"


def tool_status():
    tools = {}
    for name in ("clamdscan", "clamscan", "freshclam", "aide",
                 "ausearch", "debsums", "ufw"):
        path = shutil.which(name)
        tools[name] = {"found": bool(path),
                       "version": _version(name) if path else ""}
    services = {}
    for unit in ("clamav-freshclam", "clamav-daemon.socket",
                 "clamav-daemon", "auditd"):
        try:
            services[unit] = run(["systemctl", "is-active", unit],
                                 timeout=10).stdout.strip()
        except Exception:  # noqa: BLE001
            services[unit] = "unknown"
    firewall = firewall_runtime_status()
    return {"tools": tools,
            "firewall": {"ufw": firewall["state"],
                         "configured": firewall.get("configured"),
                         "detail": firewall.get("detail")},
            "services": services}


def _debsums_classify(text):
    # Unprivileged runs cannot open root-only files (kernel images,
    # chrony.keys): those "can't open" lines are skips, not findings.
    lines = [ln for ln in text.splitlines()
             if "changed file" in ln or "missing file" in ln]
    skipped = sum(1 for ln in text.splitlines() if "can't open" in ln)
    return lines, skipped


def debsums_findings():
    if not shutil.which("debsums"):
        return {"error": "debsums not installed"}
    try:
        out = run(["debsums", "-s"], timeout=300)
        # debsums reports changed files AND can't-open skips on stderr.
        lines, skipped = _debsums_classify(out.stdout + out.stderr)
        return {"lines": lines, "count": len(lines), "skipped": skipped}
    except Exception as exc:  # noqa: BLE001
        return {"error": str(exc)}


def failed_units_count():
    try:
        out = run(["systemctl", "--failed", "--no-legend", "--plain"],
                  timeout=30)
        return len([ln for ln in out.stdout.splitlines() if ln.strip()])
    except Exception:  # noqa: BLE001
        return -1


def unit_is_active(unit):
    try:
        result = run(["systemctl", "is-active", unit], timeout=10)
        return result.stdout.strip() or "unknown"
    except Exception:  # noqa: BLE001
        return "unknown"


def clamav_database_status(now=None, db_dir="/var/lib/clamav"):
    now = time.time() if now is None else now
    directory = Path(db_dir)
    databases = [*directory.glob("*.cvd"), *directory.glob("*.cld")]
    if not databases:
        return {"state": "missing", "updated": None}
    try:
        updated = max(path.stat().st_mtime for path in databases)
    except OSError:
        return {"state": "unknown", "updated": None}
    state = "stale" if now - updated > 48 * 60 * 60 else "current"
    return {"state": state, "updated": updated}


def firewall_runtime_status():
    configured = ufw_enabled_setting()
    binary = shutil.which("ufw")
    if not binary:
        return {"state": "not-installed", "configured": configured}
    try:
        result = run([binary, "status"], timeout=15)
    except Exception as exc:  # noqa: BLE001
        return {"state": "unknown", "configured": configured,
                "detail": str(exc)}
    match = re.search(r"^Status:\s+(active|inactive)\s*$",
                      result.stdout, re.MULTILINE | re.IGNORECASE)
    if result.returncode == 0 and match:
        return {"state": match.group(1).lower(),
                "configured": configured}
    return {"state": "unknown", "configured": configured,
            "detail": (result.stderr or result.stdout).strip()[:300]}


def parse_ufw_rules(text):
    rules = []
    for line in text.splitlines():
        match = re.match(
            r"^\[\s*(\d+)\]\s+(\S+)\s+(ALLOW|DENY|REJECT)\s+(IN|OUT)\b(.*)$",
            line.strip(), re.IGNORECASE)
        if not match:
            continue
        rules.append({
            "number": int(match.group(1)),
            "port": match.group(2),
            "action": match.group(3).upper(),
            "direction": match.group(4).upper(),
            "source": match.group(5).strip(),
        })
    return rules


def ufw_rules():
    binary = shutil.which("ufw")
    if not binary:
        return {"error": "Firewall is not installed", "rules": []}
    result = run([binary, "status", "numbered"], timeout=15)
    if result.returncode:
        return {"error": (result.stderr or result.stdout).strip(),
                "rules": []}
    return {"rules": parse_ufw_rules(result.stdout)}


def fw_remove_number(number, expected_port, expected_source,
                     expected_action="ALLOW", expected_direction="IN"):
    if not isinstance(number, int) or number < 1:
        raise ValueError("Invalid firewall rule selection")
    current = ufw_rules()
    selected = next((item for item in current.get("rules", [])
                     if item["number"] == number), None)
    if selected is None or selected["port"] != expected_port or \
            selected["source"] != expected_source or \
            selected["action"] != expected_action or \
            selected["direction"] != expected_direction:
        return {"returncode": 1,
                "output": "Firewall rules changed; refresh and select again"}
    result = run_privileged([
        UFW_BINARY, "--force", "delete", str(number),
    ], timeout=60)
    return {"returncode": result.returncode,
            "cancelled": result.returncode == 126,
            "output": (result.stdout + result.stderr).strip()}


def set_firewall_enabled(enabled):
    if not isinstance(enabled, bool):
        raise ValueError("Firewall state must be enabled or disabled")
    if enabled and not Path(UFW_BINARY).is_file():
        installed = run_privileged(
            ["/usr/bin/apt-get", "install", "-y", "ufw"],
            timeout=900)
        if installed.returncode:
            output = (installed.stdout + installed.stderr).strip()
            return {"returncode": installed.returncode,
                    "cancelled": installed.returncode == 126,
                    "output": output or "Could not install UFW"}
        if not Path(UFW_BINARY).is_file():
            return {"returncode": 1, "cancelled": False,
                    "output": "UFW package installed but its command is missing"}
    result = run_privileged([
        UFW_BINARY, "--force", "enable" if enabled else "disable",
    ], timeout=90)
    return {"returncode": result.returncode,
            "cancelled": result.returncode == 126,
            "output": (result.stdout + result.stderr).strip()}


def set_unit_enabled(unit, enabled):
    result = run_privileged([
        "/usr/bin/systemctl", "enable" if enabled else "disable",
        "--now", unit,
    ], timeout=120)
    return {"returncode": result.returncode,
            "cancelled": result.returncode == 126,
            "output": (result.stdout + result.stderr).strip()}


def _systemd_properties(unit, properties):
    argv = ["systemctl", "show", unit]
    for prop in properties:
        argv += ["-p", prop]
    result = run(argv, timeout=15)
    if result.returncode:
        return {}
    return dict(line.split("=", 1) for line in result.stdout.splitlines()
                if "=" in line)


WEEKDAYS = ("Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun")
DEFAULT_SCHEDULE = {"frequency": "weekly", "weekday": "Sun",
                     "hour": 18, "minute": 0}
_SCHEDULE_DROPIN = "50-boss-schedule.conf"
TIMER_UNIT = "bogdanov-os-clamweekly.timer"
_SCAN_SERVICE = "bogdanov-os-clamweekly.service"


def scan_schedule(unit_file=None):
    """Read the effective simple schedule from shipped files and drop-ins."""
    calendar = None
    unit = Path(unit_file) if unit_file else \
        Path("/etc/systemd/system") / TIMER_UNIT
    paths = [unit]
    dropin = unit.with_suffix(unit.suffix + ".d")
    if dropin.is_dir():
        paths.extend(sorted(dropin.glob("*.conf")))
    for path in paths:
        try:
            lines = path.read_text().splitlines()
        except OSError:
            continue
        for line in lines:
            line = line.strip()
            if line == "OnCalendar=":
                calendar = None
            elif line.startswith("OnCalendar="):
                calendar = line.split("=", 1)[1].strip()
    if not calendar:
        return {**DEFAULT_SCHEDULE}
    match = re.fullmatch(
        r"(?:(Mon|Tue|Wed|Thu|Fri|Sat|Sun)\s+)?\*-\*-\*\s+"
        r"(\d{2}):(\d{2})(?::\d{2})?", calendar)
    if not match:
        return {**DEFAULT_SCHEDULE, "error": "Unsupported timer schedule"}
    weekday, hour, minute = match.groups()
    return {"frequency": "weekly" if weekday else "daily",
            "weekday": weekday or "Sun",
            "hour": int(hour), "minute": int(minute)}


def _calendar_for_schedule(frequency, weekday, hour, minute):
    if frequency not in ("daily", "weekly") or weekday not in WEEKDAYS:
        raise ValueError("Choose a daily or weekly schedule")
    if not (0 <= hour <= 23 and 0 <= minute <= 59):
        raise ValueError("Choose a valid local time")
    clock = f"{hour:02d}:{minute:02d}"
    return f"{weekday} *-*-* {clock}" if frequency == "weekly" else \
        f"*-*-* {clock}"


def _write_scan_calendar(calendar):
    content = ("[Timer]\nOnCalendar=\n"
               f"OnCalendar={calendar}\n"
               "RandomizedDelaySec=1h\nPersistent=true\n")
    result = run_privileged([
        "/usr/bin/systemctl", "edit", "--stdin",
        f"--drop-in={_SCHEDULE_DROPIN}", TIMER_UNIT,
    ], timeout=120, input_text=content)
    return {"returncode": result.returncode,
            "cancelled": result.returncode == 126,
            "output": (result.stdout + result.stderr).strip()}


def _schedule_calendar(schedule):
    return _calendar_for_schedule(
        schedule.get("frequency", "weekly"),
        schedule.get("weekday", "Sun"),
        schedule.get("hour", 18),
        schedule.get("minute", 0))


def _restore_scan_schedule(schedule):
    return _write_scan_calendar(_schedule_calendar(schedule))


def set_scan_schedule(frequency, weekday, hour, minute):
    calendar = _calendar_for_schedule(frequency, weekday, hour, minute)
    before = scan_schedule()
    result = _write_scan_calendar(calendar)
    if result["returncode"]:
        if not result.get("cancelled"):
            _restore_scan_schedule(before)
        return result
    after = scan_schedule()
    expected = {"frequency": frequency, "weekday": weekday,
                "hour": hour, "minute": minute}
    if any(after.get(key) != value for key, value in expected.items()):
        _restore_scan_schedule(before)
        return {"returncode": 1,
                "output": "The timer did not accept the requested schedule"}
    return {"returncode": 0, "output": ""}


def reset_scan_schedule():
    before = scan_schedule()
    result = _write_scan_calendar(_schedule_calendar(DEFAULT_SCHEDULE))
    if result["returncode"] and not result.get("cancelled"):
        _restore_scan_schedule(before)
    return result


def scan_timer_status():
    properties = _systemd_properties(TIMER_UNIT, (
        "ActiveState", "UnitFileState", "NextElapseUSecRealtime",
        "LastTriggerUSec"))
    service = _systemd_properties(_SCAN_SERVICE, (
        "Result", "ExecMainStatus", "ExecMainStartTimestamp",
        "ExecMainExitTimestamp"))
    journal_args = ["journalctl", "-u", _SCAN_SERVICE, "-n", "1000"]
    started = service.get("ExecMainStartTimestamp", "")
    if started and started not in ("n/a", "0"):
        journal_args += ["--since", started]
    journal_args += ["--no-pager", "-o", "cat"]
    journal = run(journal_args, timeout=30)
    lines = journal.stdout.splitlines()
    infected_counts = re.findall(r"Infected files:\s*(\d+)", "\n".join(lines))
    infected_count = int(infected_counts[-1]) if infected_counts else None
    has_scan_warnings = bool(re.search(
        r"(?im)^\s*(?:WARNING|ERROR):|can't (?:open|read|scan|access)|"
        r"permission denied|access denied|failed to scan",
        "\n".join(lines)))
    result_name = "unknown"
    last = properties.get("LastTriggerUSec", "")
    if not last or last in ("n/a", "0"):
        last = service.get("ExecMainExitTimestamp", "")
    if infected_count and infected_count > 0:
        result_name = "infected"
    elif service.get("Result") == "success" and \
            service.get("ExecMainStatus") == "0" and infected_count == 0:
        result_name = "review" if has_scan_warnings or journal.returncode \
            else "clean"
    elif service.get("Result") not in ("", "success"):
        result_name = "review"
    return {"active": properties.get("ActiveState", "unknown") == "active",
            "enabled": properties.get("UnitFileState", "unknown") == "enabled",
            "state": ("on" if properties.get("ActiveState") == "active"
                      else "off" if properties.get("ActiveState") == "inactive"
                      else "unknown"),
            "next": properties.get("NextElapseUSecRealtime", ""),
            "last": last, "last_result": result_name,
            "service": service,
            "journal_error": journal.stderr.strip()}


def _record_signature_update(state, message, output="", updated=None):
    record = {"time": time.time(), "state": state, "message": message,
              "updated": updated}
    current = read_status_state()
    write_status_state(current.get("severity", "warning"),
                       current.get("text", "Status not checked"),
                       signature_update=record)
    return {"state": state, "message": message, "updated": updated,
            "report": output[-100_000:]}


def signature_update():
    before = clamav_database_status().get("updated")
    started = time.time()
    output = ""
    updater_state = unit_is_active("clamav-freshclam.service")
    if updater_state == "active":
        result = run_privileged(
            ["/usr/bin/systemctl", "restart", "clamav-freshclam.service"],
            timeout=900)
        output = result.stdout + result.stderr
        returncode = result.returncode
        if not returncode:
            deadline = time.monotonic() + 120
            while time.monotonic() < deadline:
                journal = run([
                    "journalctl", "-u", "clamav-freshclam.service",
                    "--since", f"@{int(started)}", "--no-pager", "-o",
                    "cat",
                ], timeout=30)
                output = result.stdout + result.stderr + \
                    journal.stdout + journal.stderr
                if re.search(
                        r"up[- ]to[- ]date|already current|database updated|"
                        r"\.cvd updated|\.cld updated|ERROR:|"
                        r"can't download|failed to download",
                        output, re.IGNORECASE):
                    break
                time.sleep(2)
    elif updater_state == "inactive":
        running = run(["/usr/bin/pgrep", "-x", "freshclam"], timeout=10)
        if running.returncode == 0:
            return _record_signature_update(
                "unknown",
                "Another signature updater is running; no second check started",
                updated=clamav_database_status().get("updated"))
        if running.returncode != 1:
            return _record_signature_update(
                "unknown",
                "Could not verify whether another updater is running",
                (running.stdout + running.stderr),
                clamav_database_status().get("updated"))
        result = run_privileged(
            ["/usr/bin/freshclam", "--stdout"], timeout=900)
        output = result.stdout + result.stderr
        returncode = result.returncode
    else:
        return _record_signature_update(
            "unknown",
            "Automatic updater status is unavailable; no updater was started",
            updated=clamav_database_status().get("updated"))
    after = clamav_database_status().get("updated")
    if returncode == 126:
        state = "cancelled"
        message = "Authentication was cancelled"
    elif returncode:
        state = "failed"
        message = output.strip()[-1000:] or "FreshClam could not check"
    elif re.search(r"ERROR:|can't download|failed to download", output,
                   re.IGNORECASE):
        state = "failed"
        message = output.strip()[-1000:] or "FreshClam could not check"
    elif after and (before is None or after > before):
        state, message = "updated", "Virus definitions updated"
    elif re.search(r"database updated|\.cvd updated|\.cld updated",
                   output, re.IGNORECASE):
        state, message = "updated", "Virus definitions updated"
    elif re.search(r"up[- ]to[- ]date|already current", output,
                   re.IGNORECASE):
        state, message = "current", "Virus definitions are already current"
    else:
        state, message = "unknown", "Could not verify the update result"
    return _record_signature_update(state, message, output, after)


def home_antivirus_status(include_finding=True):
    scanner = shutil.which("clamdscan") or shutil.which("clamscan")
    signatures = clamav_database_status()
    previous_finding = read_status_state().get("antivirus_finding") \
        if include_finding else None
    if previous_finding:
        return {"severity": "high", "state": "finding",
                "text": previous_finding.get(
                    "text", "Threat detected in the last scan"),
                "updated": signatures.get("updated")}
    if not scanner:
        return {"severity": "warning", "state": "unavailable",
                "text": "Scanner unavailable",
                "updated": signatures.get("updated")}
    updater_state = unit_is_active("clamav-freshclam.service")
    if updater_state != "active":
        if updater_state == "inactive":
            state, text = "updates-paused", \
                "Automatic signature updates are off"
        else:
            state, text = "updates-unknown", \
                "Automatic signature update status unavailable"
        return {"severity": "warning", "state": state, "text": text,
                "updated": signatures.get("updated")}
    if signatures["state"] != "current":
        label = ("Signatures missing" if signatures["state"] == "missing"
                 else "Signature status unavailable"
                 if signatures["state"] == "unknown"
                 else "Signatures need an update")
        return {"severity": "warning", "state": signatures["state"],
                "text": label, "updated": signatures.get("updated")}
    return {"severity": "ok", "state": "ready",
            "text": "Signatures current · scan available",
            "updated": signatures["updated"]}


def home_integrity_status():
    debs = debsums_findings()
    if debs.get("count", 0):
        return {"severity": "high", "state": "review",
                "text": f"{debs['count']} system-file changes to review",
                "debsums": debs}
    baseline = next((path for path in (
        Path("/var/lib/aide/aide.db"),
        Path("/var/lib/aide/aide.db.gz"),
    ) if path.is_file()), None)
    if baseline is None:
        return {"severity": "warning", "state": "not-ready",
                "text": "Initial integrity check not ready",
                "debsums": debs}
    if unit_is_active("bogdanov-os-aidecheck.service") == "active":
        return {"severity": "warning", "state": "running",
                "text": "Integrity check in progress", "debsums": debs}
    if "error" in debs:
        return {"severity": "warning", "state": "unknown",
                "text": "Package integrity status unavailable",
                "debsums": debs}
    try:
        result = run([
            "systemctl", "show", "bogdanov-os-aidecheck.service",
            "-p", "Result", "-p", "ExecMainStatus",
            "-p", "ExecMainExitTimestamp",
        ], timeout=10)
        values = dict(line.split("=", 1) for line in
                      result.stdout.splitlines() if "=" in line)
    except Exception as exc:  # noqa: BLE001
        return {"severity": "warning", "state": "unknown",
                "text": "Last integrity check unavailable",
                "detail": str(exc), "debsums": debs}
    if not values.get("ExecMainExitTimestamp"):
        return {"severity": "warning", "state": "not-checked",
                "text": "No integrity check recorded", "debsums": debs}
    try:
        exit_status = int(values.get("ExecMainStatus", "-1"))
    except ValueError:
        exit_status = -1
    if values.get("Result") == "success" and exit_status == 0:
        return {"severity": "ok", "state": "clean",
                "text": "No changes found", "debsums": debs}
    return {"severity": "warning", "state": "review",
            "text": "Integrity result needs review", "debsums": debs}


def home_startup_status():
    active = unit_is_active("auditd.service")
    return {"severity": "ok" if active == "active" else "warning",
            "state": "monitoring" if active == "active" else "unavailable",
            "text": "Monitoring startup changes" if active == "active"
            else "Startup monitoring unavailable"}


def home_network_status():
    firewall = firewall_runtime_status()
    state = firewall["state"]
    if state == "active":
        return {"severity": "ok", "state": "on", "text": "Firewall on",
                "configured": firewall.get("configured")}
    if state == "inactive":
        return {"severity": "warning", "state": "off",
                "text": "Firewall off",
                "configured": firewall.get("configured")}
    if state == "not-installed":
        return {"severity": "warning", "state": state,
                "text": "Firewall not installed"}
    configured = firewall.get("configured")
    detail = ("Configuration says on; active state not verified"
              if configured == "yes" else
              "Configuration says off; active state not verified"
              if configured == "no" else
              "Effective firewall status unavailable")
    return {"severity": "warning", "state": "unknown", "text": detail,
            "configured": configured}


def home_updates_status():
    if unit_is_active("apt-daily-upgrade.timer") == "active":
        notifier = Path("/var/lib/update-notifier/updates-available")
        if notifier.is_file():
            try:
                details = notifier.read_text(errors="replace").strip()
            except OSError:
                details = ""
            if details:
                security = re.search(
                    r"(\d+)\s+of these are standard security updates",
                    details, re.IGNORECASE)
                if security and int(security.group(1)):
                    return {"severity": "warning", "state": "available",
                            "text": f"{security.group(1)} security updates "
                                    "available"}
                if security:
                    return {"severity": "ok", "state": "none",
                            "text": "No security updates currently reported"}
                count = re.search(r"(\d+)\s+updates?", details)
                if count and int(count.group(1)):
                    return {"severity": "warning", "state": "unknown",
                            "text": "Updates are available; security status "
                                    "was not reported"}
        return {"severity": "ok", "state": "scheduled",
                "text": "Automatic security updates scheduled"}
    return {"severity": "warning", "state": "unknown",
            "text": "Automatic update status unavailable"}


def home_restart_status():
    required = Path("/var/run/reboot-required").exists()
    return {"severity": "warning" if required else "ok",
            "state": "required" if required else "not-required",
            "text": "Restart required" if required
            else "No restart required"}


def home_history_status():
    active = unit_is_active("auditd.service")
    return {"severity": "ok" if active == "active" else "warning",
            "state": "available" if active == "active" else "unavailable",
            "text": "View monitored activity" if active == "active"
            else "History unavailable"}


HOME_CHECKS = {
    "antivirus": home_antivirus_status,
    "integrity": home_integrity_status,
    "startup": home_startup_status,
    "network": home_network_status,
    "updates": home_updates_status,
    "restart": home_restart_status,
    "history": home_history_status,
}


def summarize_home_checks(checks):
    if any(name not in checks for name in HOME_CHECKS):
        return "unknown", "Checking protection status…"
    if any(result.get("severity") == "high"
           for result in checks.values()):
        return "high", "Threats or system changes need review"
    if any(result.get("severity") != "ok"
           for result in checks.values()):
        return "warning", "Some checks need review"
    return "ok", "No actions needed"


_STATUS_UNSET = object()


def aggregate_status(antivirus_finding=_STATUS_UNSET):
    """Overview aggregation (also feeds the tray shield state file)."""
    tools = tool_status()
    reboot = Path("/var/run/reboot-required").exists()
    failed = failed_units_count()
    previous = read_status_state()
    keep_previous_finding = antivirus_finding is _STATUS_UNSET
    if antivirus_finding is _STATUS_UNSET:
        antivirus_finding = previous.get("antivirus_finding")
    if not isinstance(antivirus_finding, dict) or not \
            antivirus_finding.get("text"):
        antivirus_finding = None
    checks = {name: check() for name, check in HOME_CHECKS.items()
              if name != "antivirus"}
    checks["antivirus"] = home_antivirus_status(
        include_finding=keep_previous_finding)
    if antivirus_finding:
        checks["antivirus"] = {
            "severity": "high", "state": "finding",
            "text": antivirus_finding["text"]}
    debs = checks["integrity"].get("debsums", {})
    severity, text = summarize_home_checks(checks)
    write_status_state(severity, text, antivirus_finding=antivirus_finding)
    return {"tools": tools, "debsums": debs, "reboot_required": reboot,
            "failed_units": failed, "severity": severity, "text": text,
            "antivirus_finding": antivirus_finding,
            "home_checks": checks}


def status_state_path(base=None):
    root = Path(base) if base else Path.home() / ".local/state/bogdanov-os"
    return root / "security-status.json"


def read_status_state(base=None):
    try:
        data = json.loads(status_state_path(base).read_text())
    except (OSError, ValueError):
        return {}
    return data if isinstance(data, dict) else {}


def write_status_state(severity, text, base=None,
                       antivirus_finding=_STATUS_UNSET, scan_result=None,
                       signature_update=_STATUS_UNSET,
                       antivirus_findings=_STATUS_UNSET):
    path = status_state_path(base)
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        data = read_status_state(base)
        data.update({"severity": severity, "text": text, "time": time.time()})
        if antivirus_finding is not _STATUS_UNSET:
            data.pop("antivirus_finding", None)
        if antivirus_finding is not _STATUS_UNSET and antivirus_finding:
            data["antivirus_finding"] = antivirus_finding
        if antivirus_findings is not _STATUS_UNSET:
            if antivirus_findings:
                data["antivirus_findings"] = antivirus_findings
            else:
                data.pop("antivirus_findings", None)
        if scan_result:
            data.setdefault("scans", {})[scan_result["kind"]] = scan_result
        if signature_update is not _STATUS_UNSET:
            data["signature_update"] = signature_update
        path.write_text(json.dumps(data))
    except OSError:
        pass


def _is_within(path, target):
    try:
        candidate = Path(path).resolve()
        root = Path(target).resolve()
        return candidate == root or root in candidate.parents
    except (OSError, RuntimeError):
        return path == target


def record_scan_result(kind, outcome, infected_paths=(), detail="",
                       targets=()):
    current = read_status_state()
    findings = list(current.get("antivirus_findings", []))
    legacy_finding = current.get("antivirus_finding")
    if infected_paths:
        for path in infected_paths:
            if path not in findings:
                findings.append(path)
    elif outcome == "clean":
        quarantined = {
            item.get("original") for item in load_qstate().values()
            if item.get("original")
        }
        findings = [
            path for path in findings
            if path in quarantined or
            not any(_is_within(path, target) for target in targets)]
    resolved_legacy = bool(legacy_finding and not findings and
                           (kind == "full" or
                            current.get("antivirus_findings") and
                            not findings))
    finding = None
    if findings:
        finding = {"text": (
            "Threat detected in the last scan" if len(findings) == 1 else
            f"{len(findings)} threats detected in the last scan")}
    elif legacy_finding and not resolved_legacy:
        finding = _STATUS_UNSET
    result = {"kind": kind, "time": time.time(), "outcome": outcome,
              "infected": len(infected_paths), "targets": list(targets)}
    if detail:
        result["detail"] = detail[:300]
    if isinstance(finding, dict):
        severity, text = "high", finding["text"]
    elif resolved_legacy:
        severity, text = "warning", \
            "Threat scan completed; refresh system status"
    else:
        severity = current.get("severity", "warning")
        text = current.get("text", "Status not checked")
    write_status_state(
        severity, text, antivirus_finding=finding,
        antivirus_findings=findings, scan_result=result)
    return {**result, "findings": findings,
            "finding_resolved": resolved_legacy}


def scan_summary(kind, item, updater_state=None, definitions_state=None):
    """Build truthful row text for a previously recorded scan result."""
    scopes = {
        "quick": "Common locations",
        "full": "Accessible mounted filesystems",
        "custom": "Selected item",
    }
    labels = {
        "clean": "No threats found",
        "infected": "Threats found",
        "error": "Could not complete",
        "stopped": "Stopped",
        "cancelled": "Authentication cancelled",
    }
    scope = scopes.get(kind, "Selected item")
    targets = item.get("targets", [])
    if kind == "custom" and targets:
        scope = Path(targets[0]).name or scope

    outcome = item.get("outcome", "")
    result = labels.get(outcome, "Unknown")
    if outcome == "clean" and item.get("detail"):
        result += f" · {item['detail']}"
    elif outcome == "clean" and updater_state != "active":
        result += (
            " · automatic updates are off"
            if updater_state == "inactive" else
            " · automatic update status unavailable")
    elif outcome == "clean" and definitions_state != "current":
        result += " · definitions are not current"
    return {"scope": scope, "result": result, "time": item.get("time")}


# --- audit events -----------------------------------------------------------

_AUDIT_MSG = re.compile(r"msg=audit\((\d+)\.\d+:(\d+)\)")


def parse_audit_text(text, limit=100):
    events, order = {}, []
    for line in text.splitlines():
        m = _AUDIT_MSG.search(line)
        if not m:
            continue
        key = (m.group(1), m.group(2))
        if key not in events:
            events[key] = {"time": int(key[0]), "seq": key[1]}
            order.append(key)
        for field in ("auid", "pid", "ppid", "exe", "comm", "key"):
            fm = re.search(rf'\b{field}="([^"]*)"', line) or \
                re.search(rf"\b{field}=(\S+)", line)
            if fm:
                events[key][field] = fm.group(1)
        pm = re.search(r'\bname="([^"]*)"', line)
        if pm:
            # PATH records: item=0 is usually the parent directory,
            # the file itself is a later item — prefer the non-parent.
            if "PARENT" in line:
                events[key].setdefault("path", pm.group(1))
            else:
                events[key]["path"] = pm.group(1)
    return [events[k] for k in order[-limit:]
            if "exe" in events[k] or "path" in events[k]]


def audit_events(limit=200):
    # Read the log tail directly: ausearch returned no matches for
    # explicit windows on a system where the records verifiably exist
    # (STEP step 3 guest test), while the tail+parser path works.
    out = run_privileged(["/usr/bin/tail", "-n", "5000",
                          "/var/log/audit/audit.log"])
    if out.returncode == 126:
        return {"error": "Authentication was cancelled"}
    events = [
        event for event in parse_audit_text(out.stdout, limit=limit)
        if event.get("key") == "bogdanov-os"]
    if out.returncode != 0 and not events:
        return {"error": (out.stderr or out.stdout).strip()[:300]}
    return {"events": events}


def group_audit_events(events):
    """Collapse duplicate audit records for one actor/action/object."""
    grouped, indexes = [], {}
    for event in events:
        key = tuple(event.get(field, "") for field in
                    ("seq", "time", "auid", "pid", "ppid", "exe", "path"))
        index = indexes.get(key)
        if index is None:
            indexes[key] = len(grouped)
            grouped.append({**event, "records": 1})
        else:
            grouped[index]["records"] += 1
    return grouped


# --- integrity: AIDE + provenance ------------------------------------------

def aide_check():
    started = time.time()
    out = run_foreground(
        ["/usr/bin/systemctl", "start", "bogdanov-os-aidecheck.service"],
        timeout=900, privileged=True)
    if "error" in out:
        return {"outcome": "error", "error": out["error"],
                "report_tail": []}
    if out.get("cancelled"):
        return {"outcome": "stopped", "error": out.get("error", ""),
                "report_tail": []}
    if out.get("returncode") == 126:
        return {"outcome": "cancelled",
                "error": "Authentication was cancelled",
                "report_tail": []}
    result = _systemd_properties("bogdanov-os-aidecheck.service", (
        "Result", "ExecMainStatus", "ExecMainExitTimestamp"))
    journal = run([
        "journalctl", "-u", "bogdanov-os-aidecheck.service",
        "--since", f"@{int(started)}", "-n", "500", "--no-pager", "-o",
        "cat",
    ], timeout=30)
    report = journal.stdout.splitlines()
    combined = "\n".join(report)
    paths = []
    for line in report:
        tail = line.rsplit(":", 1)[-1].strip()
        if tail.startswith("/") and " " not in tail:
            paths.append(tail)
    try:
        exit_status = int(result.get("ExecMainStatus", "-1"))
    except ValueError:
        exit_status = -1
    if result.get("Result") == "success" and exit_status == 0:
        outcome = "clean"
    elif re.search(r"AIDE found differences", combined, re.IGNORECASE):
        outcome = "review"
    else:
        outcome = "error"
    return {"outcome": outcome, "returncode": out["returncode"],
            "changed_guess": paths[:200], "report_tail": report[-200:],
            "timestamp": result.get("ExecMainExitTimestamp", ""),
            "result": result.get("Result", ""),
            "exit_status": exit_status,
            "journal_error": journal.stderr.strip()}


def integrity_page_status():
    status = home_integrity_status()
    properties = _systemd_properties(
        "bogdanov-os-aidecheck.service",
        ("Result", "ExecMainStatus", "ExecMainExitTimestamp"))
    journal = run([
        "journalctl", "-u", "bogdanov-os-aidecheck.service",
        "-n", "500", "--no-pager", "-o", "cat",
    ], timeout=30)
    lines = journal.stdout.splitlines()
    text = "\n".join(lines)
    if status.get("state") == "running":
        outcome = "running"
    elif status.get("state") == "review":
        outcome = "review"
    elif status.get("state") == "not-ready":
        outcome = "not-ready"
    elif not properties.get("ExecMainExitTimestamp"):
        outcome = "not-checked"
    elif re.search(r"AIDE found differences", text, re.IGNORECASE):
        outcome = "review"
    elif properties.get("Result") == "success" and \
            properties.get("ExecMainStatus") == "0":
        outcome = "clean"
    else:
        outcome = "error"
    return {"outcome": outcome,
            "timestamp": properties.get("ExecMainExitTimestamp", ""),
            "debsums": status.get("debsums", {}),
            "report": "\n".join(lines[-200:])}


def _sha256_file(path):
    h = hashlib.sha256()
    with open(path, "rb") as fh:
        for chunk in iter(lambda: fh.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def _sha256_path(path):
    target = Path(path)
    if target.is_symlink():
        return hashlib.sha256(str(target.readlink()).encode()).hexdigest()
    return _sha256_file(target)


def verdict_for(installed_hash, package_hash, is_conffile):
    if installed_hash is None:
        return "missing"
    if package_hash is None:
        return "not-in-package"
    if installed_hash == package_hash:
        return "verified-official"
    return "modified-config" if is_conffile else "modified-unexplained"


def apt_verify(path):
    """Re-download the official .deb via APT and compare payloads."""
    target = Path(path)
    result = {"path": str(target)}
    owner = run(["dpkg-query", "-S", str(target)], timeout=30)
    if owner.returncode != 0:
        return {**result, "verdict": "not-from-package"}
    package = owner.stdout.split(":", 1)[0].strip()
    version = run(["dpkg-query", "-W", "-f", "${Version}", package],
                  timeout=30).stdout.strip()
    conffiles = run(["dpkg-query", "-W", "-f", "${Conffiles}", package],
                    timeout=30).stdout
    is_conffile = str(target) in conffiles
    result.update(package=package, version=version, conffile=is_conffile)
    if not target.is_file() and not target.is_symlink():
        return {**result, "verdict": "missing" if not target.exists()
                else "not-regular-file"}
    with tempfile.TemporaryDirectory(prefix="boss-sc-verify-") as tmp:
        dl = run(["apt-get", "download", f"{package}={version}"],
                 timeout=300, cwd=tmp)
        debs = list(Path(tmp).glob("*.deb"))
        if dl.returncode != 0 or not debs:
            return {**result, "verdict": "unverifiable",
                    "detail": (dl.stderr or dl.stdout).strip()[:300]}
        member = "./" + str(target).lstrip("/")
        package_hash = None
        with subprocess.Popen(["dpkg-deb", "--fsys-tarfile", str(debs[0])],
                              stdout=subprocess.PIPE) as proc:
            with tarfile.open(fileobj=proc.stdout, mode="r|") as tar:
                for info in tar:
                    if info.name == member:
                        if info.issym():
                            payload = info.linkname.encode()
                        else:
                            payload = tar.extractfile(info).read()
                        package_hash = hashlib.sha256(payload).hexdigest()
                        break
            proc.wait()
    installed_hash = _sha256_path(target)
    result["verdict"] = verdict_for(installed_hash, package_hash,
                                    is_conffile)
    result["installed_sha256"] = installed_hash
    result["package_sha256"] = package_hash
    return result


# --- quarantine (pkexec mv + user state file) -------------------------------

def q_state_path(base=None):
    root = Path(base) if base else Path.home() / ".local/state/bogdanov-os"
    return root / "quarantine.json"


def load_qstate(base=None):
    try:
        return json.loads(q_state_path(base).read_text())
    except (OSError, ValueError):
        return {}


def _save_qstate(state, base=None):
    path = q_state_path(base)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(state, indent=2))


def _move_runner(argv):
    return run_privileged(argv, timeout=120).returncode


def quarantine_file(path, runner=None, qdir=None, base=None):
    runner = runner or _move_runner
    qdir = Path(qdir or QUARANTINE_DIR)
    target = Path(path)
    if not target.exists():
        raise ValueError(f"no such path: {target}")
    stamp = time.strftime("%Y%m%dT%H%M%S")
    safe = re.sub(r"[^A-Za-z0-9._-]", "_", target.name)[:80]
    qid = f"{stamp}-{safe}"
    dest = qdir / qid
    sha = _sha256_file(target) if target.is_file() else None
    if runner(["/usr/bin/mv", "--", str(target), str(dest)]) != 0:
        raise OSError(f"quarantine move failed for {target}")
    state = load_qstate(base)
    state[qid] = {"original": str(target.resolve()), "sha256": sha,
                  "time": time.time(), "quarantined_to": str(dest)}
    _save_qstate(state, base)
    return {"id": qid, **state[qid]}


def quarantine_restore(qid, runner=None, base=None):
    runner = runner or _move_runner
    state = load_qstate(base)
    if qid not in state:
        raise ValueError(f"unknown quarantine id: {qid}")
    dest = Path(state[qid]["original"])
    if dest.exists():
        raise ValueError(f"destination exists: {dest}")
    if runner(["/usr/bin/mv", "--", state[qid]["quarantined_to"],
               str(dest)]) != 0:
        raise OSError("restore move failed")
    del state[qid]
    _save_qstate(state, base)
    return {"restored": str(dest)}


# --- autostart inventory + toggle -------------------------------------------

def _sha256_short(path):
    try:
        return hashlib.sha256(path.read_bytes()).hexdigest()[:12]
    except OSError:
        return None


def desktop_entry_info(path):
    parser = configparser.ConfigParser(interpolation=None, strict=False)
    try:
        parser.read(path, encoding="utf-8")
        entry = parser["Desktop Entry"]
    except (OSError, configparser.Error, KeyError):
        entry = {}
    fallback = Path(path).name.removesuffix(".disabled").removesuffix(
        ".desktop")
    return {
        "display_name": entry.get("name", fallback).strip() or fallback,
        "description": entry.get("comment", "").strip(),
        "hidden": entry.get("hidden", "false").strip().lower() == "true",
    }


def inventory_startup(home=None):
    home = Path(home or Path.home())
    entries = []

    def add(kind, scope, path):
        entry = {"kind": kind, "scope": scope, "name": path.name,
                 "path": str(path), "sha256": _sha256_short(path)}
        if kind == "XDG Autostart":
            entry.update(desktop_entry_info(path))
            entry["enabled"] = not (
                path.name.endswith(".desktop.disabled") or
                entry.get("hidden", False))
        entries.append(entry)

    def glob(kind, scope, directory, pattern):
        for path in sorted(Path(directory).glob(pattern)):
            if path.is_file():
                add(kind, scope, path)

    glob("XDG Autostart", "system", "/etc/xdg/autostart", "*.desktop*")
    glob("XDG Autostart", "user", home / ".config/autostart", "*.desktop*")
    glob("systemd unit", "system", "/etc/systemd/system", "*.service")
    glob("systemd unit", "system", "/etc/systemd/system", "*.timer")
    glob("systemd unit", "user", home / ".config/systemd/user", "*.service")
    glob("systemd unit", "user", home / ".config/systemd/user", "*.timer")
    glob("cron", "system", "/etc/cron.d", "*")
    glob("udev rule", "system", "/etc/udev/rules.d", "*.rules")
    for rc in (".bashrc", ".profile", ".zshrc"):
        if (home / rc).exists():
            add("shell startup", "user", home / rc)
    if (home / ".ssh/authorized_keys").exists():
        add("SSH authorized_keys", "user", home / ".ssh/authorized_keys")
    return entries


def autostart_toggle(path, home=None, runner=None):
    home = Path(home or Path.home())
    roots = [(Path("/etc/xdg/autostart").resolve()),
             (home / ".config/autostart").resolve()]
    target = Path(path)
    resolved = target.resolve()
    if not any(resolved == r or r in resolved.parents for r in roots):
        raise ValueError(f"refusing path outside autostart dirs: {target}")
    if target.name.endswith(".desktop"):
        new_name = target.name + ".disabled"
    elif target.name.endswith(".desktop.disabled"):
        new_name = target.name[:-len(".disabled")]
    else:
        raise ValueError(f"not a .desktop entry: {target}")
    new = target.with_name(new_name)
    if not target.exists() or new.exists():
        raise ValueError(f"toggle source/target problem: {target}")
    under_home = resolved == roots[1] or roots[1] in resolved.parents
    if under_home:
        target.rename(new)
    else:
        (runner or _move_runner)(["/usr/bin/mv", "--", str(target),
                                   str(new)])
    return str(new)


def _set_desktop_hidden(path, hidden):
    target = Path(path)
    lines = target.read_text(encoding="utf-8").splitlines(keepends=True)
    section_start = next((index for index, line in enumerate(lines)
                          if line.strip() == "[Desktop Entry]"), None)
    if section_start is None:
        raise ValueError("Desktop entry has no [Desktop Entry] section")
    section_end = next((index for index in range(section_start + 1, len(lines))
                        if lines[index].lstrip().startswith("[")),
                       len(lines))
    for index in range(section_start + 1, section_end):
        if re.match(r"\s*Hidden\s*=", lines[index], re.IGNORECASE):
            newline = "\n" if lines[index].endswith("\n") else ""
            lines[index] = f"Hidden={'true' if hidden else 'false'}{newline}"
            target.write_text("".join(lines), encoding="utf-8")
            return
    newline = "\n" if lines[section_start].endswith("\n") else ""
    lines.insert(section_start + 1,
                 f"Hidden={'true' if hidden else 'false'}{newline}")
    target.write_text("".join(lines), encoding="utf-8")


def autostart_set_enabled(path, enabled, home=None):
    home = Path(home or Path.home())
    root = (home / ".config/autostart").resolve()
    target = Path(path)
    resolved = target.resolve()
    if root != resolved and root not in resolved.parents:
        raise ValueError(f"refusing path outside user autostart dir: {target}")
    disabled_name = target.name.endswith(".desktop.disabled")
    if not (target.name.endswith(".desktop") or disabled_name):
        raise ValueError(f"not a .desktop entry: {target}")
    active = target.with_name(
        target.name[:-len(".disabled")] if disabled_name else target.name)
    info_path = target if target.exists() else active
    info = desktop_entry_info(info_path)
    is_enabled = not disabled_name and not info.get("hidden", False)
    if bool(enabled) == is_enabled:
        return str(target)
    if enabled:
        if info.get("hidden"):
            _set_desktop_hidden(info_path, False)
        if disabled_name:
            if active.exists():
                raise ValueError(f"startup entry already exists: {active}")
            target.rename(active)
        return str(active)
    if disabled_name or info.get("hidden"):
        return str(target)
    disabled = active.with_name(active.name + ".disabled")
    if disabled.exists():
        raise ValueError(f"disabled startup entry already exists: {disabled}")
    active.rename(disabled)
    return str(disabled)


# --- network ------------------------------------------------------------------

_SS_USERS = re.compile(r'users:\(\("([^"]+)",pid=(\d+)')


def parse_ss(text):
    rows = []
    for line in text.splitlines()[1:]:
        parts = line.split()
        if len(parts) < 5:
            continue
        m = _SS_USERS.search(line)
        rows.append({"proto": parts[0], "state": parts[1],
                     "local": parts[4],
                     "peer": parts[5] if len(parts) > 5 else "",
                     "process": m.group(1) if m else "",
                     "pid": m.group(2) if m else ""})
    return rows


def ss_listeners():
    out = run(["ss", "-tulpn"], timeout=30)
    return parse_ss(out.stdout)


def validate_port(spec):
    m = re.fullmatch(r"(\d{1,5})(/(tcp|udp))?", spec)
    if not m or not (1 <= int(m.group(1)) <= 65535):
        raise ValueError(f"invalid port spec: {spec!r} (want 8080/tcp)")
    return spec


def fw_change(allow, spec):
    argv = [UFW_BINARY, "allow" if allow else "delete", "allow",
            validate_port(spec)] if not allow else \
        ["/usr/sbin/ufw", "allow", validate_port(spec)]
    if not allow:
        argv.insert(1, "--force")
    out = run_privileged(argv, timeout=60)
    return {"returncode": out.returncode,
            "output": (out.stdout + out.stderr).strip()}


def _scan_command(path, binary=None):
    binary = binary or shutil.which("clamdscan") or shutil.which("clamscan")
    if not binary:
        return None
    args = [binary]
    if Path(binary).name == "clamdscan":
        # clamdscan sends a directory scan request to clamd, which recurses
        # itself; unlike clamscan, it does not support --recursive.
        args += ["--fdpass"]
    else:
        args += [
            "--recursive", "--alert-exceeds-max=yes",
            "--max-filesize=2048M", "--max-scansize=0",
            "--max-scantime=0", "--max-dir-recursion=2048",
        ]
    return args + ["--infected", str(path)]


def _scan_output(command, privileged=False, timeout=1800):
    result = run_foreground(command, timeout=timeout, privileged=privileged)
    if "error" in result:
        return {"outcome": "error", "error": result["error"],
                "report": ""}
    output = (result.get("stdout", "") + result.get("stderr", ""))
    if result.get("cancelled"):
        return {"outcome": "stopped", "error": result.get("error", ""),
                "report": output[-100_000:]}
    if result["returncode"] in (126, 127) and privileged:
        return {"outcome": "cancelled" if result["returncode"] == 126
                else "error",
                "error": "Authentication was cancelled"
                if result["returncode"] == 126
                else output.strip() or "The scan could not be started",
                "report": output[-100_000:]}
    found_lines = [line.strip() for line in output.splitlines()
                   if line.rstrip().endswith("FOUND")]
    limit_hits = [
        line for line in found_lines
        if "Heuristics.Limits.Exceeded" in line]
    infected = [line for line in found_lines if line not in limit_hits]
    partial_scan = re.search(
        r"(?im)^\s*(?:WARNING|ERROR):|"
        r"can't (?:open|read|scan|access)|permission denied|"
        r"access denied|failed to scan|Heuristics\.Limits\.Exceeded",
        output)
    if result["returncode"] in (0, 1):
        if partial_scan or limit_hits:
            return {"outcome": "error",
                    "error": ("Some files exceeded ClamAV scan limits"
                              if limit_hits else
                              "Some files could not be scanned"),
                    "report": output[-100_000:],
                    "infected": infected}
        return {"outcome": "infected" if infected else "clean",
                "infected": infected, "report": output[-100_000:]}
    if result["returncode"] in (130, 143, -signal.SIGTERM):
        return {"outcome": "stopped", "error": "Scan stopped",
                "report": output[-100_000:]}
    return {"outcome": "error",
            "error": output.strip()[-1000:] or
            f"Scanner exited with status {result['returncode']}",
            "report": output[-100_000:]}


def scan_folder(path, _force=None):
    binary = _force or shutil.which("clamdscan") or shutil.which("clamscan")
    if not binary or not Path(path).exists():
        return {"outcome": "error", "error": "Scanner unavailable or "
                "selected file/folder no longer exists"}
    result = _scan_output(_scan_command(path, binary))
    if Path(binary).name == "clamdscan" and \
            "Could not connect" in result.get("error", ""):
        fallback = shutil.which("clamscan")
        if fallback:
            result = _scan_output(_scan_command(path, fallback))
    return result


def quick_scan_paths():
    paths = [
        *(Path.home() / name for name in ("Downloads", "Desktop")),
        Path("/etc/xdg/autostart"),
        Path("/tmp"), Path("/var/tmp"),
        Path.home() / ".config/autostart",
        Path.home() / ".local/bin",
    ]
    return [path for path in paths if path.exists()]


def scan_quick():
    if clamav_database_status()["state"] != "current":
        return {"outcome": "error",
                "error": "Virus definitions are missing or need an update"}
    paths = quick_scan_paths()
    if not paths:
        return {"outcome": "error",
                "error": "No standard scan locations are available"}
    binary = shutil.which("clamdscan") or shutil.which("clamscan")
    if not binary:
        return {"outcome": "error", "error": "ClamAV scanner unavailable"}
    command = _scan_command(paths[0], binary)
    command[-1:] = [str(path) for path in paths]
    result = _scan_output(command)
    if Path(binary).name == "clamdscan" and \
            "Could not connect" in result.get("error", ""):
        fallback = shutil.which("clamscan")
        if fallback:
            result = _scan_output(_scan_command(paths[0], fallback)[:-1] +
                                  [str(path) for path in paths])
    return result


def scan_full():
    if clamav_database_status()["state"] != "current":
        return {"outcome": "error",
                "error": "Virus definitions are missing or need an update"}
    binary = shutil.which("clamscan")
    if not binary:
        return {"outcome": "error", "error": "ClamAV scanner unavailable"}
    args = [binary]
    args += [
        "--recursive", "--cross-fs", "--infected",
        "--alert-exceeds-max=yes", "--max-filesize=2048M",
        "--max-scansize=0", "--max-scantime=0",
        "--max-dir-recursion=2048",
        "--exclude-dir=^/proc", "--exclude-dir=^/sys",
        "--exclude-dir=^/dev", "--exclude-dir=^/var/lib/clamav",
        "--exclude-dir=^/var/lib/bogdanov-os/quarantine", "/",
    ]
    return _scan_output(args, privileged=True, timeout=6 * 60 * 60)


def scan_custom(path):
    target = Path(path).expanduser()
    if not target.exists():
        return {"outcome": "error",
                "error": "The selected file or folder no longer exists"}
    if clamav_database_status()["state"] != "current":
        return {"outcome": "error",
                "error": "Virus definitions are missing or need an update"}
    return scan_folder(target)


def self_test():
    snapshot = {"status": tool_status(),
                "startup_entries": inventory_startup()[:500],
                "listeners": ss_listeners(),
                "debsums": debsums_findings(),
                "reboot_required":
                    Path("/var/run/reboot-required").exists()}
    print(json.dumps(snapshot, indent=2))
    return 0
