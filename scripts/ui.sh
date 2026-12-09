#!/usr/bin/env bash
# Apply Bogdanov UI defaults to a target Ubuntu root filesystem.
# Invoked by install.sh after it has copied overlay/ and installed APT
# packages. Runs outside the chroot (file operations under "$target")
# and drops into the chroot only for glib-compile-schemas/dconf.
# Safe to rerun: managed directories are replaced, defaults stay unlocked.
set -euo pipefail
if [[ $# != 1 ]]; then
  echo 'Usage: scripts/ui.sh /absolute/path/to/target-rootfs' >&2
  exit 2
fi
script_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
repo_dir=$(dirname -- "$script_dir")
target=$(realpath -e -- "$1")
if [[ $target == / || ! -f $target/usr/lib/os-release ]]; then
  echo 'Refusing host root or a target without usr/lib/os-release.' >&2
  exit 2
fi

stage_root="$target/var/tmp/bogdanov-ui"
trap 'rm -rf -- "$stage_root"' EXIT

# Download a pinned file and verify its SHA-256 (python3 stdlib only;
# the builder container has python3 but no curl). Retries cover
# transient mirror/network failures.
fetch() {
  python3 - "$1" "$2" "$3" <<'PY'
import hashlib, sys, time, urllib.request
url, dest, want = sys.argv[1:4]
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
  fetch "https://extensions.gnome.org/download-extension/$uuid.shell-extension.zip?version_tag=$tag" "$archive" "$sha"
  rm -rf -- "$dest"
  unpack_zip "$archive" "$dest"
  rm -f -- "$archive"
  if [[ -d $dest/schemas ]]; then
    chroot "$target" glib-compile-schemas "/usr/share/gnome-shell/extensions/$uuid/schemas"
  fi
}

install_extension 'arcmenu@arcmenu.com' 75483 'ef414c90dcb5f2b0c6ccb5f8e59fd9963c584789d3d8d26740ddb731100c4b40'
install_extension 'just-perfection-desktop@just-perfection' 79677 'ed221318cc0b652d7aabad9dbdebe9f2c4e6e13003b37b601b8c6556fb8294c3'
install_extension 'all-in-one-clipboard@NiffirgkcaJ.github.com' 75818 '0ea9ce32f02320fc70ac40342b7b361d78dca608b90fa485e0e15f50b928ab23'
# The AIO EGO zip ships no LICENSE; install the pinned upstream GPL-3 text.
fetch 'https://raw.githubusercontent.com/NiffirgkcaJ/all-in-one-clipboard/main/LICENSE' \
  "$target/usr/share/gnome-shell/extensions/all-in-one-clipboard@NiffirgkcaJ.github.com/LICENSE" \
  '3972dc9744f6499f0f9b2dbf76696f2ae7ad8af9b23dde66d6af86c9dfb36986'

# BOS itself, copied from the single source of truth in extensions/
# (the dev loader/watcher in scripts/bos-watch.mjs is host-only).
bos_dest="$target/usr/share/gnome-shell/extensions/bos@bogdanov-os"
rm -rf -- "$bos_dest"
mkdir -p -- "$(dirname -- "$bos_dest")"
cp -a -- "$repo_dir/extensions/bos@bogdanov-os" "$bos_dest"
chroot "$target" glib-compile-schemas '/usr/share/gnome-shell/extensions/bos@bogdanov-os/schemas'

# Mouse cursors (bos-cursor/ in this repository; CC-BY-SA-4.0 notices
# are copied along with each theme). The stock-named Yaru theme is not
# copied: Ubuntu already ships it under the same name. cp -a preserves
# the themes' symlinks (default, hashed names, resize arrows), which
# the overlay copy in install.sh would skip.
for theme in yaru-white 'Yaru Inverted'; do
  destination="$target/usr/share/icons/$theme"
  rm -rf -- "$destination"
  mkdir -p -- "$(dirname -- "$destination")"
  cp -a -- "$repo_dir/bos-cursor/themes/$theme" "$destination"
done

# Greeter cursor only for now; wallpaper/GDM-logo keys arrive with the
# deferred rebranding phase (see ребрендинг/COOKBOOK.md).
schemas="$target/usr/share/glib-2.0/schemas"
mkdir -p -- "$schemas"
cat > "$schemas/99_bogdanov.gschema.override" <<'EOF'
# Bogdanov schema overrides (higher number wins over Ubuntu 10_* defaults).
[org.gnome.desktop.interface:GNOME-Greeter]
cursor-theme='yaru-white'
EOF
chroot "$target" glib-compile-schemas /usr/share/glib-2.0/schemas
chroot "$target" dconf update

mkdir -p -- "$target/usr/share/bogdanov-os"
{
  printf 'cursor-theme\tyaru-white size32 (bos-cursor)\n'
  printf 'extension\tarcmenu@arcmenu.com 74 (EGO tag 75483)\n'
  printf 'extension\tjust-perfection-desktop@just-perfection 38 (EGO tag 79677)\n'
  printf 'extension\tall-in-one-clipboard@NiffirgkcaJ.github.com 31 (EGO tag 75818, GPL-3 LICENSE installed)\n'
  printf 'extension\tbos@bogdanov-os (repo extensions/bos@bogdanov-os)\n'
} > "$target/usr/share/bogdanov-os/ui.txt"
echo "Bogdanov UI defaults applied in $target."
