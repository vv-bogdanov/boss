<h1 align="center">BOSS</h1>
<p align="center"><strong>Bogdanov OS Suite</strong> — Windows habits. Linux freedom.</p>

<p align="center">
  <a href="https://bogdanov.space"><img alt="Website: up" src="https://img.shields.io/website?url=https%3A%2F%2Fbogdanov.space%2F&amp;label=website"></a>
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/github/license/vv-bogdanov/boss"></a>
  <img alt="Last commit" src="https://img.shields.io/github/last-commit/vv-bogdanov/boss">
  <a href="https://get.bogdanov.space/boss.iso"><img alt="Download ISO" src="https://img.shields.io/badge/Download%20ISO-get.bogdanov.space-2563eb"></a>
</p>

<p align="center">A free Ubuntu 26.04 LTS desktop that feels like home: Start menu, taskbar, shortcuts and icons you already know — on a light base that stays cool, quiet and easy on battery. Windows <code>.exe</code>/<code>.msi</code> apps run through Wine, LibreOffice is included, and your updates stay stock Ubuntu/WineHQ. No account, no telemetry, no subscription.</p>

<p align="center"><img src="assets/screenshot-desktop.png" width="860" alt="Bogdanov OS Suite desktop: welcome screen, bottom panel and Windows-style icons"></p>

## 💿 Download & install the ISO

**[⬇ Download boss.iso](https://get.bogdanov.space/boss.iso)** (about 11 GB) · then:

```bash
sha256sum -c boss.iso.sha256   # verify the download
```

1. Write the ISO to a USB stick (16 GB or larger).
2. Boot from USB — try the live desktop first, nothing on your disk changes.
3. Choose **Try or Install BOSS** and follow the stock Ubuntu installer.

Needs a 64-bit PC or laptop with 6 GB RAM and 25 GB free disk ([details](https://bogdanov.space/tech/#requirements)).

## 🐧 Install over your Ubuntu

On Ubuntu Desktop 26.04 LTS (amd64), apply Bogdanov OS Suite in place — your files and settings are preserved:

```bash
curl -fsSL https://bogdanov.space/install.sh | sudo bash
```

No `curl`? Download the script with python3, inspect it, and run `sudo bash install.sh` instead. Log out and back in afterwards; re-running the command refreshes everything to the latest release.

## ✨ What you get

- 🖥️ **Familiar desktop** — centered Start menu, bottom taskbar, Super+E/I/V/R shortcuts, Super+. emoji picker
- 🍷 **Windows apps via Wine** — double-click `.exe`/`.msi`; BAT/CMD via an explicit Run action
- 🆓 **Free office suite** — LibreOffice Writer, Calc and Impress, no license or subscription
- ⌨️ **Comfortable terminal** — `dir`, `del`, `cls`, `ipconfig`, `netstat` and friends as Windows-style wrappers
- 🔄 **Stock-safe updates** — Ubuntu (including `-updates`) and WineHQ updates install automatically
- 🤖 **AI agent on board** — OpenCode Desktop is preinstalled and pinned on the dock: ask it to tune settings, install programs, fix problems or write scripts (bring your own provider key); it updates itself independently — details on the [website](https://bogdanov.space/#opencode-title)

Known limits are short: installer artwork and the App Center sidebar stay stock Ubuntu, and PowerShell is not bundled — details on the [technical page](https://bogdanov.space/tech/).

## 🔨 Build from source

Needs an Ubuntu 26.04 amd64 host with Node.js 24, Docker, ~100 GB free disk and KVM for VM runs:

```bash
nvm install && nvm use   # if you use nvm
npm ci
npm run setup            # host packages and environment check (uses sudo)
npm run build            # verify the official ISO, build into output/
npm run vm:desktop       # boot the result in a VM
```

All commands, VM profiles and troubleshooting: [development workflow](PLAN.md#development-workflow).

## 📚 Documentation

[SPEC](SPEC.md) · [PLAN](PLAN.md) · [ADR](ADR.md) · [COOKBOOK](COOKBOOK.md) · [CONTRIBUTING](CONTRIBUTING.md) · [SECURITY](SECURITY.md) · [Third-party licenses](THIRD_PARTY_LICENSES.md) · [Website](https://bogdanov.space) · [Technical details](https://bogdanov.space/tech/)

## 🤝 Contributing

Bug reports and feature requests as text issues — see [CONTRIBUTING.md](CONTRIBUTING.md). Security reports via the private reporting in [SECURITY.md](SECURITY.md). Pull requests are not accepted at this stage.

---
<sub>Bogdanov OS Suite (BOSS) is an independent project, not affiliated with or endorsed by Microsoft or Canonical. Microsoft, Windows and Ubuntu are trademarks of their respective owners; names are used only to describe compatibility and workflows.</sub>
