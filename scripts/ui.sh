#!/usr/bin/env bash
# Apply Bogdanov UI defaults to a target Ubuntu root filesystem.
# Invoked by install.sh after it has copied overlay/ and installed APT
# packages. Runs outside the chroot (file operations under "$target")
# and drops into the chroot only for glib-compile-schemas/dconf.
# Safe to rerun: managed directories are replaced, defaults stay unlocked.
set -euo pipefail
# Optional --live: target is the running system (/) itself, only from
# install.sh --live. Managed directories are replaced either way.
live=0
if [[ $# == 2 && $2 == --live ]]; then
  live=1
  set -- "$1"
fi
if [[ $# != 1 ]]; then
  echo 'Usage: scripts/ui.sh /absolute/path/to/target-rootfs [--live]' >&2
  exit 2
fi
script_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
repo_dir=$(dirname -- "$script_dir")
target=$(realpath -e -- "$1")
if [[ $live == 1 && $target != / ]] || [[ $live != 1 && ( $target == / || ! -f $target/usr/lib/os-release ) ]]; then
  echo 'Refusing host root without --live, a --live target other than /, or a target without usr/lib/os-release.' >&2
  exit 2
fi

# shellcheck source=scripts/pins.sh
source "$script_dir/pins.sh"

stage_root="$target/var/tmp/bogdanov-ui"
trap 'rm -rf -- "$stage_root"' EXIT

# Download a pinned file and verify its SHA-256 (python3 stdlib only;
# the builder container has python3 but no curl). Retries cover
# transient mirror/network failures. An optional fourth argument names
# a shared cache file under work/ui-cache (same download reused across
# the three customized roots and across builds; a hash mismatch always
# falls back to a fresh download).
fetch() {
  local cache_file=""
  if [[ -n ${4:-} ]]; then
    if [[ -d /work ]]; then
      cache_file="/work/ui-cache/$4"
    elif [[ -d $repo_dir/work/ui-cache ]]; then
      cache_file="$repo_dir/work/ui-cache/$4"
    fi
  fi
  python3 - "$1" "$2" "$3" "$cache_file" <<'PY'
import hashlib, sys, time, urllib.request
from pathlib import Path
url, dest, want, cache_file = sys.argv[1:5]
data = None
if cache_file and Path(cache_file).is_file():
    cached = Path(cache_file).read_bytes()
    if hashlib.sha256(cached).hexdigest() == want:
        data = cached
    else:
        print(f'cache stale for {url}, re-downloading', file=sys.stderr)
if data is None:
    for attempt in range(3):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': 'BogdanovOS-builder'})
            with urllib.request.urlopen(req, timeout=180) as response:
                data = response.read()
            break
        except Exception as error:
            if attempt == 2:
                raise SystemExit(f'fetch failed for {url}: {error}')
            time.sleep(5 * (attempt + 1))
    got = hashlib.sha256(data).hexdigest()
    if got != want:
        raise SystemExit(f'sha256 mismatch for {url}: {got} != {want}')
    if cache_file:
        try:
            cache_path = Path(cache_file)
            cache_path.parent.mkdir(parents=True, exist_ok=True)
            tmp = cache_path.with_suffix(cache_path.suffix + '.part')
            tmp.write_bytes(data)
            tmp.replace(cache_path)
        except OSError as error:
            print(f'cache write skipped for {url}: {error}', file=sys.stderr)
with open(dest, 'wb') as out:
    out.write(data)
PY
}

unpack_zip() {
  python3 - "$1" "$2" <<'PY'
import sys, zipfile
from pathlib import Path
archive, dest = sys.argv[1], Path(sys.argv[2]).resolve()
dest.mkdir(parents=True, exist_ok=True)
with zipfile.ZipFile(archive) as z:
    for member in z.infolist():
        path = (dest / member.filename).resolve()
        if not path.is_relative_to(dest):
            raise SystemExit(f'unsafe zip member: {member.filename}')
        if member.is_dir():
            path.mkdir(parents=True, exist_ok=True)
        else:
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(z.read(member))
PY
}

# Pinned GNOME Shell extensions that Ubuntu APT does not carry
# (versions and hashes recorded in STEP.md Phase 1; version_tag is the
# internal EGO pk for that release on shell 50).
install_extension() {
  local uuid=$1 tag=$2 sha=$3
  local dest="$target/usr/share/gnome-shell/extensions/$uuid"
  local archive="$stage_root/$uuid.zip"
  mkdir -p -- "$(dirname -- "$archive")"
  fetch "https://extensions.gnome.org/download-extension/$uuid.shell-extension.zip?version_tag=$tag" "$archive" "$sha" "$uuid.zip"
  rm -rf -- "$dest"
  unpack_zip "$archive" "$dest"
  rm -f -- "$archive"
  if [[ -d $dest/schemas ]]; then
    chroot "$target" glib-compile-schemas "/usr/share/gnome-shell/extensions/$uuid/schemas"
  fi
}

ui_t0=$(date +%s)
install_extension 'arcmenu@arcmenu.com' "$ARCMENU_TAG" "$ARCMENU_SHA"
install_extension 'just-perfection-desktop@just-perfection' "$JUSTPERFECTION_TAG" "$JUSTPERFECTION_SHA"
install_extension 'all-in-one-clipboard@NiffirgkcaJ.github.com' "$AIO_TAG" "$AIO_SHA"
# The AIO EGO zip ships no LICENSE; install the pinned upstream GPL-3 text.
fetch 'https://raw.githubusercontent.com/NiffirgkcaJ/all-in-one-clipboard/main/LICENSE' \
  "$target/usr/share/gnome-shell/extensions/all-in-one-clipboard@NiffirgkcaJ.github.com/LICENSE" \
  "$AIO_LICENSE_SHA" 'all-in-one-clipboard-LICENSE.txt'
echo "[timing] ui extensions vendoring: $(( $(date +%s) - ui_t0 ))s"

# OpenCode Desktop: pinned official .deb (ADR-072), installed via
# apt so its GTK dependencies resolve from Ubuntu repositories.
# The SHA-256 is the release's published SHA256SUMS entry.
# BOSS_UI_SKIP_APT=1 (deb postinst context: apt cannot nest inside
# a dpkg maintainer script) skips this step; the bogdanov-os deb
# does not own OpenCode, which self-updates via its own updater.
if [[ ${BOSS_UI_SKIP_APT:-0} != 1 ]]; then
  fetch "https://github.com/anomalyco/opencode/releases/download/v${OPENCODE_VERSION}/opencode-desktop-linux-amd64.deb" \
    "$stage_root/opencode-desktop.deb" \
    "$OPENCODE_DEB_SHA" 'opencode-desktop.deb'
  chroot "$target" apt-get install -y --no-install-recommends "/var/tmp/bogdanov-ui/opencode-desktop.deb"
  rm -f -- "$stage_root/opencode-desktop.deb"
fi

# Wine Mono/Gecko first-run components: placing the official MSIs
# under /usr/share/wine/{mono,gecko} makes wineboot install them
# silently into new prefixes instead of prompting the user to
# download them on first `wine`/`wine cmd` use.
mkdir -p -- "$target/usr/share/wine/mono" "$target/usr/share/wine/gecko"
fetch "https://dl.winehq.org/wine/wine-mono/$WINE_MONO_VERSION/wine-mono-$WINE_MONO_VERSION-x86.msi" \
  "$target/usr/share/wine/mono/wine-mono-$WINE_MONO_VERSION-x86.msi" \
  "$WINE_MONO_SHA" "wine-mono-$WINE_MONO_VERSION-x86.msi"
fetch "https://dl.winehq.org/wine/wine-gecko/$WINE_GECKO_VERSION/wine-gecko-$WINE_GECKO_VERSION-x86_64.msi" \
  "$target/usr/share/wine/gecko/wine-gecko-$WINE_GECKO_VERSION-x86_64.msi" \
  "$WINE_GECKO_X64_SHA" "wine-gecko-$WINE_GECKO_VERSION-x86_64.msi"
fetch "https://dl.winehq.org/wine/wine-gecko/$WINE_GECKO_VERSION/wine-gecko-$WINE_GECKO_VERSION-x86.msi" \
  "$target/usr/share/wine/gecko/wine-gecko-$WINE_GECKO_VERSION-x86.msi" \
  "$WINE_GECKO_X86_SHA" "wine-gecko-$WINE_GECKO_VERSION-x86.msi"

# BOSS itself, copied from the single source of truth in extensions/
# (the dev loader/watcher in scripts/boss-watch.ts is host-only).
boss_dest="$target/usr/share/gnome-shell/extensions/boss@bogdanov-os"
rm -rf -- "$boss_dest"
mkdir -p -- "$(dirname -- "$boss_dest")"
cp -a -- "$repo_dir/extensions/boss@bogdanov-os" "$boss_dest"
chroot "$target" glib-compile-schemas '/usr/share/gnome-shell/extensions/boss@bogdanov-os/schemas'

# Mouse cursors (boss-cursor/ in this repository; CC-BY-SA-4.0 notices
# are copied along with each theme). The stock-named Yaru theme is not
# copied: Ubuntu already ships it under the same name. cp -a preserves
# the themes' symlinks (default, hashed names, resize arrows), which
# the overlay copy in install.sh would skip.
for theme in Yaru-White Yaru-Inverted; do
  destination="$target/usr/share/icons/$theme"
  rm -rf -- "$destination"
  mkdir -p -- "$(dirname -- "$destination")"
  cp -a -- "$repo_dir/boss-cursor/themes/$theme" "$destination"
done

unpack_tar() {
  python3 - "$1" "$2" <<'PY'
import sys, tarfile
from pathlib import Path
archive, dest = sys.argv[1], Path(sys.argv[2]).resolve()
dest.mkdir(parents=True, exist_ok=True)
with tarfile.open(archive) as tar:
    for member in tar.getmembers():
        path = (dest / member.name).resolve()
        if not path.is_relative_to(dest):
            raise SystemExit(f'unsafe tar member: {member.name}')
    tar.extractall(dest, filter='data')
PY
}

# Win11 icon theme (GPL-3, pinned upstream commit; STEP Phase 1).
# The upstream installer creates Win11 + Win11-dark under
# /usr/share/icons; COOKBOOK fixups are then applied on top.
ui_t0=$(date +%s)
win11_sha=$WIN11_SHA
# Bump when the fixup/alias logic below changes: the shared tree cache
# is keyed by tarball SHA plus this version.
icons_cache_version=5
icons_cache_dir=""
if [[ -d /work ]]; then
  icons_cache_dir="/work/ui-cache/icons-$win11_sha-v$icons_cache_version"
elif [[ -d $repo_dir/work/ui-cache ]]; then
  icons_cache_dir="$repo_dir/work/ui-cache/icons-$win11_sha-v$icons_cache_version"
fi
if [[ -n $icons_cache_dir && -f $icons_cache_dir/Win11/index.theme && -f $icons_cache_dir/Win11-dark/index.theme && -f $icons_cache_dir/Yaru-blue/index.theme ]]; then
  for theme in Win11 Win11-dark Yaru-blue Yaru-blue-dark; do
    rm -rf -- "$target/usr/share/icons/$theme"
    mkdir -p -- "$target/usr/share/icons"
    cp -a -- "$icons_cache_dir/$theme" "$target/usr/share/icons/$theme"
  done
else
win11_archive="$stage_root/Win11-$WIN11_SHORT.tar.gz"
fetch "https://codeload.github.com/yeyushengfan258/Win11-icon-theme/tar.gz/$WIN11_COMMIT" \
  "$win11_archive" "$win11_sha" "Win11-$WIN11_SHORT.tar.gz"
unpack_tar "$win11_archive" "$stage_root/win11"
rm -f -- "$win11_archive"
win11_src=$(echo "$stage_root"/win11/Win11-icon-theme-*)
chroot "$target" bash -c "cd '${win11_src#"$target"}' && bash ./install.sh --dest /usr/share/icons --theme default"

apply_icon_fixups() {
  local theme_dir="$target/usr/share/icons/$1"
  local size
  # Win11 pan-*.svg files use absolute canvas coordinates without a
  # viewBox and render blank in GTK's symbolic pipeline (the Nautilus
  # View Options chevron vanished; verified on the host and in a VM).
  # Replace the directional arrows with the Yaru versions.
  local icon
  for icon in pan-down-symbolic pan-up-symbolic pan-end-symbolic pan-start-symbolic pan-end-symbolic-rtl pan-start-symbolic-rtl; do
    if [[ -f $target/usr/share/icons/Yaru/scalable/ui/$icon.svg ]]; then
      cp -- "$target/usr/share/icons/Yaru/scalable/ui/$icon.svg" "$theme_dir/actions/symbolic/$icon.svg"
    fi
  done
  for size in 16 22 24; do
    rm -f -- "$theme_dir/places/$size/folder-remote.svg"
    ln -s '../16/network-workgroup.svg' "$theme_dir/places/$size/folder-remote.svg"
  done
  python3 - "$theme_dir" <<'PY'
import sys
from pathlib import Path
theme = Path(sys.argv[1])
source = theme / 'emblems/16/rating.svg'
starred = theme / 'places/scalable/starred.svg'
text = source.read_text()
if 'width="256"' not in text:
    text = text.replace('<svg', '<svg width="256" height="256"', 1)
starred.write_text(text)
PY
  rm -f -- "$theme_dir/actions/16/starred.svg"
  ln -s '../../emblems/16/rating.svg' "$theme_dir/actions/16/starred.svg"
  rm -f -- "$theme_dir/actions/symbolic/edit-find-symbolic.svg" \
    "$theme_dir/actions/symbolic/nautilus-folder-search-symbolic.svg"
  ln -s '../16/edit-find.svg' "$theme_dir/actions/symbolic/edit-find-symbolic.svg"
  ln -s '../16/edit-find.svg' "$theme_dir/actions/symbolic/nautilus-folder-search-symbolic.svg"
  rm -f -- "$theme_dir/emblems/16/emblem-symbolic-link.svg"
  cp -- "$repo_dir/assets/icons/emblem-symbolic-link.svg" "$theme_dir/emblems/16/emblem-symbolic-link.svg"
  rm -f -- "$theme_dir/emblems/22/emblem-symbolic-link.svg"
  ln -s '../16/emblem-symbolic-link.svg' "$theme_dir/emblems/22/emblem-symbolic-link.svg"
  rm -f -- "$theme_dir/places/24/user-trash.svg" "$theme_dir/places/24/user-trash-full.svg"
  ln -s '../scalable/user-trash.svg' "$theme_dir/places/24/user-trash.svg"
  ln -s '../scalable/user-trash-full.svg' "$theme_dir/places/24/user-trash-full.svg"
  # Manual Settings aliases from COOKBOOK Step 9 (verified against a
  # pristine upstream install: exactly these 43 links differ).
  while IFS=' ' read -r name link_target; do
    ln -sfn "$link_target" "$theme_dir/apps/scalable/$name"
  done <<'ALIASES'
diagnostics.svg deepin-system-monitor.svg
night-light.svg redshift.svg
org.gnome.Settings-about.svg help-about.svg
org.gnome.Settings-accessibility-hearing.svg multimedia-volume-control.svg
org.gnome.Settings-accessibility-pointing.svg ../../devices/16/input-mouse.svg
org.gnome.Settings-accessibility-seeing.svg ../../devices/scalable/video-display.svg
org.gnome.Settings-accessibility-typing.svg preferences-desktop-keyboard-shortcuts.svg
org.gnome.Settings-accessibility-zoom.svg preferences-desktop-accessibility-zoom.svg
org.gnome.Settings-accessibility.svg preferences-desktop-accessibility.svg
org.gnome.Settings-appearance.svg cs-cat-appearance.svg
org.gnome.Settings-applications.svg applications-other.svg
org.gnome.Settings-bluetooth.svg ../../devices/scalable/bluetooth.svg
org.gnome.Settings-camera-access.svg ../../devices/scalable/camera-web.svg
org.gnome.Settings-color.svg preferences-color.svg
org.gnome.Settings-device-diagnostics.svg preferences-system-network-remote.svg
org.gnome.Settings-device-security.svg ../../status/32/security-high.svg
org.gnome.Settings-display.svg ../../devices/scalable/video-display.svg
org.gnome.Settings-keyboard.svg preferences-desktop-keyboard-shortcuts.svg
org.gnome.Settings-location-access.svg find-location.svg
org.gnome.Settings-mobile-network.svg network-workgroup.svg
org.gnome.Settings-mouse.svg ../../devices/scalable/input-mouse.svg
org.gnome.Settings-multitasking.svg preferences-system-windows.svg
org.gnome.Settings-network-proxy.svg preferences-system-network-proxy.svg
org.gnome.Settings-network.svg preferences-system-network-ethernet.svg
org.gnome.Settings-notifications.svg preferences-system-notifications.svg
org.gnome.Settings-online-accounts.svg preferences-desktop-user.svg
org.gnome.Settings-power.svg preferences-system-power.svg
org.gnome.Settings-printers.svg csd-print-notifications.svg
org.gnome.Settings-privacy.svg preferences-system-firewall.svg
org.gnome.Settings-region.svg preferences-desktop-locale.svg
org.gnome.Settings-remote-desktop.svg remote-desktop.svg
org.gnome.Settings-screen-lock.svg preferences-system-login.svg
org.gnome.Settings-search.svg system-search.svg
org.gnome.Settings-sharing.svg ../../places/scalable/folder-publicshare.svg
org.gnome.Settings-sound.svg multimedia-volume-control.svg
org.gnome.Settings-system.svg system-settings.svg
org.gnome.Settings-thunderbolt-access.svg thunderbolt.svg
org.gnome.Settings-time.svg org.xfce.panel.clock.svg
org.gnome.Settings-trash-file-history.svg ../../places/scalable/folder-trash.svg
org.gnome.Settings-users.svg system-users.svg
org.gnome.Settings-wacom.svg cs-tablet.svg
org.gnome.Settings-wellbeing.svg org.xfce.panel.clock.svg
system-update.svg system-software-update.svg
ALIASES
}
apply_icon_fixups Win11
apply_icon_fixups Win11-dark

# Light/dark alias themes: Ubuntu switches Yaru-blue <-> Yaru-blue-dark
# with the colour scheme; the aliases add Win11 on top of Yaru.
# Stock Yaru-blue dirs are replaced by alias-only dirs on purpose:
# their own icon files would shadow Win11 in the lookup order.
for spec in 'Yaru-blue Win11,Yaru Win11 for Ubuntu Blue (light)' \
            'Yaru-blue-dark Win11-dark,Yaru-dark Win11 for Ubuntu Blue (dark)'; do
  read -r alias_name alias_inherits alias_display <<< "$spec"
  alias_dir="$target/usr/share/icons/$alias_name"
  rm -rf -- "$alias_dir"
  mkdir -p -- "$alias_dir"
  {
    printf '[Icon Theme]\n'
    printf 'Name=%s\n' "$alias_display"
    printf 'Inherits=%s\n' "$alias_inherits"
    printf 'Directories=\n'
  } > "$alias_dir/index.theme"
done
chroot "$target" gtk-update-icon-cache -f /usr/share/icons/Win11
chroot "$target" gtk-update-icon-cache -f /usr/share/icons/Win11-dark
if [[ -n $icons_cache_dir && -d /work ]]; then
  rm -rf -- "$icons_cache_dir"
  mkdir -p -- "$icons_cache_dir"
  for theme in Win11 Win11-dark Yaru-blue Yaru-blue-dark; do
    cp -a -- "$target/usr/share/icons/$theme" "$icons_cache_dir/$theme"
  done
fi
fi
echo "[timing] ui icons: $(( $(date +%s) - ui_t0 ))s"

ui_t0=$(date +%s)
# Text-logo PNGs at build time (187x72, the stock ubuntu-logo-text size;
# the dark PNG is the Plymouth watermark size for the deferred boot-screen
# phase). SVG sources arrive via overlay/usr/share/pixmaps/.
for variant in boss-logo-text boss-logo-text-dark; do
  chroot "$target" rsvg-convert -w 187 -h 72 \
    "/usr/share/pixmaps/$variant.svg" -o "/usr/share/pixmaps/$variant.png"
done

# Several consumers hardcode the stock pixmaps paths (gnome-control-center
# About loads ubuntu-logo-text[-dark].svg directly; the Plymouth spinner
# watermark symlinks to ubuntu-logo-text-dark.png), so replacing only by
# reference is not enough there. Divert those base-files files (like
# /etc/os-release in install.sh, so package updates keep ours) and put
# the BOSS content at the stock paths as well.
divert_pixmap() {
  local stock_path=$1 source_file=$2
  # Minimal targets may lack the stock file entirely (e.g. deb
  # postinst on a stripped system): just place our file.
  if [[ ! -e $target$stock_path && ! -L $target$stock_path ]]; then
    mkdir -p -- "$(dirname -- "$target$stock_path")"
    cp -- "$source_file" "$target$stock_path"
    return 0
  fi
  local truename
  truename=$(chroot "$target" dpkg-divert --truename "$stock_path")
  case "$truename" in
    "$stock_path") chroot "$target" dpkg-divert --local --add --rename --divert "$stock_path.bogdanov-stock" "$stock_path" ;;
    "$stock_path.bogdanov-stock") ;;
    *) echo "Conflicting diversion for $stock_path: $truename" >&2; return 1 ;;
  esac
  cp -- "$source_file" "$target$stock_path"
}
divert_pixmap /usr/share/pixmaps/ubuntu-logo.svg "$target/usr/share/pixmaps/boss-logo.svg"
divert_pixmap /usr/share/pixmaps/ubuntu-logo-text.svg "$target/usr/share/pixmaps/boss-logo-text.svg"
divert_pixmap /usr/share/pixmaps/ubuntu-logo-text-dark.svg "$target/usr/share/pixmaps/boss-logo-text-dark.svg"
divert_pixmap /usr/share/pixmaps/ubuntu-logo-text.png "$target/usr/share/pixmaps/boss-logo-text.png"
divert_pixmap /usr/share/pixmaps/ubuntu-logo-text-dark.png "$target/usr/share/pixmaps/boss-logo-text-dark.png"

# Distributor icon in the stock Yaru theme: PNG sizes generated from
# distributor-logo.svg at build time, symbolic variant replaces the
# stock file. (The full Plymouth theme is a later phase; only its
# BGRT fallback image switches to the BOSS mark now.)
for spec in '16x16 16' '22x22 22' '24x24 24' '32x32 32' '48x48 48' '256x256 256' \
            '16x16@2x 32' '24x24@2x 48' '32x32@2x 64' '48x48@2x 96' '256x256@2x 512'; do
  read -r size_dir px <<< "$spec"
  # A minimal target may lack the Yaru directories entirely; the
  # installed Ubuntu Desktop always has them, live mode included.
  mkdir -p -- "$target/usr/share/icons/Yaru/$size_dir/places"
  chroot "$target" rsvg-convert -w "$px" -h "$px" \
    /usr/share/pixmaps/distributor-logo.svg \
    -o "/usr/share/icons/Yaru/$size_dir/places/distributor-logo.png"
done
mkdir -p -- "$target/usr/share/icons/Yaru/scalable/places" "$target/usr/share/plymouth/themes/spinner"
cp -- "$target/usr/share/pixmaps/distributor-logo-symbolic.svg" \
  "$target/usr/share/icons/Yaru/scalable/places/distributor-logo-symbolic.svg"
# Colored scalable distributor logo for large-size lookups that
# would otherwise fall back to the monochrome symbolic raccoon.
cp -- "$target/usr/share/pixmaps/boss-logo.svg" \
  "$target/usr/share/icons/Yaru/scalable/places/distributor-logo.svg"
# Themed ubuntu-mascot-light/-dark icons for any surface loading
# them by name. Note: the gnome-initial-setup welcome page (360px
# icon) uses a GResource built into its binary and wins over the
# theme — verified in a VM 2026-12-11, the stock raccoon there is a
# documented limitation (see STEP.md), not fixed by these copies.
cp -- "$target/usr/share/pixmaps/boss-logo.svg" \
  "$target/usr/share/icons/Yaru/scalable/places/ubuntu-mascot-light.svg"
cp -- "$target/usr/share/pixmaps/boss-logo.svg" \
  "$target/usr/share/icons/Yaru/scalable/places/ubuntu-mascot-dark.svg"
# Icon cache is cosmetic: tolerate a missing theme index on
# stripped targets instead of failing the whole install/postinst.
chroot "$target" gtk-update-icon-cache -f /usr/share/icons/Yaru || true
chroot "$target" rsvg-convert -w 128 -h 128 \
  /usr/share/pixmaps/boss-logo.svg \
  -o /usr/share/plymouth/themes/spinner/bgrt-fallback.png
echo "[timing] ui logos+distributor+fallback: $(( $(date +%s) - ui_t0 ))s"

# Schema defaults: greeter cursor + Bogdanov wallpapers for the desktop,
# lock screen and greeter (replacing the stock Ubuntu pictures for new
# users) + login-screen BOSS logo + Ptyxis terminal palette (GNOME,
# replacing Ubuntu's palette default; profiles created on first launch
# read the palette from this schema default, explicit user choices in
# dconf still win). Plymouth watermark and distributor icon arrive
# with the deferred boot-screen phase.
schemas="$target/usr/share/glib-2.0/schemas"
mkdir -p -- "$schemas"
# Tracked source of truth lives in overlay/; install.sh's overlay
# copy (or the bogdanov-os deb payload) may already have placed it.
if [[ -f $repo_dir/overlay/usr/share/glib-2.0/schemas/99_bogdanov.gschema.override ]]; then
  cp -- "$repo_dir/overlay/usr/share/glib-2.0/schemas/99_bogdanov.gschema.override" "$schemas/99_bogdanov.gschema.override"
fi
chroot "$target" glib-compile-schemas /usr/share/glib-2.0/schemas
chroot "$target" dconf update

mkdir -p -- "$target/usr/share/bogdanov-os"
{
  printf 'cursor-theme\tYaru-White (boss-cursor), stock size 24\n'
  printf 'extension\tarcmenu@arcmenu.com 74 (EGO tag 75483)\n'
  printf 'extension\tjust-perfection-desktop@just-perfection 38 (EGO tag 79677)\n'
  printf 'extension\tall-in-one-clipboard@NiffirgkcaJ.github.com 31 (EGO tag 75818, GPL-3 LICENSE installed)\n'
  printf 'extension\tboss@bogdanov-os (repo extensions/boss@bogdanov-os)\n'
  printf 'application\topencode-desktop 2.5.1 (official .deb, SHA-256 verified, dock-pinned)\n'
  printf 'wine-components\tmono 11.3.0 + gecko 2.47.4 (dl.winehq.org MSI, SHA-256 verified, silent first-run install)\n'
  printf 'icons\tWin11+Win11-dark a5b460a (GPL-3) + Yaru-blue aliases + COOKBOOK fixups\n'
  printf 'wallpapers\tbogdanov-wallpaper-light.jpg + bogdanov-wallpaper-dark.jpg (1672x941 JPEG q95)\n'
  printf 'logos\tboss-logo.svg + boss-logo-text{,-dark}.svg in pixmaps, PNGs generated at build (187x72); stock ubuntu-logo* paths diverted to same content\n'
  printf 'distributor\tYaru places/distributor-logo.png generated from distributor-logo.svg (16..256 + @2x), symbolic replaced; Plymouth bgrt-fallback.png from boss-logo.svg (128x128)\n'
  printf 'terminal-palette\tgnome (Ptyxis Profile schema default via 99_bogdanov.gschema.override, overrides Ubuntu 10_* default)\n'
  printf 'run-dialog\tBOS Super+R/Alt+F2 Windows-style dialog + /usr/local/bin wrappers (taskmgr/cmd/cmd.exe/explorer/notepad/regedit/control/diskmgmt.msc/appwiz.cpl/tracert/ipconfig)\n'
  printf 'pins\tdock Firefox/Files/Ptyxis/Writer/AppCenter/Calculator; Start 12 per research/topapps/pinned-apps.md; Help unpinned\n'
} > "$target/usr/share/bogdanov-os/ui.txt"
echo "BOSS UI defaults applied in $target."
