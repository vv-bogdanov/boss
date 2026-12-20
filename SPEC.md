# Bogdanov OS MVP specification

## 1. Concept

A free and open operating system based on Ubuntu Desktop, with a familiar interface for Windows users and its own visual identity. The goal is a short learning curve and the ability to run compatible Windows applications without a terminal.

## 2. Architecture

The base is Ubuntu Desktop 26.04.1 LTS with GNOME and the stock Ubuntu Desktop installer (Bootstrap / Subiquity). Assemble existing components using their supported configuration and update paths. Project code handles assembly and integration. See [ADR-004 through ADR-015 and ADR-049](ADR.md).

## 3. Repository

- `install.sh` applies project changes to a mounted Ubuntu Desktop root (`--root <path>`) or to the running system (`--root / --live`). Run standalone without an `overlay/` sibling, it is the online installer: it downloads the pinned source tarball with python3 stdlib only, verifies SHA-256, and applies `--live`; it fails closed while no pin is configured. See §9.
- `npm run build` is the single build entry point; it builds locally from the official ISO and reuses `install.sh`'s logic. There is no separate shell build wrapper.
- `overlay/` holds project configuration, themes, and add-ons. `assets/` holds shared artwork.
- `extensions/` holds the BOSS GNOME Shell extension.
- `tests/` holds minimal integration smoke tests. Keep their dependencies out of the product ISO.
- Download preparation and component installation can run as separate development commands. The build reuses those steps.
- [README](README.md) is the project entry point. SPEC defines requirements, ADR records decisions, PLAN tracks work, and AGENTS defines the working process.

## 4. Branding

Use the Bogdanov OS name, original logos, and original wallpapers. Cover system information, GRUB, Plymouth, GDM, the lock screen, the Ubuntu Desktop installer, and the ISO. Retain Ubuntu's technical identifiers for tool and package compatibility.

## 5. Design

Bogdanov Default combines Windows 11 ergonomics with a Minimalism + Soft Glass style influenced by Liquid Glass and an original palette. Default to light mode and expose dark mode through GNOME settings. Use rounded corners, shadows, restrained transparency and blur, and unobtrusive GNOME Shell animations. Prioritize consistency, legibility, and performance.

Yaru is Ubuntu's starting theme, with Noto Sans (Noto Sans Mono for monospace) as the standard UI font; Geist was considered and dropped (ADR-069), and Ubuntu Sans is retained only for elements needing its variable weight axis. Use verified open assets and exclude original Microsoft and Apple artwork.

Use color icons for apps and content. Use outline icons in the status bar, on Start menu system buttons, and on equivalent controls that use outlines in Windows. [ADR-064](ADR.md)

## 6. Interface

- **Desktop.** Taskbar, main menu, search, pinned and running apps, tray, clock, notifications, window management and snapping, Show Desktop, and Trash.
- **Main menu.** Search, pinned apps, all apps, file manager, settings, profile, and power, restart, and sleep controls.
- **Start control.** The dedicated dock button opens Start on left-click. Right-click and Win + X open the same system-tools menu. The button occupies no numbered app slot. Keep the clock after the other status bar indicators. Keep the lock-screen panel at the bottom when Just Perfection places the desktop panel there.
- **System applications.** Use Nautilus for File Explorer, Resources for Task Manager, GNOME Settings, the stock editor and terminal, GNOME Disks, Disk Usage Analyzer, the stock archive tool, App Center, GNOME Shell screenshots, and an existing remote desktop client. Avoid duplicate applications.
- Use supported configuration to bring settings categories closer to Windows 11. Defer a custom settings shell and extensive reorganization.
- Preserve Nautilus behavior and user preferences. Keep power-user options opt-in.

| Shortcut | Action |
| --- | --- |
| Win | Main menu |
| Win + E | File Explorer |
| Win + I | Settings |
| Win + D | Show Desktop |
| Win + L | Lock |
| Win + R | Run command |
| Win + X | System tools |
| Win + V | Clipboard history |
| Win + Space | Switch input language |
| Win + arrow keys | Arrange windows |
| Win + Tab | Window overview |
| Win + 1–9 | Taskbar applications |
| Win + Shift + S | Capture a region |
| Alt + Tab | Switch windows |
| Ctrl + Shift + Esc | Task Manager |
| Print Screen | Screenshot |

Implement shortcuts using GNOME. Document complex, nonessential exceptions.

## 7. Windows compatibility

Windows compatibility is required for MVP. For ordinary applications use ready-made WineHQ Stable from its official Ubuntu repository, with new WoW64 for both 32-bit and 64-bit Windows applications. Keep its recommended dependencies, standard per-user configuration, and APT update path. Do not use Bottles at this stage. Defer Proton/game integration until the ordinary application workflow is working; the later stack includes Proton/GE-Proton, UMU, DXVK, and VKD3D-Proton. Reuse components provided by the selected upstream environment.

| Format | Launch method |
| --- | --- |
| EXE | Double-click with Wine (Proton deferred until after MVP) |
| MSI | Double-click with Wine MSI Installer |
| BAT/CMD | Explicit Run action using Wine CMD |
| SH | Stock Linux shell |

Support compatible 32-bit and 64-bit Windows apps, installation and launch without terminal use or manual setup, and entries for installed programs in the main menu. Scripts must be editable without accidental execution. A custom emulator, environment manager, or complex shell is outside scope. Application, Windows API, and script compatibility applies to verified cases.

PS1 execution is outside the product requirements. BOSS does not bundle an interpreter or register a PS1 runner; users who need one may install and configure an interpreter through Ubuntu's available software sources.

