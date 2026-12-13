#!/usr/bin/env bash
# Overlay-only refresh fast path (builder): re-applies the current
# overlay/ onto the retained merged-root snapshots from the last
# full build and re-emits the layered squashfs chain, skipping the
# expensive apt/Wine installation per root. Triggered by
# builder.ts when only overlay/** inputs changed since the stamp;
# anything else falls back to the full rootfs.sh build. Runs only
# inside the builder container (root, /work = work/rootfs bind).
set -euo pipefail
cd /work

python3 /project/scripts/media.py prepare
[[ -f /work/overlay-manifest.txt ]] || { echo '[refresh] overlay-manifest.txt missing; run a full build first.' >&2; exit 2; }

cur_list=$(mktemp)
trap 'rm -f -- "$cur_list"' EXIT
(cd /project/overlay && find . -type f ! -path './*__pycache__*' ! -name '*.pyc' | sort) > "$cur_list"
deletions=$(comm -23 /work/overlay-manifest.txt "$cur_list" || true)

regen_live_initrd() {
  local r=$1 kver module_dir
  for module_dir in "$r"/lib/modules/*/; do kver=${module_dir%/}; kver=${kver##*/}; break; done
  mount -t proc proc "$r/proc"
  mount --rbind /dev "$r/dev"
  mount --rbind /sys "$r/sys"
  chroot "$r" update-initramfs -c -k "$kver"
  cp "$r/boot/initrd.img-$kver" /work/initrd-boss.img
  chroot "$r" unmkinitramfs "/boot/initrd.img-$kver" /tmp/boss-initrd
  cp "$r/tmp/boss-initrd/conf/uuid.conf" /work/casper-uuid-generic
  rm -rf "$r/tmp/boss-initrd"
  umount -R "$r/sys"
  umount "$r/proc"
  umount -R "$r/dev"
}

squash_opts=(-noappend -no-progress -processors "$(nproc)" -comp zstd -Xcompression-level 3 -wildcards -e 'dev/*' 'proc/*' 'sys/*' 'run/*' 'tmp/*')
find casper -mindepth 1 -delete 2>/dev/null || true
prev_snap=""
while read -r kind leaf; do
  snap="/work/snapshots/$kind"
  [[ -d $snap ]] || { echo "[refresh] snapshot missing for $kind; run a full build." >&2; exit 2; }
  if [[ -n $deletions ]]; then
    while IFS= read -r rel; do
      [[ -n $rel ]] && rm -f -- "$snap/${rel#./}"
    done <<< "$deletions"
  fi
  rsync -a --exclude='__pycache__' --exclude='*.pyc' /project/overlay/ "$snap/"
  rm -rf -- "$snap/var/tmp/bogdanov-ui"
  root_t0=$(date +%s)
  BOSS_UI_SKIP_APT=1 bash /project/scripts/ui.sh "$snap"
  echo "[timing] refresh $kind ui: $(( $(date +%s) - root_t0 ))s"
  if [[ $kind == *.live ]]; then
    regen_live_initrd "$snap"
  fi
  mkdir -p casper
  chroot "$snap" dpkg-query -W --showformat='${Package} ${Version}\n' > "casper/$kind.manifest"
  du -sx --block-size=1 "$snap" | cut -f1 > "casper/$kind.size"
  root_t0=$(date +%s)
  if [[ -z $prev_snap ]]; then
    mksquashfs "$snap" "casper/$kind.squashfs" "${squash_opts[@]}"
  else
    rm -rf /work/delta-dir
    mkdir -p /work/delta-dir
    python3 /project/scripts/delta.py "$prev_snap" "$snap" /work/delta-dir
    mksquashfs /work/delta-dir "casper/$kind.squashfs" "${squash_opts[@]}"
  fi
  echo "[timing] refresh $kind squashfs: $(( $(date +%s) - root_t0 ))s"
  prev_snap=$snap
done < /work/roots.txt

cp -- "$cur_list" /work/overlay-manifest.txt
python3 /project/scripts/media.py finish
chown -R "$1:$2" /work/casper /work/grub /work/disk-info /work/sources.json /work/casper-uuid-generic /work/snapshots /work/overlay-manifest.txt
echo "[refresh] done"
