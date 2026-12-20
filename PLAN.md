# MVP development plan

Ubuntu Desktop 26.04.1 LTS is pinned as the base. The 2026-12-11 layered ISO (`7322076d…82128`, 11,343,036,416 bytes, dead stock layers pruned) built successfully and passed 72 post-build checks; the merged layer chain was verified byte-for-byte against the Live merged root. An earlier QEMU run reached the BOSS Plymouth splash; full Live/installed visual acceptance is deferred until pre-release. Rebuild from a clean commit before predelivery. [Specification](SPEC.md) · [Architecture decisions](ADR.md)

## Development workflow

A small TypeScript CLI (zero runtime dependencies; typescript/@types/node are dev-only for `npm run typecheck`, also run in build preflight) delegates system operations to Docker, xorriso, squashfs-tools, and QEMU. `install.sh` configures a target Ubuntu Desktop root filesystem and doubles as the online installer when run standalone (no `overlay/` sibling). `npm run build` is the single build entry point to the common build implementation (`scripts/cli.ts`). Node runs on the host only.

| Command | Purpose |
| --- | --- |
| `npm run setup` | Update APT indexes, install host dependencies, and check the environment. Safe to rerun. |
| `npm run doctor` | Check the host environment without installing packages. |
| `npm run preload` | Download and verify the pinned source ISO ahead of a build. |
| `npm run extract` | Prepare the verified ISO's extracted tree. |
| `npm run components:install -- --root /path/to/rootfs` | Install Wine and project defaults in an explicit mounted Ubuntu root, through the builder container. The host root is rejected. |
| `npm run build` | Download and verify any missing inputs, extract the ISO, and write the result under `output/`. Preflight runs `npm run check` first and blocks on failure. |
| `npm run check` | Static checks: tsc strict, Biome lint, tests, ShellCheck, pyflakes/compile, desktop-entry validation. |
| `npm run vm:installer` | Open the built ISO in the manual installation VM. |
| `npm run vm:installer -- --profile theme` | Open the official Ubuntu ISO in a separate VM for theme development. |
| `npm run vm:desktop` | Install with Ubuntu Autoinstall, boot the installed disk, and open its GNOME desktop. Uses a separate development-only seed ISO. |
| `npm test` | Run project tests, including EXE/MSI handoff contracts, without a VM. |

Use Ubuntu 26.04 amd64 and Node 24 with npm on the host. If you use nvm, run `nvm install` and `nvm use`. `npm ci` installs Node project dependencies, and `components:install` applies OS components separately. The number of commands is flexible when they share the same build logic (ADR-056).

`setup` uses `sudo apt-get update` and installs the host packages listed in [the CLI](scripts/cli.ts), including Docker, QEMU/KVM, SPICE, UEFI, the viewer, ISO and SquashFS tools, signature verification, and Python. It may prompt for the sudo password. Configure access to the Docker daemon and `/dev/kvm` on the host. Run the build without sudo.

