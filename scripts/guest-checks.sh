#!/usr/bin/env bash
# In-guest acceptance checks for a system with BOSS applied (run over
# the online installer on stock Ubuntu, and over an ISO install).
# Injected into the test VM at test time only: never shipped in the
# ISO or the fixture base. Exits non-zero if any check fails.
set -u

pass=0
fail=0
ok() {
    printf 'ok   - %s\n' "$1"
    pass=$((pass + 1))
}
bad() {
    printf 'FAIL - %s\n' "$1"
    fail=$((fail + 1))
}
check() {
    local name=$1
    shift
    if "$@" >/dev/null 2>&1; then ok "$name"; else bad "$name"; fi
}

# Session-bus access for gsettings / gnome-extensions when run over SSH.
XDG_RUNTIME_DIR="/run/user/$(id -u)"
export XDG_RUNTIME_DIR
export DBUS_SESSION_BUS_ADDRESS="unix:path=$XDG_RUNTIME_DIR/bus"

printf '== BOSS guest checks (%s) ==\n' "$(hostname)"

ext_dir=/usr/share/gnome-shell/extensions/boss@bogdanov-os
check 'extension files present' \
    test -f "$ext_dir/lock-panel.js" -a -f "$ext_dir/stylesheet.css" \
    -a -f "$ext_dir/stylesheet-dark.css" -a -f "$ext_dir/stylesheet-light.css" \
    -a -f "$ext_dir/metadata.json"
check 'lock-panel transparency styles shipped' \
    grep -q 'boss-lock-panel' "$ext_dir/stylesheet.css"
check 'lock-panel bridge shipped' \
    grep -q 'boss-lock-shadow' "$ext_dir/lock-panel.js"

ext_state() { gnome-extensions show "$1" 2>/dev/null | grep -Eq 'State:[[:space:]]+ACTIVE'; }
check 'boss extension active' ext_state 'boss@bogdanov-os'
check 'just-perfection active' ext_state 'just-perfection-desktop@just-perfection'

check 'run dialog helper executable' test -x /usr/libexec/boss-run-dialog

wrappers_missing=''
for w in del erase netstat route arp tracert; do
    test -x "/usr/local/bin/$w" || wrappers_missing="$wrappers_missing $w"
done
if [ -z "$wrappers_missing" ]; then
    ok 'console alias wrappers present (del erase netstat route arp tracert)'
else
    bad "console alias wrappers present (missing:$wrappers_missing)"
fi

alias_notice() {
    local out
    out=$(script -qec 'del /definitely-missing-boss-test' /dev/null 2>&1)
    printf '%s' "$out" | grep -q 'is an alias for'
}
check 'alias notice printed on tty' alias_notice

check 'opencode package installed' \
    sh -c 'dpkg-query -s opencode 2>/dev/null | grep -q "^Status: install ok installed"'
check 'opencode binary present' test -e /usr/bin/ai.opencode
check 'opencode desktop entry present' test -f /usr/share/applications/ai.opencode.desktop.desktop
check 'opencode pinned on dock' \
    sh -c 'gsettings get org.gnome.shell favorite-apps 2>/dev/null | grep -q ai.opencode.desktop'

check 'wine binary present' command -v wine
mono_ok() { ls /usr/share/wine/mono/*.msi >/dev/null 2>&1; }
gecko_ok() { ls /usr/share/wine/gecko/*.msi >/dev/null 2>&1; }
check 'wine mono msi preinstalled' mono_ok
check 'wine gecko msi preinstalled' gecko_ok

check 'noto fonts present' \
    sh -c 'fc-list : family 2>/dev/null | grep -qi "Noto Sans"'
check 'cursor theme shipped' test -f /usr/share/icons/Yaru-White/index.theme
check 'cursor theme selected' \
    sh -c 'gsettings get org.gnome.desktop.interface cursor-theme 2>/dev/null | grep -q Yaru-White'

dropin=/etc/apt/apt.conf.d/90-bogdanov-unattended-upgrades
check 'unattended-upgrades drop-in covers updates + WineHQ' \
    sh -c "test -f $dropin && grep -qi winehq $dropin && grep -q updates $dropin"

printf 'guest-checks: %s passed, %s failed\n' "$pass" "$fail"
[ "$fail" -eq 0 ]