Defer installer identification and native or alternative suggestions in the style of Zorin Exec Guard until after MVP. Direct EXE and MSI launch remains mandatory.

## 8. Terminal and commands

Use the stock Ubuntu Desktop terminal and provide menu and terminal entry points for CMD and Bash. Expose simple wrappers through Win + R and the appropriate shells. PowerShell is not bundled or required; no Start-menu pin or PS1 association is provided. If a user installs `pwsh` through stock means, the optional Run handler can detect it.

| Command | Opens |
| --- | --- |
| `cmd` | Wine CMD |
| `explorer` | Nautilus |
| `notepad` | Stock text editor |
| `taskmgr` | Resources |
| `regedit` | Wine Regedit |
| `control` | GNOME Settings |
| `diskmgmt.msc` | GNOME Disks |
| `appwiz.cpl` | Application management |

Unsupported Windows APIs are outside scope.

Shipped DOS-style wrappers in `/usr/local/bin` additionally cover `dir`, `cls`, `copy`, `move`, `ren`, `md`, `rd`, `del`/`erase` (exact `rm` semantics), `findstr`, `where`, `ver`, `path`, `tasklist`, `netstat`/`route`/`arp` (mapped to `ss`/`ip route`/`ip neigh`), and `tracert` (mapped to `tracepath`), plus GUI-marker aliases `calc`/`edit`. Console aliases print a once-per-terminal-session notice recommending the native command (`boss-alias-notice`, TTY only); GUI-marker aliases launch detached without a terminal. `type` remains the bash builtin.

## 9. Installer

Use the stock Ubuntu Desktop installer (Bootstrap / Subiquity). Align its name, logo, and visual style with the desktop through supported configuration. Preserve the stock installation flow and apply Bogdanov Default automatically after installation.

The online/script path is a supported secondary path, not part of the MVP acceptance gate: on a stock Ubuntu Desktop 26.04 (amd64) system, download `install.sh` from the release tag with python3 (the stock profile ships no curl), inspect it, and run it with sudo. It verifies the profile, downloads the pinned source tarball, checks SHA-256 fail-closed, and applies `--live`; rerunning refreshes managed components while preserving user settings. Until the first published release sets the pin, this path refuses to run by design and documentation must say so.

## 10. Build and verification

Build locally from the official Ubuntu Desktop LTS ISO and verify the result in QEMU/KVM. Provide build, manual installation, and automatic installation commands. Keep VM state separate from the source ISO and match saved state to the build being tested.

Before MVP, smoke-test the project's integration by checking that EXE and MSI files are passed to Wine. A backend invocation check meets that requirement. Broader coverage of the installer, interface, commands, updates, and apps comes after MVP. Keep test tools and fixtures out of the ISO and use existing tooling without a custom framework or general CI/CD (the narrow tag-only release automation in ADR-070/071 is excepted). The enhanced-secureboot ISO variant remains stock Ubuntu without Bogdanov additions; Wine integration targets the standard installation and Live session.

Use visual acceptance in a VM. Defer USB work until the VM result is accepted. [USB safety requirements](PLAN.md#usb-modes-and-target-validation)

## 11. Outside the MVP

Changes to Ubuntu internals and the file system, custom system apps, a settings shell, a package manager, an APT repository, developer tools, SDKs, additional PowerToys, forced power-user settings, and additional security restrictions. Keep upstream features available. Registration stays optional and the project adds no telemetry.

## 12. Acceptance criteria

Verify an installable ISO in a VM. Confirm that the design is applied, the interface is familiar to Windows users, compatible EXE and MSI files launch on double-click, CMD, Bash, key commands, and shortcuts work, and Ubuntu runs and updates normally. PS1 execution is user-managed and excluded from MVP acceptance. Pass the mandatory smoke checks and remaining manual acceptance checks. The online/script path (§9) is not an MVP gate; it is verified at first publication (pin present, clean-profile entry smoke). Keep upstream intact and project-owned code small. A stock solution can replace a costly nonessential change when its limitation is documented. Mandatory scenarios still apply.

## 13. After MVP

Return to USB work after VM acceptance. Provide commands for writing a bootable Live or installer ISO and performing a full OS installation directly from Live via the stock installer. The full installation must retain programs and settings, place the bootloader on the selected USB drive, and leave host disks intact. Use VMs for testing. Restrict USB targets to less than 500 GB (500,000,000,000 bytes). Before a physical write, verify the destination, exclude system, internal, and busy drives, and confirm the specific device. USB transport and the removable flag are individual signals for media classification. [USB verification plan](PLAN.md#usb-modes-and-target-validation)

Sequence: Chrome and OpenCode Desktop/CLI → Windows compatibility improvements, including EXE/MSI interception and Zorin-style native suggestions → settings structure → unified Linux and Windows app management → unobtrusive security → AI assistant → backup and recovery → selected PowerToys equivalents → release infrastructure → public release with hardware, license, provenance, and redistribution checks. Start these phases in order after MVP.

The post-MVP Security Center v1 is limited to a GUI and declarative
settings over stock Ubuntu security components from standard Ubuntu
repositories (ADR-073). Develop and validate the host prototype first;
integration into the OS build requires the host gates and a separate owner
go-ahead. Scan-on-exec, clamonacc, Falco, Wazuh, and agent isolation remain
deferred to v2.

## 14. Priorities

Reliability → familiar UX → upstream compatibility → lower maintenance → less project-owned code → fewer dependencies → visual polish. The immediate milestone is the MVP, an installable ISO, and VM acceptance. Dates and future versions remain open.
