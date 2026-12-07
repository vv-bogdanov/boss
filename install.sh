#!/usr/bin/env bash
set -euo pipefail
if [[ $# != 2 || $1 != --root ]]; then
  echo 'Usage: ./install.sh --root /absolute/path/to/target-rootfs' >&2
  echo 'PoC: applies the overlay only; does not install the complete MVP package set.' >&2
  exit 2
fi
script_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
target=$(realpath -e -- "$2")
if [[ $target == / || ! -f $target/etc/os-release ]]; then
  echo 'Refusing host root or a target without etc/os-release.' >&2
  exit 2
fi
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
  if [[ ! -e $destination && ! -L $destination ]]; then
    cp -- "$source" "$destination"
  fi
done < <(find "$script_dir/overlay" -type f -print0)
echo "PoC overlay applied to $target; existing files preserved."
