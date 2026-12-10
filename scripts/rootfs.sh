#!/usr/bin/env bash
# Runs only inside the builder's private mount namespace. /source is read-only.
set -euo pipefail
umask 022
cd /work
cleanup() { umount -R /work/root 2>/dev/null || true; }
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
cleanup
rm -rf root upper overlay-work casper
mkdir -p layers root casper

# Casper and Subiquity use dot-separated parent layers. Resolve them from the
# authenticated image rather than assuming a monolithic filesystem.squashfs.
# Extracted layers are cached across rebuilds: the stamp covers the layer
# list and each source squashfs size (the source ISO itself is pinned by
# SHA-256 in config.json and verified in preload).
stage_t0=$(date +%s)
python3 /project/scripts/media.py prepare
layers_stamp=$({ cat layers.txt; while read -r layer; do stat -c '%n %s' "/source/casper/$layer.squashfs"; done < layers.txt; } | sha256sum | cut -d' ' -f1)
layers_complete=1
while read -r layer; do
  [[ -d /work/layers/$layer ]] || layers_complete=0
done < layers.txt
if [[ $layers_complete == 1 && -f /work/layers/.stamp && $(cat /work/layers/.stamp) == "$layers_stamp" ]]; then
  echo "[timing] unsquash layers: 0s (cached)"
else
  find /work/layers -mindepth 1 -maxdepth 1 ! -name .stamp -exec rm -rf {} +
  while read -r layer; do
    unsquashfs -no-progress -processors "$(nproc)" -d "/work/layers/$layer" "/source/casper/$layer.squashfs"
  done < layers.txt
  printf '%s' "$layers_stamp" > layers/.stamp
  echo "[timing] unsquash layers: $(( $(date +%s) - stage_t0 ))s"
fi

while read -r kind leaf; do
  mkdir -p upper overlay-work
  lower=''
  while :; do
    lower+="${lower:+:}/work/layers/$leaf"
    [[ $leaf == *.* ]] || break
    leaf=${leaf%.*}
  done
  mount -t overlay overlay -o "lowerdir=$lower,upperdir=/work/upper,workdir=/work/overlay-work" /work/root
  mkdir -p /work/apt-archives /work/apt-lists
  mount --bind /work/apt-archives root/var/cache/apt/archives
  mount --bind /work/apt-lists root/var/lib/apt/lists
  root_t0=$(date +%s)
  bash /project/scripts/components.sh /work/root
  echo "[timing] root $kind install: $(( $(date +%s) - root_t0 ))s"
  umount root/var/lib/apt/lists
  umount root/var/cache/apt/archives
  chroot root apt-get clean
  chroot root dpkg-query -W --showformat='${Package} ${Version}\n' > "casper/$kind.manifest"
  du -sx --block-size=1 root | cut -f1 > "casper/$kind.size"
  root_t0=$(date +%s)
  # zstd level 3 measured 2026-12-10 on the minimal layer: 43% faster
  # than level 6 for +3% size; speed matters more than the last bytes.
  mksquashfs root "casper/$kind.squashfs" -noappend -no-progress -processors "$(nproc)" -comp zstd -Xcompression-level 3 \
    -wildcards -e 'dev/*' 'proc/*' 'sys/*' 'run/*' 'tmp/*'
  echo "[timing] root $kind squashfs: $(( $(date +%s) - root_t0 ))s"
  umount root
  rm -rf upper overlay-work
done < /work/roots.txt
python3 /project/scripts/media.py finish
chown -R "$1:$2" /work/casper /work/grub /work/disk-info /work/sources.json
