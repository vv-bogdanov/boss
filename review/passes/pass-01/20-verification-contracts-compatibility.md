# Phase Report

- Pass: pass-01
- Phase: 20/41 — Verification: Contracts & Compatibility
- Slug: verification-contracts-compatibility
- Wave: Wave 5: Verification
- Baseline commit: b2e51fe32985788bea142374830b8ded5f8a6610943b07fac6e61776eb65a68b
- Date: 2026-12-12
- Agent session: ses_d95f62091ffeORxzyTHEeC5Z58
- Verdict: BLOCKED
- Files changed by reviewer: none (orchestrator verifies with `git status`)

## Blockers

### B1. `build-iso.sh` — a documented entry point — executes a nonexistent module

- Evidence: `build-iso.sh:4` — `exec node scripts/cli.mjs build "$@"`, but only `scripts/cli.ts` exists (`git ls-files`); all npm entries already use the TS CLI (`package.json:21-33`), consistent with the fully-TypeScript host CLI in ADR-067 (`ADR.md:71`). The script is an intended entry point, not an internal leftover: `SPEC.md:14` lists `build-iso.sh` as the local ISO build, and `PLAN.md:7` calls it "a thin entry point to the common build implementation". Execution confirms the failure (see Tool findings): `MODULE_NOT_FOUND`, exit 1. The gate does not catch it: tests only run `bash -n` (`tests/unit.test.ts:80-83`) and `scripts/check.ts:15,62-65` only shellchecks the file.
- Impact: anyone following the SPEC/PLAN layout and running `./build-iso.sh` hits an immediate dead end before any build logic runs. The primary `npm run build` path (`package.json:26`) is unaffected, which is why this is narrow — but the documented compatibility entry point is broken at the baseline commit.
- Recommendation: point the script at `node scripts/cli.ts build "$@"` (same Node 24 type-stripping pattern as `package.json`) and extend the existing check step to assert the referenced entry file exists. Deleting the script instead would require first revising `SPEC.md:14`/`PLAN.md:7` per the AGENTS.md conflict process.

## Non-blockers

### N1. Release-version contract is duplicated beyond the enforced mirrors; currently consistent, unenforced against drift

- Evidence: the enforced consistency step covers only `install-online.sh` and `release.txt` vs `package.json` (`scripts/check.ts:74-81`, `package.json:3`, `install-online.sh:13`, `overlay/usr/share/bogdanov-os/release.txt:1` — step passes, see Tool findings). Not covered: `docs/install.sh:13,19`, a byte-identical copy of the online installer (verified with `diff`) that backs the advertised one-liner (`README.md:21,49`, `docs/index.html:60`); the hardcoded output name and volume id (`scripts/iso.ts:23,188`, `scripts/verify.ts:58`); while the release workflow derives artifact paths from the version (`release.yml:104,129,139,151-154`). `RELEASE.md:15-18` documents only three homes for the version.
- Note: no current break — all copies agree at this baseline. Risk is at the next bump/pin following `RELEASE.md:15-18,43-47` literally: the served `docs/install.sh` copy would keep the old version/pin, and the workflow would look for a version-derived ISO filename the build never writes. Minimal fix: extend the existing `check.ts` step to assert `docs/install.sh` identity (or at least version+pin equality) and that `builtIso`/volid contain the package version. No new tooling needed.

### N2. `config.json` is loaded through an unchecked cast

- Evidence: `scripts/common.ts:41` parses `config.json` with `as Config` and no runtime shape check (`scripts/common.ts:8-23`); values such as `config.vm.*` flow into QEMU arguments at `scripts/vm.ts:48`. `PLAN.md:55` presents these host settings as editable "starting values".
- Note: the shipped `config.json` is valid and pinned, so this is robustness of a user-edited format, not a current defect. A malformed edit would fail later and cryptically instead of at load. Optional hardening only, if cheap.

### N3. Dev-only CLI surfaces silently accept unknown modes/flags

