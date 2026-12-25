# Changelog

All notable changes to Bogdanov OS are recorded here. The format is
based on [Keep a Changelog](https://keepachangelog.com/), and the
project versions releases as `<ubuntu-version>-boss.<n>`
(currently `26.04.1-boss.4`).

## [Unreleased]

## [26.04.1-boss.4] - 2026-12-25

- Security Center GUI prototype (development host first, ADR-073):
  product-shape GUI over stock Ubuntu security components, tray
  shield, container measurements and plan steps. OS integration
  remains behind the host gates and a separate owner go-ahead.
- Disk hygiene: `npm run clean` sweeps regenerable trees (build
  snapshots, superseded output ISOs, caches, unpacked stock ISO,
  VM archives); VM `--fresh` now retains exactly one previous disk
  per profile instead of accumulating timestamped copies.
- Build integrity: the unpacked stock tree is verified against the
  ISO's own `md5sum.txt` manifest (948 files) before use, so a
  partial extraction can no longer produce a silently incomplete
  OS; the stock ISO download gains an aria2c segmented fast path
  with the resumable curl transfer as fallback.
- Baobab Rings subfolder labels restored to the dark pill background.

## [26.04.1-boss.3] - 2026-12-15

- Pre-announce smoke tooling (development-only, not shipped in the
  ISO): download and checksum-verify the published ISO
  (`preannounce:download`), autoinstall-test an externally downloaded
  ISO (`vm:iso-test --iso`), and run the advertised public online
  installer path in a clean guest (`vm:script-test --public`,
  curl and python3 variants) with the pin verified against the
  release tarball.
- Release publishing helper (`release:publish`): publishes the
  workflow draft release object itself and repairs the duplicate
  empty-release case by transferring assets, instead of creating a
  second empty release for the same tag.
- STEP.md pre-announce checklist and multi-model marketing research
  artifacts under `research/marketing/`.

## [26.04.1-boss.2] - 2026-12-14

- Lock screen: the held bottom panel keeps the desktop height
  (Just Perfection `panel-size` reapplied while locked), notification
  balloons clear the panel (tray banner and unlock-dialog box offset
  by panel height + 4px), and the panel is transparent on lock with
  an icon halo in the lock variant's panel color — dark shadow on
  the dark variant (unlock-dialog resolves dark even when the
  desktop is light), light glow on the light variant. The effect
  follows the style variant in effect on the lock screen.
- Builder: BOSS extension inputs are refresh-safe, so
  extension-only changes take the fast overlay-refresh path instead
  of a full rootfs rebuild.
- Development-only automated acceptance (not shipped in the ISO):
  `vm:fixture` builds a pristine stock Ubuntu disk once;
  `vm:script-test` applies the online installer over it on a
  throwaway overlay and runs in-guest checks; `vm:iso-test`
  autoinstalls the built ISO and runs the same checks. Both pass
  19/19 guest checks.

## [26.04.1-boss.1] - 2026-12-13

First pre-release line (not yet published; final Live/installed
acceptance deferred to pre-release testing).

- ISO built from Ubuntu Desktop 26.04.1 LTS with a layered Casper
  chain (`bogdanov-minimal` full base + standard/live deltas),
  11,343,036,416 bytes (SHA-256 `7322076d…82128`); dead stock layers
  pruned, enhanced-secureboot variations retained.
- WineHQ Stable with EXE/MSI associations, BOSS Start/Run dialog,
  Windows-style console alias wrappers (`dir`, `del`, `netstat`, …)
  with a one-time alias notice.
- Script installation over an existing Ubuntu Desktop 26.04 LTS:
  `install.sh` online one-liner (pinned SHA-256 source tarball,
  GitHub Releases) applying itself with `--live`; rerunning it
  refreshes the managed components.
- Automatic updates for Ubuntu (including the `-updates` pocket) and
  WineHQ via a narrow unattended-upgrades drop-in.
- MIT license for project code/build tooling (BOSS extension
  included), third-party license inventory in
  `THIRD_PARTY_LICENSES.md`; Noto Sans/Noto Sans Mono are the
  standard UI fonts.
- Static-check gate (`npm run check`: tsc strict, Biome, tests,
  ShellCheck, pyflakes, desktop-entry validation) blocking ISO
  builds on failure.
