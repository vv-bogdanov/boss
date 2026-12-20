#!/usr/bin/env bash
# Publish the workflow draft release for a tag (STEP.md / RELEASE.md).
#
# The release workflow creates a DRAFT release carrying all assets
# (softprops/action-gh-release, draft: true). Publishing that draft
# object itself is the only correct final step. Creating a separate
# new release for the same tag leaves an empty published duplicate
# while the assets stay stranded on the draft (this happened for
# v26.04.1-boss.2), which breaks the public install.sh download URL.
#
# This script is the one-step, rerunnable version of that step:
#   npm run release:publish -- 3   (short form; also boss.3,
#   26.04.1-boss.3 or the full v26.04.1-boss.3 — prefix is added)
# - only draft exists: verify the tarball digest against the pin in
#   install.sh, then flip that object to published;
# - published + draft duplicate exist: transfer any missing assets
#   from the draft to the published release, copy name/body, verify,
#   then delete the draft duplicate;
# - only published exists: verify assets and the tarball digest.
# A name collision with a different digest is an error, never an
# overwrite. Deleting the draft happens only after verification.
set -euo pipefail
script_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
cd -- "$(dirname -- "$script_dir")"

repo=$(gh repo view --json nameWithOwner --jq .nameWithOwner)
version=$(python3 -c 'import json; print(json.load(open("package.json"))["version"])')
base=${version%-boss.*}
raw_tag=${1:-}
if [[ -z $raw_tag ]]; then
  tag="v$version"
elif [[ $raw_tag =~ ^[0-9]+$ ]]; then
  tag="v${base}-boss.${raw_tag}"
elif [[ $raw_tag =~ ^\.([0-9]+)$ ]]; then
  tag="v${base}-boss.${BASH_REMATCH[1]}"
elif [[ $raw_tag =~ ^boss\.[0-9]+$ ]]; then
  tag="v${base}-${raw_tag}"
elif [[ $raw_tag == v* ]]; then
  tag=$raw_tag
elif [[ $raw_tag == "${base}-"* ]]; then
  tag="v$raw_tag"
else
  echo "ERROR: cannot derive release tag from '$raw_tag' (expected e.g. 3, boss.3, ${base}-boss.3 or v${base}-boss.3)" >&2
  exit 2
