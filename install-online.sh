#!/usr/bin/env bash
# Bogdanov OS online installer for Ubuntu Desktop 26.04 LTS (amd64).
#
#   curl -fsSL https://raw.githubusercontent.com/vv-bogdanov/boss/main/install-online.sh | sudo bash
#
# Downloads the pinned source tarball of this release, verifies its
# SHA-256, then applies install.sh --root / --live to this system.
# Safe to rerun: a rerun refreshes the managed Bogdanov components
# to the pinned release. BOGDANOV_TARBALL_URL / BOGDANOV_TARBALL_SHA256
# override the defaults for mirrors and local testing.
set -euo pipefail

RELEASE_VERSION="26.04.1-boss.1"
TARBALL_NAME="bogdanov-os-${RELEASE_VERSION}-source.tar.gz"
TARBALL_URL="${BOGDANOV_TARBALL_URL:-https://github.com/vv-bogdanov/boss/releases/download/v${RELEASE_VERSION}/${TARBALL_NAME}}"
# Pinned checksum of the release tarball, bumped together with
# RELEASE_VERSION at release time (see scripts/package-source.sh,
# which prints the checksum and writes ${TARBALL_NAME}.sha256).
TARBALL_SHA256="${BOGDANOV_TARBALL_SHA256:-}"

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
# python3 (stdlib only) is the single download path: stock Ubuntu
# Desktop ships it, but not curl. The SHA-256 below gates anything
# being applied.
python3 -c 'import sys, urllib.request; urllib.request.urlretrieve(sys.argv[1], sys.argv[2])' "$TARBALL_URL" "$work/$TARBALL_NAME"
printf '%s  %s\n' "$TARBALL_SHA256" "$TARBALL_NAME" | (cd "$work" && sha256sum -c -)
mkdir -p "$work/src"
tar -xzf "$work/$TARBALL_NAME" -C "$work/src"
bash "$work/src/install.sh" --root / --live
echo "Bogdanov OS ${RELEASE_VERSION} installed. Log out and back in for the desktop changes to take effect."
