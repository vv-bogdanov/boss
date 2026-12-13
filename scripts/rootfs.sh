#!/usr/bin/env bash
# Runs only inside the builder's private mount namespace. /source is read-only.
set -euo pipefail
umask 022
cd /work
# Pinned versions/hashes shared with ui.sh (verify gates below).
# shellcheck source=scripts/pins.sh
source "$(dirname -- "$0")/pins.sh"
cleanup() { umount -R /work/root 2>/dev/null || true; }
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
cleanup
rm -rf root upper overlay-work casper prev-root delta-dir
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

# Post-install gate: fail this root before it is compressed/packed
# into the ISO if the customization did not land as intended.
verify_root() {
  local kind=$1 r=/work/root
  fail() { echo "[verify] FAIL root $kind: $1" >&2; exit 1; }
  grep -q '^NAME="Bogdanov OS"$' "$r/etc/os-release" || fail 'os-release NAME'
  grep -q '^PRETTY_NAME="Bogdanov OS Suite (BOSS)"$' "$r/etc/os-release" || fail 'os-release PRETTY_NAME'
  grep -q '^VERSION="26.04.1 LTS (BOSS)"$' "$r/etc/os-release" || fail 'os-release VERSION codename'
  grep -q '^VERSION_CODENAME=resolute$' "$r/etc/os-release" || fail 'os-release VERSION_CODENAME'
  grep -q '^ID=ubuntu$' "$r/etc/os-release" || fail 'os-release ID'
  grep -q '^LOGO="boss-logo"$' "$r/etc/os-release" || fail 'os-release LOGO'
  test -f "$r/etc/dconf/db/local" || fail 'dconf local db not compiled'
  grep -q '^system-db:local$' "$r/etc/dconf/profile/user" || fail 'dconf profile user'
  grep -q '^system-db:local$' "$r/etc/dconf/profile/ubuntu" || fail 'dconf profile ubuntu'
  grep -aq 'bogdanov-wallpaper-light' "$r/usr/share/glib-2.0/schemas/gschemas.compiled" || fail 'gschemas.compiled without wallpaper overrides'
  check_ext_version() {
    local uuid=$1 want got
    want=$(while IFS=$'\t' read -r _entry_kind rest; do case $rest in "$uuid "*) echo "$rest" | awk '{print $2}';; esac; done < "$r/usr/share/bogdanov-os/ui.txt")
    got=$(grep -o '"version": *[0-9]*' "$r/usr/share/gnome-shell/extensions/$uuid/metadata.json" | grep -o '[0-9]*')
    [[ -n $want && $got == "$want" ]] || fail "$uuid version (manifest ${want:-none} != metadata ${got:-none})"
  }
  check_ext_version arcmenu@arcmenu.com
  check_ext_version just-perfection-desktop@just-perfection
  check_ext_version all-in-one-clipboard@NiffirgkcaJ.github.com
  grep -q '"uuid": "boss@bogdanov-os"' "$r/usr/share/gnome-shell/extensions/boss@bogdanov-os/metadata.json" || fail 'boss metadata'
  test -x "$r/opt/OpenCode/ai.opencode" || fail 'opencode desktop binary'
  test -s "$r/usr/share/wine/mono/wine-mono-$WINE_MONO_VERSION-x86.msi" || fail 'wine mono MSI'
  test -s "$r/usr/share/wine/gecko/wine-gecko-$WINE_GECKO_VERSION-x86_64.msi" || fail 'wine gecko x86_64 MSI'
  test -s "$r/usr/share/wine/gecko/wine-gecko-$WINE_GECKO_VERSION-x86.msi" || fail 'wine gecko x86 MSI'
  grep -q '^Exec=/opt/OpenCode/ai.opencode' "$r/usr/share/applications/ai.opencode.desktop.desktop" || fail 'opencode desktop entry'
  test -f "$r/usr/share/gnome-shell/extensions/all-in-one-clipboard@NiffirgkcaJ.github.com/LICENSE" || fail 'aio LICENSE missing'
  for wrapper in taskmgr cmd cmd.exe explorer notepad regedit control diskmgmt.msc appwiz.cpl tracert ipconfig dir cls copy move ren md rd findstr where ver path tasklist calc edit del erase netstat route arp boss-alias-notice; do
    test -x "$r/usr/local/bin/$wrapper" || fail "$wrapper wrapper missing"
  done
  for ext in arcmenu@arcmenu.com just-perfection-desktop@just-perfection all-in-one-clipboard@NiffirgkcaJ.github.com boss@bogdanov-os; do
    test -f "$r/usr/share/gnome-shell/extensions/$ext/schemas/gschemas.compiled" || fail "schemas not compiled: $ext"
  done
  test -e "$r/usr/share/icons/Yaru-White/cursors/default" || fail 'cursor symlink'
  test -s "$r/usr/share/backgrounds/bogdanov-wallpaper-light.jpg" || fail 'wallpaper light'
  test -s "$r/usr/share/backgrounds/bogdanov-wallpaper-dark.jpg" || fail 'wallpaper dark'
  grep -q 'boss-logo-text-dark.svg' "$r/usr/share/glib-2.0/schemas/99_bogdanov.gschema.override" || fail 'login-screen logo override'
  grep -q "palette='gnome'" "$r/usr/share/glib-2.0/schemas/99_bogdanov.gschema.override" || fail 'terminal palette override'
  grep -q 'dl.winehq.org' "$r/etc/apt/apt.conf.d/90-bogdanov-unattended-upgrades" || fail 'unattended-upgrades drop-in'
  grep -q 'ubuntu-logo-text-dark.svg' "$r/var/lib/dpkg/diversions" || fail 'pixmaps diversion'
  grep -q '^winehq-stable' "$r/usr/share/bogdanov-os/packages.txt" || fail 'packages manifest'
  test ! -e "$r/usr/sbin/policy-rc.d" || fail 'policy-rc.d leftover'
  test ! -e "$r/var/tmp/bogdanov-ui" || fail 'staging leftover'
  echo "[verify] root $kind OK"
}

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
  verify_root "$kind"
  if [[ $kind == *.live ]]; then
    # Regenerate the Live initrd so Plymouth picks up the BOSS watermark
    # and fallback image; the stock casper/initrd has the Ubuntu ones
    # baked in at image build time. media.py swaps this file in for
    # casper/initrd during finish.
    for module_dir in root/lib/modules/*/; do kver=${module_dir%/}; kver=${kver##*/}; break; done
    mount -t proc proc root/proc
    mount --rbind /dev root/dev
    mount --rbind /sys root/sys
    chroot root update-initramfs -c -k "$kver"
    cp "root/boot/initrd.img-$kver" /work/initrd-boss.img
    # Casper matches conf/uuid.conf inside the initrd against
    # .disk/casper-uuid-generic on the medium; the hook above generates
    # a fresh UUID (CASPER_GENERATE_UUID=1 in the live root), so the
    # stock ISO uuid would reject our medium ("Unable to find a medium
    # containing a live file system"). Extract the generated UUID for
    # media.py/iso.ts to place on the ISO.
    chroot root unmkinitramfs "/boot/initrd.img-$kver" /tmp/boss-initrd
    cp root/tmp/boss-initrd/conf/uuid.conf /work/casper-uuid-generic
    rm -rf root/tmp/boss-initrd
    umount -R root/sys
    umount root/proc
    umount -R root/dev
  fi
  umount root/var/lib/apt/lists
  umount root/var/cache/apt/archives
  chroot root apt-get clean
  # Format string for dpkg-query in the target root, not shell expansion.
  # shellcheck disable=SC2016
  chroot root dpkg-query -W --showformat='${Package} ${Version}\n' > "casper/$kind.manifest"
  du -sx --block-size=1 root | cut -f1 > "casper/$kind.size"
  root_t0=$(date +%s)
  # Layered emission (roots arrive parent-first from media.py): the
  # first root is the full base image; every later root becomes a
  # delta over the previous merged root, built by delta.py from the
  # /work/prev-root snapshot of that previous root (whiteouts for
  # deletions). zstd level 3 measured 2026-12-10 on the minimal
  # layer: 43% faster than level 6 for +3% size.
  squash_opts=(-noappend -no-progress -processors "$(nproc)" -comp zstd -Xcompression-level 3 -wildcards -e 'dev/*' 'proc/*' 'sys/*' 'run/*' 'tmp/*')
  rsync_excludes=(--exclude='/dev/*' --exclude='/proc/*' --exclude='/sys/*' --exclude='/run/*' --exclude='/tmp/*')
  if [[ ! -d /work/prev-root ]]; then
    mksquashfs root "casper/$kind.squashfs" "${squash_opts[@]}"
    mkdir -p /work/prev-root
    rsync -aHAX "${rsync_excludes[@]}" root/ /work/prev-root/
  else
    rm -rf /work/delta-dir
    mkdir -p /work/delta-dir
    python3 /project/scripts/delta.py /work/prev-root /work/root /work/delta-dir
    mksquashfs /work/delta-dir "casper/$kind.squashfs" "${squash_opts[@]}"
    rsync -aHAX --delete "${rsync_excludes[@]}" root/ /work/prev-root/
  fi
  # Retain the merged root snapshot for the overlay-only refresh
  # fast path (scripts/refresh-overlay.sh); prev-root == merged now.
  mkdir -p "/work/snapshots/$kind"
  rsync -aHAX "${rsync_excludes[@]}" /work/prev-root/ "/work/snapshots/$kind/"
  echo "[timing] root $kind squashfs: $(( $(date +%s) - root_t0 ))s"
  umount root
  rm -rf upper overlay-work
done < /work/roots.txt
# Overlay file manifest for the refresh fast path's deletion diff.
(cd /project/overlay && find . -type f ! -path './*__pycache__*' ! -name '*.pyc' | sort) > /work/overlay-manifest.txt
python3 /project/scripts/media.py finish
chown -R "$1:$2" /work/casper /work/grub /work/disk-info /work/sources.json /work/casper-uuid-generic /work/snapshots /work/overlay-manifest.txt
