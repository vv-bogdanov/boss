#!/usr/bin/env bash
# Host-side helper for iterating on the Security Center prototype in a
# running development VM. It never stores credentials or edits the ISO.
set -euo pipefail

root=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)
cd "$root"

target=${SC_VM_TARGET:-bogdanov@127.0.0.1}
port=${SC_VM_PORT:-2223}
key=${SC_VM_KEY:-"$root/vm/tests/keys/id_ed25519"}
ssh_opts=(-i "$key" -o BatchMode=yes -o ConnectTimeout=5
  -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null -p "$port")
scp_opts=(-i "$key" -o BatchMode=yes -o ConnectTimeout=5
  -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null -P "$port")

usage() {
  cat <<'EOF'
Usage: npm run security-center:vm -- <prepare|deploy|check|status>

prepare  Disable idle lock, dimming, and suspend in the guest user session.
deploy   Copy the GUI and Shell extension, install the GUI, reload extension.
check    Run the unprivileged GUI self-test and severity aggregation.
status   Show guest autologin, idle, service, and extension state.

Override target, SSH port, or key with SC_VM_TARGET, SC_VM_PORT, SC_VM_KEY.
The default target is the local Security Center VM on port 2223.
EOF
}

ssh_guest() {
  # Pass a fixed remote command string to ssh for interpretation by the guest shell.
  # shellcheck disable=SC2029
  ssh "${ssh_opts[@]}" "$target" "$@"
}

require_key() {
  if [[ ! -r $key ]]; then
    echo "SSH key not found: $key (set SC_VM_KEY or create the dev VM key)." >&2
    exit 2
  fi
}

prepare_guest() {
  ssh_guest 'python3 -' <<'PY'
import subprocess

settings = [
    ("org.gnome.desktop.screensaver", "idle-activation-enabled", "false"),
    ("org.gnome.desktop.screensaver", "lock-enabled", "false"),
    ("org.gnome.desktop.session", "idle-delay", "0"),
    ("org.gnome.settings-daemon.plugins.power", "idle-dim", "false"),
    ("org.gnome.settings-daemon.plugins.power", "sleep-inactive-ac-timeout", "0"),
    ("org.gnome.settings-daemon.plugins.power", "sleep-inactive-ac-type", "'nothing'"),
    ("org.gnome.settings-daemon.plugins.power", "sleep-inactive-battery-timeout", "0"),
    ("org.gnome.settings-daemon.plugins.power", "sleep-inactive-battery-type", "'nothing'"),
]
for schema, key, value in settings:
    subprocess.run(["gsettings", "set", schema, key, value], check=True)
    actual = subprocess.check_output(
        ["gsettings", "get", schema, key], text=True).strip()
    print(f"{schema}.{key}={actual}")
PY
  ssh_guest 'grep -E "AutomaticLoginEnable|AutomaticLogin=" /etc/gdm3/custom.conf'
}

deploy_guest() {
  if [[ ! -t 0 ]]; then
    echo "deploy needs an interactive terminal for the guest sudo prompt; rerun it from a terminal." >&2
    exit 2
  fi
  scp "${scp_opts[@]}" SecurityCenter/src/boss-security-center \
    "$target:/tmp/boss-security-center"
  scp "${scp_opts[@]}" SecurityCenter/src/security_center_core.py \
    "$target:/tmp/security_center_core.py"
  scp "${scp_opts[@]}" extensions/boss@bogdanov-os/extension.js \
    "$target:/tmp/boss-extension.js"
  ssh -tt "${ssh_opts[@]}" "$target" \
    'sudo install -m 0755 /tmp/boss-security-center /usr/libexec/bogdanov-os/boss-security-center && sudo install -m 0644 /tmp/security_center_core.py /usr/libexec/bogdanov-os/security_center_core.py'
  ssh_guest \
    'install -m 0644 /tmp/boss-extension.js ~/.local/share/gnome-shell/extensions/boss@bogdanov-os/extension.js'
  ssh_guest 'gnome-extensions disable boss@bogdanov-os'
  sleep 2
  ssh_guest 'gnome-extensions enable boss@bogdanov-os'
  sleep 2
  ssh_guest 'gnome-extensions show boss@bogdanov-os'
}

check_guest() {
  ssh_guest '/usr/libexec/bogdanov-os/boss-security-center --self-test'
  ssh_guest 'python3 -' <<'PY'
import json
import sys

sys.path.insert(0, "/usr/libexec/bogdanov-os")
import security_center_core as sc
status = sc.aggregate_status()
print(json.dumps({
    "severity": status["severity"],
    "text": status["text"],
    "debsums": status["debsums"],
    "failed_units_diagnostic": status["failed_units"],
}, indent=2))
PY
}

status_guest() {
  ssh_guest 'python3 -' <<'PY'
import subprocess
from pathlib import Path

keys = [
    ("org.gnome.desktop.screensaver", "lock-enabled"),
    ("org.gnome.desktop.session", "idle-delay"),
    ("org.gnome.settings-daemon.plugins.power", "sleep-inactive-ac-type"),
]
for schema, key in keys:
    value = subprocess.check_output(
        ["gsettings", "get", schema, key], text=True).strip()
    print(f"{schema}.{key}={value}")

for unit in (
    "auditd", "clamav-daemon.socket", "clamav-freshclam.service",
    "bogdanov-os-aidecheck.timer", "bogdanov-os-clamweekly.timer",
):
    result = subprocess.run(
        ["systemctl", "is-active", unit], capture_output=True, text=True)
    print(f"{unit}={result.stdout.strip() or 'inactive'}")

config = Path("/etc/gdm3/custom.conf").read_text()
print("GDM autologin enabled:",
      "AutomaticLoginEnable=true" in config and "AutomaticLogin=bogdanov" in config)
PY
  ssh_guest 'gnome-extensions show boss@bogdanov-os'
}

require_key
case ${1:-} in
  prepare) prepare_guest ;;
  deploy) deploy_guest ;;
  check) check_guest ;;
  status) status_guest ;;
  -h|--help|help|'') usage ;;
  *) usage >&2; exit 2 ;;
esac
