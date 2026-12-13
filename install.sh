#!/usr/bin/env bash
set -euo pipefail
# Bogdanov OS installer for Ubuntu Desktop 26.04 LTS (amd64).
#
# Modes:
# - Online bootstrap: run this file standalone (downloaded, or piped
#   via `curl ... | sudo bash`), i.e. without an overlay/ sibling.
#   Downloads the pinned source tarball of this release with python3
#   stdlib only (stock Ubuntu Desktop ships it, but not curl),
#   verifies its SHA-256, then applies the extracted install.sh with
#   --root / --live to this system. Fails closed while no pin is set.
# - Apply (--root /path [--live]): run from a checkout or the
#   extracted tarball, where overlay/ sits next to this script.
#   Live mode requires root, Ubuntu 26.04 and amd64, and refuses
#   anything else; the mounted-root mode never defaults to the host.
#   Both are safe to rerun (ADR-013): existing files are preserved
#   except the managed Bogdanov paths overwritten in live mode.

RELEASE_VERSION="26.04.1-boss.1"
TARBALL_NAME="bogdanov-os-${RELEASE_VERSION}-source.tar.gz"
TARBALL_URL="${BOGDANOV_TARBALL_URL:-https://github.com/vv-bogdanov/boss/releases/download/v${RELEASE_VERSION}/${TARBALL_NAME}}"
# Pinned checksum of the release tarball, bumped together with
# RELEASE_VERSION at release time (see scripts/package-source.sh,
# which prints the checksum; the tarball build normalizes this line
# out, so pinning never changes the tarball being pinned).
TARBALL_SHA256="${BOGDANOV_TARBALL_SHA256:-eb61244c84586f7d1ac002b6611a8d1c788fa198a87da9b21e1bfd0c8daa2cb5}"

_script_source="${BASH_SOURCE[0]:-}"
if [[ -n $_script_source && -f $_script_source ]]; then
  script_dir=$(cd -- "$(dirname -- "$_script_source")" && pwd)
else
  script_dir=$(pwd)
fi

if [[ ! -d $script_dir/overlay ]]; then
  # --- Online bootstrap (standalone script, no overlay/ sibling) ---
  if [[ $EUID != 0 ]]; then
    echo 'Run with sudo, e.g.: curl -fsSL <this script URL> | sudo bash' >&2
    exit 2
  fi
  # shellcheck disable=SC1091
  . /etc/os-release
  if [[ $ID != ubuntu || $VERSION_ID != 26.04 ]]; then
    echo "Refusing: expected Ubuntu Desktop 26.04 LTS, found ID=${ID:-?} VERSION_ID=${VERSION_ID:-?}." >&2
    exit 2
  fi
  if [[ $(dpkg --print-architecture) != amd64 ]]; then
    echo 'Refusing: expected amd64.' >&2
    exit 2
  fi
  if [[ -z $TARBALL_SHA256 ]]; then
    echo 'Refusing: no pinned tarball checksum is configured for this release yet.' >&2
    exit 2
  fi
  for tool in python3 tar sha256sum; do
    command -v "$tool" >/dev/null 2>&1 || { echo "Refusing: required tool '$tool' is missing (run on a stock Ubuntu Desktop 26.04 system)." >&2; exit 2; }
  done
  work=$(mktemp -d)
  trap 'rm -rf -- "$work"' EXIT
  echo "Downloading $TARBALL_URL"
  python3 - "$TARBALL_URL" "$work/$TARBALL_NAME" <<'PY'
import shutil, sys, time, urllib.request
url, destination = sys.argv[1], sys.argv[2]
last_error = None
for attempt in range(3):
    try:
        with urllib.request.urlopen(url, timeout=180) as response, open(destination, 'wb') as out:
            shutil.copyfileobj(response, out)
        break
    except Exception as error:  # transient network failure: retry with backoff
        last_error = error
        if attempt < 2:
            time.sleep(5 * (attempt + 1))
else:
    raise SystemExit(f'Download failed after 3 attempts: {last_error}')
PY
  printf '%s  %s\n' "$TARBALL_SHA256" "$TARBALL_NAME" | (cd "$work" && sha256sum -c -)
  mkdir -p "$work/src"
  python3 - "$work/$TARBALL_NAME" "$work/src" <<'PY'
import sys, tarfile
with tarfile.open(sys.argv[1]) as archive:
    archive.extractall(sys.argv[2], filter='data')
PY
  bash "$work/src/install.sh" --root / --live
  echo "BOSS ${RELEASE_VERSION} installed. Log out and back in for the desktop changes to take effect."
  exit 0
fi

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
    usr/local/bin/*|usr/libexec/*|usr/share/bogdanov-os/*|usr/share/applications/bogdanov-wine.desktop|usr/share/applications/org.bogdanov.RunDialog.desktop|usr/share/backgrounds/bogdanov-wallpaper-*|usr/share/pixmaps/boss-*|usr/share/pixmaps/distributor-logo*|usr/share/keyrings/bogdanov-*|usr/share/glib-2.0/schemas/99_bogdanov.gschema.override|etc/apt/sources.list.d/bogdanov-*|etc/apt/apt.conf.d/90-bogdanov-*|etc/default/grub.d/20-bogdanov.cfg|etc/dconf/db/local.d/00-bogdanov-ui|etc/dconf/profile/user|etc/dconf/profile/ubuntu) overwrite=1 ;;
  esac
  if [[ ! -e $destination && ! -L $destination || $relative == usr/share/applications/bogdanov-wine.desktop || $relative == usr/share/bogdanov-os/* || ( $live == 1 && $overwrite == 1 ) ]]; then
    cp -- "$source" "$destination"
  fi
done < <(find "$script_dir/overlay" -type f -print0)
phase_t0=$(date +%s)
# Skip the index refresh when lists are <60 min old AND already
# include the WineHQ repo (just added by the overlay copy above):
# in builder runs the apt lists are bind-mounted/shared across the
# three roots, so only the first root pays the update.
apt_lists="$target/var/lib/apt/lists"
if [[ -d $apt_lists ]] && [[ -n $(find "$apt_lists" -maxdepth 1 -name '*_Packages' -mmin -60 -print -quit 2>/dev/null) && -n $(find "$apt_lists" -maxdepth 1 -name '*winehq*' -print -quit 2>/dev/null) ]]; then
  echo "[timing] apt-get update: skipped (fresh lists incl. WineHQ)"
else
  chroot "$target" /usr/bin/env DEBIAN_FRONTEND=noninteractive apt-get update
  echo "[timing] apt-get update: $(( $(date +%s) - phase_t0 ))s"
fi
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
  echo "BOSS applied to this system; user profiles preserved. Log out and back in (or restart GNOME Shell) for the extensions to take effect."
else
  echo "BOSS installed in $target; user profiles preserved."
fi
