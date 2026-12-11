#!/usr/bin/env bash
set -euo pipefail
# Two modes: apply to a mounted target rootfs (--root /path), or apply
# to the running system itself (--root / --live, used by the online
# installer). Live mode requires root, Ubuntu 26.04 and amd64, and
# refuses anything else; the mounted-root mode never defaults to the
# host. Both are safe to rerun (ADR-013): existing files are preserved
# except the managed Bogdanov paths listed under managed_live below.
live=0
if [[ $# == 3 && $3 == --live ]]; then
  live=1
  set -- "$1" "$2"
fi
if [[ $# != 2 || $1 != --root ]]; then
  echo 'Usage: ./install.sh --root /absolute/path/to/target-rootfs [--live]' >&2
  echo 'Run as root against a mounted Ubuntu Desktop root, or with --root / --live on the target system itself.' >&2
  exit 2
fi
script_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
target=$(realpath -e -- "$2")
if [[ $EUID != 0 ]]; then
  echo 'Refusing to run without root: install.sh copies system files and runs apt/dpkg-divert in the target.' >&2
  exit 2
fi
if [[ $live == 1 ]]; then
  if [[ $target != / ]]; then
    echo 'Refusing --live with a target other than /: use --root <path> for a mounted rootfs.' >&2
    exit 2
  fi
  if [[ $(dpkg --print-architecture) != amd64 ]]; then
    echo 'Refusing live install on a non-amd64 system.' >&2
    exit 2
  fi
elif [[ $target == / || ! -f $target/usr/lib/os-release ]]; then
  echo 'Refusing host root or a target without etc/os-release (pass --live to apply to this system).' >&2
  exit 2
fi
# Variables expand inside the target chroot, not here.
# shellcheck disable=SC2016
chroot "$target" /bin/sh -ec '. /usr/lib/os-release; test "$ID" = ubuntu; test "$VERSION_ID" = 26.04'
# Single supported profile for both modes: a stock Ubuntu Desktop
# system (the ISO base). Failing here is clearer than failing later
# inside ui.sh on a stripped or non-Desktop target.
if [[ ! -f $target/usr/share/icons/Yaru/index.theme ]]; then
  echo "Refusing: $target/usr/share/icons/Yaru/index.theme missing — expected a stock Ubuntu Desktop 26.04 system." >&2
  exit 2
fi
for tool in python3 tar sha256sum; do
  command -v "$tool" >/dev/null 2>&1 || { echo "Refusing: required tool '$tool' is missing in the install environment." >&2; exit 2; }
done
# Existing target files are preserved; reject symlink traversal outside the selected root.
# In live mode the managed Bogdanov paths below are overwritten so a
# rerun acts as the refresh/update path; everything else (including
# /etc/skel and user files) keeps the copy-only-if-absent rule.
target_prefix=${target%/}/
while IFS= read -r -d '' source; do
  relative=${source#"$script_dir/overlay/"}
  destination=$target/$relative
  resolved=$(realpath -m -- "$destination")
  if [[ $resolved != "$target_prefix"* ]]; then
    echo "Overlay target escapes root: $relative" >&2
    exit 2
  fi
  mkdir -p -- "$(dirname -- "$destination")"
  overwrite=0
  case $relative in
    usr/local/bin/*|usr/libexec/*|usr/share/bogdanov-os/*|usr/share/applications/bogdanov-wine.desktop|usr/share/applications/org.bogdanov.RunDialog.desktop|usr/share/backgrounds/bogdanov-wallpaper-*|usr/share/pixmaps/boss-*|usr/share/pixmaps/distributor-logo*|usr/share/keyrings/bogdanov-*|etc/apt/sources.list.d/bogdanov-*|etc/apt/apt.conf.d/90-bogdanov-*|etc/default/grub.d/20-bogdanov.cfg|etc/dconf/db/local.d/00-bogdanov-ui|etc/dconf/profile/user|etc/dconf/profile/ubuntu) overwrite=1 ;;
  esac
  if [[ ! -e $destination && ! -L $destination || $relative == usr/share/applications/bogdanov-wine.desktop || $relative == usr/share/bogdanov-os/* || ( $live == 1 && $overwrite == 1 ) ]]; then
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
if [[ $live == 1 ]]; then
  bash "$script_dir/scripts/ui.sh" "$target" --live
else
  bash "$script_dir/scripts/ui.sh" "$target"
fi
echo "[timing] ui.sh: $(( $(date +%s) - phase_t0 ))s"
chroot "$target" update-desktop-database /usr/share/applications
chroot "$target" dpkg-query -W winehq-stable wine-stable gnome-shell-extension-manager resources baobab > "$target/usr/share/bogdanov-os/packages.txt"
if [[ $live == 1 ]]; then
  echo "Bogdanov OS applied to this system; user profiles preserved. Log out and back in (or restart GNOME Shell) for the extensions to take effect."
else
  echo "Bogdanov OS PoC installed in $target; user profiles preserved."
fi
