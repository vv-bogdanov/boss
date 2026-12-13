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
stage=$(mktemp -d)
trap 'rm -rf -- "$stage"' EXIT
git archive HEAD | tar -x -C "$stage"
python3 - "$stage/install.sh" <<'PY'
import pathlib, re, sys
path = pathlib.Path(sys.argv[1])
text = path.read_text()
path.write_text(re.sub(
    r'(TARBALL_SHA256="\$\{BOGDANOV_TARBALL_SHA256:-)[0-9a-f]*', r'\1', text, count=1))
PY
tar --sort=name --mtime="@$epoch" --owner=0 --group=0 --numeric-owner \
    --exclude='./review' \
    -cf - -C "$stage" . | gzip -n > "output/$name"
(cd output && sha256sum "$name" > "$name.sha256")
echo "Wrote output/$name"
cat "output/$name.sha256"
echo "Publish the tarball and .sha256 as release assets; set TARBALL_SHA256 in install.sh to the checksum above."