- Evidence: `parseArgs` stores any `--name value` (`scripts/common.ts:93-95`), and `scripts/cli.ts:72,83-88` reads only known keys, so a typo'd flag is ignored and defaults apply. `scripts/vm-scenes.ts:19,157-158` treats any mode other than `live` as the installed-scenes flow, which reinstalls fresh (`scripts/vm-scenes.ts:107`).
- Note: these are host-only development tools with usage comments (`scripts/vm-scenes.ts:2-4`), not product contracts; worst case is a wasted fresh VM run. Acceptable PoC laxness unless tightening is free.

### N4. External endpoints and real runtime runs not exercised in this review

- Evidence: code-level pinning is present for every outbound download — Ubuntu ISO via signed manifest + pinned SHA-256 (`scripts/iso.ts:62-68`), GitHub tarball via pinned SHA-256 gate (`install-online.sh:35-38,49-50`), GNOME extensions/Win11/LICENSE via pinned SHA-256 fetch (`scripts/ui.sh:67-69,111,121-127,187`).
- Note: GitHub Pages/Release serving, the R2 ISO hosting (not yet connected, `RELEASE.md:32-34`), live endpoint availability, and real Wine/VM runs were not executed here; per `README.md:33,57-59` publication and final EXE/MSI acceptance are deferred pre-release by design, and the tarball pin is intentionally empty until then.

## Checked

- Process inputs: `review/context.md`, report template, relevant parts of `ADR.md` (ADR-011/012/013/040-041/050-052/056-067/070-071), `SPEC.md` (§3, §7-8, §10-14), `PLAN.md` (development workflow, compatibility, release notes).
- Package surface: `package.json` — `private: true`, no `main`/`exports`/`bin`, engine `node >=24 <25`, every script mapped to an existing entry (`scripts/cli.ts`, `scripts/check.ts`, `scripts/verify.ts`, `scripts/boss-watch.ts`, `scripts/package-source.sh`).
- Host CLI contracts: dispatch and exit-code behavior in `scripts/cli.ts:51-95` (unknown command and all errors → exit 1, `DEBUG=1` stack), argument parsing in `scripts/common.ts:86-99` (missing value throws; `--` skipped), `npm run check` step list and all-steps-run semantics in `scripts/check.ts:31-93`, `[verify] N/N` output and 0/1 exit in `scripts/verify.ts:175-176`.
- Stored formats: `config.json` shape vs `Config` (`scripts/common.ts:8-23`); `output/build.json` manifest fields and their two consumers (`scripts/iso.ts:8-20,206`, `scripts/verify.ts:41-50,90-92`, `checkedBuild` at `scripts/iso.ts:214-218`); rebuildable caches (`iso-stamp.json`, `md5cache.json`, `extracted.json`, roots stamp) fail safe to rebuild (`scripts/iso.ts:126-134,157-159`, `scripts/builder.ts:39-56`); VM `state.json` stage machine and ISO/config matching (`scripts/vm.ts:43-45,89-102`, `scripts/autoinstall.ts:20-23,57-76`); `ui.txt` manifest written at `scripts/ui.sh:426-428` and parsed by `scripts/rootfs.sh` (`verify_root`) and `scripts/verify.ts:128-138`; `install-sources.yaml` produced by `scripts/media.py:102-114` for the stock installer; extension `metadata.json` ↔ gschema id/keys (`extensions/boss@bogdanov-os/metadata.json:8`, `extensions/boss@bogdanov-os/schemas/org.gnome.shell.extensions.boss.gschema.xml:3-11`, keys used at `extension.js:22,44`).
- User-facing shell contracts: `install.sh` `--root/--live` usage and exit 2 refusals, managed-vs-preserved path rules (`install.sh:14-17,67-71`, preserving user settings per ADR-013); `install-online.sh` refusals and SHA-256 gate; `scripts/package-source.sh` reproducible tarball + sidecar contract; internal argv contracts `media.py prepare|finish` (`scripts/rootfs.sh:20,153`) and `delta.py PARENT CHILD DELTA` (`scripts/rootfs.sh:145`, `scripts/delta.py:241-244`); `ui.sh` target/`--live` parsing (`scripts/ui.sh:10-25`) matching its callers in `install.sh:113-117`.
- Desktop/OS integration contracts: Wine handoff `Exec=wine start /unix %f` + MIME types (`overlay/usr/share/applications/bogdanov-wine.desktop:4-6`, probed incl. spaces/Cyrillic in `tests/windows-smoke.test.ts:13-30`); SPEC §8 wrappers forward via `exec` (`overlay/usr/local/bin/cmd:8-12` etc.) with once-per-session alias notices (`overlay/usr/local/bin/boss-alias-notice:4`, exercised in `tests/run-dialog.test.ts:58-132`); run-dialog `--self-test` JSON plan consumed by `tests/run-dialog.test.ts:11-17`; dconf defaults explicitly unlocked (`overlay/etc/dconf/db/local.d/00-bogdanov-ui:1-3`).
- Release/external contracts: tag==version, pinned==built checksum, version-derived artifact/report paths, 7-day ISO artifact (`release.yml:67-75,101-115,135-155`); QMP is an upstream socket protocol with id-correlated replies and async-event tolerance (`scripts/qmp.ts:25-42,62-70`).

