#!/usr/bin/env bash
# Build the bogdanov-os metapackage (.deb) for the flat APT
# repository in GitHub Releases (see scripts/build-apt-repo.sh).
#
# Payload design (ADR-072 extension, signing phase pending):
# - overlay/ files are dpkg-owned (payload at /).
# - /usr/lib/bogdanov-os/ carries ui.sh + pins.sh and the repo
#   assets ui.sh copies (BOSS extension, cursor themes, emblem),
#   mirroring the repo layout so ui.sh works unchanged there.
# - postinst re-runs the shipped ui.sh --live with
#   BOSS_UI_SKIP_APT=1 (apt cannot nest inside a dpkg maintainer
#   script; OpenCode is not owned by this package and self-updates
#   via its own updater). ui.sh fetches the pinned GNOME extensions
#   and Win11 icons at configure time — that needs network during
#   apt upgrades (documented v1 caveat; static payload assembly is
#   a signing-phase refinement).
# System wiring (apt source + unattended origin) intentionally
# NOT shipped yet: it lands with the signing key decision.
set -euo pipefail
script_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
repo_dir=$(dirname -- "$script_dir")
cd -- "$repo_dir"

version=$(python3 -c 'import json; print(json.load(open("package.json"))["version"])')
export SOURCE_DATE_EPOCH=${SOURCE_DATE_EPOCH:-$(git log -1 --format=%ct 2>/dev/null || echo 0)}
stage=$(mktemp -d)
trap 'rm -rf -- "$stage"' EXIT
pkg="$stage/pkg"
lib="$pkg/usr/lib/bogdanov-os"
mkdir -p "$pkg/DEBIAN" "$lib/scripts" "$lib/extensions" "$lib/boss-cursor/themes" "$lib/assets/icons"

# Overlay payload (tracked build inputs; skip bytecode caches).
(cd overlay && tar --exclude='*/__pycache__' --exclude='*.pyc' -cf - .) | (cd "$pkg" && tar -xf -)
# Runtime assets for the shipped ui.sh (repo-layout mirror).
cp -- scripts/ui.sh scripts/pins.sh "$lib/scripts/"
chmod 755 "$lib/scripts/ui.sh"
cp -a -- extensions/boss@bogdanov-os "$lib/extensions/"
cp -a -- boss-cursor/themes/yaru-white boss-cursor/themes/'Yaru Inverted' "$lib/boss-cursor/themes/"
cp -- assets/icons/emblem-symbolic-link.svg "$lib/assets/icons/"

cat > "$pkg/DEBIAN/control" <<EOF
Package: bogdanov-os
Version: $version
Section: metapackages
Priority: optional
Architecture: all
Maintainer: Bogdanov OS contributors
Depends: winehq-stable, desktop-file-utils, baobab, gnome-shell-extension-manager, resources, librsvg2-bin, python3
Description: Bogdanov OS desktop experience
 Familiar Windows-style GNOME desktop for Ubuntu Desktop 26.04 LTS:
 BOSS Start/Run, extensions, icons, cursors, wallpapers, console
 alias wrappers and branding, plus Wine .exe/.msi associations.
 .
 OpenCode Desktop is installed separately by scripts/ui.sh and
 updates itself via its own updater; it is not part of this package.
Homepage: https://github.com/vv-bogdanov/boss
EOF

cat > "$pkg/DEBIAN/postinst" <<'EOS'
#!/bin/sh
set -e
case "$1" in
  configure)
    glib-compile-schemas /usr/share/glib-2.0/schemas 2>/dev/null || true
    dconf update 2>/dev/null || true
    update-desktop-database /usr/share/applications 2>/dev/null || true
    if [ -f /usr/lib/bogdanov-os/scripts/ui.sh ]; then
      BOSS_UI_SKIP_APT=1 bash /usr/lib/bogdanov-os/scripts/ui.sh / --live
    fi
    ;;
esac
exit 0
EOS
chmod 755 "$pkg/DEBIAN/postinst"

mkdir -p output
out="output/bogdanov-os_${version}_amd64.deb"
dpkg-deb --build --root-owner-group "$pkg" "$out"
echo "Wrote $out"
dpkg-deb --info "$out" | head -20
