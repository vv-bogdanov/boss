# STEP — release preparation checklist

**Status:** active release-preparation plan (rewritten 2026-12-11; the previous
PoC build history remains in git history and in PLAN.md decision history).
One commit per item below. ISO rebuilds happen only on an explicit user
command; the last complete ISO is `18090f88…dd19` (layered roots,
dead stock layers pruned, 72/72 verify checks, 11,343,036,416 bytes).
Pre-release VM acceptance started 2026-12-11: autoinstall install +
installed-desktop boot passed (see PLAN.md history); manual GUI
installer click-through, Live visual check and real EXE/MSI trials
are still pending.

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
| Built `bogdanov-os-poc-amd64.iso` (full roots) | 21,415,198,720 | 19.95 |
| Built `bogdanov-os-26.04.1-boss.1-amd64.iso` (layered) | 12,315,656,192 | 11.47 |
| Built layered + dead stock layers pruned | 11,343,036,416 | 10.56 |

Layering (2026-12-11, user decision) saved **9,099,542,528 bytes
(8.47 GiB, −42.5%)** against the full-roots build; pruning the dead
stock layers (stock live delta + per-language layers, 76 files) saved
a further **972,619,776 bytes (0.906 GiB)**. Remaining delta against
stock: **+4,860,626,944 bytes (+4.53 GiB)**; this section records where
the size comes from.

Stock `/casper` totals 4.9 GiB and is *layered*: one shared base
`minimal.squashfs` (3.2G), `minimal.standard.live.squashfs` (757M),
`minimal.standard.squashfs` (563M), plus ~160 small language/variant delta
layers (2–17M each) for 167 files in total.

Our `/casper` adds one layered chain next to the retained stock layers
(full customized base plus standard/live deltas computed over snapshots
of the previous merged roots by `scripts/delta.py`; the merged chain
was verified byte-for-byte against the Live merged root):

| File in built ISO | Bytes |
| --- | --- |
| `bogdanov-minimal.squashfs` (full base) | 4,278,620,160 |
| `bogdanov-minimal.standard.squashfs` (delta) | 649,031,680 |
| `bogdanov-minimal.standard.live.squashfs` (delta) | 905,822,208 |
| **Sum** | **5,833,474,048** |

Previously these roots were three separate full images totalling
14,933,041,152 bytes, each with the Wine layer (~1.6 GB installed)
baked in. Remaining growth against stock comes from:

1. The Bogdanov chain itself (base system + Wine + UI kept once,
   standard/live deltas on top) instead of the stock chain.
2. Stock content retained alongside: the stock `minimal`/`minimal.standard`
   parents (load-bearing for the retained enhanced-secureboot variations),
   their small variant deltas, `/pool`, `/boot`, `/EFI`. The unused stock
   live delta and per-language pruning layers were pruned (2026-12-11).
3. Extensions, icons, cursors and our wrappers are negligible (tens of MB)
   by comparison.

Shrinking further would mean dropping the enhanced-secureboot variations
together with their stock parents (~3.8 GiB); that is a functional cut
and stays a later decision. Final Live/installed acceptance of the
layered chain is deferred to pre-release like the rest of acceptance.

**Decision deferred (2026-12-11): squeezing under 10 GB for free
Cloudflare R2 hosting.** Measured options against the current
11,343,036,416-byte ISO (nothing is cut yet):

- Compression only: zstd level 19 vs 3 on the stock base layer saves
  5.6% (3,746,430,976 → 3,537,387,520 bytes) at 4 min vs 8 s; the stock
  xz layer (3,432,136,704) still beats zstd-19. Live delta gains only
  1.3%. Whole-chain gain ≈ 0.24 GB — not enough alone.
- Removing `/pool` (stock offline .deb pool replayed from the source
  ISO: 1,288,305,210 bytes; restricted pool is nvidia/broadcom
  drivers) plus zstd-19 lands ≈ 9.8 GB, at the cost of offline driver
  installation during setup.
- Dropping enhanced-secureboot variations with their stock parents
  saves ≈ 4.05 GB (→ ~7.3 GB) but removes the Secure Boot install
  variant.

Revisit before first public release; R2 overage for the current size
is ~$0.02/month, so this is a free-tier-politeness choice, not a
budget blocker.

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

- [x] Layered roots: `bogdanov-minimal` full base + standard/live deltas
      (`scripts/delta.py`); ISO 21.42 GB → 12.32 GB, verify 70/70.
- [x] Dead stock layers pruned (stock live delta + per-language layers,
      `_enhanced-secureboot_*` and its stock parents retained): ISO
      12,315,656,192 → 11,343,036,416 bytes, verify 72/72.
