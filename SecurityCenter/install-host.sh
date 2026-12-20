#!/usr/bin/env bash
# BOSS Security Center — host prototype installer (NOT the OS build).
# Run with sudo on Ubuntu Desktop 26.04. Safe to rerun (ADR-013 spirit):
# managed files are refreshed, the AIDE database and quarantine dir are
# preserved unless --init-aide is passed. UFW is installed but the firewall
# and clamonacc are NOT enabled by default; pass --enable-firewall to enable it.
set -euo pipefail

enable_firewall=0
init_aide=0
for arg in "$@"; do
  case $arg in
    --enable-firewall) enable_firewall=1 ;;
    --init-aide) init_aide=1 ;;
    *) echo "unknown option: $arg" >&2; exit 2 ;;
  esac
done

if [[ $EUID != 0 ]]; then
  echo "Run with sudo: sudo bash $0 [--init-aide] [--enable-firewall]" >&2
  exit 2
fi
# shellcheck disable=SC1091
. /etc/os-release
if [[ $ID != ubuntu || $VERSION_ID != 26.04 ]]; then
  echo "Refusing: expected Ubuntu 26.04, found ${ID:-?} ${VERSION_ID:-?}." >&2
  exit 2
fi
if [[ $(dpkg --print-architecture) != amd64 ]]; then
  echo "Refusing: expected amd64." >&2
  exit 2
fi

script_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
for tool in python3 tar; do
  command -v "$tool" >/dev/null || { echo "missing host tool: $tool" >&2; exit 2; }
done

export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install -y --no-install-recommends \
  clamav clamav-daemon clamav-freshclam clamdscan aide-common auditd debsums \
  ufw

install -d -m 0755 /usr/libexec/bogdanov-os
install -d -m 0700 /var/lib/bogdanov-os/quarantine
install -m 0755 "$script_dir/src/boss-security-center" \
  /usr/libexec/bogdanov-os/boss-security-center
install -m 0644 "$script_dir/src/security_center_core.py" \
  /usr/libexec/bogdanov-os/security_center_core.py
install -Dm0644 "$script_dir/host/org.bogdanov.SecurityCenter.desktop" \
  /usr/share/applications/org.bogdanov.SecurityCenter.desktop
install -Dm0644 "$script_dir/host/org.bogdanov.SecurityCenter.svg" \
  /usr/share/icons/hicolor/scalable/apps/org.bogdanov.SecurityCenter.svg
install -m 0644 "$script_dir/host/90-bogdanov-os.rules" \
  /etc/audit/rules.d/90-bogdanov-os.rules
for unit in bogdanov-os-aidecheck bogdanov-os-clamweekly; do
  install -m 0644 "$script_dir/host/$unit.service" "/etc/systemd/system/$unit.service"
  install -m 0644 "$script_dir/host/$unit.timer" "/etc/systemd/system/$unit.timer"
done

systemctl daemon-reload
systemctl enable --now clamav-freshclam.service auditd.service || true
# Socket activation: clamd starts on the first scan, no permanent RSS.
# The socket unit has a start condition on the signature DB existing,
# which is unmet at first enable; starting it again (below, ignored on
# failure) or the weekly scan's Wants= pulls it in once DBs arrive.
systemctl enable --now clamav-daemon.socket || true
systemctl start clamav-daemon.socket || true
systemctl enable --now bogdanov-os-aidecheck.timer bogdanov-os-clamweekly.timer
if command -v augenrules >/dev/null; then
  augenrules --load || echo "warning: augenrules --load failed (auditd will pick rules up on restart)" >&2
fi

if [[ $init_aide == 1 ]]; then
  if [[ ! -f /var/lib/aide/aide.db ]]; then
    aideinit
  else
    echo "AIDE database exists; keeping it (re-init manually with aideinit --init)."
  fi
fi

if [[ $enable_firewall == 1 ]]; then
  ufw default deny incoming
  ufw default allow outgoing
  ufw --force enable
  echo "ufw enabled (deny incoming / allow outgoing)."
else
  echo "ufw left as-is (pass --enable-firewall to enable deny-incoming)."
fi

echo "BOSS Security Center host prototype installed."
echo "Launch: /usr/libexec/bogdanov-os/boss-security-center  (or the app entry)"
echo "Verify: /usr/libexec/bogdanov-os/boss-security-center --self-test | head -50"