fi
release_version=${tag#v}
tarball="bogdanov-os-${release_version}-source.tar.gz"
pin=$(python3 -c 'import re; text=open("install.sh").read(); print(re.search(r"TARBALL_SHA256=\"\$\{BOGDANOV_TARBALL_SHA256:-([0-9a-f]{64})\}\"", text).group(1))')

work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT

# --- locate published/draft release objects for the tag -----------------
gh api "repos/$repo/releases?per_page=100" > "$work/releases.json"
read -r published_id draft_id < <(python3 - "$work/releases.json" "$tag" <<'PY'
import json, sys
data = json.load(open(sys.argv[1]))
tag = sys.argv[2]
published = [r["id"] for r in data if r["tag_name"] == tag and not r["draft"]]
draft = [r["id"] for r in data if r["tag_name"] == tag and r["draft"]]
if len(published) > 1 or len(draft) > 1:
    raise SystemExit(f"multiple releases for {tag}: published={published} draft={draft}")
print(f"{published[0] if published else '-'} {draft[0] if draft else '-'}")
PY
)

fail() { echo "ERROR: $*" >&2; exit 1; }

assets_tsv() { # release_id -> "name<tab>digest" lines
  gh api "repos/$repo/releases/$1/assets?per_page=100" --jq '.[] | [.name, .digest] | @tsv'
}

verify_tarball() { # release_id
  local digest
  digest=$(assets_tsv "$1" | awk -F '\t' -v n="$tarball" '$1 == n {print $2}')
  [[ $digest == "sha256:$pin" ]] || fail "$tarball on release $1 has digest '$digest', expected sha256:$pin (pin mismatch)"
  local code
  code=$(curl -fsSL -o /dev/null -w '%{http_code}' "https://github.com/$repo/releases/download/$tag/$tarball")
  [[ $code == 200 ]] || fail "public tarball URL returned HTTP $code"
  echo "verified: $tarball digest matches install.sh pin; download URL is HTTP 200"
}

if [[ $published_id == "-" && $draft_id == "-" ]]; then
  fail "no release found for tag $tag"
fi

if [[ $published_id != "-" && $draft_id == "-" ]]; then
  echo "Release $tag is already published with no draft duplicate; verifying."
  verify_tarball "$published_id"
  exit 0
fi

if [[ $published_id == "-" ]]; then
  echo "Publishing draft release $draft_id for $tag (the object itself, with its assets)..."
  digest=$(assets_tsv "$draft_id" | awk -F '\t' -v n="$tarball" '$1 == n {print $2}')
  [[ $digest == "sha256:$pin" ]] || fail "$tarball on draft $draft_id has digest '$digest', expected sha256:$pin (pin mismatch); refusing to publish"
  printf '{"draft":false}' > "$work/publish.json"
  gh api --method PATCH --input "$work/publish.json" "repos/$repo/releases/$draft_id" --jq '"published: \(.name) draft=\(.draft)"'
  [[ $(gh api "repos/$repo/releases/$draft_id" --jq .draft) == "false" ]] || fail "draft $draft_id still not published after PATCH"
  verify_tarball "$draft_id"
  echo "OK: $tag published from its workflow draft."
  exit 0
fi

# Both a published release and a draft duplicate exist: repair by
# transferring the draft's missing assets onto the published object.
echo "Found duplicate releases for $tag: published=$published_id draft=$draft_id; transferring missing assets..."
gh api "repos/$repo/releases/$draft_id" > "$work/draft.json"
python3 -c 'import json,sys; d=json.load(open(sys.argv[1])); open(sys.argv[2],"w").write(d["name"]); open(sys.argv[3],"w").write(d["body"] or "")' \
  "$work/draft.json" "$work/draft-name.txt" "$work/draft-body.md"
assets_tsv "$draft_id" | while IFS=$'\t' read -r name digest; do
  existing=$(assets_tsv "$published_id" | awk -F '\t' -v n="$name" '$1 == n {print $2}')
  if [[ -n $existing ]]; then
    [[ $existing == "$digest" ]] || fail "asset $name exists on published release with different digest ($existing != $digest); refusing to overwrite"
    echo "present: $name"
    continue
  fi
  asset_id=$(gh api "repos/$repo/releases/$draft_id/assets?per_page=100" --jq ".[] | select(.name == \"$name\") | .id")
  gh api -H 'Accept: application/octet-stream' "repos/$repo/releases/assets/$asset_id" > "$work/$name"
  actual=$(sha256sum "$work/$name" | cut -d' ' -f1)
  [[ $actual == "${digest#sha256:}" ]] || fail "downloaded $name digest mismatch ($actual)"
  uploaded=$(gh api --method POST -H 'Content-Type: application/octet-stream' --input "$work/$name" \
    "https://uploads.github.com/repos/$repo/releases/$published_id/assets?name=$name" --jq .digest)
  [[ $uploaded == "$digest" ]] || fail "uploaded $name digest mismatch ($uploaded != $digest)"
  echo "transferred: $name"
done
python3 -c 'import json,sys; json.dump({"name": open(sys.argv[1]).read(), "body": open(sys.argv[2]).read()}, open(sys.argv[3], "w"))' \
  "$work/draft-name.txt" "$work/draft-body.md" "$work/patch.json"
gh api --method PATCH --input "$work/patch.json" "repos/$repo/releases/$published_id" --jq '"name/body copied from draft: \(.name)"'
verify_tarball "$published_id"
echo "Deleting draft duplicate $draft_id (assets verified on published release)..."
gh api --method DELETE "repos/$repo/releases/$draft_id"
echo "OK: $tag published release now carries all assets; draft duplicate removed."