- [x] Script installation over Ubuntu Desktop 26.04 LTS: `install.sh
      --root / --live` plus the one-line online mode of `install.sh`
      (python3-only download — stock Ubuntu Desktop has no curl —
      pinned SHA-256 tarball built by `scripts/package-source.sh`,
      published as GitHub Release assets). Single supported profile
      for both modes: stock Ubuntu Desktop 26.04 amd64, asserted in
      preflight (release, arch, tools, Yaru index) instead of
      per-tool fallbacks. Verified end-to-end in a clean container.
      Remaining before first publication: set `TARBALL_SHA256` from
      the release tarball (repo rename done).
- [ ] Phase 2 updates via APT repository (hybrid plan, user decision
      2026-12-11): one signed metapackage `bogdanov-os` in a flat
      GitHub Releases APT repo, origin added to unattended-upgrades
      like WineHQ; requires ADR-006/044 revision approval after MVP
      acceptance. Until then updates ride the idempotent online
      installer rerun (refresh mode) and ISO rebuilds.
- [x] Auto-update drop-in above (overlay file + rootfs/verify gates).
- [x] Fonts: ADR-069 (Geist dropped, Noto standard), SPEC §5 wording,
      schema-default `font-name='Noto Sans 11'` and
      `monospace-font-name='Noto Sans Mono 11'` in `ui.sh`, verify check.
- [x] Version scheme + PoC rename: release version is `26.04.1-boss.1`;
      ISO filename, volid, marker and `release.txt` renamed; GitHub
      repository renamed `bos` → `boss`, remote URL updated and pushed.
- [x] Root `LICENSE` (MIT for own code, confirmed by user) and
      `THIRD_PARTY_LICENSES.md` inventory with links per component;
      wallpaper/logo rights confirmed by the owner (self-drawn,
      AI-assisted). Grand Theft Focus snippet rewritten as original
      BOSS code (option B below); the extension is MIT.
- [x] `CONTRIBUTING.md`: PRs not accepted; text bug reports and feature
      requests as issues only.
- [x] README polish: user-facing download/verify/install sections,
      known limitations, contributing pointer; developer quickstart stays.
- [x] Translate remaining Russian docs (`rebranding/COOKBOOK.md` fully,
      two lines in `COOKBOOK.md`) to English; the two `Name[ru]` lines
      in COOKBOOK.md are intentional desktop-entry localizations.
- [x] Static-check gate before ISO builds: `npm run check`
      (`scripts/check.ts` — tsc strict, Biome lint, tests, ShellCheck,
      pyflakes + compile, desktop-file-validate) also runs in build
      preflight and blocks the build on failure; `npm run setup`
      installs shellcheck/pyflakes3/desktop-file-utils on the host.
- [ ] Pin maintenance runbook: how to bump ArcMenu/Just
      Perfection/All-in-One Clipboard/Win11 icon pins per Ubuntu point
      release (record in PLAN.md).
- [ ] SBOM generation from the in-image `packages.txt`/`ui.txt` manifests
      for publication with each release.
- [x] Tag-driven release automation (ADR-070/071): `v<version>` tag →
      check/build/verify/package → draft release, hosted
      `ubuntu-26.04` by default, self-hosted dev-host runner opt-in
      via dispatch; ISO as workflow artifact until Cloudflare R2
      storage is connected (2 GiB asset limit on every plan).
      Reproducible source tarball implemented; workflow committed.
- [ ] Signing/publication process: deferred until after pre-release
      testing by user decision (2026-12-11); hardware keys (YubiKey) are
      available, process TBD. Until then releases ship checksum-only.
- [ ] Deferred-by-decision items (not v1 scope): Plymouth theme proper
      and installer artwork stay stock (documented limitation; the
      first-run welcome raccoon is likewise a gnome-initial-setup
      builtin resource that theme overrides cannot replace, verified
      in a VM 2026-12-11); App
      Center sidebar stays stock; USB commands post-MVP; Zorin-style
      interception post-MVP; `tree`/`snippingtool` packages, `type`
      builtin workaround — no modules installed for these now (`del`/
      `erase` → `rm` and `netstat`/`route`/`arp` → `ss`/`ip` aliases are
      done, no modules needed).
- [ ] Online-installer support for the latest interim Ubuntu
      (planned post-MVP, user decision 2026-12-12; ISO stays
      LTS-only): parameterize `ui.sh` extension pins per GNOME
      Shell major version, relax the 26.04/resolute guards in
      `install.sh`/`verify_root` to a supported-release list, test
      script installation on the interim release in a VM.
- [ ] Build-time Ubuntu upgrades (planned for the second release,
      user decision 2026-12-12): in `components.sh` run
      `apt-get upgrade -y` with kernel packages held
      (`apt-mark hold` on `linux-generic-hwe-*`/`linux-image-*`/
      `linux-modules-*`, released after) so `/casper/vmlinuz` stays
      matched to its modules; live-script mode stays untouched.
      Until then the ISO ships frozen stock package versions and
      updates apply on first boot via unattended-upgrades.
