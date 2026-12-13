# Release process

How a Bogdanov OS release (`26.04.1-boss.<n>`) is cut, built, and
published. Companion checklists: [STEP.md](STEP.md) (remaining
pre-release work) and [PLAN.md](PLAN.md) (decisions/history).

## Versioning

- Format: `<ubuntu-version>-boss.<n>` (for example `26.04.1-boss.1`).
  The Ubuntu part tracks the pinned base; `<n>` increments per
  Bogdanov release on the same base.
- Git tag: `v<version>` (for example `v26.04.1-boss.1`). Release tags
  are protected by the `Protect release tags` ruleset (no deletion,
  no force-push) — see Rollback.
- The version lives in `package.json`, is mirrored in
  `overlay/usr/share/bogdanov-os/release.txt`, as
  `RELEASE_VERSION` in `install.sh`, and in `package-lock.json`;
  the ISO filename/volume id derive from it. `npm run check`
  enforces consistency and fails the build on drift.

## Pre-release gates (before tagging)

From STEP.md, the items that must be current before a public release:

1. Full acceptance pass: clean-tree rebuild + `npm run verify`,
   Live desktop check, fresh installed VM (manual GUI installer +
   autoinstall), real EXE/MSI trials through Wine, physical
   shortcut recheck. (Partial autoinstall acceptance passed
   2026-12-11; the rest is tracked in PLAN.md's release checklist.)
2. ISO size decision (PLAN.md release checklist): squeeze under
   10 GB for free-tier hosting, or accept the ~11.3 GB image on
   paid-by-the-gigabyte object storage. Deferred 2026-12-12 by
   owner decision: keep the current ~11.3 GB image for now; revisit
   with the measured options in PLAN.md before the first public tag.
3. ISO hosting: public Cloudflare R2 bucket `bogdanov` with custom
   domain `get.bogdanov.space` (created 2026-12-13; GitHub Release
   assets are limited to < 2 GiB per file on every plan, so the ISO
   itself never goes there). Upload is automated from the release
   workflow ("Upload ISO to Cloudflare R2" step: versioned object
   plus the stable `bogdanov-os.iso` alias via server-side copy)
   once these repo secrets exist — create an R2 API token (R2
   dashboard → Manage API tokens → Object Read & Write scoped to
   bucket `bogdanov`), then add GitHub repo secrets
   `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_ACCOUNT_ID`
   (account ID is on the R2 overview page). Without them the step
   warns and skips; no manual uploads.
4. `npm run check` green on the exact tree being tagged; host
   provisioned via `npm run setup`.
5. Clean-clone rehearsal (added after the first tag run failed):
   in an empty directory, `git clone --depth 1 --branch v<version>
   <repo-url> .` must succeed — this repo is SHA-256 object format,
   so `actions/checkout` shallow/SHA fetches fail on it and the
   workflow clones explicitly. Also keep the workflow's hosted tool
   list and `npm run setup` packages in sync (a missing
   `gir1.2-gtk-4.0` broke the first run's Run-dialog tests).

## Cutting a release

1. **Freeze.** Clean working tree on `main`. Run `npm run check`.
2. **Changelog.** Move the `Unreleased` section of `CHANGELOG.md`
   under a new `<version>` heading with today's date.
3. **Pin the online installer.** Run `npm run package:source` and
   copy the printed SHA-256 into `TARBALL_SHA256` in
   `install.sh`. The tarball is built from the tracked tree
   (`git archive`) with the pin line normalized out, so pinning
   does not change the tarball hash.
4. **Commit** the version bump + changelog + pin as one commit.
5. **Tag and push:** `git tag v<version> && git push origin v<version>`.
   The release workflow (`.github/workflows/release.yml`, ADR-070/071)
   runs on the free hosted `ubuntu-26.04` runner by default:
   tag/version check → disk check (≥80 GB) → `npm run check` →
   build → verify → package → pinned-checksum verification →
   ISO as a 7-day workflow artifact → draft GitHub Release with
   the source tarball, checksums, and build manifest.
6. **Review the draft.** Download the artifact, confirm its SHA-256
   matches the draft's checksum asset and `output/build.json`.
7. **Publish the ISO to R2** under `releases/<version>/` plus the
   stable latest alias `boss.iso` (same object; the stable
   `boss.iso.sha256` from the build verifies it), add the
   download URLs to the draft release notes, then un-draft
   (publish) the release in the GitHub UI.
8. **Smoke the published artifacts:** the one-liner from the tag
   (`curl -fsSL https://raw.githubusercontent.com/vv-bogdanov/boss/<tag>/install.sh | sudo bash`
   in a disposable Ubuntu 26.04 VM), the R2 ISO URL, and
   `sha256sum -c` against the published checksum.
9. **Announce** through the project's public channels (maintainer
   choice) and watch CodeQL/Dependabot alerts for the new tag.

## Rollback

- A bad draft: delete the draft release; uploaded R2 objects for
  that version can be deleted from the bucket.
- A bad published release: unpublish it in the GitHub UI and pull
  the R2 objects; users on the online installer should be pointed
  at the previous version (re-pin `TARBALL_SHA256` to the previous
  tarball in a fix commit).
- The `v*` tag itself is deletion/force-push protected by ruleset;
  removing a bad tag requires temporarily disabling the
  `Protect release tags` ruleset (Settings → Rules → Rulesets),
  deleting the tag, and re-enabling it.

## Signing (future)

Signing is deferred by owner decision (2026-12-12): connect the
YubiKey hardware-key signing once the full release chain (hosted
tag build, R2 publication) runs end-to-end. Until then releases
ship checksum-only: the ISO `.sha256`, the source tarball
`.sha256`, and `build.json`. The workflow has a natural plug-in
point after the verify step for detached signatures once that
decision lands.
