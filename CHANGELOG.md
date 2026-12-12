# Changelog

All notable changes to Bogdanov OS are recorded here. The format is
based on [Keep a Changelog](https://keepachangelog.com/), and the
project versions releases as `<ubuntu-version>-boss.<n>`
(currently `26.04.1-boss.1`).

## [Unreleased]

## [26.04.1-boss.1] - 2026-12-11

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
