# Third-party licenses and components

Bogdanov OS is assembled from Ubuntu Desktop and pinned third-party
components. Our own code and build tooling are MIT-licensed (see
`LICENSE`). License texts for installed packages ship in
`/usr/share/doc` inside the system.

| Component | Version / pin | License | Source | License text in the image |
| --- | --- | --- | --- | --- |
| Ubuntu Desktop base system | 26.04.1 LTS (amd64) | Various free licenses (mostly GPL/LGPL); Ubuntu terms apply | https://ubuntu.com/legal | Per-package texts in `/usr/share/doc` |
| WineHQ Stable (Wine) | 11.0.0.0~resolute-1 | LGPL-2.1-or-later | https://www.winehq.org/license (official WineHQ APT repository) | `/usr/share/doc/wine*` |
| Wine Mono / Wine Gecko (first-run components) | mono 11.3.0, gecko 2.47.4 (official MSIs from dl.winehq.org, SHA-256 pinned in `scripts/pins.sh`) | LGPL-2.1-or-later (Mono) / MPL-1.1/GPL-2.0/LGPL-2.1 tri-license (Gecko) | https://dl.winehq.org/wine/wine-mono/ , https://dl.winehq.org/wine/wine-gecko/ | Installed by Wine into each user prefix at first run; license texts inside the MSIs |
| OpenCode Desktop | 2.5.1 (pinned official .deb, SHA-256 verified in `scripts/ui.sh`) | MIT | https://github.com/anomalyco/opencode | `/opt/OpenCode/LICENSE.electron.txt` and the package's own notices |
| ArcMenu | 74 (EGO tag 75483) | GPL-2.0 | https://extensions.gnome.org/extension/3628/arcmenu/ | `LICENSE` in the installed extension |
| Just Perfection | 38 (EGO tag 79677) | GPL-3.0 | https://extensions.gnome.org/extension/4228/just-perfection-desktop/ | `LICENSE` in the installed extension |
| All-in-One Clipboard | 31 (EGO tag 75818) | GPL-3.0 | https://github.com/NiffirgkcaJ/all-in-one-clipboard | Upstream `LICENSE` installed into the extension directory by `scripts/ui.sh` |
| GNOME Shell platform | 50 (Ubuntu base) | GPL-2.0 | https://www.gnome.org/licenses/ | `/usr/share/doc` per package |
| Grand Theft Focus (idea attribution) | BOSS reimplementation | MIT (BOSS code) | https://extensions.gnome.org/extension/5410/grand-theft-focus/ | Original BOSS implementation; the idea is credited in `extension.js` |
| Win11 icon theme | commit `a5b460a` | GPL-3.0 | https://github.com/yeyushengfan258/Win11-icon-theme | `COPYING` in the installed `Win11`/`Win11-dark` themes |
| Yaru themes and cursors (Ubuntu base) | Ubuntu 26.04 | GPL-3.0 / CC-BY-SA per component notices | https://ubuntu.com/legal | Notices inside the installed themes |
| Cursor themes in `boss-cursor/` | yaru-white, Yaru Inverted | CC-BY-SA-4.0 | See `boss-cursor/README.md` | `LICENSE_CCBYSA` and `THIRD-PARTY-NOTICE.txt` in each theme |
| Ubuntu Sans font | Ubuntu base | Ubuntu Font Licence 1.0 | https://ubuntu.com/legal/fonts | Font license files in the font directories |
| Noto Sans / Noto Sans Mono | Ubuntu base packages | SIL Open Font License 1.1 | https://openfontlicense.org | License files in the font directories |

Notes:

- Geist fonts are not included (ADR-069).
- Project logos and wallpapers are original project assets drawn by the
  project owner (AI-assisted) and cleared for redistribution inside
  Bogdanov OS (owner confirmation 2026-12-11).
- Pinned versions are recorded in the image at
  `/usr/share/bogdanov-os/packages.txt` and
  `/usr/share/bogdanov-os/ui.txt`.
