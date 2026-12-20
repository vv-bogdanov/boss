# Phase Report

- Pass: pass-01
- Phase: 12/41 — Correctness: Failure Diagnostics
- Slug: correctness-failure-diagnostics
- Wave: Wave 3: Correctness
- Baseline commit: b2e51fe32985788bea142374830b8ded5f8a6610943b07fac6e61776eb65a68b
- Date: 2026-12-12
- Agent session: ses_d9616b621ffe5jsRnxZCa1etQY
- Verdict: PASS
- Files changed by reviewer: none (orchestrator verifies with `git status`)

## Blockers

Нет.

## Non-blockers

### N1. Two bash precondition exits are silent

- Evidence: `scripts/components.sh:5` — `[[ $target != / && -f $target/usr/lib/os-release ]] || exit 2` with no message, two distinct conditions conflated; `install.sh:40` — `chroot "$target" /bin/sh -ec '. /usr/lib/os-release; test "$ID" = ubuntu; test "$VERSION_ID" = 26.04'` fails silently under `set -e` (`install.sh:2`) before the explicit refusals at `install.sh:44-49` can explain it.
- Note: direct `install.sh --root` on a non-Ubuntu-26.04 target and a builder-container anomaly at `components.sh:5` surface as a bare exit code. Impact is bounded: `install-online.sh:27-29` pre-checks distro/arch with messages, and tool stderr is otherwise inherited. One echo line each; improvement, not proven harm at current usage.

### N2. Stack-trace visibility is inconsistent across Node entrypoints, and `DEBUG` is not user-documented

- Evidence: `scripts/cli.ts:92-93` prints the full error only when `DEBUG` is set, otherwise message only; `scripts/check.ts:98-100` and `scripts/verify.ts:170-171` always reduce to message only; `scripts/vm-scenes.ts:156-158` and top-level `scripts/boss-watch.ts:93-94` are uncaught (full Node stack). `DEBUG` is mentioned only in history at `PLAN.md:200`; `README.md:81,90` points to troubleshooting but never names `DEBUG` or key log files.
- Note: crafted actionable messages (see Checked) cover the expected failure paths; stacks matter only for unexpected internal errors (e.g. corrupt JSON state read at `scripts/iso.ts:116`, `scripts/vm.ts:83`). Parity fix is tiny: honor `DEBUG` in `check.ts`/`verify.ts` entrypoints and document it in one README line.

### N3. `common.ts` `run()` failure message omits arguments

