# Rebranding: Ubuntu → Bogdanov OS

What needs to change, and where, so that stock Ubuntu Desktop 26.04.1 LTS
looks like Bogdanov OS. The map was verified on a host running Ubuntu
26.04.1 LTS (matching the pinned base in `config.json`) and against the
sources in `original/iso/` (the extracted ISO).

Related documents: [SPEC §4 "Branding"](../SPEC.md#4-branding),
`ADR-009/010` (one repository, supported overrides, small overrides
instead of copies), `ADR-013` (idempotence, preserving user settings),
`ADR-020` (original logos and wallpapers, no Microsoft/Apple artwork),
`ADR-021` (branding through supported overrides, Ubuntu technical
identifiers preserved), `ADR-047` (stock replacement for an expensive
nonessential change plus a documented limitation).

## Rename boundaries

- Only displayed names and artwork change: `NAME`, `PRETTY_NAME`, `LOGO`
  in os-release and the visual assets below.
- Never change: `ID=ubuntu`, `ID_LIKE=debian`, `VERSION_ID`, codenames,
  repositories, or the update mechanism. Otherwise apt,
  unattended-upgrades, and package compatibility break (`ADR-021`).
- Signed ISO EFI binaries (`EFI/boot/shimx64.efi`, `grubx64.efi`) are not
  replaced: the firmware UEFI logo and Secure Boot stay as they are;
  that is not the OS level.
- Assets inside snaps (the Ubuntu Desktop Bootstrap installer, App
  Center) are read-only and cannot be replaced by an override — see
  step 9.

## How files reach the system (important for every step)

`install.sh:16-28` copies only regular files from `overlay/`, and only
if the destination file does not exist yet (exceptions:
`bogdanov-wine.desktop` and `usr/share/bogdanov-os/*`). Consequences:

- Symlinks in overlay are not copied (`find -type f`) — ship regular
  files only.
- Existing upstream files are never overwritten by an override. The
  pattern everywhere below is therefore: **a new file with our own name
  plus a reference to it from a new config** (os-release `LOGO`,
  gsettings override `99_...`, Plymouth alternatives, drop-in
  `grub.d/20-bogdanov.cfg`). The single exception is `/etc/os-release`:
  a dpkg diversion, already implemented in `install.sh:33-50`.
- After adding a gsettings override, rebuild the schemas in the target
  system: `glib-compile-schemas /usr/share/glib-2.0/schemas` (add to
  `install.sh`/`components.sh`).

## Inventory: where everything lives

| Surface | File on Ubuntu 26.04 | Current state | Repo status |
|---|---|---|---|
| OS name / "About" | `/usr/lib/os-release` → `/etc/os-release` | `NAME="Ubuntu"`, `LOGO=ubuntu-logo` | ✅ PoC: NAME/PRETTY in `install.sh` |
| Logos | `/usr/share/pixmaps/ubuntu-logo.svg`, `ubuntu-logo-text[-dark].svg/png` | Ubuntu logo (white text on dark, `#fff` + orange) | ✅ files added (step 2) |
| Installed-system GRUB | `/etc/default/grub` (`GRUB_DISTRIBUTOR`), drop-ins `/etc/default/grub.d/*.cfg` | Derived dynamically from os-release; no graphical theme | ✅ PoC: `overlay/etc/default/grub.d/20-bogdanov.cfg` |
| Live-ISO GRUB | Inside the ISO: `boot/grub/grub.cfg`, `boot/grub/loopback.cfg` | "Try or Install Ubuntu", "Ubuntu (safe graphics)" | ✅ renamed (step 6) |
| ISO medium | `.disk/info`, ISO volume label | `Ubuntu 26.04.1 LTS "Resolute Raccoon" ...` | ✅ PoC: `scripts/media.py`, `-volid BOGDANOV_OS_POC` in `scripts/iso.ts` |
| Plymouth (boot) | Alternatives `default.plymouth` → `bgrt` theme; images in `/usr/share/plymouth/themes/spinner/` (`watermark.png` = symlink to `ubuntu-logo-text-dark.png`, 187×72) | Firmware logo (BGRT) + Ubuntu watermark + stock spinner | ⚠️ watermark/fallback are BOSS; own theme not yet (step 5) |
| GDM sign-in: logo | `[org.gnome.login-screen] logo=...` in `/usr/share/glib-2.0/schemas/10_ubuntu-settings.gschema.override` | `/usr/share/pixmaps/ubuntu-logo-text-dark.svg` | ✅ (step 3) |
| GDM sign-in: greeter background | `[org.gnome.desktop.background:GNOME-Greeter]` in the same file | `warty-final-ubuntu.png` / `ubuntu-wallpaper-d.png` | ✅ (step 3) |
| Desktop wallpapers | `[org.gnome.desktop.background:ubuntu]` in the same file; files in `/usr/share/backgrounds/` | `warty-final-ubuntu.png` (light) / `ubuntu-wallpaper-d.png` (dark) | ✅ (step 3) |
| Lock screen | `[org.gnome.desktop.screensaver:ubuntu] picture-uri` | `warty-final-ubuntu.png` | ✅ (step 3) |
| Distributor icon | `/usr/share/icons/Yaru/{16..256}/places/distributor-logo.png`, `scalable/places/distributor-logo-symbolic.svg` | Ubuntu in Yaru | ✅ replaced in `ui.sh` (step 8) |
| Installer | Bootstrap/Subiquity in the ISO squashfs; defaults in `20_ubuntu-desktop-installer-*.gschema.override` | Ubuntu | ⚠️ snap assets cannot be replaced (step 9) |
| Other (optional) | `/etc/lsb-release`, `/etc/issue`, sounds in `/usr/share/sounds/Yaru` | Ubuntu | Not required by SPEC §4 |

## Assets needed (create before steps 2–5)

- [ ] Master logo: SVG (mark on its own, plus a horizontal "mark +
  Bogdanov OS text" version), original artwork (`ADR-020`).
- [x] `boss-logo.svg` — square mark for `LOGO=` in os-release (2026-12-10:
  new `boss-*` names for references we control — `LOGO=` and the
  login-screen override; but gnome-control-center and the Plymouth
  watermark hardcode the stock `ubuntu-logo-text*` paths, so those
  base-files are diverted in `ui.sh` and replaced with the same BOSS
  content).
- [x] `boss-logo-text.svg` (dark glyphs for light backgrounds) and
  `boss-logo-text-dark.svg` (white glyphs for dark backgrounds) —
  analogues of the ubuntu-logo-text/-dark pair. 187×72 PNGs are
  generated at build time (`rsvg-convert` in `ui.sh`), not committed.
- [x] Wallpapers: `bogdanov-wallpaper-light.jpg`,
  `bogdanov-wallpaper-dark.jpg` — 1672×941 JPEG q95, converted from
  user PNGs (2026-12-10), already the defaults via the schema override
  in `ui.sh` (step 3).
- [ ] Plymouth `watermark.png`: transparent PNG of the white logo with
  text, stock 187×72 as a reference (2–4× larger is better for hi-dpi;
  Plymouth scales it itself).
- [ ] Optional: own spinner frames (simple dots/arc) if we do not reuse
  the stock ones (see step 5, license).

Keep master sources in `assets/branding/src/` (SPEC §3: `assets/` is
shared artwork) and put exports into `overlay/...` at the paths from the
steps below. That directory does not exist in the repository yet.

## Step 1. OS name in os-release — done in PoC, add LOGO

Already working (`install.sh`): a dpkg diversion
`/etc/os-release` → `/etc/os-release.ubuntu`, generated from
`/usr/lib/os-release` with `NAME`/`PRETTY_NAME` replaced; all other keys
(`ID=ubuntu` etc.) are preserved.

Add `'LOGO': '"boss-logo"'` to the `branding` dict in `install.sh` —
then "About" shows our mark from `/usr/share/pixmaps/` (step 2). The
About name (PRETTY_NAME) is "Bogdanov OS Suite (BOSS)" per ADR-066.

Check (in the target VM, not on the host):
`grep -E '^(NAME|PRETTY_NAME|LOGO|ID)=' /etc/os-release`; open GNOME
Settings → About; make sure apt/updates work as usual.

## Step 2. Logos in pixmaps

Files in overlay (new names; upstream files untouched):

```
overlay/usr/share/pixmaps/boss-logo.svg
overlay/usr/share/pixmaps/boss-logo-text.svg
overlay/usr/share/pixmaps/boss-logo-text-dark.svg
```

Check: step 1 (About). Rollback: delete the files, restore
`LOGO=ubuntu-logo`.

## Step 3. One gsettings override for wallpapers, lock screen, and GDM

File `overlay/usr/share/glib-2.0/schemas/99_bogdanov.gschema.override`
(the `99_` number — per glib-compile-schemas convention, files with a
larger number win over `10_ubuntu-settings`):

```ini
[org.gnome.desktop.background:ubuntu]
picture-uri='file:///usr/share/backgrounds/bogdanov-wallpaper-light.jpg'
picture-uri-dark='file:///usr/share/backgrounds/bogdanov-wallpaper-dark.jpg'

[org.gnome.desktop.screensaver:ubuntu]
picture-uri='file:///usr/share/backgrounds/bogdanov-wallpaper-light.jpg'

[org.gnome.desktop.background:GNOME-Greeter]
picture-uri='file:///usr/share/backgrounds/bogdanov-wallpaper-light.jpg'
picture-uri-dark='file:///usr/share/backgrounds/bogdanov-wallpaper-dark.jpg'

[org.gnome.login-screen]
logo='/usr/share/pixmaps/boss-logo-text-dark.svg'
```

Plus, in `install.sh`/`components.sh` after copying overlay:
`glib-compile-schemas /usr/share/glib-2.0/schemas` in a chroot of the
target system. The wallpapers themselves:
`overlay/usr/share/backgrounds/bogdanov-wallpaper-{light,dark}.png`.

Alternative for GDM — `[org/gnome/login-screen] logo=...` in
`/etc/gdm3/greeter.dconf-defaults` (that file documents exactly this
key). We do not use it: the three greeter surfaces are already set by
one schema override next to the desktop wallpapers; a second mechanism
would only drift apart.

Check (a new user in the VM — a schema override does not repaint
existing users, which is correct per `ADR-013`): desktop in light and
dark themes, `Super+L` (lock), the sign-in screen after logout/reboot —
logo under the user list and background;
`gsettings get org.gnome.desktop.background picture-uri` in the
`ubuntu` session.

## Step 4. Installed-system GRUB — done in PoC

`overlay/etc/default/grub.d/20-bogdanov.cfg` sets
`GRUB_DISTRIBUTOR="Bogdanov OS"`; after installation, run `update-grub`
in the target system and the menu title becomes "Bogdanov OS". Ubuntu
has no graphical GRUB theme — a text menu is enough for the MVP
(`ADR-047`); if we want artwork later: `GRUB_THEME=/usr/share/grub/themes/bogdanov/theme.txt`
in the same drop-in plus a theme in `overlay/usr/share/grub/themes/bogdanov/`.

Check: reboot the VM, boot entry title; Live menu — step 6.

## Step 5. Plymouth: our own boot theme

Current host state: `default.plymouth` → `bgrt` (priority 110), the
bgrt theme uses `ImageDir=/usr/share/plymouth/themes//spinner`,
`UseFirmwareBackground=true` — the firmware hardware logo is visible,
and the spinner `watermark.png` is a symlink to the Ubuntu logo. While
the bgrt theme is active, our logo cannot be shown at all. Status
2026-12-10: `watermark.png` (via the diverted
`ubuntu-logo-text-dark.png`) and `bgrt-fallback.png` are already BOSS
in the installed system; the Live initrd is regenerated at build time
(`rootfs.sh` for bogdanov-live plus the swap in `media.py finish`), so
the Live boot also shows BOSS. A full own theme with
`UseFirmwareBackground=false` — later.

Own theme `overlay/usr/share/plymouth/themes/bogdanov/`:

```
bogdanov.plymouth
watermark.png      (our white logo with text)
throbber-*.png     (own frames, or option B below)
animation-*.png    (if needed for two-step)
```

Skeleton `bogdanov.plymouth` (keys verified against the stock
`bgrt.plymouth`/`spinner.plymouth` on the host):

```ini
[Plymouth Theme]
Name=Bogdanov
Description=Bogdanov OS boot splash
ModuleName=two-step

[two-step]
Font=Ubuntu 12
ImageDir=/usr/share/plymouth/themes/bogdanov
HorizontalAlignment=.5
VerticalAlignment=.7
WatermarkHorizontalAlignment=.5
WatermarkVerticalAlignment=.96
Transition=none
BackgroundStartColor=0x000000
BackgroundEndColor=0x000000
ProgressBarBackgroundColor=0x606060
ProgressBarForegroundColor=0xffffff
MessageBelowAnimation=true

[boot-up]
UseEndAnimation=false
UseFirmwareBackground=false

[shutdown]
UseEndAnimation=false
UseFirmwareBackground=false

[reboot]
UseEndAnimation=false
UseFirmwareBackground=false
```

Spinner frames — two options, pick one and verify in a VM:

- **A. Own frames** in the theme `ImageDir` (original simple dots).
  Fully own artwork, no license questions.
- **B. Script theme** (`ModuleName=script`, `bogdanov.script`): load
  frames by absolute paths from the stock
  `/usr/share/plymouth/themes/spinner/`, only the watermark is ours.
  This is how Ubuntu Core themes work (see "Add a splash screen",
  documentation.ubuntu.com). Verify the script syntax against Plymouth
  examples and in a VM — not yet verified in this project.

Copying stock frames as files into overlay is not recommended: it is a
full upstream copy (`ADR-010` argues against it) and needs a
license/provenance review (`ADR-014/046`).

Activation in the target system (in `install.sh`/`components.sh`,
after overlay):

```bash
chroot "$target" update-alternatives --install /usr/share/plymouth/themes/default.plymouth default.plymouth /usr/share/plymouth/themes/bogdanov/bogdanov.plymouth 120
chroot "$target" update-alternatives --set default.plymouth /usr/share/plymouth/themes/bogdanov/bogdanov.plymouth
chroot "$target" update-initramfs -u
```

(We do not touch `plymouthd.conf`: the file exists in the target
system, an override will not overwrite it — see "How files reach the
system". Priority 120 > stock bgrt 110.)

Check — VM reboot only: boot, shutdown, reboot; make sure the
no-`splash` (text) mode still works. On a live host Plymouth is visible
only after a reboot — do not test it on the host.

## Step 6. Live ISO: GRUB menu and medium

Done: `.disk/info` (`scripts/media.py`), volume label and
`bogdanov-poc.json` (`scripts/iso.ts`), checksum recomputation for
changed files (`scripts/iso.ts`).

Still to do in `scripts/media.py` (the function that copies
`boot/grub` and fixes `layerfs-path`): rename the menu entries in
`grub.cfg` and `loopback.cfg`:

- `Try or Install Ubuntu` → `Try or Install Bogdanov OS`
- `Ubuntu (safe graphics)` → `Bogdanov OS (safe graphics)`

Check: extract `boot/grub/grub.cfg` from the built ISO and
`grep -i ubuntu` (only technical paths may remain); reboot the VM from
the ISO — boot menu.

## Step 7. GRUB_DISTRIBUTOR and the name after installation

See step 4. Additionally, verify in the VM that the installer does not
overwrite the name with its own: after installation,
`/target/etc/os-release` in the installed system is ours (the diversion
is applied in the rootfs before packing; `install.sh` runs for both
Live and install roots, PLAN §Development workflow).

## Step 8. Distributor icon (distributor-logo)

Stock: Yaru `places/distributor-logo.png` (all sizes) +
`distributor-logo-symbolic.svg`. Yaru files cannot be overwritten by an
override (they exist). The proper path: the Bogdanov Default theme
inherits Yaru and overrides `places/distributor-logo*` itself — that is
stage 4 (Interface, PLAN Milestones) work, together with the rest of
the theme. Until then, "About" is covered by steps 1–2 (`LOGO=` in
pixmaps). Status 2026-12-10: the distributor in Yaru is already
replaced by a direct overwrite in `ui.sh` (PNGs of all sizes generated
from `distributor-logo.svg`, symbolic from the user's file).

## Step 9. Installer (Bootstrap/Subiquity)

- Name: verify in the VM that the installer shows "Bogdanov OS" (basis:
  `NAME` from os-release is already replaced in the rootfs). Not yet
  verified — visual acceptance via `vm:installer` only.
- `.disk/info` — stock, byte for byte (step 6): a custom first line
  breaks the bootstrap parser, proven by bisection on 2026-12-10.
- Artwork and texts inside the installer snap cannot be replaced by an
  override (read-only squashfs). There is no snap fork (`ADR-004`). If
  the installer keeps looking Ubuntu-like, that is a documented MVP
  limitation per `ADR-047`; rework is a separate post-MVP topic.
- Experiment 2026-12-10: the Welcome logo lives in the snap's Flutter
  assets (`assets/welcome/logo-{light,dark}.svg`). A bind-mount over
  them from outside the snap is not visible (snap-confine mounts the
  squashfs on top); inside snap-shell it is visible only to a client
  started from there; server and client live in different mount
  namespaces. The check cannot be pinned productively without
  repacking the snap (seed asserts), so the installer look stays stock
  Ubuntu deliberately (documented limitation), while the desktop name
  is "Install Bogdanov OS" from os-release.
- Applying the theme after installation is automatic (`ADR-038`): the
  installed wallpapers/GDM/Plymouth come from the same root filesystem.

## Step 10. Preview on the live host (not the product!)

Do not touch host system surfaces (the os-release diversion, Plymouth,
the GRUB menu) on a working host: Plymouth/GRUB are visible only after
a reboot, and an os-release diversion affects the host's own tools. For
"see how it will look", the user level is enough:

```bash
gsettings set org.gnome.desktop.background picture-uri "file://$PWD/assets/branding/bogdanov-wallpaper-light.jpg"
gsettings set org.gnome.desktop.background picture-uri-dark "file://$PWD/assets/branding/bogdanov-wallpaper-dark.jpg"
gsettings set org.gnome.desktop.screensaver picture-uri "file://$PWD/assets/branding/bogdanov-wallpaper-light.jpg"
```

Rollback: `gsettings reset org.gnome.desktop.background picture-uri`
(etc.). The rest of the host look follows the root
[COOKBOOK.md](../COOKBOOK.md) (theme, icons, BOSS via
`npm run boss:watch`).

System rebranding of the host for experiments — only with backups
(`*.before`) following the install.sh pattern, understanding that
Ubuntu package updates may roll files back without a diversion or
alternatives. It does not ship in the product.

## Rollout and acceptance order

1. Assets (checklist above) — from the designer/owner; until they
   exist, steps 2–3 and 5 cannot be done even as placeholders except on
   the existing `boss-logo.svg` from `extensions/boss@bogdanov-os/` —
   but that is a placeholder, not the final logo.
2. Overlay + install.sh (steps 1–5), `media.py` (step 6).
3. `npm run build`, then `npm run vm:installer` (Live menu, installer,
   first boot) and `npm run vm:desktop` (autoinstall, desktop, lock,
   sign-in).
4. Visual acceptance per SPEC §4/§12: name in About, GRUB, Plymouth
   (boot/shutdown/reboot), GDM logo and background, light/dark
   wallpapers, lock screen. Screenshots stay in `vm/` (`ADR-059`).
5. Record in PLAN §Engineering notes exactly what was verified;
   unverified items (installer, Plymouth script theme, About icon)
   must not be claimed as done (`AGENTS.md`: distinguish invocation
   check, actual run, and visual acceptance).

## Sources

- Local Ubuntu 26.04.1 LTS host:
  `/usr/share/glib-2.0/schemas/10_ubuntu-settings.gschema.override`,
  `/usr/share/plymouth/themes/{bgrt,spinner}`,
  `/etc/gdm3/greeter.dconf-defaults`,
  `/usr/share/pixmaps/ubuntu-logo*`,
  `/usr/share/icons/Yaru/**/distributor-logo*` — verified by inspecting
  the files.
- Extracted ISO in `original/iso/`: `boot/grub/grub.cfg`,
  `boot/grub/loopback.cfg`, `.disk/info`.
- Ubuntu Core documentation "Add a splash screen"
  (documentation.ubuntu.com): Plymouth theme structure (`.plymouth` +
  `.script` + images), enabling via `quiet splash`.
- `glib-compile-schemas` man page: override files with a larger number
  (`nn_` 00–99) have higher priority.
- wiki.ubuntu.com/Live_CD_customization — general historical guide to
  remastering and changing defaults (theme, wallpapers, icons); Cubic
  (discourse.ubuntu.com) was considered as an alternative but does not
  fit the automated build — see PLAN §Approaches to evaluate.