- [ ] Pre-release acceptance (started 2026-12-11): clean rebuild +
      verify 72/72 done; autoinstall fresh-install VM passed
      (`BOGDANOV_INSTALL_COMPLETE`/`BOGDANOV_DESKTOP_READY` markers,
      installed desktop screenshot, layered chain resolved by both
      Casper and Subiquity). Still pending: manual GUI installer
      click-through, Live visual check, real EXE/MSI trials, physical
      shortcut recheck.

## Release plan

The step-by-step release runbook (versioning, pre-release gates,
tag flow, R2 publication, rollback) lives in
[RELEASE.md](RELEASE.md). Remaining before the first public tag:
full acceptance pass, the 10 GB squeeze decision, Cloudflare R2
bucket for the ISO, and pinning `TARBALL_SHA256` (release flow
sets it from the reproducible tarball).

## Release runner registration (manual, once)

The tag workflow (`.github/workflows/release.yml`, ADR-070/071)
runs by default on the free GitHub-hosted `ubuntu-26.04` runner
(disk-checked ≥80 GB free before building; a hosted-only cleanup
step removes preinstalled toolchains first). The self-hosted runner
on the development host (system labels only) is an
opt-in alternative via manual `workflow_dispatch`
(`runner: self-hosted`, dispatched from the tag ref so the
tag/version check passes). Registration is a one-time manual step
(the token comes from the GitHub web UI and is never committed):

1. Provision the host once: `npm ci && npm run setup` (the workflow
   itself needs no sudo and installs nothing system-wide).
2. On GitHub: repo **Settings → Actions → Runners → New self-hosted
   runner** (Linux/x64). Run the shown commands on this host,
   (default labels are fine — the workflow selects
   `[self-hosted, linux]`); install the runner as a service
   (`sudo ./svc.sh install` + `sudo ./svc.sh start`) so it survives
   reboots. Status done 2026-12-11: runner `SAT` configured on this
   host, service not yet installed; repo made public and private
   vulnerability reporting enabled via API (verified
   `{"enabled": true}`).
3. Release flow: bump the version (package.json; the check gate
   enforces consistency), run `npm run package:source`, copy the
   printed checksum into `install.sh` (`TARBALL_SHA256`),
   commit, then tag `v<version>` and push the tag. The workflow
   verifies tag == package version and pinned == built tarball
   checksum, builds and verifies the ISO, uploads it as a 7-day
   artifact, and drafts the release. The maintainer reviews the
   draft + artifact, then publishes or deletes the draft.

Private vulnerability reporting (manual, once): enable in repo
Settings → Advanced Security (\"Private vulnerability reporting\" →
Enable), or via the GitHub CLI/API after `gh auth login`:
`gh api repos/vv-bogdanov/boss/private-vulnerability-reporting`
(check) and `gh api -X PUT
repos/vv-bogdanov/boss/private-vulnerability-reporting -f
enabled=true` (enable). `gh` is installed by `npm run setup`.

Runner security boundary: the workflow triggers only on `v*` tags
pushed by the maintainer — never on pull requests or branches — so
no untrusted code executes on the host.

## Grand Theft Focus snippet: rewritten (option B, 2026-12-11)

Current state: four lines in `extensions/boss@bogdanov-os/extension.js`
connect `window-demands-attention` to `Main.activateWindow(window)`
(with our overview guard), attributed to Grand Theft Focus by zalckos
under AGPL-3.0 (`LICENSE.grand-theft-focus`). That makes the whole
BOSS extension AGPL-3.0-or-later in practice.

Options:

- **A. Keep as-is.** Zero work, zero license risk. Downside: the whole
  extension stays AGPL because of four lines.
- **B. Clean-room rewrite (recommended).** Reimplement the same
  behaviour from the GNOME Shell APIs with our own structure and small
  hardening: skip activation when the window already has focus, keep
  the overview guard, null-safe disconnect in `disable()`, named
  handler method. Keep a one-line credit ("Idea: Grand Theft Focus by
  zalckos"), delete `LICENSE.grand-theft-focus`, and the extension
  becomes MIT like the rest of our code. The *idea* (signal + activate)
  is a standard API idiom; this is an independent implementation, not
  copied code. Not legal advice — if in doubt, stay with A.

Pick A or B; B also removes the AGPL row from the license inventory
except an attribution note.

Decision 2026-12-11: option B implemented — own handler with
already-focused and overview guards, null-safe disconnect in
`disable()`, one-line idea credit; the AGPL text file was removed and
the extension is MIT like the rest of our code.
