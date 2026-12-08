# Bogdanov OS

Bogdanov OS is an Ubuntu Desktop LTS project that brings familiar Windows workflows to GNOME and aims to run compatible Windows apps through Wine.

**Early development.** The project pins Ubuntu Desktop 26.04.1 LTS (amd64). The build currently adds a proof-of-concept marker. Building and booting the new base in QEMU/KVM are still pending.

## Quick start

Use an Ubuntu 26.04 amd64 host with Node.js 24, npm, an internet connection, and enough space for the ISO and VM. VM testing requires hardware virtualization and read/write access to `/dev/kvm`. A graphical session is needed for the VM viewer.

```bash
nvm install          # If you use nvm
nvm use
npm ci
npm run setup        # Install host packages and check the environment
npm run build        # Verify the Ubuntu ISO and write the build to output/
npm run vm:installer # Open the built ISO for manual installation
```

If Node.js 24 is already installed, start at `npm ci`. Run the build as your regular user. The setup command uses `sudo` to install host packages.

| Command | Purpose |
| --- | --- |
| `npm run doctor` | Check host tools, KVM access, and SPICE. |
| `npm run preload` | Download and verify the official Ubuntu ISO. |
| `npm test` | Check that the EXE and MSI handlers forward paths to the Wine command. |
| `npm run vm:start -- --profile manual` | Boot the manually installed VM from its disk. |

The tests use a stand-in for Wine. See the [development workflow](PLAN.md#development-workflow) for VM controls, the separate theme VM, and troubleshooting.

## Documentation

- [Specification](SPEC.md) · MVP requirements
- [Development plan](PLAN.md) · Roadmap, workflows, and engineering notes
- [Architecture decisions](ADR.md) · Accepted product and technical decisions
- [GNOME cookbook](COOKBOOK.md) · Local desktop recipes and rollback steps
- [Working agreements](AGENTS.md) · Contribution and verification rules
- [Application research](research/topapps/README.md) · Windows app download snapshots and future candidates