- Evidence: `scripts/common.ts:82` — `` `${command} failed (${signal ?? code})` `` plus stderr tail (last 5000 chars), no args; partial contrast with `scripts/check.ts:18-21`, whose local `run()` includes full command + args + exit status. Spawn errors reject raw at `scripts/common.ts:79` (Node's `spawn … ENOENT` text is still informative).
- Note: failing `docker`/`xorriso`/`curl` invocations are usually identifiable from inherited or tailed stderr, but adding `args.join(' ')` would match `check.ts` at zero risk.

### N4. `verify.ts` `catSquash` masks spawn failures as "exited null"

- Evidence: `scripts/verify.ts:31-38` checks only `result.status`, never `result.error` (contrast `scripts/check.ts:20`); a missing `unsquashfs` binary yields `` `unsquashfs -cat … exited null` `` for every layer instead of the real ENOENT.
- Note: `unsquashfs` is installed by setup (`scripts/cli.ts:11`), so this misdiagnoses only on an incompletely provisioned host — exactly when the operator most needs the true cause. One-line fix.

### N5. GNOME extension: Run-dialog spawn failure is journal-only, unlike ArcMenu failure

- Evidence: `extensions/boss@bogdanov-os/extension.js:408-411` — catching and `console.error('BOSS could not start the Run dialog', error)` with no user-visible feedback; compare `extensions/boss@bogdanov-os/extension.js:374-377`, where ArcMenu failure calls `Main.notifyError(...)` plus `console.error(error)`.
- Note: full stack reaches the shell journal either way; only the user-facing half is missing for the Run dialog. Fold into the next extension touch; no standalone change justified.

### N6. A few deliberate error-swallows carry no log line

- Evidence: `scripts/delta.py:91-104,131-134,151-154` — `except OSError: pass` around chown/chmod/utime/setxattr; `overlay/usr/libexec/boss-run-dialog:37-48` (history load/save) and `:56-57` (gui-alias probe) swallow `OSError` silently. Contrast the loud whiteout fallback at `scripts/delta.py:168-175`.
- Note: contexts make these low-impact (builder runs as root; history loss is cosmetic). Logging one line would close the diagnostics gap without behavior change.

### N7. Adjacent observation: `build-iso.sh` wrapper is stale (`cli.mjs` does not exist)

- Evidence: `build-iso.sh:4` execs `node scripts/cli.mjs build "$@"`; `git ls-files` shows only `scripts/cli.ts` tracked (no `cli.mjs`).
- Note: outside this angle's scope, and diagnostically the resulting Node `MODULE_NOT_FOUND` stack is clear — recorded here only so it is not lost; route to a reproducibility/scope phase.

### N8. External tools missing on this review host

- Evidence: `npm run check` output (Tool findings) — shellcheck and pyflakes steps fail with "Run npm run setup" hints.
- Note: host lacks `shellcheck`/`pyflakes3`; setup/build/VM runs were not performed (forbidden for this review), so those two check steps could not be verified here.

## Checked

- Process inputs: `review/context.md`, `review/templates/phase-report.md`, `review/phases.yaml:68-71`; binding context in `ADR.md` (ADR-007 KISS, ADR-040/041 minimal tests/no CI-CD, ADR-043 no telemetry, ADR-060/067 Node CLI) and `SPEC.md` (§10 build/verify, §12 acceptance, §14 priorities).
- Host CLI error surface, all of `scripts/`: `cli.ts` (actionable preflight/doctor messages with remediation commands at `:14,24,29,32,42,46,48`; unknown-command and `--root` guards `:68,73,89`; `DEBUG` gate `:92-93`), `common.ts` (`run()` stderr tail `:82`, `parseArgs` value error `:94`, labeled timeouts `:100-107`), `check.ts` (per-step `[check] FAIL <name>: <message>` `:37-40`, all steps run, aggregate `:91`, missing-tool hints `:45,51,63,69,84`), `verify.ts` (per-check `PASS`/`FAIL` + detail `:16-20`, summary `:175`), `iso.ts` (lock/checksum/signature errors with file paths and remediation `:31,37,44,64,67,93,215-217`; phase `[timing]` labels `:100-104`), `builder.ts` (Docker-daemon hint `:11`), `vm.ts` (lock/`--fresh`/state guidance `:72,82-92,99,124`; `launch.json` records full QEMU args `:116`; `state.json` with ISO hash + timestamp `:101`), `autoinstall.ts` (serial-log pointers `:59,61,66,73`; failure screenshot attempt preserving the original error `:78-85`), `qmp.ts` (QMP error `class: desc` `:40`, labeled connect/timeout `:55,63-66`), `vm-scenes.ts`, `boss-watch.ts` (revision UUID correlation `:80-87`, deferred-update logging `:119-120`).
- Artifact correlation identifiers (the local equivalent of correlation IDs): `output/build.json` manifest with `gitCommit`, `gitDirty`, SHA-256s, `createdAt`, roots hashes (`scripts/iso.ts:206`); VM state/launch files; autoinstall serial markers embedding the ISO SHA-256 (`scripts/autoinstall.ts:24,29,61,72`); roots-stamp input hash key (`scripts/builder.ts:35-37,74`).
- Bash build/install path: `set -euo pipefail` in every shell script; refusal messages with exit 2 in `install.sh:14-49,60-62,89`, `install-online.sh:21-41` (`docs/install.sh` byte-identical), `scripts/ui.sh:16-24,339`; `scripts/rootfs.sh` labels failures by root kind via `fail()` (`:41`, checks `:42-79`) after `[timing]` phase echoes; fetch/unpack errors in `scripts/ui.sh:55,65,69,78,94,160` name URL/member; signal exits 130/143 (`scripts/rootfs.sh:8-9`, `scripts/components.sh:23-24`).
- Python helpers: `scripts/media.py` raises descriptive `RuntimeError`s (`:24,28,30,37,49,62,100,139`) whose interpreter tracebacks surface through the inherited Docker stdio; `scripts/delta.py` usage `SystemExit` (`:243`) and stderr warning (`:174`).
- Desktop runtime: `extensions/boss@bogdanov-os/extension.js` logs full error objects to the journal (`:206,376,410`); `lock-panel.js` keeps a timestamped event ring buffer and exposes `_status()` over D-Bus (`:201-228`); `scripts/boss-dev-loader.js` logs reload failures with revision context (`:62,117,124,140,150`); `boss-run-dialog` shows `GLib.Error`/`OSError` messages in its GUI error label (`overlay/usr/libexec/boss-run-dialog:99-122,253-255,285-291`).
- Exit-code families are consistent within each family: Node entrypoints use 1 (`scripts/cli.ts:94`, `scripts/check.ts:100`, `scripts/verify.ts:176`), bash usage/refusals use 2, signals 130/143, tool codes otherwise propagate under `set -e`. No programmatic consumer parses codes or messages except tests coupling to a few message regexes (`tests/unit.test.ts:16-17,26,71,77`, found by grep).
- Release workflow annotations: `.github/workflows/release.yml:72,82,108,112` emit `::error::` with actionable text (tag mismatch, disk space, checksum pin).

## Not applicable

- Full telemetry, metrics, tracing, alerting, crash-report upload: excluded by this phase's scope and by ADR-043 (project adds no telemetry); diagnostics are local logs/artifacts only (journal, `serial.log`/`qemu.log`, `build.json`, stamps).
- Source maps: no JavaScript is emitted — `tsconfig.json:8` sets `noEmit`, package scripts run the `.ts` sources directly under Node 24 type stripping (`package.json:20-37`, ADR-067), so there is nothing to map; `DEBUG` stacks reference the `.ts` files themselves.
- Server-style stable error-code taxonomy and distributed correlation IDs: no server, API, queue, or remote consumer exists; single-operator local CLI/installer. Correlation is provided by build/VM artifacts (see Checked). Inventing a code taxonomy now would violate KISS/YAGNI (ADR-007) with no consumer to benefit.
- Browser/client error reporting and hosted dashboards: no hosted service; the GNOME extension reports via journal + notification (see N5 for the one asymmetry).

## Tool findings

- `git status --porcelain` → only `?? review/` (pre-existing, excluded); `git rev-parse HEAD` → `b2e51fe32985788bea142374830b8ded5f8a6610943b07fac6e61776eb65a68b` (matches baseline); `git diff --stat HEAD` → empty. Tree clean outside `review/`; verdict issued.
- `wc -l` inventory: 11 TypeScript files in `scripts/` (83–219 lines each), `media.py` 139, `delta.py` 248, `install.sh` 125, `ui.sh` 438, extension 473+247 lines.
- `grep` for `DEBUG` → only `scripts/cli.ts:92` and history note `PLAN.md:200`. `grep` for `set -x`/`PS4`/`LINENO`/ERR-trap in shell scripts → no matches. `grep` for exit codes → families as recorded in Checked. `diff docs/install.sh install-online.sh` → identical. `git ls-files scripts/` → `cli.ts` present, `cli.mjs` absent.
- `npm test` → 24 pass, 0 fail (2.7 s).
- `npm run typecheck` → exit 0, clean.
- `npm run check` → typescript ok, biome ok, tests ok (24/24), release-version ok, desktop-entries ok; FAIL shellcheck ("shellcheck missing. Run npm run setup."), FAIL python ("pyflakes missing. Run npm run setup."); aggregate "code checks failed: shellcheck, python (pyflakes + compile)", exit 1. The failure was itself diagnosed in one actionable line, with all other steps still reported.
- No `setup`/`build`/`vm:*`/`components:install`/`--write` commands were run; no files were modified by the reviewer.

## Recommendations

- R1 (from N1): add a one-line reason before the two silent exits — `scripts/components.sh:5` (name which precondition failed) and `install.sh:40` (print expected vs found `ID`/`VERSION_ID`, mirroring `install-online.sh:28`).
- R2 (from N2–N4): small parity fixes in existing style — honor `DEBUG` in `scripts/check.ts:98-100` and `scripts/verify.ts:170-171`; include args in `scripts/common.ts:82` like `scripts/check.ts:21`; check `result.error` in `scripts/verify.ts:34-36`. No new dependencies, no telemetry.
- R3 (from N2): document `DEBUG=1` and the key diagnostic locations (`vm/<profile>/serial.log`, `qemu.log`, `failure.png` from `scripts/autoinstall.ts:82`) in the README troubleshooting pointer (`README.md:90`).
- R4 (from N5–N6, opportunistic): user notification parity for Run-dialog spawn failure in `extension.js:408-411` when next touching the extension; one-line logs for the swallowed `OSError` sites in `delta.py`/`boss-run-dialog` if those files are next edited. Neither justifies a standalone change.

## Decision

pending
