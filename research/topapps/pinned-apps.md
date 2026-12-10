# Pinned applications: Windows defaults and a Bogdanov dock/Start proposal

Observed on 2026-12-10. Question: which applications are pinned by default on Windows 11 (taskbar and Start), and what should Bogdanov OS pin instead — in particular to remove the stock Ubuntu **Help** pin?

## Sources and limitations

| Code | Source | What it proves |
| --- | --- | --- |
| MS-TB | [Customize the Windows 11 Taskbar — Microsoft Learn](https://learn.microsoft.com/en-us/windows-hardware/customize/desktop/customize-the-windows-11-taskbar) | Taskbar layout order and the non-removable default pins; OEMs may add at most three pins. |
| MS-START | [Customize the Windows 11 Start menu — Microsoft Learn](https://learn.microsoft.com/en-us/windows-hardware/customize/desktop/customize-the-windows-11-start-menu) | Start sections (Pinned/All/Recommended); first-page pins such as Edge, Mail and Store cannot be moved by an OEM; Office Click-to-Run apps are auto-pinned only when pre-installed. |
| CCM | [Customizing Windows 11 default Start Menu during OSD — CCMEXEC](https://ccmexec.com/2021/10/customizing-windows-11-default-start-menu-during-osd-using-layoutmodification-json/) | Observed clean-install defaults: Edge pinned first; Word, Excel, PowerPoint auto-pinned when Office is present; Outlook is **not** pinned by default. |
| UB-FAV | Stock Ubuntu favorites, `/usr/share/glib-2.0/schemas/10_ubuntu-settings.gschema.override` in the target image | What the BOSS dock inherits today: installer, Firefox, Evolution/Thunderbird, Files, Rhythmbox, LibreOffice Writer, App Center, **Help (`org.gnome.Yelp.desktop`)**. |

Limitations: no public telemetry on what individual users pin was found. Windows *defaults* and Microsoft's own OEM examples are used as the proxy, not measured usage. Vendor defaults vary by OEM and region. Desktop IDs below were verified in the built `bogdanov-live` squashfs / Ubuntu override on 2026-12-10.

## Windows 11 defaults (what the sources establish)

- **Taskbar:** Start, Search, Task View, Widgets, Chat, then three Windows-provided pins that cannot be removed or replaced: **File Explorer, Microsoft Edge, Microsoft Store**. OEMs add at most three more. Microsoft's own example layout pins Notepad, Calculator and Command Prompt as the OEM extras.
- **Start → Pinned (page 1):** Edge first; **Word, Excel, PowerPoint** appear automatically when Office Click-to-Run is pre-installed; Mail and Store are Microsoft-static first-page pins; Outlook is not default-pinned.

## Mapping to stock BOSS applications

| Windows default | BOSS stock equivalent | Desktop ID | Verified present |
| --- | --- | --- | --- |
| Microsoft Edge | Firefox (snap) | `firefox_firefox.desktop` | Ubuntu override, overlay ArcMenu pins |
| File Explorer | Files | `org.gnome.Nautilus.desktop` | yes |
| Microsoft Store | App Center | `snap-store_snap-store.desktop` | yes |
| Outlook / Mail | Thunderbird (snap) | `thunderbird_thunderbird.desktop` | package in manifest (`thunderbird 2:1snap1-0ubuntu5`) |
| Word | LibreOffice Writer | `libreoffice-writer.desktop` | yes (42 libreoffice packages in manifest) |
| Excel | LibreOffice Calc | `libreoffice-calc.desktop` | yes |
| PowerPoint | LibreOffice Impress | `libreoffice-impress.desktop` | yes |
| Notepad | Text Editor | `org.gnome.TextEditor.desktop` | yes |
| Calculator | Calculator | `org.gnome.Calculator.desktop` | yes |
| Command Prompt / Terminal | Ptyxis | `org.gnome.Ptyxis.desktop` | yes |
| Task Manager | Resources | `net.nokyan.Resources.desktop` | yes |
| Photos | Loupe (Image Viewer) | `org.gnome.Loupe.desktop` | yes |
| Calendar | Calendar | `org.gnome.Calendar.desktop` | yes |
| Settings | GNOME Settings | `org.gnome.Settings.desktop` | yes |
| — (no Windows default) | Help / Yelp | `org.gnome.Yelp.desktop` | present but **not proposed**: no Windows equivalent pin; reachable from All apps and search |

Ubuntu-stock pins with no Windows-default counterpart: installer entry (meaningless after installation), Evolution (superseded by Thunderbird above), Rhythmbox (`org.gnome.Rhythmbox3.desktop`, present; media playback is a Start/All-apps candidate, not a proposed dock pin).

## Proposal to decide

**Dock (taskbar, Super+1…):** Firefox → Files → Ptyxis → LibreOffice Writer → App Center → Calculator.
This keeps the three Windows non-removable roles (browser, files, store), adds the terminal (Microsoft's canonical OEM extra) and the two most universal document/tool companions. Everything else is one Start/search away, like Windows.

**Start pinned (ArcMenu `pinned-apps`, replacing the current 6):** Firefox, Files, LibreOffice Writer, LibreOffice Calc, LibreOffice Impress, Text Editor, Calculator, Ptyxis, Resources, Loupe, App Center, Settings.

**Removed from all pins:** Help/Yelp (`org.gnome.Yelp.desktop`), installer entry, Evolution, Rhythmbox. Help stays available in All apps and by search.

Implementation route when approved: system-default `favorite-apps` in `overlay/etc/dconf/db/local.d/00-bogdanov-ui` (`[org/gnome/shell]`, unlocked so user pin changes still win) plus the ArcMenu `pinned-apps` list in the same file. No schema override needed.