`original/` holds the source ISO and extracted tree, `work/` holds intermediate build files, `output/` holds ISOs, SHA-256 files and reports, and `vm/` holds VM state. All four directories are Git-ignored. [Ubuntu Desktop 26.04.1 amd64 release](https://releases.ubuntu.com/26.04.1/) · [Pinned configuration](config.json)

Update the pinned release explicitly. Verify the checksum manifest's signature and the ISO hash before using the source. Reuse cached downloads and extracted trees when the inputs match. Preserve the source's boot layout and account for the ISO's actual SquashFS layers.

The build resolves the stock Casper layer chains and applies the same `install.sh` to the minimal, standard, and Live merged roots (so package databases stay consistent), then emits one layered chain: `bogdanov-minimal.squashfs` (full customized base), `bogdanov-minimal.standard.squashfs` (delta over the base merged root) and `bogdanov-minimal.standard.live.squashfs` (delta over standard), computed by `scripts/delta.py` with character-device whiteouts for deletions. Casper and Subiquity resolve dot-separated chains by stripping the last segment repeatedly. Cached roots are invalidated by changes to the source checksum, installer, overlay, or builder scripts. The builder uses a digest-pinned official Ubuntu image and stock packages; temporary DNS, service-start policy, and mounts are restored before packing. xorriso replays the source BIOS/UEFI boot layout and refreshes changed media checksums.

The ISO retains the upstream images and enhanced-secureboot variants, so it is still larger than stock. Wine integration currently targets the ordinary minimal/standard installation and Live session. Enhanced-secureboot remains the original Ubuntu environment, without project additions; TPM-backed installation, Secure Boot, and hardware acceptance need separate verification. The layered roots retain the upstream languages and bypass language-pruning layers that carry an obsolete package database. Pruning retained stock layers remains a later size decision.

## Release checklist (merged from STEP.md, 2026-12-13)

STEP.md is removed; its remaining open items live here. Completed
items are recorded in Decision history below and in git history.

- [ ] Full pre-release acceptance: manual GUI installer click-through,
      Live visual check, real EXE/MSI trials through Wine, physical
      shortcut recheck. (Partial 2026-12-11: clean rebuild + verify
      72/72, autoinstall install + installed-desktop boot passed with
      serial markers and screenshot; layered chain resolves in both
      Casper and Subiquity.)
- [ ] ISO size decision (<10 GB for free-tier hosting, deferred
      2026-12-12, nothing cut): compression alone saves only ~0.24 GB
      (zstd-19 vs 3 on the base: 3,746,430,976 -> 3,537,387,520 bytes
      in 4 min vs 8 s; stock xz still wins on the base layer);
      removing `/pool` (1,288,305,210 bytes of offline driver debs)
      plus zstd-19 lands ~9.8 GB at the cost of offline nvidia/broadcom
      installs; dropping enhanced-secureboot with its stock parents
      saves ~4.05 GB (to ~7.3 GB) but ends the Secure Boot variant.
      R2 overage at the current size is ~$0.02/month.
- [x] ISO hosting: Cloudflare R2 bucket `bogdanov` with custom domain
      `get.bogdanov.space`; the release workflow uploads the single
      stable `boss.iso` object (+ `boss.iso.sha256`) with scoped R2
      secrets. Verified on the first tag run 2026-12-13 (HTTP 200,
      exact size); old dual-copy objects removed.
- [ ] Signing/publication: deferred until after pre-release testing
      (YubiKey available; process TBD). Until then checksum-only.
      This also gates the APT wiring (source + unattended origin)
      for the deb infrastructure below.
- [ ] Annotation: `TARBALL_SHA256` pin in `install.sh` must be set
      from the reproducible tarball before the first tag (the
      release workflow fails closed while it is empty).
- [ ] Phase 2 APT wiring (after signing): add the `bogdanov-os` apt
      source (flat `releases/latest/download` repo) to installed
      systems and its origin to unattended-upgrades. Deb build +
      repo index generation already exist (`scripts/build-deb.sh`,
      `scripts/build-apt-repo.sh`) and are container-tested;
      OpenCode Desktop is deliberately NOT in the deb (it
      self-updates via its electron generic updater).
- [ ] Build-time Ubuntu upgrades (second release): `apt-get upgrade`
      in build roots with kernel packages held (`apt-mark hold`),
      released afterwards; live online installer untouched.
- [ ] Online-installer support for the latest interim Ubuntu
      (post-MVP): parameterize extension pins per GNOME Shell major
      version, relax the 26.04/resolute guards to a supported-release
      list, test script installation on the interim release in a VM.
      ISO stays LTS-only (ADR-001).
- [ ] SBOM generation from in-image `packages.txt`/`ui.txt` manifests
      for publication with each release.
- [ ] Pin maintenance runbook: how to bump ArcMenu/Just
      Perfection/All-in-One Clipboard/Win11/OpenCode pins per Ubuntu
      point release (single source: `scripts/pins.sh`).
- [ ] Deferred by decision (not v1 scope): Plymouth theme proper and
      installer artwork stay stock (the first-run welcome raccoon is
      a gnome-initial-setup builtin resource that theme overrides
      cannot replace, verified in a VM); App Center sidebar stays
      stock; USB commands post-MVP; Zorin-style interception
      post-MVP; `tree`/`snippingtool` packages and the `type`
      builtin workaround need no modules now.

Runner notes (self-hosted option): the tag workflow defaults to the
free hosted `ubuntu-26.04` runner (disk-checked >=80 GB). The
self-hosted runner `SAT` is configured on the dev host with system
labels only; install/start its service when needed
(`sudo ./svc.sh install && sudo ./svc.sh start` in `~/actions-runner`),
dispatch from the tag ref with `runner: self-hosted`. Manual steps
only; the token from the GitHub web UI is never committed.

## Visual verification in VMs

All profiles share the same QEMU launcher. Use QEMU/KVM directly with a separate SPICE viewer. Keep VM disks, UEFI state, screenshots, logs, and runtime metadata under the Git-ignored `vm/` directory. Track the scenario source. When a command fails or is cancelled, release its resources and preserve existing VM disks.

- **Manual profile.** `vm:installer` attaches the built ISO and opens `vm/manual/`. Install Ubuntu Desktop using the stock installer. `vm:start --profile manual` boots the saved disk without the ISO after manual installation.
- **Theme profile.** `vm:installer --profile theme` verifies the official Ubuntu ISO and opens `vm/theme/` for manual installation. `vm:start --profile theme` boots its saved disk independently of project builds.
- **Automatic profile.** Use Ubuntu's stock Autoinstall for a new disk under `vm/desktop/`, shut down, detach both ISOs, and boot the installed disk. Serial markers distinguish installer completion from an installed GNOME session with Wine available. Reuse verified installed state on later starts. Logs and screenshots stay with the VM. [Ubuntu Autoinstall documentation](https://canonical-subiquity.readthedocs-hosted.com/en/latest/intro-to-autoinstall.html)
- Automatic defaults: English locale, US keyboard, Asia/Tashkent, a local `bogdanov` user with password `bogdanov`, automatic login, and partitioning `/dev/vda`, the sole virtual disk. The seed and credentials stay under `vm/`, outside the product ISO.
- Associate each profile with its ISO checksum and machine configuration. For a mismatch, `--fresh` starts a new installation and preserves the old directory. Avoid opening the same disk in two QEMU processes. The `manual` and planned `desktop` profiles use the built ISO and should point developers to `build` when it is absent.

```bash
npm run vm:start -- --profile manual
npm run vm:console -- --profile manual
npm run vm:shell -- --profile manual
npm run vm:stop -- --profile manual
npm run vm:installer -- --profile manual --fresh
```

Use `--profile theme` to manage the theme VM. Closing the viewer leaves the guest running. `vm:shell` sends Ctrl+Alt+T and connects the viewer. `vm:stop` requests a graceful shutdown.

The host settings in `config.json` use KVM, the host CPU model, 4 vCPUs, 8 GiB RAM, a sparse 64 GiB disk, VirtIO storage and networking, UEFI, and a 1280×800 display. These are starting values. Verify graphical performance separately. The PoC uses virtio-vga. VirGL/OpenGL, Venus/Vulkan, DXVK performance, and gaming performance remain unverified. Bring the serial-based installed-system check to the Ubuntu base using existing guest capabilities.

The theme profile exposes `overlay/usr/share/themes/` and `overlay/usr/share/icons/` over read-only VirtIO 9p. After manual installation, create `/usr/local/share/themes` and `/usr/local/share/icons` inside the guest and add these entries to its `/etc/fstab`.

```fstab
bogdanov-themes /usr/local/share/themes 9p trans=virtio,version=9p2000.L,cache=none,ro,nodev,nosuid,nofail,x-systemd.automount 0 0
bogdanov-icons /usr/local/share/icons 9p trans=virtio,version=9p2000.L,cache=none,ro,nodev,nosuid,nofail,x-systemd.automount 0 0
```

The theme VM forwards `127.0.0.1:2224` to guest port 22. Set up SSH and its key inside a new guest as needed. Desktop appearance experiments on the host live in the [GNOME cookbook](COOKBOOK.md).

Background references include [QEMU/KVM and VirtIO](https://www.qemu.org/docs/master/system/introduction.html), [virt-manager / virt-viewer](https://virt-manager.org/), [SPICE](https://www.spice-space.org/spice-user-manual.html), and [VirtIO GPU](https://www.qemu.org/docs/master/system/devices/virtio/virtio-gpu.html). VirtualBox and VMware documentation were also reviewed. No local benchmark established a performance ranking. [VirtualBox](https://docs.oracle.com/en/virtualization/virtualbox/7.2/user/) · [VMware Workstation](https://www.vmware.com/products/desktop-hypervisor/workstation-and-fusion)

## Milestones

| Stage | Work | Acceptance |
| --- | --- | --- |
| 1. Base | Pin Ubuntu Desktop 26.04.1 LTS and its SHA-256. Verify the GNOME and installer contents, architecture, boot modes, overrides, and Autoinstall. | An identified base and a small VM scenario with an observed result. Verify actual versions. |
| 2. Minimal integration | Use `install.sh`, `overlay/`, and `assets/`. Share build logic and distinguish system defaults, the Live session, and new-user defaults. | A clean Ubuntu system receives the overlay. Reruns preserve preferences and avoid duplicates. |
| 3. Compatibility | Configure Wine associations, menu and terminal entries, and wrappers. PowerShell/PS1 execution is optional user-installed software, outside the BOSS feature set. | EXE/MSI files are handed to Wine by the integration. BAT/CMD have an explicit run action; SH follows the stock flow. |
| 4. Interface | Assemble Bogdanov Default, light and dark modes, fonts, icons, desktop controls, system applications, branding, and SPEC §6 shortcuts. | The new-user desktop appears automatically. Both modes are legible and controls work. Document exceptions. |
| 5. ISO | Reuse `install.sh` logic through the npm build (`scripts/cli.ts`) and customize the stock installer within its supported configuration. Keep source, work, and output separate. | A repeatable checksum-backed build applies the expected defaults in Live and after installation. |
| 6. Acceptance | Run minimal integration tests and inspect the OS in QEMU/KVM. Defer broader coverage until after MVP. | Pass the required smoke checks and SPEC §12. Document commands, configuration, versions, results, and limitations. |

Check risky compatibility paths, new-user defaults, and VM interaction before polishing the desktop. Identify the source and licensing of any overrides. A repeatable process does not imply byte-identical ISO builds.

## MVP smoke tests

`npm test` checks the project's contracts, including that EXE and MSI paths reach `wine start /unix` unchanged, including spaces and Cyrillic characters. These checks do not run Wine or establish third-party application compatibility. The user chose to defer final acceptance, including real EXE/MSI trials, until pre-release.

Verify the OS with `build`, `vm:installer`, `vm:desktop`, and visual acceptance. Autoinstall is a development tool under ADR-057, separate from the two smoke tests. Per user decision, defer final Live/installed acceptance and real EXE/MSI trials until pre-release. Broader compatibility matrices and gaming remain outside the current test scope.

## Engineering notes

- The PoC targets WineHQ Stable from its official Ubuntu 26.04 repository, the EXE/MSI desktop handler, a local `/etc/os-release` override with dpkg diversion, GRUB distribution text, and media branding. Keep recommended Wine dependencies, new WoW64, standard per-user configuration, and APT updates. Bottles is excluded at this stage. The interface theme is assembled; remaining visual/release acceptance is deferred until pre-release. Branding inventory and step-by-step rebranding plan: [rebranding COOKBOOK](rebranding/COOKBOOK.md).
- Baseline Live check (2026-12-09, STEP Phase 0): the build succeeds and the Live desktop works, but ubuntu-desktop-bootstrap autostart crashes with a generic error in the built ISO while the stock ISO installer works in the same VM configuration. Ruled out in-guest: live user/hostname and os-release NAME. Casper derives live HOST/USERNAME from the first word of `.disk/info` (flavour), overriding `casper.conf`; `scripts/media.py` now pins `hostname=ubuntu username=ubuntu` on the kernel command line to keep the stock live identity independent of media branding text. Resolved 2026-12-10: the crash was our custom `.disk/info` first line (`Bogdanov OS PoC — …`) breaking ubuntu-desktop-bootstrap parsing — with the stock `.disk/info` bind-mounted in a running guest the installer opens normally; `scripts/media.py` now preserves the stock file verbatim. Also fixed from user feedback on the Live VM: Just Perfection `panel-size=48`/`panel-icon-size=16` and ArcMenu `position-in-panel='Center'` in the dconf defaults (panel height and centered Start menu were missing).
- STEP PoC UI build executed (2026-12-09, phases 0–7 in [PLAN.md release checklist](#release-checklist-merged-from-stepmd-2026-12-13)): `scripts/ui.sh` applies skel CSS, dconf system defaults (with `/etc/dconf/profile/{user,ubuntu}` — minimal roots ship no profile reading system-db:local), pinned GNOME extensions (ArcMenu 74/Just Perfection 38/All-in-One Clipboard 31 from EGO tags, SHA-256 verified), BOSS, `yaru-white` cursors size 32 and Win11 icons with COOKBOOK fixups. A previous ISO was visually checked in Live and an Autoinstall-installed VM (`vm/desktop`). Fixed along the way: seed ISO in `scripts/autoinstall.ts` attaches as `ide.1` (a second default IDE CD collided with the install CD). The GUI installer issue was resolved 2026-12-10 by preserving stock `.disk/info`. Known limits: App Center sidebar stays stock; cursor on the GDM screen was not visually captured.
- WineHQ's Resolute metadata lists `winehq-stable` / `wine-stable` 11.0.0.0~resolute-1 for amd64, with both Windows architectures and only the 64-bit Unix backend. The package list and contents were inspected; this alone is not an installation or application compatibility result. Verify the WineHQ signing key and APT signatures before installation. [Official source](https://dl.winehq.org/wine-builds/ubuntu/dists/resolute/winehq-resolute.sources)
- The current ISO installs WineHQ Stable 11.0.0.0~resolute-1. The [desktop handler](overlay/usr/share/applications/bogdanov-wine.desktop) forwards files to `wine start /unix`; `npm test` checks the handoff contract. A prior WinSCP/MSI trial used a separate VM with Wine 10 and is not evidence of compatibility on this ISO.
- A previous agent environment had `no-new-privileges` set and lacked a visible system SPICE module. VM trials used official SPICE packages unpacked under `original/tools/root`. Use the commands below only if those packages are already unpacked and `doctor` reports missing SPICE. On a normal host, use `npm run setup`.

```bash
export QEMU_MODULE_DIR="$PWD/original/tools/root/usr/lib/x86_64-linux-gnu/qemu"
export LD_LIBRARY_PATH="$PWD/original/tools/root/usr/lib/x86_64-linux-gnu${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
```

## Windows and DOS commands in Bash

Implemented and shipped (see SPEC §8 for the list and semantics): the core §8 wrappers plus DOS-style aliases in `/usr/local/bin` (`dir`, `cls`, `copy`, `move`, `ren`, `md`, `rd`, `del`/`erase`, `findstr`, `where`, `ver`, `path`, `tasklist`, `netstat`/`route`/`arp`, `tracert`, GUI-marker `calc`/`edit`), each gated in the ISO roots and `verify`. Decision history below records the per-alias choices; `type` remains the bash builtin.

## USB modes and target validation

Defer both modes until VM acceptance. Both erase the target and require an explicit USB command, separate from build and tests.

- `flash` writes the verified Live or installer ISO directly to the target, flushes it, then checks SHA-256 by reading back the image range. `install` performs a full installation directly from the Ubuntu Live environment. Place the bootloader and partitions on the USB target, preserve its programs and settings across reboots, and leave host disks intact.
- Accept a whole USB flash drive with an unambiguous model and serial and a capacity **below 500 GB** (`size < 500_000_000_000` bytes) that can hold the image or installation. USB transport, removability, and size are individual signals. Reject ambiguous devices and known HDDs or SSDs.
- Use udev, lsblk, and device relationships to exclude internal and system drives, boot and swap devices, the project and source ISO drive, read-only media, and busy devices. Unknown topology is a rejection. Provide no `--force` bypass.
- Select by `/dev/disk/by-id/usb-…`. Display model, serial, capacity, and partitions, then confirm erasure of that drive. Unmount only the confirmed drive without forcing it. Recheck identity, capacity, and use immediately before writing and keep the verified descriptor and lock. Stop if the drive is reconnected or replaced.
- `usb install` must verify the target and invoke the stock installer in a suitable Live environment. Preparing and launching that environment is still pending. A target validated by the CLI must be verified as the target actually selected in the installer. Keep Node out of the product ISO for this command alone. Verify autonomous boot and persistence afterward.
- Test with simulated device layouts and virtual USB. Physical writes to host drives are outside those tests, and success in a VM does not establish hardware compatibility.

- Multi-version Ubuntu support (decided 2026-12-12): the ISO stays LTS-only (ADR-001). The online installer will gain
  best-effort support for the current interim release (26.10 Stonking at decision time; WineHQ `stonking` repo verified
  available) after MVP, once extension pins in `ui.sh` are parameterized per GNOME Shell major version and the
  version guards in `install.sh`/`verify_root` accept a supported-release list instead of exactly 26.04/resolute.
  No second ISO: interim releases are 9-month EOL churn that doubles the build/test matrix for a Windows-migrant
  audience that benefits more from LTS stability (HWE kernels already roll new hardware enablement into LTS).

## Approaches to evaluate

These are implementation options. Validate compatibility and confirm scope before adopting them.

- Historical: the Ubuntu/Wine 10 PoC build was stopped at the user's request on 2026-12-08. Superseded by later successful builds. Latest ISO: `c33453fe8ba108b02ad8cb8d23ab9d8af5307437fb99e4cc78e98e24a37043c7`, `npm run verify` 33/33. The most recent Live VM reached GRUB/Plymouth only; final Live and installed-VM acceptance is deferred until pre-release.
- Start with GNOME Shell and Ubuntu Dock settings, and use existing extensions as needed. One layout places the panel at the bottom, the menu and search on the left, and the tray and clock on the right. Verify overrides on a clean install independently of the cookbook.
- Evaluate a compact Start layout with pinned apps, optional frequent apps, and an alphabetical all-apps list in one scroll area. ArcMenu 11 opens All Apps on a separate page. The stock Windows layout shows the full list alongside pins. Prefer a supported layout or an upstream option before considering custom code.
- Change GNOME Settings entry points and use supported configuration. For the MVP appearance pass, focus on visual cues familiar to Windows users, including navigation, color, and icons. Keep the stock labels, explanatory text, and control behavior. Defer extensive regrouping.
- For Nautilus, consider the File Explorer name, folders and drives in the sidebar, address and search controls, and familiar context actions. Preserve stock hidden-file and extension behavior.
- For the stock Ubuntu terminal, verify the paths and arguments for `wine cmd` and `bash`. Wrappers pass arguments and the working directory. Verify command lookup separately inside Wine CMD. Provide distinct edit and run actions for scripts.
- Keep Steam and Proton/game integration out of the current PoC step. Reuse upstream components when that phase starts.
- Pin versions and expected results when testing apps and scripts. Include paths with spaces and Cyrillic. Windows API/WMI, services, drivers, anti-cheat, Office, and Adobe workflows need separate checks.
- Check supported installer appearance overrides and Autoinstall input on the pinned ISO. xorriso and squashfs-tools remain candidates for build steps. Cubic was considered. Any tool needs to fit the automated `npm run build` workflow.
- QEMU/KVM with virt-manager, UEFI/OVMF, snapshots, 8 vCPUs, 16 GB RAM, a dynamic 64 GB disk, and VirtIO/3D were discussed as candidates. Choose boot modes explicitly and verify graphics capability separately.
- Record actual package versions, pin needed third-party resources, and retain standard Ubuntu updates. Zorin OS and Linux Mint are usability references. Verify GNOME support and asset provenance and licensing before inclusion.
- Website review by persona (2026-12-12, options for approval, nothing adopted): the landing works for a home Windows-switcher but lacks a pre-release status and honest CTA while no public ISO is published, system requirements, install-safety/dual-boot and Secure Boot notes, a verified compatibility/app-alternative matrix, Russian-language content, support/update policy, and admin-facing material (for schools/organizations: a Zorin-style 5-step pilot migration guide adapted to BOSS — test from USB, inventory apps, pre-deploy alternatives, pilot group, imaging/stock-Ubuntu AD-LDAP/printers — with BOSS-specific items marked unverified until tested). Zorin ideas worth borrowing on the site are the revive-old-PC angle (with our own measured requirements, no 15-year promise), layout-familiarity visuals, help-center troubleshooting structure, and real testimonials only after pilots. Product-side Zorin analogues (education bundle/Kolibri offline content, classroom/fleet management like Grid/Veyon, layout switcher, Lite profile) stay post-MVP options: they conflict with current scope (ADR-016 single theme, ADR-042 developer tools out of MVP, ADR-044 release infrastructure deferred, ADR-051 exe suggestions deferred) and need explicit ADR/SPEC approval plus measured verification before any claim.
- Website localization after the first public release (owner request 2026-12-12): evaluate automatic machine translation into all major languages (Google Translate-based widgets/services or other MT providers) versus generated static i18n pages; check provider terms, Russian technical-term quality, SEO/hreflang behaviour and maintenance cost before adopting any option. No localized pages ship until this post-release decision.
- Tag-driven release automation on GitHub (decided 2026-12-11, ADR-070: self-hosted runner on the dev host, tag-only trigger, draft release; cloud ISO storage later): a `v<version>` tag runs check → build → verify → package on a self-hosted runner (the dev host already satisfies disk/Docker/tool constraints; GitHub-hosted runners offer ~14 GB disk and no privileged Docker nesting for our overlay/mount builder, and would need a rootfs refactor). Hard constraint found in GitHub docs: release assets must be **under 2 GiB**, so the ~10.6 GiB ISO cannot be a Release asset — the release would carry the source tarball + checksums + notes, with the ISO as a workflow artifact and/or external object storage later. Prerequisite: reproducible source tarball (`--sort=name --mtime=<commit time> --owner=0 --group=0 --numeric-owner`, `gzip -n`) so the SHA-256 pinned in `install.sh` matches the CI-built tarball; today `package-source.sh` tars checkout mtimes, so hashes differ per build. Adopting this revises ADR-041 (no CI/CD) and ADR-044 (release infrastructure after MVP) — needs explicit approval per AGENTS.md. Signing plug-in point: checksum-only until the post-testing YubiKey process, then GPG-detached signatures from the runner host. Pricing/disk findings 2026-12-11 (GitHub docs): standard runners are free and unlimited on public repos; the public `ubuntu-26.04` standard runner is 4 vCPU/16 GB with only 14 GB of disk *guaranteed*, though GitHub's runner-image maintainer states public machines actually carry a 150 GB disk with ~90 GB free and no plans to shrink it soon. Our fresh-build peak is ~55 GB (source ISO+extract ~13 GB, work trees ~29 GB, output ISO ~11 GB), so the free standard runner likely fits today but is not contractually safe. Larger runners (75-150 GB+ disk, Linux 4-core $0.012/min, roughly $0.20-0.30 per release) are only available to organizations/enterprises on Team/Enterprise plans, not personal accounts, and the 2 GiB release-asset limit applies on every plan. Third-party managed runners sell big-disk minutes from ~$0.012/min with small free credits, at the cost of a vendor dependency. Reproducible source tarball implemented 2026-12-11 (verified identical SHA-256 across rebuilds).

## Shortcut rollout

Status 2026-12-11: bindings and BOSS shipped as system defaults. The user has physically checked the shortcut combinations and reports they work. Final acceptance in the current ISO, including a clean installed VM, is deferred until pre-release.

The development profile has Super+E for Files, Super+I for Settings, Super+R for Run, Super+Shift+S for the screenshot UI, and Ctrl+Shift+Esc for Resources. Super+Tab is assigned to the overview. Super+M retains notifications. All-in-One Clipboard is configured on the development host with Super+V for history and Super+Period for emoji. ArcMenu on Super and Tiling Shell on Super+Arrow were already configured (Tiling Shell is not shipped in the OS — stock Mutter tiling instead, see Decision history). Physical shortcut checks are user-confirmed; clean-profile acceptance is deferred until pre-release.

1. Recheck the SPEC §6 shortcuts in the fresh installed VM at pre-release; the user has physically confirmed the shortcut combinations work.
2. SPEC §8 wrappers are present under `/usr/local/bin`; verify them in the fresh installed VM at pre-release. PowerShell and PS1 support are excluded from BOSS requirements; there is no BOSS PowerShell branch or stub, and the Bash fallback runs `pwsh` only when the user has installed it.
3. BOSS supplies a dedicated Start control on the primary Ubuntu Dock, one system-tools menu for right-click and Super+X, and a clock that stays last when Just Perfection uses its maximum right offset. A headless GNOME 50 session verified ArcMenu activation, both system-tools triggers, Super+1 dispatch to slot 1, and clock order with 25 extra indicators. Final visual acceptance in the current ISO is deferred until pre-release.
4. The system-tools menu uses native Ubuntu counterparts. Defer an equivalent for Device Manager, Computer Management, Mobility Center, and an elevated terminal. App Center opens normally and Desktop shows the current workspace by minimizing its windows. Additional docks and auto-hide behavior are unverified.
5. The headless GNOME 50 session verified that only BOSS handles the bottom panel, Start is absent during lock, and the dock control and panel placement return after unlock. The installed-VM check is complete for an earlier ISO; repeat on the current ISO at pre-release.
6. Apply the verified extension and bindings as shared new-user defaults through the installation overlay. Preserve existing user overrides. Done for the PoC via dconf system defaults + skel, unlocked so user overrides persist; final release acceptance is deferred until pre-release.

## PoC UI build plan (automating COOKBOOK)

Goal: one `npm run build` produces a Live ISO whose desktop already looks and behaves like the development-host COOKBOOK profile — CSS, GNOME settings, extensions, BOSS, Win11 icons and the `yaru-white` cursor — checked first in the Live VM, then for the installed user. Rebranding (names outside the existing PoC minimum, logos, wallpapers, Plymouth/GDM) is deferred to [rebranding COOKBOOK](rebranding/COOKBOOK.md).

Canonical step plan: [PLAN.md release checklist](#release-checklist-merged-from-stepmd-2026-12-13) — baseline build, inventory/pins, CSS via skel, extensions + dconf defaults, BOSS, cursors from `boss-cursor/`, Win11 icons, and the Live/installed acceptance gates. One commit per phase after the baseline gate.

## Post-MVP ideas

See SPEC §13 for sequencing. The entries below are candidates for investigation.

| Area | Ideas |
| --- | --- |
| Applications | Chrome from its official source after checking redistribution terms, OpenCode Desktop/CLI, and improved graphical install, update, launch, and removal for Linux and Windows applications. |
| App Center appearance | Revisit matching the sidebar background to the main pane, hiding the vertical divider, and using color navigation icons. Evaluate upstream support for configuring the Flutter theme. Keep the official Snap for the MVP and require separate approval under ADR-004 for any custom build. [Current theming limits](COOKBOOK.md#ubuntu-app-center-sidebar) |
| EXE/MSI interception | Identify installers and suggest native releases or alternatives in the style of Zorin Exec Guard. Forking and integration need separate approval. [Research](research/topapps/zorin-exec-guard.md) |
| Settings | Consider System, Devices/Bluetooth, Network, Personalization, Apps, Accounts, Time and Language, Gaming, Accessibility, Security, and Updates. Evaluate a custom settings shell separately. |
| Unobtrusive security | Low-priority background checks, quarantine, no forced restarts, few prompts, and privilege separation. Check the base for ClamAV, AppArmor/firewall, unattended-upgrades, Lynis, AIDE, and fwupd. A schedule is still open. Update AIDE baselines after legitimate changes. Evaluate Windows app isolation with its UX. A security center could display status from existing tools. |
| AI | OpenCode System Assistant for onboarding, diagnostics, apps, and automation. Use stock configuration and verify `/etc/opencode/`. Design permissions, approval for sensitive actions, supported privilege elevation and isolation, and restrict automatic log sending. Cloud models may cost money. |
| Recovery | Timeshift for system state, Kup or restic for user files. |
| Desktop utilities | Phone integration, file panes, terminal integration, window rules, and virtual desktops. Candidate shortcuts include Win + Ctrl + arrow keys, F2, Alt + Enter, and Ctrl + Shift + N. Preserve working defaults. |
| Nautilus | Shell in the current directory, full path, archiving, network shares, and access to Wine's C: drive. Keep stock file systems and opt-in power-user settings. KeePassXC, WireGuard, Flatseal, uBlock Origin, and administration tools are optional candidates. |
| Installation | Research OEM setup, recovery, automated and offline installations, dual boot, encryption, Secure Boot, and TPM separately. |
| Appearance | Classic, Standard, Modern, and Dock are possible layouts. The MVP has one Bogdanov Default theme and two modes. Papirus, Tela, Inter, Manrope, and IBM Plex are candidates. |
| Releases | CI/CD, ISO and release signatures, SHA-256, dependency verification, SBOMs, and attestations. Keep the signing key separate from CI. Before release, verify Ubuntu and proprietary redistribution terms, asset licenses and provenance, and real hardware, including drivers, Wi-Fi/Bluetooth, power, and gaming workloads. |

## Repository hygiene proposals (SOTA alignment)

Done 2026-12-11: `.gitattributes` (LF normalization + binary list),
`__pycache__` ignores, `CHANGELOG.md` (Keep a Changelog),
`SECURITY.md` (private GitHub vulnerability reporting; enable it in
repo settings), `.github/ISSUE_TEMPLATE` bug/feature templates
aligned with the text-only contribution model (no CI workflows —
ADR-041), `package.json` repository/bugs/homepage/license metadata,
and a release-version consistency step in `npm run check`
(`package.json` version must match `install.sh` and
`overlay/.../release.txt`).

Proposed later, only if the trigger hits:

- SBOM publication from in-image manifests (already in the release checklist above).
- Release signing/attestation together with the phase-2 APT repo
  (see ADR-070/071); until then checksum-only.
- Move `COOKBOOK.md`/`rebranding/`/`research/` under `docs/` only if
  the root markdown count keeps growing (GitHub renders root
  README/CONTRIBUTING/SECURITY/LICENSE specially; keep those).
- Quarterly manual `npm audit` review; Dependabot PRs are declined
  because PRs are not accepted in this project (CONTRIBUTING.md).
- `CITATION.cff` only if external citation becomes relevant.

## Decision history

- 2026-12-20 · Owner approved ADR-073's bounded post-MVP Security Center v1: GUI + declarative settings over stock Ubuntu components, host prototype first, and OS-build integration only after the host gates plus a separate owner go-ahead. This narrows the earlier broad deferral of additional security work in ADR-042/044/045; reason: proceed with a small, independently testable security UI without adding a protection engine or expanding the current OS image. The owner has explicitly paused Step 5 while polishing locally; no Security Center changes are authorized for the OS build yet.
- 2026-12-12 · Website restructured at owner direction (supersedes the pre-release-warning and Russian-page parts of the entry below): the home page is now a conversion-first landing with two primary CTAs (download the ISO; install over an existing Ubuntu in one command, with a copy button) and no pre-release warnings, written ahead of the planned public ISO publication (Cloudflare R2 storage connection is the next release step, see RELEASE.md). Technical details (requirements, compatibility matrix, build specs, deployment notes, limitations) moved to `/tech/`; specs/compatibility tables stack on mobile. The Russian landing page was removed before public launch at owner request; post-release automatic localization is recorded as an option above. Previous state: honest pre-release banner/CTAs and an EN+RU landing with technical sections inline.
- 2026-12-12 · Website P0+P1 implemented on the hand-rolled static landing (no Jekyll theme, user agreed to defer themes): pre-release status banner with honest CTAs (no public ISO/pin published yet), Ubuntu 26.04 baseline requirements and install-safety notes, an honest compatibility matrix, school/admin and organization pilot guidance with unverified items marked as such, a power-user spec table, a Russian page at `/ru/`, and carousel thumbnail photos replaced by dot indicators. Naming clarified site-wide: full name **Bogdanov OS Suite**, short name **BOSS** (consistent with ADR-066's `Bogdanov OS Suite (BOSS)` presentation name). Previous state: English-only landing promising an ISO/one-command install with no status, requirements or admin sections.
- 2026-12-12 · ADR-011/012 revised (user approved): `build-iso.sh` removed; `npm run build` is the single build entry point. Previous decision: ADR-011 listed `build-iso.sh` in the starting layout and ADR-012 reused logic through it. Reason: the wrapper exec'd the deleted `scripts/cli.mjs` after the TypeScript migration and duplicated `npm run build` (multi-factor review pass-01 cluster C1, found by 17 phases); one entry point removes the drift surface. SPEC/PLAN synced, code updated in follow-up commits.
- 2026-12-10 · Live boot fixed after initrd regeneration (found while verifying the palette build in a Live VM: `Unable to find a medium containing a live file system`): Casper accepts a medium only when `.disk/casper-uuid-generic` matches `conf/uuid.conf` inside the initrd, and the regenerated initrd gets a fresh UUID (`CASPER_GENERATE_UUID=1` in the live root) while the ISO kept the stock one — so every ISO built with the regenerated initrd (since the Plymouth watermark commit) would not boot Live. `rootfs.sh` now extracts the generated UUID from the new initrd (`unmkinitramfs` in the chroot), `media.py finish` requires it, `iso.ts` maps it to `/.disk/casper-uuid-generic`, and `verify.ts` checks the equality. Stock-initrd builds are unaffected.
- 2026-12-10 · Terminal palette default is GNOME (not Campbell, which was considered first and then replaced by user decision): `99_bogdanov.gschema.override` in `ui.sh` sets `org.gnome.Ptyxis.Profile palette='gnome'`, overriding Ubuntu's `10_ptyxis.gschema.override` default `Ubuntu` — the same supported mechanism Ubuntu itself uses. Ptyxis creates the first profile on first launch without writing a palette key, so the profile reads the schema default; an explicit user palette choice in dconf still wins (defaults stay unlocked).
- 2026-12-10 · Live Plymouth splash now shows BOSS: the Live initrd is regenerated in `rootfs.sh` (bogdanov-live root, after the verify gate) and swapped in by `media.py`, so the watermark/fallback baked into the initrd are the BOSS ones (installed systems already picked them up via diverted pixmaps at install time — verified on the manually installed VM: BOSS watermark on Plymouth, BOSS logo on GDM). Installer branding experiment (bind-mounting replacement Welcome assets over the snap in a test VM) cannot work productively — snap-confine mounts/unshared namespaces hide external binds and repacking the seed snap breaks seed asserts — so the stock Ubuntu installer appearance stands as a documented limitation; update channels stay stock (no auto-update disabling).
- 2026-12-10 · Codebase tidy (review P0/P1, item 2 deferred): extension pins have a single source in `ui.sh` (rootfs gate and verify read expected versions from the in-image `ui.txt` manifest); stale PoC strings fixed; STEP.md marked completed; unit tests added for vm arguments/state and verify helpers; bos-watch reformatted to the common style with `.editorconfig`; CLI errors print a stack trace under `DEBUG=1`.
- 2026-12-10 · Node CLI migrated fully to TypeScript (ADR-067): dev-only typescript/@types/node, `npm run typecheck` in build preflight, unit tests for parseArgs/QMP key mapping plus bash syntax checks in `npm test`; builder/chroot shell scripts stay bash (no Node in those environments).
- 2026-12-10 · Pixmaps logos are the new `boss-logo*.svg` files: os-release `LOGO=boss-logo` and the login-screen logo override point at them, and the 187×72 text PNGs are generated at build time with `rsvg-convert` in `ui.sh`. Because gnome-control-center and the Plymouth watermark hardcode the stock `ubuntu-logo*` paths, those base-files files are additionally dpkg-diverted in `ui.sh` and replaced with the same BOSS content (survives base-files updates); Plymouth theme proper remains deferred, but its `bgrt-fallback.png` (128×128) is already generated from `boss-logo.svg` at build time and the Yaru distributor icon PNGs are generated from `distributor-logo.svg` (symbolic variant replaces the stock file).
- 2026-12-10 · Default wallpapers are now the user-provided pair converted to JPEG q95 (`overlay/usr/share/backgrounds/bogdanov-wallpaper-{light,dark}.jpg`, 1672×941) via the `99_bogdanov.gschema.override` schema defaults for desktop, lock screen and greeter, replacing the stock Ubuntu pictures for new users.
- 2026-12-10 · About presentation is `Bogdanov OS Suite (BOSS)` (PRETTY_NAME); codename decision recorded as ADR-066.
- 2026-12-10 · OS codename is BOSS (user decision): Live GRUB entries read `Try or Install BOSS` / `BOSS (safe graphics)`, installed-system GRUB_DISTRIBUTOR is `BOSS`, and the os-release display VERSION reads `26.04.1 LTS (BOSS)`; technical identifiers (`VERSION_CODENAME=resolute`, `ID=ubuntu`, stock `.disk/info`) remain unchanged per ADR-021 and the installer parser constraint above.
- 2026-12-10 · Installer autostart crash root-caused to `.disk/info`: preserve the stock file verbatim in `scripts/media.py` (custom branding text breaks ubuntu-desktop-bootstrap); installer name branding stays with the deferred rebranding work. Panel height (JP `panel-size=48`) and centered ArcMenu (`position-in-panel='Center'`) added to the dconf defaults from the development host.
- 2026-12-11 · User deferred final Live/installed acceptance and real EXE/MSI trials until pre-release, and confirmed physical shortcut checks. PowerShell/PS1 requirements were removed from ADR-031–034 and SPEC: the earlier plan required PowerShell 7 and a wrapper, but the user prefers optional stock-source installation instead of bundling a ~176 MiB runtime or adding a third-party source and unattended-update rule. No PowerShell package or Start pin is part of the BOSS build.
- 2026-12-11 · Current ISO metadata has `gitDirty: true` because the Run-dialog desktop entry was not committed when it was built. That entry is now tracked; rebuild from the clean commit before predelivery acceptance.
- 2026-12-11 · Codename token renamed in paths and contents: `bos`/`BOS` → `boss`/`BOSS` (extension UUID `boss@bogdanov-os`, schema `org.gnome.shell.extensions.boss`, helper `boss-run-dialog`, `boss-cursor/`, npm `boss:watch`). Brand names (`bogdanov-os`, app id `org.bogdanov.RunDialog`) unchanged; dated history entries and real host backup directory names in COOKBOOK left as-is. No installed systems require migration.
- 2026-12-11 · Added ADR-068 (codename token `BOSS`/`boss` for identifiers and prefixes). Console aliases (`cmd`, `cmd.exe`, `tracert`, `ipconfig`) print one universal English notice via `boss-alias-notice <invoked> <native>` — once per terminal session, to stderr, tty only — recommending the native command instead of the alias.
- 2026-12-11 · Added no-problem Windows aliases as `/usr/local/bin` wrappers with the universal notice (`dir`, `cls`, `copy`, `move`, `ren`, `md`, `rd`, `findstr`, `where`, `ver`, `path`, `tasklist`) plus GUI marker aliases `calc`/`edit`; `tracert` now targets `tracepath` (iproute2) instead of the absent `traceroute`. Remaining candidates need decisions or packages: `tree` (package or find approximation), `snippingtool` (`gnome-screenshot`), `netstat`/`route`/`arp` (ss/iproute2 present, flag semantics undecided), `del`/`erase` (`rm` vs `gio trash`), `type` (bash builtin shadows PATH wrappers).
- 2026-12-11 · ISO gates now require every `/usr/local/bin` wrapper (including `boss-alias-notice`) in each root (`scripts/rootfs.sh`) and in the Live squashfs (`scripts/verify.ts`), so the configured aliases are present in the ISO without installing any extra modules for the remaining candidates.
- 2026-12-11 · Added ADR-069: Geist dropped, Noto Sans/Noto Sans Mono are the standard UI fonts (schema defaults via `99_bogdanov.gschema.override`); Ubuntu Sans retained only for variable-axis elements such as Nautilus breadcrumbs. Previous plan required verifying Geist before inclusion (ADR-018); the user chose the already-standardized Noto instead.
- 2026-12-11 · Release versioning decided: `26.04.1-boss.1`; PoC artifacts renamed (ISO filename, volid, `bogdanov-boss.json` marker, `release.txt`). Signing deferred until after pre-release testing (user has hardware keys); wallpaper/logo rights confirmed (owner-drawn, AI-assisted).
- 2026-12-11 · `del`/`erase` alias to `rm` (exact CMD semantics) and `netstat`/`route`/`arp` alias to `ss -tun`/`ip route`/`ip neigh` (iproute2 already present, no modules installed); `tracert` targets `tracepath`. Grand Theft Focus snippet: clean-room rewrite proposed in STEP.md, decision pending.
- 2026-12-11 · Grand Theft Focus snippet rewritten as an original BOSS implementation (option B in STEP.md): named handler, already-focused guard, null-safe disconnect; AGPL text removed, extension is MIT. Previous decision kept the adapted AGPL snippet with attribution.
- 2026-12-11 · ISO roots switched from three full SquashFS images to one layered chain (`bogdanov-minimal` full base + `bogdanov-minimal.standard` and `.live` deltas via `scripts/delta.py` over snapshots of the previous merged root, whiteouts for deletions), like the stock Casper chain. Previous choice emitted separate full roots to keep package databases consistent; the merged-root customization is unchanged, only the emission is layered. Stock layers (including enhanced-secureboot) are still retained. Measured: ISO 21,415,198,720 → 12,315,656,192 bytes (−42.5%, SHA-256 `799c54e8…2851328`), `npm run verify` 70/70, and the merged chain diffed empty against the Live merged root.
- 2026-12-13 · Build optimizations (user-approved list 1-3): parallel delta hashing in `delta.py` (same-size pairs hashed in a thread pool; a first version copied new files twice and was caught by the full build's hardlink error — fixed to a pure collection pass plus a hardlink unit test), apt index refresh skipped when lists are <60 min old and already include WineHQ (install.sh), and an overlay-only refresh fast path (`scripts/refresh-overlay.sh` + retained per-root snapshots + overlay manifest; builder.ts triggers it when only overlay/** changed). Measured: full build WALL 433-470s (customize ~389-470s); overlay-only refresh customize 168-169s (WALL ~234s) — verified both directions (tweak applied and reverted) with verify 79/79. Previous state: every input change rebuilt all roots from scratch.
- 2026-12-13 · First release tag run saga resolved (run 49109684072 success): four failures fixed in sequence — actions/checkout cannot negotiate this repo's SHA-256 object format (workflow now explicitly `git clone`s the tag), tarball epoch derives from the CHANGELOG release date so pinning is commit-stable (plus Python-tarfile packaging for cross-environment byte determinism, and a tagged-tree pin check in `npm run check`), hosted runner needed gir1.2-gtk-4.0/adw/pango for Run-dialog tests, R2 endpoint is `r2.cloudflarestorage.com` (not .app) and CopyObject is 5 GiB-capped (workflow uploads the stable alias as its own copy; an owner decision then reduced R2 to the single `boss.iso` object). Draft release `v26.04.1-boss.1` created with full assets (source tarball, checksums, build.json, APT deb + repo index); awaiting maintainer publish click.
- 2026-12-13 · APT metapackage infrastructure built (pre-signing): `scripts/build-deb.sh` assembles the `bogdanov-os` deb (overlay payload + shipped `ui.sh`/`pins.sh` under `/usr/lib/bogdanov-os/`, postinst re-runs ui.sh with `BOSS_UI_SKIP_APT=1`; OpenCode excluded — it self-updates via its electron generic updater `opencode.ai/update/api/latest/desktop/opencode/`, verified in the package's `app-update.yml`) and `scripts/build-apt-repo.sh` generates the flat repo index for the rolling `releases/latest/download` URL; the release workflow attaches both as draft assets. Container-tested: apt policy/install/postinst all green (ui.sh hardened for stripped targets: missing stock pixmap guard, tolerant icon cache). System wiring (apt source + unattended origin) waits for the signing-key process. OpenCode Desktop GUI launches in the VM (window/process/dock active, dpkg 2.5.1) but its web content stays blank under QEMU virtio-vga even with `--disable-gpu --enable-unsafe-swiftshader` — needs a real-hardware check; the CLI/TUI path is unaffected.
- 2026-12-12 · OpenCode Desktop bundled ahead of the SPEC §13 sequence (user decision, ADR-072): official `opencode-desktop-linux-amd64.deb` v2.5.1 pinned by SHA-256 (published SHA256SUMS) in `scripts/ui.sh`, installed via apt in every root (789 MiB installed, Electron in `/opt/OpenCode`, desktop id `ai.opencode.desktop.desktop`) and pinned on the dock via `favorite-apps`. Previous decision (ADR-044) deferred OpenCode until after MVP.
- 2026-12-12 · Multi-version strategy decided (user): LTS-only ISO; script-install support for the latest interim Ubuntu is planned post-MVP (parameterize extension pins per Shell version, relax version guards). Previous consideration: a second ISO for the interim release — rejected as 9-month-EOL churn doubling the test matrix.
- 2026-12-12 · Build-time Ubuntu upgrades planned for the second release (user decision): `components.sh` will run `apt-get upgrade -y` in build roots with kernel packages held via `apt-mark hold` (the stock `/casper/vmlinuz` must stay matched to its modules), released afterwards; the live online installer stays out of scope. Until then ISOs ship frozen stock versions and updates apply on first boot. Previous state: roots only `apt-get update` plus Wine/UI installs.
- 2026-12-12 · Live session user is now BOSS (`username=BOSS userfullname=BOSS` pinned on the kernel command line; hostname stays `ubuntu`); verified on the rebuilt ISO (SHA-256 `05581827…`, verify 74/74) by tty3 login in a Live VM (`whoami`/`id -un`/`$USER` all `BOSS`). Product screenshots are automated via the tracked dev tool `scripts/vm-scenes.ts` (QMP-driven installed-system scenes in light+dark: Start menu, Start-button local menu, Run dialog, Files, notification center; plus a Live `whoami` mode) and published as an alternating light/dark carousel on the GitHub Pages site. Previous state pinned `username=ubuntu` separately from branding by accident of history.
- 2026-12-11 · Pre-release VM acceptance (partial): clean rebuild (SHA-256 `18090f88…dd19`, 11,343,036,416 bytes, verify 72/72), then `vm:desktop --fresh` autoinstall from the layered ISO passed end-to-end (install-complete and desktop-ready serial markers for the new ISO, installed GNOME desktop screenshot with BOSS welcome/wallpaper/panel; serial logs clean apart from benign Live SSSD socket dependencies). This proves the `bogdanov-minimal.standard.live` dot-chain resolves in both Casper (Live boot) and Subiquity (autoinstall source `ubuntu-desktop-minimal`). Still pending: manual GUI installer click-through, Live visual check, real EXE/MSI trials, physical shortcut recheck. VM credentials are the documented dev defaults (`bogdanov`/`bogdanov`, automatic login; seed stays in `vm/`).
- 2026-12-11 · Dead stock layers pruned from the ISO (user decision): the stock `minimal.standard.live` delta chain and per-language pruning layers (76 files, 971,476,992 squashfs bytes) are unused since GRUB points at the Bogdanov chain and the roots retain all languages; stock `minimal`/`minimal.standard` parents and all enhanced-secureboot deltas stay. Measured ISO 12,315,656,192 → 11,343,036,416 bytes (SHA-256 `7322076d…82128`), verify 72/72.
- 2026-12-11 · `install.sh --root / --live` applies Bogdanov OS to the running Ubuntu Desktop 26.04 system (script-install path, user decision): root+amd64+release guards, copy-if-absent preserved except the managed Bogdanov paths it overwrites on rerun (the refresh/update path), `ui.sh --live` with the same target guard; `ui.sh` no longer assumes Yaru directories/index exist on minimal targets. Verified end-to-end in a clean builder container (`LIVE-OK`: WineHQ manifest, os-release diversion, wrappers, distributor icon). Previous state refused the host root unconditionally, so script installation over an existing Ubuntu install was impossible.
- 2026-12-11 · Online installation delivered (user decisions: hybrid updates, GitHub Releases hosting, single metapackage later, one-liner with SHA-256): `install-online.sh` downloads the pinned source tarball (`scripts/package-source.sh`, `output/bogdanov-os-<ver>-source.tar.gz` + `.sha256`) with python3 only — stock Ubuntu Desktop ships no curl — verifies SHA-256, and applies `install.sh --live`; rerunning refreshes the managed components. One supported profile (stock Ubuntu Desktop 26.04 amd64) is asserted in preflight (Yaru index, python3/tar/sha256sum) instead of fallback branches in `ui.sh`/bootstrap. Phase 2 (signed `bogdanov-os` metapackage in a flat GitHub-Releases APT repo + unattended-upgrades origin) is recorded in STEP.md and needs an ADR-006/044 revision after MVP acceptance. Verified end-to-end in a clean container without curl (`ONLINE-OK`).
- 2026-12-11 · Default release runner switched to the free GitHub-hosted `ubuntu-26.04` standard runner (ADR-071): public-repo standard runners are free/unlimited, 4 vCPU/16 GB with ~90 GB actually-free disk vs our ~55 GB peak (guarded by an explicit ≥80 GB check plus a hosted-only toolchain cleanup); the self-hosted dev-host runner stays available via manual `workflow_dispatch` (`runner: self-hosted`). Previous decision (ADR-070) ran tag builds only on the self-hosted runner.
- 2026-12-11 · Release automation decided (user choice: self-hosted runner on the dev host over the free hosted runner — guaranteed disk and existing caches outweigh the hosted runner's clean-but-unguaranteed ~90 GB free; ISO distribution to Cloudflare R2 later, draft+artifact until then) and recorded as ADR-070, revising ADR-041/044 for tag-only releases. Previous decision: no CI/CD at all and release infrastructure deferred after MVP.
- 2026-12-11 · Static-check gate added (user decision: maximum set, blocking preflight, no git hook): `npm run check` (`scripts/check.ts`) runs tsc strict, Biome lint (dev-only `@biomejs/biome`, lint preset recommended; fixes applied to existing TS: typed `readJson` default, QMP message typing, loop refactor, unused imports), the test suite, ShellCheck on all shell scripts (findings fixed; two intentional SC2016 sites carry disable comments), pyflakes (`pyflakes3` from apt — Ruff is not packaged for Ubuntu 26.04) + syntax compile for `media.py`/`delta.py`, and `desktop-file-validate` on overlay entries. Build preflight runs the same checks and blocks before customization; `npm run setup` now installs shellcheck/pyflakes3/desktop-file-utils on the host. All checks pass locally (tools fetched to a temp dir for verification; system-wide install rides `npm run setup`).
- 2026-12-11 · BOS Run simplified per STEP.md: existing path → matched GUI app → otherwise the typed line runs unchanged in a new interactive Bash window, so Ubuntu `command-not-found` hints (for example for `pwsh`) appear in the terminal instead of a Run-dialog error. Windows aliases live in `/usr/local/bin` wrappers (`taskmgr`, TTY-aware `cmd`/`cmd.exe`, `tracert`, `ipconfig`, and the existing SPEC §8 wrappers); the BOSS PowerShell stub was removed and no installed systems required migration. GUI wrappers carry a `# bos-gui-alias` marker so Run launches them detached without opening a terminal; console wrappers have no marker and keep the Bash fallback.
- 2026-12-09 · STEP.md PoC UI build completed phases 0–7: the built ISO boots Live and Autoinstalls to a desktop with the COOKBOOK UI (CSS, dconf defaults, extensions, BOS, icons, cursors) for Live and the installed user; GUI installer autostart in the built ISO remains a known baseline defect (stock ISO works in the same VM), Autoinstall is unaffected.
- 2026-12-09 · PoC UI defaults (see [PLAN.md release checklist](#release-checklist-merged-from-stepmd-2026-12-13)): cursor `yaru-white` at size 32 (stock 24 is too small); Tiling Shell is not included in the OS — Win+arrows use stock Mutter tiling; All-in-One Clipboard vendoring is license-clean (upstream GPL-3.0, verified 2026-12-09; the EGO zip ships no LICENSE, so the build installs the GPL text alongside the extension).
- 2026-12-09 · Legacy references to the previous non-Ubuntu base removed from the repository. Ubuntu Desktop 26.04.1 LTS with GNOME (ADR-001) is the sole base; no results from any earlier base carry over.
- 2026-12-09 · The BOS variant stylesheets now make the status bar and Ubuntu Dock follow the selected light or dark theme instead of Yaru's dark `#131313` in both modes. The lock screen panel stays transparent with white buttons. Visual verification on the development host is required after publishing a new revision.
- 2026-12-08 · ADR-065 now includes the lock-screen status bar. The existing local bridge moved into BOS to retain the bottom position across lock and unlock with one integration.
- 2026-12-08 · ADR-023 names Resources as Task Manager because it is the stock monitor on Ubuntu 26.04. SPEC previously listed GNOME System Monitor. Both Ctrl+Shift+Esc and the taskmgr command now target Resources.
- 2026-12-08 · ADR-064 previously reserved outline icons for the status bar. It now includes Start menu system buttons and equivalent Windows controls to make those actions familiar while retaining color for app icons.
- 2026-12-08 · Approved an official WineHQ Stable repository exception to the previous Ubuntu-only ADR-006. ADR-029 replaced optional Bottles with ready-made WineHQ Stable/new WoW64, recommended dependencies, and standard per-user configuration; Bottles is not used at this stage. Proton/game integration remains deferred while the ordinary application workflow is built. This avoids owning Wine builds or collecting compatibility libraries manually.
- Early plans for ten modules, DEB metapackages, an APT repository, and CI/CD gave way to a minimal structure and local builds (ADR-006/007/011/041). The original decision against automated checking was revised later.
- Windows compatibility returned to MVP. Bottles stayed optional, and security and AI moved beyond MVP (ADR-027/029/044).
- Additional developer tools and SDKs, file system changes, and imposed file-manager preferences were excluded (ADR-005/025/042).
- A custom settings shell, new installer screens and modules, and mandatory pinning of all packages gave way to supported mechanisms (ADR-014/024/037). Version numbers, licensing, paths, compatibility, and estimates discussed in chat were provisional.
- 2026-12-07 · Documentation was consolidated, ideas moved into PLAN, and DISCUSSION.md and IDEAS.md were removed. ADR-007 was clarified and ADR-049 emphasized minimizing owned code. Product scope stayed the same.
- 2026-12-07 · Zorin-style interception moved after MVP (ADR-051). ADR-040/041 replaced a predominantly manual approach with small local automated checks, while keeping CI/CD and heavy infrastructure out (ADR-050/052).
- 2026-12-07 · Both USB modes were requested with verification of the selected external drive. ADR-053/054 and S13/S14 were added. Physical writes stayed outside the automated VM PoC.
- 2026-12-07 · The PoC CLI was reduced to five commands, with download and extraction handled by build. USB targets were restricted to strictly below 500 GB (ADR-055).
- 2026-12-07 · Separate preload, install, and other useful commands were allowed, removing the five-command cap (ADR-056). Physical USB installation moved to the stock Live installer, with VMs reserved for tests (ADR-053).
- 2026-12-07 · Added separate visual VM modes for manual and automatic installation. Repeated runs preserve state and automated tests use their own disks (ADR-057/058).
- 2026-12-07 · USB and S13/S14 moved after VM acceptance, preserving target safeguards (ADR-053). The next Windows test focus was console applications via Wine (ADR-062).
- 2026-12-07 · The project scope was clarified as an OS assembler with interface, GUI, and CLI. Wine provides compatibility. Two minimal Wine smoke tests replaced the S01–S14 matrix and per-feature test requirements (ADR-040/041/050/052/062). DOS commands in Bash were recorded for later discussion.
- 2026-12-07 · ADR-008 replaced the previous configuration → theme → package → script → code sequence with assembly and supported configuration of existing components. This keeps project development focused on integration.
- 2026-12-07 · Ubuntu Desktop 26.04.1 LTS with GNOME and Ubuntu's stock installer became the sole base (ADR-001/002/006/012/017–019/021–026/033/037/039). The changeover changed configuration, scripts, and documentation without a build or VM run, so no earlier result carries over. Autoinstall remains ADR-057 work.
