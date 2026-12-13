#!/usr/bin/env bash
# Build the online-installer source tarball and its SHA-256 file in
# output/. The tarball is what install.sh (online bootstrap mode)
# downloads and verifies; publish both files as GitHub Release
# assets and put the printed checksum into install.sh
# (TARBALL_SHA256) for the same release version. Safe to rerun.
set -euo pipefail
script_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
cd -- "$(dirname -- "$script_dir")"

version=${1:-}
if [[ -z $version ]]; then
  version=$(python3 -c 'import json; print(json.load(open("package.json"))["version"])' 2>/dev/null || sed -n 's/.*"version": *"\([^"]*\)".*/\1/p' package.json | head -1)
fi
[[ -n $version ]] || { echo 'Cannot determine release version (pass it as the first argument).' >&2; exit 2; }

if ! git diff --quiet HEAD --; then
  echo 'Refusing: tracked tree is dirty. Commit first (the tarball is built from HEAD).' >&2
  exit 2
fi

name="bogdanov-os-${version}-source.tar.gz"
mkdir -p output
# Reproducible archive from the tracked tree only: `git archive HEAD`
# never includes ignored local files (upstream vendor clone, IDE
# state, review artifacts), so the SHA-256 pinned in install.sh
# matches a tarball built anywhere (CI included) from the same
# commit. The pin line in the staged install.sh is normalized to
# empty before archiving: the extracted copy runs in apply mode and
# never reads the pin, and normalizing keeps the checksum stable
# whether or not the pin commit has landed yet. Sorted entries,
# release-date mtimes, fixed ownership and a headerless gzip stream
# keep the bytes identical. Override the timestamp with
# SOURCE_DATE_EPOCH.
# Epoch: the release date from CHANGELOG.md (stable across the pin
# commit itself), falling back to HEAD commit time, then 0.
if [[ -z ${SOURCE_DATE_EPOCH:-} ]]; then
  release_date=$(sed -n "s/^## \[$version\] - \([0-9-]*\).*/\1/p" CHANGELOG.md | head -1)
  if [[ -n $release_date ]]; then
    epoch=$(date -u -d "$release_date" +%s)
  else
    epoch=$(git log -1 --format=%ct 2>/dev/null || echo 0)
  fi
else
  epoch=$SOURCE_DATE_EPOCH
fi
# Written with Python tarfile directly from git objects: no
# git-archive or GNU-tar version variance between environments
# (a CI/local byte mismatch between git/tar builds broke a pinned
# checksum on the first tag run). Directory entries are
# synthesized in sorted order; modes come from the git tree.
python3 - "$name" "$epoch" <<'PY'
import gzip, io, re, subprocess, sys, tarfile
name, epoch = sys.argv[1], int(sys.argv[2])
raw = subprocess.check_output(['git', 'ls-tree', '-r', '-z', 'HEAD'])
items = []
for entry in raw.split(b'\0'):
    if not entry:
        continue
    meta, path_b = entry.split(b'\t', 1)
    mode_s, _typ, oid = meta.decode().split()
    path = path_b.decode()
    if path == 'review' or path.startswith('review/'):
        continue
    items.append((path, int(mode_s, 8), oid.decode()))
items.sort(key=lambda x: x[0])
with open(f'output/{name}', 'wb') as fh:
    gz = gzip.GzipFile(filename='', mode='wb', fileobj=fh, mtime=0)
    tf = tarfile.open(fileobj=gz, mode='w', format=tarfile.GNU_FORMAT)
    dirs = set()
    for path, mode, oid in items:
        cur = ''
        for part in path.split('/')[:-1]:
            cur += part + '/'
            if cur not in dirs:
                dirs.add(cur)
                ti = tarfile.TarInfo(cur)
                ti.type = tarfile.DIRTYPE
                ti.mode = 0o755
                ti.mtime = epoch; ti.uid = ti.gid = 0; ti.uname = ti.gname = ''
                tf.addfile(ti)
        ti = tarfile.TarInfo(path)
        ti.mtime = epoch; ti.uid = ti.gid = 0; ti.uname = ti.gname = ''
        if mode == 0o120000:
            ti.type = tarfile.SYMTYPE
            ti.linkname = subprocess.check_output(['git', 'cat-file', '-p', oid]).decode().strip()
            ti.mode = 0o777
            tf.addfile(ti)
        else:
            data = subprocess.check_output(['git', 'cat-file', '-p', oid])
            if path == 'install.sh':
                text = data.decode()
                text = re.sub(r'(TARBALL_SHA256="\$\{BOGDANOV_TARBALL_SHA256:-)[0-9a-f]*', r'\1', text, count=1)
                data = text.encode()
            ti.size = len(data)
            ti.mode = 0o755 if mode & 0o100 else 0o644
            tf.addfile(ti, io.BytesIO(data))
    tf.close()
    gz.close()
PY
(cd output && sha256sum "$name" > "$name.sha256")
echo "Wrote output/$name"
cat "output/$name.sha256"
echo "Publish the tarball and .sha256 as release assets; set TARBALL_SHA256 in install.sh to the checksum above."
