# Bogdanov OS

Bogdanov OS is an Ubuntu Desktop LTS project that brings familiar Windows workflows to GNOME and aims to run compatible Windows apps through Wine.

**Early development.** The project pins Ubuntu Desktop 26.04.1 LTS (amd64). The build targets WineHQ Stable with new WoW64, EXE/MSI file associations, the assembled COOKBOOK UI (extensions, BOSS Start, icons, cursors, wallpapers) and BOSS branding in GRUB/os-release. The current ISO passes 72 post-build checks and an autoinstall fresh-install VM run; full manual acceptance and real EXE/MSI trials are still pending (see STEP.md). Bottles is not used.

![Bogdanov OS desktop: BOSS welcome on the first-run screen, bottom panel, Windows-style icons](assets/screenshot-desktop.png)

## TL;DR

Install on a fresh machine (write the ISO to USB, boot it, use the stock installer):

```bash
# after downloading bogdanov-os.iso (stable latest-release name; see Install below)
sha256sum -c bogdanov-os.iso.sha256
```

Or install over your existing Ubuntu Desktop 26.04 LTS (amd64) in one command:

```bash
curl -fsSL https://vv-bogdanov.github.io/boss/install.sh | sudo bash
```

Then log out and back in. What you get:

- Familiar Windows workflows on GNOME: bottom taskbar with a Start button and system-tools menu, Super+R Run dialog, Super+E/I/V shortcuts, centered Start menu.
- Windows apps through WineHQ Stable: double-click `.exe`/`.msi`, BAT/CMD via the Run dialog, menu entries for installed programs.
- Comfortable terminal: `dir`, `del`, `cls`, `ipconfig`, `netstat` and friends work as Windows-style wrappers (with a one-time notice suggesting the native command).
- Stock-safe updates: Ubuntu (including the `-updates` pocket) and WineHQ updates install automatically; no telemetry, account optional.

## Install

Public releases are not published yet. A local build produces
`output/bogdanov-os-26.04.1-boss.1-amd64.iso` with a `.sha256` checksum file next
to it.

1. Verify the download: `sha256sum -c bogdanov-os.iso.sha256` (the unversioned
   stable name always points at the latest release; versioned filenames such
   as `bogdanov-os-26.04.1-boss.1-amd64.iso` are published alongside it).
2. Write the ISO to a USB drive with a standard imaging tool. The drive
   will be erased.
3. Boot from the USB drive, choose "Try or Install BOSS" in the GRUB
   menu, and use the stock Ubuntu installer.

Or install Bogdanov OS over your existing Ubuntu Desktop 26.04 LTS
(amd64) with one command in a terminal:

```bash
curl -fsSL https://vv-bogdanov.github.io/boss/install.sh | sudo bash
```

On a stock profile without curl, download the same URL with python3
to a file, inspect it, and run `sudo bash install.sh` instead. The
script downloads the pinned release tarball, verifies its SHA-256
checksum, and applies Bogdanov OS to the running system (WineHQ,
extensions, icons, wrappers, branding). Your user settings are
preserved; log out and back in afterwards for the desktop changes to
take effect. Running the same command again refreshes the Bogdanov
components to the pinned release. (Publishing the release tarball and
filling in the pinned checksum in `install.sh` is part of the
release process in [STEP.md](STEP.md).)

Known limitations of the current build: the installer artwork and the
App Center sidebar are stock Ubuntu; PowerShell is not included (install
it yourself through Ubuntu's software sources if needed); the ISO is
currently about 11 GB because it retains the stock Ubuntu layers next to
the layered Bogdanov OS roots.

## Build from source

Use an Ubuntu 26.04 amd64 host with Node.js 24, npm, an internet connection, and about 100 GB free for source files, root filesystems, the ISO, and a VM. Builds require access to a running Docker daemon; root filesystem operations run in its private mount namespace. VM testing requires hardware virtualization and read/write access to `/dev/kvm`. A graphical session is needed for the VM viewer.

```bash
nvm install          # If you use nvm
nvm use
npm ci
npm run setup        # Install host packages and check the environment
npm run build        # Verify the Ubuntu ISO and write the build to output/
npm run vm:installer # Open the built ISO for manual installation
npm run vm:desktop   # Or install automatically and open the installed GNOME VM
```

If Node.js 24 is already installed, start at `npm ci`. Run the build as your regular user. The setup command uses `sudo` to install host packages, including Docker. Configure Docker daemon access on the host before building; the build reports an actionable error if it cannot connect.

| Command | Purpose |
| --- | --- |
| `npm run doctor` | Check host tools, KVM access, and SPICE. |
| `npm run preload` | Download and verify the official Ubuntu ISO. |
| `npm test` | Run project tests, including EXE/MSI forwarding contracts to Wine. |
| `npm run vm:start -- --profile manual` | Boot the manually installed VM from its disk. |

The tests use a stand-in for Wine. See the [development workflow](PLAN.md#development-workflow) for VM controls, the separate theme VM, and troubleshooting.

The automatic VM uses `bogdanov` / `bogdanov` and keeps its disk between runs. Use `-- --fresh` for a new installation; the old VM directory is archived. Test credentials and automatic login are confined to the VM seed, outside the product ISO.

`npm run build` reuses customized root filesystems when project inputs match. Use `npm run build -- --fresh` to rebuild them with current stable packages. Installed systems receive Ubuntu updates automatically (stock unattended-upgrades, including the regular updates pocket) and Wine updates through the official WineHQ APT source, which the image adds to unattended-upgrades; build manifests record the package versions.

## Documentation

- [Specification](SPEC.md) · MVP requirements
- [Development plan](PLAN.md) · Roadmap, workflows, and engineering notes
- [Architecture decisions](ADR.md) · Accepted product and technical decisions
- [GNOME cookbook](COOKBOOK.md) · Local desktop recipes and rollback steps
- [Working agreements](AGENTS.md) · Contribution and verification rules
- [Contributing](CONTRIBUTING.md) · How to report bugs and request features
- [Third-party licenses](THIRD_PARTY_LICENSES.md) · Components, licenses, and source links
- [Application research](research/topapps/README.md) · Windows app download snapshots and future candidates

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md): bug reports and feature requests
as text issues. Pull requests are not accepted at this stage.
