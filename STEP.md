# STEP — release preparation checklist

**Status:** active release-preparation plan (rewritten 2026-12-11; the previous
PoC build history remains in git history and in PLAN.md decision history).
One commit per item below. ISO rebuilds happen only on an explicit user
command; the last complete ISO is `c33453fe…a37043c7` (33/33 verify checks,
built before the alias-wrapper gates).

## Decisions recorded 2026-12-11 (user)

- Final Live/installed acceptance and real EXE/MSI trials are deferred until
  pre-release. Keyboard shortcuts were physically checked by the user and
  work.
- PowerShell/PS1 are out of BOSS requirements (ADR-031–034 revised earlier):
  nothing is installed for them, no Start pin, no PS1 runner.
- Zorin-style EXE/MSI interception suggestions are post-MVP work for later
  versions, not release scope.
- Geist fonts are dropped. **Noto Sans** (and Noto Sans Mono) is the standard
  UI font; record as ADR-069 and set it as the schema default. Ubuntu Sans
  stays only where its variable weight axis is needed (Nautilus
  breadcrumbs).
- All documentation is in English. Remaining Russian text
  (`rebranding/COOKBOOK.md`, two lines in `COOKBOOK.md`) gets translated.
- No extra modules/packages are installed for the remaining alias
  candidates, and nothing is cut from the ISO yet.
- Contributions model: PRs are **not** accepted. Bug reports and feature
  requests are text-only GitHub issues (see CONTRIBUTING.md).
- Licenses must be inventoried with links to every used component, and the
  license for our own distribution must be chosen (proposal below, final
  confirmation by the user).

## ISO size: stock vs ours

Measured 2026-12-11:

| Image | Bytes | GiB |
| --- | --- | --- |
| Stock `ubuntu-26.04.1-desktop-amd64.iso` | 6,482,409,472 | 6.04 |
| Built `bogdanov-os-poc-amd64.iso` | 21,415,198,720 | 19.95 |

Delta: **+14,932,788,248 bytes (+13.9 GiB)**. Nothing is being cut yet
(user decision); this section only records where the growth comes from.

Stock `/casper` totals 4.9 GiB and is *layered*: one shared base
`minimal.squashfs` (3.2G), `minimal.standard.live.squashfs` (757M),
`minimal.standard.squashfs` (563M), plus ~160 small language/variant delta
layers (2–17M each) for 167 files in total.

Our `/casper` adds three **full** roots next to the retained stock layers:

| File in built ISO | Bytes |
| --- | --- |
| `bogdanov-live.squashfs` | 5,735,071,744 |
| `bogdanov-ubuntu-desktop.squashfs` | 4,919,349,248 |
| `bogdanov-ubuntu-desktop-minimal.squashfs` | 4,278,620,160 |
| **Sum** | **14,933,041,152** |

Why it grew:

1. The build emits separate full SquashFS images per root (to keep package
   databases consistent) instead of the stock layered chain that shares one
   base layer. Each full root duplicates the whole base system.
2. The Wine layer (~1.6 GB installed) is baked into all three full roots.
3. Stock content is retained alongside: stock casper layers, `/pool`,
   `/boot`, `/EFI`, language/variant deltas — nothing was pruned.
4. Extensions, icons, cursors and our wrappers are negligible (tens of MB)
   by comparison.

Shrinking later means pruning stock variant/language layers and/or moving
to layered roots; both are deferred by user decision.

## Auto-updates for all modules (design)

Goal: everything that can update automatically does, without a project APT
repository (outside MVP scope, ADR-006) and without new modules.

- **Ubuntu base:** stock `unattended-upgrades` covers security + ESM.
  Add the regular updates pocket to the allowed origins so normal Ubuntu
  updates also apply automatically.
- **WineHQ:** third-party origins are excluded by default. Add a narrow
  drop-in `/etc/apt/apt.conf.d/90-bogdanov-unattended-upgrades` with
  `dl.winehq.org:${distro_codename}` (verified from the WineHQ InRelease
  `Origin: dl.winehq.org`, Suite = codename) plus
  `${distro_id}:${distro_codename}-updates`.
- **Vendored components** (ArcMenu, Just Perfection, All-in-One Clipboard,
  Win11 icons, cursors, BOSS extension): APT cannot update pinned
  tarballs/zips. They update only on rebuilds (documented maintenance
  runbook). No cron/script self-updaters: they would break pinning and
  reproducibility for no security benefit (icons/cursors are static
  assets; extensions are pinned per Shell version).
- Gates: `rootfs.sh` requires the drop-in in every root; `verify.ts`
  checks it in the Live squashfs.

## Remaining release work (checklist)

- [ ] Auto-update drop-in above (overlay file + rootfs/verify gates).
- [ ] Fonts: ADR-069 (Geist dropped, Noto standard), SPEC §5 wording,
      schema-default `font-name='Noto Sans 11'` and
      `monospace-font-name='Noto Sans Mono 11'` in `ui.sh`, verify check.
- [ ] Version scheme + PoC rename: decide version format, then rename ISO
      filename, volid `BOGDANOV_OS_POC`, `/bogdanov-poc.json`, `poc.txt`;
      rename GitHub repository `bos` → `boss` and update the remote URL.
- [ ] Root `LICENSE` for our own code (proposal: MIT) and
      `THIRD_PARTY_LICENSES.md` inventory with links per component;
      BOSS extension stays AGPL-3.0-or-later because of the embedded
      Grand Theft Focus logic. User confirms the own-code license choice
      and wallpaper/logo redistribution rights before release.
- [ ] `CONTRIBUTING.md`: PRs not accepted; text bug reports and feature
      requests as issues only.
- [ ] README polish: user-facing download/verify/install sections,
      known limitations, contributing pointer; developer quickstart stays.
- [ ] Translate remaining Russian docs (`rebranding/COOKBOOK.md` fully,
      two lines in `COOKBOOK.md`) to English.
- [ ] Pin maintenance runbook: how to bump ArcMenu/Just
      Perfection/All-in-One Clipboard/Win11 icon pins per Ubuntu point
      release (record in PLAN.md).
- [ ] SBOM generation from the in-image `packages.txt`/`ui.txt` manifests
      for publication with each release.
- [ ] Signing/publication process: release checksum + signature, key
      custody, where artifacts are published. Decision needed.
- [ ] Deferred-by-decision items (not v1 scope): Playmouth theme proper
      and installer artwork stay stock (documented limitation); App
      Center sidebar stays stock; USB commands post-MVP; Zorin-style
      interception post-MVP; `tree`/`snippingtool` packages, `del`
      semantics, `type` builtin workaround, `netstat`/`route`/`arp`
      flag semantics — no modules installed for these now.
- [ ] Pre-release (testing, deferred by user): rebuild ISO from a clean
      tree on explicit command, `npm run verify`, Live desktop check,
      fresh installed VM, real EXE/MSI trials, physical shortcut recheck.
