# Bogdanov OS

Bogdanov OS is an Ubuntu Desktop LTS project that brings familiar Windows workflows to GNOME and aims to run compatible Windows apps through Wine.

**Early development.** The project pins Ubuntu Desktop 26.04.1 LTS (amd64). The PoC build targets WineHQ Stable with new WoW64, EXE/MSI file associations, the assembled COOKBOOK UI (extensions, BOSS Start, icons, cursors, wallpapers) and BOSS branding in GRUB/os-release. The 2026-12-11 ISO passed 33 post-build checks; final Live/installed-VM acceptance and real EXE/MSI trials are deferred until pre-release (see STEP.md). Bottles is not used.

## Quick start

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

`npm run build` reuses customized root filesystems when project inputs match. Use `npm run build -- --fresh` to rebuild them with current stable packages. Installed systems receive Wine updates through the official WineHQ APT source; build manifests record the package versions.

## Documentation

- [Specification](SPEC.md) · MVP requirements
- [Development plan](PLAN.md) · Roadmap, workflows, and engineering notes
- [Architecture decisions](ADR.md) · Accepted product and technical decisions
- [GNOME cookbook](COOKBOOK.md) · Local desktop recipes and rollback steps
- [Working agreements](AGENTS.md) · Contribution and verification rules
- [Application research](research/topapps/README.md) · Windows app download snapshots and future candidates
