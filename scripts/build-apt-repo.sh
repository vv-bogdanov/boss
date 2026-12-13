#!/usr/bin/env bash
# Assemble a flat APT repository (Packages + Release) around the
# bogdanov-os .deb from scripts/build-deb.sh. Layout matches the
# releases/latest/download/ rolling URL:
#   deb [signed-by=/usr/share/keyrings/bogdanov-apt.asc] \
#       https://github.com/vv-bogdanov/boss/releases/latest/download ./
# The Release file is UNSIGNED until the signing-key process lands
# (post-testing, YubiKey; see RELEASE.md). Do not wire this source into
# installed systems before then; local mechanics tests may use
# [trusted=yes] explicitly.
set -euo pipefail
script_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
cd -- "$(dirname -- "$script_dir")"

version=$(python3 -c 'import json; print(json.load(open("package.json"))["version"])')
deb="output/bogdanov-os_${version}_amd64.deb"
[[ -f $deb ]] || { echo "Missing $deb — run scripts/build-deb.sh first." >&2; exit 2; }

repo="output/apt-repo"
mkdir -p "$repo"
cp -- "$deb" "$repo/"
(cd "$repo" && dpkg-scanpackages . /dev/null > Packages && gzip -kf Packages)

python3 - "$repo" "$version" <<'PY'
import hashlib, os, sys
from datetime import datetime, timezone
repo, version = sys.argv[1], sys.argv[2]
files = ['Packages', 'Packages.gz']
def sums(name):
    data = open(os.path.join(repo, name), 'rb').read()
    return (len(data), hashlib.md5(data).hexdigest(), hashlib.sha1(data).hexdigest(), hashlib.sha256(data).hexdigest())
date = datetime.now(timezone.utc).strftime('%a, %d %b %Y %H:%M:%S %Z')
lines = [
    'Origin: Bogdanov OS',
    'Label: Bogdanov OS',
    'Suite: stable',
    'Codename: stable',
    'Date: ' + date,
    'Architectures: amd64 all',
    'Components: main',
    f'Description: Bogdanov OS desktop package {version} (unsigned until the signing process lands)',
]
for field, idx in [('MD5Sum', 1), ('SHA1', 2), ('SHA256', 3)]:
    lines.append(f'{field}:')
    for name in files:
        s = sums(name)
        lines.append(f' {s[idx]} {s[0]:16d} {name}')
open(os.path.join(repo, 'Release'), 'w').write('\n'.join(lines) + '\n')
print('wrote Release (unsigned)')
PY
ls -lh "$repo"
