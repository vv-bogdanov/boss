# MVP development plan

Ubuntu Desktop 26.04.1 LTS is pinned as the base. Building and installing it have yet to be verified. [Specification](SPEC.md) · [Architecture decisions](ADR.md)

## Development workflow

A small, dependency-free Node CLI in `scripts/` delegates system operations to xorriso, squashfs-tools, and QEMU. `install.sh` configures a target Ubuntu Desktop root filesystem. `build-iso.sh` is a thin entry point to the common build implementation. Node runs on the host only.

| Command | Purpose |
| --- | --- |
| `npm run setup` | Update APT indexes, install host dependencies, and check the environment. Safe to rerun. |
| `npm run doctor` | Check the host environment without installing packages. |
| `npm run preload` | Download and verify the pinned source ISO ahead of a build. |
| `npm run extract` | Prepare the verified ISO's extracted tree. |
| `npm run components:install -- --root /path/to/rootfs` | Apply the project overlay to an explicit target. The host root is never selected by default. |
| `npm run build` | Download and verify any missing inputs, extract the ISO, and write the result under `output/`. |
| `npm run vm:installer` | Open the built ISO in the manual installation VM. |
| `npm run vm:installer -- --profile theme` | Open the official Ubuntu ISO in a separate VM for theme development. |
| `npm run vm:desktop` | Reserved for automatic installation with test defaults (ADR-057). The command currently reports that it is pending. |
| `npm test` | Run the two EXE and MSI invocation checks without Wine, downloads, or a VM. |

Use Ubuntu 26.04 amd64 and Node 24 with npm on the host. If you use nvm, run `nvm install` and `nvm use`. `npm ci` installs Node project dependencies, and `components:install` applies OS components separately. The number of commands is flexible when they share the same build logic (ADR-056).

`setup` uses `sudo apt-get update` and installs the host packages listed in [the CLI](scripts/cli.mjs), including QEMU/KVM, SPICE, UEFI, the viewer, ISO and SquashFS tools, signature verification, and Python. It may prompt for the sudo password. Firmware virtualization settings and user group membership are managed on the host. Fix any `/dev/kvm` access issue there, then rerun `doctor`. Run the build without sudo.

