#!/usr/bin/env bash
set -euo pipefail
if [[ $# != 2 || $1 != --root ]]; then
  echo 'Usage: ./install.sh --root /absolute/path/to/target-rootfs' >&2
  echo 'Run as root against a mounted Ubuntu Desktop root; never defaults to the host.' >&2
  exit 2
fi
script_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
target=$(realpath -e -- "$2")
if [[ $target == / || ! -f $target/usr/lib/os-release || $EUID != 0 ]]; then
  echo 'Refusing host root or a target without etc/os-release.' >&2
  exit 2
fi
chroot "$target" /bin/sh -ec '. /usr/lib/os-release; test "$ID" = ubuntu; test "$VERSION_ID" = 26.04'
# Existing target files are preserved; reject symlink traversal outside the selected root.
while IFS= read -r -d '' source; do
  relative=${source#"$script_dir/overlay/"}
  destination=$target/$relative
  resolved=$(realpath -m -- "$destination")
  if [[ $resolved != "$target/"* ]]; then
    echo "Overlay target escapes root: $relative" >&2
    exit 2
  fi
  mkdir -p -- "$(dirname -- "$destination")"
  if [[ ! -e $destination && ! -L $destination || $relative == usr/share/applications/bogdanov-wine.desktop || $relative == usr/share/bogdanov-os/* ]]; then
    cp -- "$source" "$destination"
  fi
done < <(find "$script_dir/overlay" -type f -print0)
phase_t0=$(date +%s)
chroot "$target" /usr/bin/env DEBIAN_FRONTEND=noninteractive apt-get update
echo "[timing] apt-get update: $(( $(date +%s) - phase_t0 ))s"
phase_t0=$(date +%s)
chroot "$target" /usr/bin/env DEBIAN_FRONTEND=noninteractive apt-get install -y --install-recommends \
  winehq-stable desktop-file-utils baobab gnome-shell-extension-manager resources librsvg2-bin
echo "[timing] apt-get install: $(( $(date +%s) - phase_t0 ))s"
# A local dpkg diversion retains the upstream file and survives base-files updates.
diversion=$(chroot "$target" dpkg-divert --truename /etc/os-release)
case $diversion in
  /etc/os-release)
    cp -a -- "$target/etc/os-release" "$target/etc/os-release.ubuntu"
    chroot "$target" dpkg-divert --local --add --no-rename --divert /etc/os-release.ubuntu /etc/os-release
    rm -- "$target/etc/os-release"
    ;;
  /etc/os-release.ubuntu) ;;
  *) echo "Conflicting os-release diversion: $diversion" >&2; exit 2 ;;
esac
chroot "$target" python3 - <<'PY'
from pathlib import Path
import configparser
upstream = Path('/usr/lib/os-release').read_text().splitlines()
# Codename BOSS (user decision 2026-12-10) goes into the display VERSION
# field; technical identifiers (VERSION_CODENAME/UBUNTU_CODENAME=resolute,
# ID=ubuntu) stay stock per ADR-021 so updates keep working.
branding = {'NAME': '"Bogdanov OS"', 'PRETTY_NAME': '"Bogdanov OS Suite (BOSS)"', 'VERSION': '"26.04.1 LTS (BOSS)"', 'LOGO': '"boss-logo"'}
Path('/etc/os-release').write_text('\n'.join(
    f'{line.split("=", 1)[0]}={branding[line.split("=", 1)[0]]}'
    if line.split('=', 1)[0] in branding else line for line in upstream) + '\n')
mime = Path('/etc/xdg/mimeapps.list')
defaults = configparser.ConfigParser(interpolation=None, strict=False)
defaults.optionxform = str
if mime.exists(): defaults.read(mime)
if not defaults.has_section('Default Applications'): defaults.add_section('Default Applications')
for kind in ('application/vnd.microsoft.portable-executable', 'application/x-ms-dos-executable', 'application/x-msi', 'application/x-msdownload', 'application/x-msdos-program'):
    defaults.set('Default Applications', kind, 'bogdanov-wine.desktop;')
mime.parent.mkdir(parents=True, exist_ok=True)
with mime.open('w') as stream: defaults.write(stream)
PY
phase_t0=$(date +%s)
bash "$script_dir/scripts/ui.sh" "$target"
echo "[timing] ui.sh: $(( $(date +%s) - phase_t0 ))s"
chroot "$target" update-desktop-database /usr/share/applications
chroot "$target" dpkg-query -W winehq-stable wine-stable gnome-shell-extension-manager resources baobab > "$target/usr/share/bogdanov-os/packages.txt"
echo "Bogdanov OS PoC installed in $target; user profiles preserved."
