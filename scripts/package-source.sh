#!/usr/bin/env bash
# Build the online-installer source tarball and its SHA-256 file in
# output/. The tarball is what install-online.sh downloads and
# verifies; publish both files as GitHub Release assets and put the
# printed checksum into install-online.sh (TARBALL_SHA256) for the
# same release version. Safe to rerun (deterministic file list).
set -euo pipefail
script_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
cd -- "$(dirname -- "$script_dir")"

version=${1:-}
if [[ -z $version ]]; then
  version=$(python3 -c 'import json; print(json.load(open("package.json"))["version"])' 2>/dev/null || sed -n 's/.*"version": *"\([^"]*\)".*/\1/p' package.json | head -1)
fi
[[ -n $version ]] || { echo 'Cannot determine release version (pass it as the first argument).' >&2; exit 2; }

name="bogdanov-os-${version}-source.tar.gz"
mkdir -p output
# Reproducible archive: sorted entries, commit-time mtimes, fixed
# ownership and a headerless gzip stream, so the SHA-256 pinned in
# install-online.sh matches a tarball built anywhere (CI included)
# from the same tree. Override the timestamp with SOURCE_DATE_EPOCH.
# install-online.sh itself is excluded: it carries the pin, so
# including it would make the checksum circular (editing the pin
# would change the tarball being pinned). The online installer does
# not need its own copy inside the extracted tree.
epoch=${SOURCE_DATE_EPOCH:-$(git log -1 --format=%ct 2>/dev/null || echo 0)}
tar --sort=name --mtime="@$epoch" --owner=0 --group=0 --numeric-owner \
    --exclude=.git --exclude=work --exclude=output --exclude=original --exclude=vm \
    --exclude=node_modules --exclude='*/__pycache__' --exclude='*.pyc' \
    --exclude='./install-online.sh' \
    -cf - . | gzip -n > "output/$name"
(cd output && sha256sum "$name" > "$name.sha256")
echo "Wrote output/$name"
cat "output/$name.sha256"
echo "Publish the tarball and .sha256 as release assets; set TARBALL_SHA256 in install-online.sh to the checksum above."
