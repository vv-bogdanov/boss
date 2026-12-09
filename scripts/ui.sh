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
printf 'cursor-theme\tyaru-white size32 (bos-cursor)\n' > "$target/usr/share/bogdanov-os/ui.txt"
echo "Bogdanov UI defaults applied in $target."