`original/` holds the source ISO and extracted tree, `work/` holds intermediate build files, `output/` holds ISOs, SHA-256 files and reports, and `vm/` holds VM state. All four directories are Git-ignored. [Ubuntu Desktop 26.04.1 amd64 release](https://releases.ubuntu.com/26.04.1/) · [Pinned configuration](config.json)

Update the pinned release explicitly. Verify the checksum manifest's signature and the ISO hash before using the source. Reuse cached downloads and extracted trees when the inputs match. Preserve the source's boot layout and account for the ISO's actual SquashFS layers.

## Visual verification in VMs

All profiles share the same QEMU launcher. Use QEMU/KVM directly with a separate SPICE viewer. Keep VM disks, UEFI state, screenshots, logs, and runtime metadata under the Git-ignored `vm/` directory. Track the scenario source. When a command fails or is cancelled, release its resources and preserve existing VM disks.

- **Manual profile.** `vm:installer` attaches the built ISO and opens `vm/manual/`. Install Ubuntu Desktop using the stock installer. `vm:start --profile manual` boots the saved disk without the ISO after manual installation.
- **Theme profile.** `vm:installer --profile theme` verifies the official Ubuntu ISO and opens `vm/theme/` for manual installation. `vm:start --profile theme` boots its saved disk independently of project builds.
- **Automatic profile (planned).** Use Ubuntu's stock Autoinstall for a new disk under `vm/desktop/`, eject the ISO, and verify that the installed GNOME session boots from disk. Reuse verified installed state on later starts. A started QEMU process and an incomplete install are insufficient. Report failures with logs and a screenshot where possible. The old Calamares scenario has been removed. [Ubuntu Autoinstall documentation](https://canonical-subiquity.readthedocs-hosted.com/en/latest/intro-to-autoinstall.html)
- Automatic test defaults cover locale, keyboard, time zone, a local user, and partitioning the sole virtual disk. Keep test credentials and automatic login in the VM. Verify locale and time zone on the pinned ISO.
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
| 3. Compatibility | Select a minimal Wine/Proton/UMU integration. Configure PowerShell, associations, menu and terminal entries, and wrappers. Check a clean profile. | 32-bit and 64-bit EXE/MSI scenarios cover launch, installation, menu entry, and relaunch after reboot. BAT/CMD/PS1 have an explicit run action and SH follows the stock flow. |
| 4. Interface | Assemble Bogdanov Default, light and dark modes, fonts, icons, desktop controls, system applications, branding, and SPEC §6 shortcuts. | The new-user desktop appears automatically. Both modes are legible and controls work. Document exceptions. |
| 5. ISO | Reuse installer logic from `build-iso.sh` and customize the stock installer within its supported configuration. Keep source, work, and output separate. | A repeatable checksum-backed build applies the expected defaults in Live and after installation. |
| 6. Acceptance | Run minimal integration tests and inspect the OS in QEMU/KVM. Defer broader coverage until after MVP. | Pass the required smoke checks and SPEC §12. Document commands, configuration, versions, results, and limitations. |

Check risky compatibility paths, new-user defaults, and VM interaction before polishing the desktop. Identify the source and licensing of any overrides. A repeatable process does not imply byte-identical ISO builds.

## MVP smoke tests

`npm test` checks two contracts. An EXE path and an MSI path reach `wine start /unix` unchanged, including spaces and Cyrillic characters. The tests use a command probe and tiny temporary files. They do not run Wine or establish third-party application compatibility.

Verify the OS with `build`, `vm:installer`, and visual acceptance. Autoinstall remains a development tool planned under ADR-057. After MVP, revisit build and installer coverage, user settings, themes, shortcuts, CLI, errors and cancellation, and updates. Expand to real EXE/MSI fixtures, installed program menus, scripts, paths, and architectures as needed. Wine compatibility matrices and gaming remain outside the current test scope.

## Engineering notes

- The current PoC build adds `bogdanov-poc.json`. The product theme, branding, and Wine integration into the ISO remain later work.
- On the old Kubuntu base, the PoC verified the signed ISO, remastering, Calamares installation, UEFI disk boot, KDE, and KVM. The old ISOs were removed and the VM disks were retained. Ubuntu Desktop needs its own acceptance run. [Historical PoC commit](https://github.com/vv-bogdanov/bos/commit/51ab1fbe93193fdde99b4b9a4436bdc184e13b2337f5011fac346f6c1f0ab361)
- In a separate VM with Wine 10, WinSCP launched and an MSI installation completed. These results are specific to those trials. The current [desktop handler](overlay/usr/share/applications/bogdanov-wine.desktop) forwards files to `wine start /unix`. Wine is not yet part of the product ISO.
- A previous agent environment had `no-new-privileges` set and lacked a visible system SPICE module. VM trials used official SPICE packages unpacked under `original/tools/root`. Use the commands below only if those packages are already unpacked and `doctor` reports missing SPICE. On a normal host, use `npm run setup`.

```bash
export QEMU_MODULE_DIR="$PWD/original/tools/root/usr/lib/x86_64-linux-gnu/qemu"
export LD_LIBRARY_PATH="$PWD/original/tools/root/usr/lib/x86_64-linux-gnu${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
```

The old KDE cookbook, Plasma theme package, icons, licenses, and preview scripts were archived locally in `~/.local/state/bogdanov-gnome/window-controls.MzXdJB/kde-experiment.tar.gz`. The archive paths are relative to the repository root. Before extracting, check `sha256sum -c kde-experiment.sha256` from the archive directory and list entries with `tar -tzf kde-experiment.tar.gz`. Restore only the needed paths.

## Windows and DOS commands in Bash

Discuss familiar commands such as `dir` and `print` later. First check available native commands, then agree on the command list, behavior, arguments, and implementation. Aliases, wrappers, and DOS emulation are outside current work.

## USB modes and target validation

Defer both modes until VM acceptance. Both erase the target and require an explicit USB command, separate from build and tests.

- `flash` writes the verified Live or installer ISO directly to the target, flushes it, then checks SHA-256 by reading back the image range. `install` performs a full installation directly from the Ubuntu Live environment. Place the bootloader and partitions on the USB target, preserve its programs and settings across reboots, and leave host disks intact.
- Accept a whole USB flash drive with an unambiguous model and serial and a capacity **below 500 GB** (`size < 500_000_000_000` bytes) that can hold the image or installation. USB transport, removability, and size are individual signals. Reject ambiguous devices and known HDDs or SSDs.
- Use udev, lsblk, and device relationships to exclude internal and system drives, boot and swap devices, the project and source ISO drive, read-only media, and busy devices. Unknown topology is a rejection. Provide no `--force` bypass.
- Select by `/dev/disk/by-id/usb-…`. Display model, serial, capacity, and partitions, then confirm erasure of that drive. Unmount only the confirmed drive without forcing it. Recheck identity, capacity, and use immediately before writing and keep the verified descriptor and lock. Stop if the drive is reconnected or replaced.
- `usb install` must verify the target and invoke the stock installer in a suitable Live environment. Preparing and launching that environment is still pending. A target validated by the CLI must be verified as the target actually selected in the installer. Keep Node out of the product ISO for this command alone. Verify autonomous boot and persistence afterward.
- Test with simulated device layouts and virtual USB. Physical writes to host drives are outside those tests, and success in a VM does not establish hardware compatibility.

## Approaches to evaluate

These are implementation options. Validate compatibility and confirm scope before adopting them.

- Start with GNOME Shell and Ubuntu Dock settings, and use existing extensions as needed. One layout places the panel at the bottom, the menu and search on the left, and the tray and clock on the right. Verify overrides on a clean install independently of the cookbook.
- Change GNOME Settings entry points and supported settings. Keep extensive regrouping deferred.
- For Nautilus, consider the File Explorer name, folders and drives in the sidebar, address and search controls, and familiar context actions. Preserve stock hidden-file and extension behavior.
- For the stock Ubuntu terminal, verify the paths and arguments for `wine cmd`, `pwsh`, and `bash`. Wrappers pass arguments and the working directory. Verify command lookup separately inside Wine CMD. Provide distinct edit and run actions for scripts.
- Consider Bottles only if it simplifies integration. Steam is optional. Reuse bundled DXVK and VKD3D.
- Pin versions and expected results when testing apps and scripts. Include paths with spaces and Cyrillic. Windows API/WMI, services, PowerShell modules, drivers, anti-cheat, Office, and Adobe workflows need separate checks.
- Check supported installer appearance overrides and Autoinstall input on the pinned ISO. xorriso and squashfs-tools remain candidates for build steps. Cubic was considered. Any tool needs to fit the automated `build-iso.sh` workflow.
- QEMU/KVM with virt-manager, UEFI/OVMF, snapshots, 8 vCPUs, 16 GB RAM, a dynamic 64 GB disk, and VirtIO/3D were discussed as candidates. Choose boot modes explicitly and verify graphics capability separately.
- Record actual package versions, pin needed third-party resources, and retain standard Ubuntu updates. Zorin OS and Linux Mint are usability references. Verify GNOME support and asset provenance and licensing before inclusion.

## Post-MVP ideas

See SPEC §13 for sequencing. The entries below are candidates for investigation.

| Area | Ideas |
| --- | --- |
| Applications | Chrome from its official source after checking redistribution terms, OpenCode Desktop/CLI, and improved graphical install, update, launch, and removal for Linux and Windows applications. |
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

## Decision history

- Early plans for ten modules, DEB metapackages, an APT repository, and CI/CD gave way to a minimal structure and local builds (ADR-006/007/011/041). The original decision against automated checking was revised later.
- Windows compatibility returned to MVP. Bottles stayed optional, and security and AI moved beyond MVP (ADR-027/029/044).
- Additional developer tools and SDKs, file system changes, and imposed Dolphin preferences were excluded (ADR-005/025/042).
- A custom settings shell, new Calamares screens and modules, and mandatory pinning of all packages gave way to supported mechanisms (ADR-014/024/037). Plasma version numbers, licensing, paths, compatibility, and estimates discussed in chat were provisional.
- 2026-12-07 · Documentation was consolidated, ideas moved into PLAN, and DISCUSSION.md and IDEAS.md were removed. ADR-007 was clarified and ADR-049 emphasized minimizing owned code. Product scope stayed the same.
- 2026-12-07 · KDE was confirmed at that stage and Zorin-style interception moved after MVP (ADR-001/051). ADR-040/041 replaced a predominantly manual approach with small local automated checks, while keeping CI/CD and heavy infrastructure out (ADR-050/052).
- 2026-12-07 · Both USB modes were requested with verification of the selected external drive. ADR-053/054 and S13/S14 were added. Physical writes stayed outside the automated VM PoC.
- 2026-12-07 · The PoC CLI was reduced to five commands, with download and extraction handled by build. USB targets were restricted to strictly below 500 GB (ADR-055).
- 2026-12-07 · Separate preload, install, and other useful commands were allowed, removing the five-command cap (ADR-056). Physical USB installation moved to the stock Live installer, with VMs reserved for tests (ADR-053).
- 2026-12-07 · Added separate visual VM modes for manual and automatic installation. Repeated runs preserve state and automated tests use their own disks (ADR-057/058).
- 2026-12-07 · USB and S13/S14 moved after VM acceptance, preserving target safeguards (ADR-053). The next Windows test focus was console applications via Wine (ADR-062).
- 2026-12-07 · The project scope was clarified as an OS assembler with interface, GUI, and CLI. Wine provides compatibility. Two minimal Wine smoke tests replaced the S01–S14 matrix and per-feature test requirements (ADR-040/041/050/052/062). DOS commands in Bash were recorded for later discussion.
- 2026-12-07 · ADR-008 replaced the previous configuration → theme → package → script → code sequence with assembly and supported configuration of existing components. This keeps project development focused on integration.
- 2026-12-07 · Ubuntu Desktop 26.04.1 LTS with GNOME and Ubuntu's stock installer replaced Kubuntu, Plasma, and Calamares (ADR-001/002/006/012/017–019/021–026/033/037/039). The migration changed configuration, scripts, and documentation without a build or VM run. Prior results apply to the old base. Autoinstall remains ADR-057 work.
