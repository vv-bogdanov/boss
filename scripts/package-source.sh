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
tar --exclude=.git --exclude=work --exclude=output --exclude=original --exclude=vm \
    --exclude=node_modules --exclude='*/__pycache__' --exclude='*.pyc' \
    -czf "output/$name" .
(cd output && sha256sum "$name" > "$name.sha256")
echo "Wrote output/$name"
cat "output/$name.sha256"
echo "Publish the tarball and .sha256 as release assets; set TARBALL_SHA256 in install-online.sh to the checksum above."
