#!/usr/bin/env bash
# Private container mounts for install.sh; restore every temporary file on error.
set -euo pipefail
target=$(realpath -e -- "$1")
[[ $target != / && -f $target/usr/lib/os-release ]] || exit 2
backup=$(mktemp -d)
cleanup() {
  if [[ -e $backup/cdrom.sources ]]; then cp -a "$backup/cdrom.sources" "$target/etc/apt/sources.list.d/cdrom.sources"; fi
  if [[ -e $backup/resolv || -L $backup/resolv ]]; then
    rm -f "$target/etc/resolv.conf"
    cp -a "$backup/resolv" "$target/etc/resolv.conf"
  fi
  if [[ -e $backup/policy-ready ]]; then
    rm -f "$target/usr/sbin/policy-rc.d"
    if [[ -e $backup/policy || -L $backup/policy ]]; then cp -a "$backup/policy" "$target/usr/sbin/policy-rc.d"; fi
  fi
  umount -R "$target/sys" 2>/dev/null || true
  umount "$target/proc" 2>/dev/null || true
  umount -R "$target/dev" 2>/dev/null || true
  rm -rf "$backup"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
mount --rbind /dev "$target/dev"
mount --make-rslave "$target/dev"
mount -t proc proc "$target/proc"
mount --rbind /sys "$target/sys"
mount --make-rslave "$target/sys"
cp -a "$target/etc/resolv.conf" "$backup/resolv"
rm "$target/etc/resolv.conf"
cp /etc/resolv.conf "$target/etc/resolv.conf"
if [[ -e $target/usr/sbin/policy-rc.d || -L $target/usr/sbin/policy-rc.d ]]; then
  cp -a "$target/usr/sbin/policy-rc.d" "$backup/policy"
fi
touch "$backup/policy-ready"
printf '#!/bin/sh\nexit 101\n' > "$target/usr/sbin/policy-rc.d"
chmod 755 "$target/usr/sbin/policy-rc.d"
# The source media is not mounted at /cdrom inside an offline target chroot.
if [[ -f $target/etc/apt/sources.list.d/cdrom.sources ]]; then
  mv "$target/etc/apt/sources.list.d/cdrom.sources" "$backup/cdrom.sources"
fi
bash /project/install.sh --root "$target"