## Not applicable

- HTTP API schemas: there is no HTTP server or listener in the repository (no server/`listen` code); the only HTTP surfaces are outbound pinned downloads and the static `docs/` site — checked as download contracts, not API schemas.
- Webhooks: no inbound webhook receivers exist; `.github/workflows/release.yml:18-27` is an outbound CI trigger (tag push / manual dispatch), checked as a release contract.
- npm package exports: `package.json:5` is `"private": true` with no `main`/`exports`/`bin`/`types`; nothing is published to a registry. The release tarball (`scripts/package-source.sh`) is a source bundle for the online installer, not a package export surface. Internal TS module imports (`tests/unit.test.ts:4-6`) are PoC internals, correctly not stabilized.
- Event-stream contracts for third parties: the only event-like interfaces are internal — QMP (upstream protocol), GNOME Shell signals inside the product extension, and file-monitor revisions in the dev-only `scripts/boss-watch.ts`/`scripts/boss-dev-loader.js` (explicitly "host-only" per `scripts/ui.sh:130-131`).

## Tool findings

- `git status --porcelain=v1` → only `?? review/` (allowed); `git rev-parse HEAD` → `b2e51fe32985788bea142374830b8ded5f8a6610943b07fac6e61776eb65a68b`, matching the baseline.
- `npm test` → exit 0, 24/24 pass (includes EXE/MSI Wine handoff, run-dialog, wrappers, extension pack, delta, exit-2 refusal tests).
- `npm run typecheck` → exit 0 (`tsc --noEmit`, strict).
- `npm run check` → exit 1 in this environment only: typescript, biome, tests, release-version consistency, and desktop entries all ok; FAIL `shellcheck` and `python (pyflakes + compile)` reported missing host tools (installed by `npm run setup`, `scripts/cli.ts:11`) instead of being skipped, per `scripts/check.ts:62-72`. No repository defect inferred.
- `bash build-iso.sh` → exit 1, `Error: Cannot find module '.../scripts/cli.mjs'` (`MODULE_NOT_FOUND`) before any build logic; `test -e scripts/cli.mjs` → missing. `git grep cli\.mjs` → sole hit `build-iso.sh:4`. `git log` shows the TypeScript migration (`12b0e38`) touched the CLI entries but not `build-iso.sh` (last touched in `e3689ea`).
- `diff install-online.sh docs/install.sh` → identical (exit 0).
- Post-check `git status --porcelain=v1` → still only `?? review/`; reviewer changed no files.

## Recommendations

- Fix B1 minimally: `build-iso.sh` → `node scripts/cli.ts build "$@"`, plus an existence assertion for the exec target inside the existing `scripts/check.ts` gate (KISS; no new dependency, no new test framework — consistent with ADR-041/050).
- Fold N1 into the same existing check step: assert `docs/install.sh` matches `install-online.sh` (version + pin) and that the built ISO filename/volume id derive from or equal the `package.json` version; update `RELEASE.md:15-18` to list all version homes. This protects the one-liner and release-artifact contracts without adding machinery.
- Optional, only if free: validate `config.json` shape at load (`scripts/common.ts:41`) and reject unknown `vm-scenes` modes / unknown CLI flags with a usage error. Do not build a schema framework for dev-only tools (YAGNI).

## Decision

pending
