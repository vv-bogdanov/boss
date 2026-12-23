# GNOME desktop cookbook

Apply changes to the local Ubuntu GNOME session in small steps. Back up the affected files and values first, check a sample application, and record how to roll back.

## Baseline

- GNOME 50 on Wayland, light Yaru Blue, and a blue accent. Minimize, maximize, and close controls are on the right.
- Just Perfection moves the status bar to the bottom. The compact Ubuntu Dock sits in the middle of the same bar, with the clock and system indicators on the right.
- BOSS keeps the panel at the bottom on the lock screen when Just Perfection places it there. Tiling Shell arranges windows.
- Window frames and pop-up menus use the theme defaults. Current appearance work focuses on colors and icons.

## Default application for GNOME extensions

Include Extension Manager (`gnome-shell-extension-manager`) in every standard BOSS installation. Its **Browse** tab searches and installs extensions from the GNOME Extensions catalog. Its **Installed** tab manages the extensions already on the system. Use the package from Ubuntu 26.04 LTS Universe. [Ubuntu package](https://packages.ubuntu.com/resolute/gnome-shell-extension-manager)

Add the package to the shared installation defaults when integrating the desktop profile. On a clean BOSS installation, open Extension Manager from the app menu and confirm that **Browse** returns results.

## Develop BOSS on Wayland

From the repository root, run `npm run boss:watch`. The first run backs up the current installation and installs a development loader under the same `boss@bogdanov-os` UUID. Sign out and back in once to load it. Enable BOSS after signing in if it was disabled. Use `npm run boss:watch -- --once` to install the loader or publish one revision and exit.

Keep the watcher running while editing. It groups saves and publishes the complete extension tree to a new directory, so local imports and resources resolve within the same revision. It reloads JavaScript and the active CSS variant together. Updates wait until unlock when BOSS is already running on the lock screen. A load or activation error keeps or restores the last working revision. Check the active and rejected revisions in GNOME Shell's journal with `journalctl --user -b -g 'BOSS dev:'`.

After changing `scripts/boss-dev-loader.js`, extension metadata, or GSettings schemas, restart the watcher and sign in again. Ctrl+C stops the watcher and leaves the last running revision active. To return to the regular release extension, stop the watcher, install the regular BOSS release bundle, and sign in again. The release bundle contains the original extension entry point and excludes the watcher and revision directories.

GNOME retains imported modules for the lifetime of the Shell process. Revisions use unique paths so GJS loads fresh modules. A new sign-in clears those old in-memory modules. A nested GNOME Shell is also available for isolated development. [GNOME Shell extension debugging](https://gjs.guide/extensions/development/debugging.html)

The dock Start logo scales to 80% on the mouse press that opens or closes the menu, then returns to full size on release. When a popup owns the pointer, BOSS observes the click on its actor and tracks the button until it is released. Its tile uses the dock's checked style while ArcMenu or the system-tools menu is open. BOSS tracks the actual ArcMenu state, including keyboard activation and dismissal.

### System tools menu shortcuts

In the Start button's right-click menu and the Super+X menu, BOSS reads localized application names from the installed desktop entries. **Resources** uses the stock application name. **Disk Usage Analyzer** appears immediately before **Disks**. The target installer includes Ubuntu's `baobab` package.

**System** uses the GNOME Shell translation and opens Settings directly on **About** via `gnome-about-panel.desktop`. Search, Run, and session power actions use GNOME Shell translations. **Desktop** uses the GTK 4 translation. Missing translations fall back to the source string.

## Status bar button highlights

The shared BOSS Shell stylesheet sets the panel button radius to zero, including the clock's inner highlight. Yaru supplies the colors for hover, keyboard focus, and open menus in dark mode. In light mode the BOSS variant stylesheet overrides the panel and dock colors; see step 21. To restore the original corners, remove the panel rule from `extensions/boss@bogdanov-os/stylesheet.css` and publish a new revision.

## Color icons for Files locations and empty pages

In `~/.config/gtk-4.0/gtk.css`, ask GTK for the regular icon variant in the Nautilus breadcrumb buttons and empty-page artwork. This uses the Win11 icon variants selected by the active light or dark theme. The selectors are scoped to the breadcrumb icons and the empty-page illustration. [Nautilus breadcrumb implementation](https://sources.debian.org/src/nautilus/51.0.1-3/src/nautilus-pathbar.c), [Nautilus empty-page implementation](https://sources.debian.org/src/nautilus/51.0.1-3/src/nautilus-files-view.c)

```css
/* BEGIN Bogdanov Nautilus location icons */
.nautilus-window .nautilus-pathbar button.nautilus-path-button image,
.nautilus-window statuspage image.icon {
    -gtk-icon-style: regular;
}
/* END Bogdanov Nautilus location icons */
```

Reopen Files on `trash:///` to check both icons. To roll back, remove the marked block and reopen Files. The previous GTK stylesheet is in `~/.local/state/bogdanov-gnome/nautilus-location-icons.zIBhbB/gtk.css.before`.

### Network breadcrumb

Nautilus requests `folder-remote-symbolic` for the Network breadcrumb. In both Win11 theme variants, link `places/{16,22,24}/folder-remote.svg` to `../16/network-workgroup.svg`. This reuses the colored network icon for regular lookups. Rebuild both icon caches with `gtk-update-icon-cache -f` and reopen Files on `network:///`. To roll back, restore the six saved files from `~/.local/state/bogdanov-gnome/start-feedback-network.3lj86t/` and rebuild the caches.

### Starred empty page

For both Win11 variants, create `places/scalable/starred.svg` from the theme's blue `emblems/16/rating.svg` and add `width="256" height="256"` to its opening SVG element. Retain the original `viewBox`, path, and fill. The themes already expose `places` through `places@2x`. GTK uses the new scalable entry for the empty page and the original `actions/16/starred.svg` for small icons.

Rebuild both icon caches with `gtk-update-icon-cache -f` and reopen Files on `starred:///`. GTK reported a 256 × 256 source texture for the 128 px illustration at 1× and 2× in both themes. To roll back, remove the two added scalable files, rebuild the caches, and reopen Files.

### Breadcrumb text weight

In the Nautilus pathbar blocks in `~/.config/gtk-4.0/gtk.css`, set `font-family: "Ubuntu Sans"`, `font-weight: 400`, and `font-variation-settings: "wght" 400` on the breadcrumb labels. Nautilus applies a bold Pango attribute to the text; the variable Ubuntu Sans weight axis overrides it. A static face such as Noto Sans has no `wght` axis, so the font-family is scoped to the breadcrumb rather than changed desktop-wide. Apply the same rule to the `nautilus-file-chooser` portal pathbar. Reopen Files and the Open chooser. To roll back the breadcrumb styling, remove the three label declarations.

## Lighter Libadwaita page headings

In `~/.config/gtk-4.0/gtk.css`, set the shared `.title-1` style and status page titles to weight 400. In the default Yaru Blue styles these headings use weight 800. The rule also applies to the empty Network, Trash, and Starred pages in Files.

```css
/* BEGIN Bogdanov status page titles */
.title-1,
statuspage > scrolledwindow > viewport > box > clamp > box > label.title {
    font-weight: 400;
}
/* END Bogdanov status page titles */
```

A text check in both appearances confirmed the weight change and equal font sizes. Reopen applications to load the rule. For rollback, remove the marked block or restore `~/.local/state/bogdanov-gnome/status-title-weight.FRKat3/gtk.css.before`.

## Ubuntu App Center sidebar

The installed App Center Snap (revision 1518, source `b343e733`) builds its sidebar with Flutter's `YaruMasterDetailPage` and defines its navigation icons in Dart. Its Yaru theme exposes sidebar color and separator controls to application code. System GTK CSS and the desktop icon theme have no controls for these three elements. Keep the Canonical Snap for the MVP under ADR-004 and ADR-047. [App Center layout](https://raw.githubusercontent.com/ubuntu/app-center/b343e733/packages/app_center/lib/store/store_app.dart), [Navigation icons](https://raw.githubusercontent.com/ubuntu/app-center/b343e733/packages/app_center/lib/store/store_pages.dart), [Yaru theme API](https://pub.dev/documentation/yaru/latest/yaru/YaruMasterDetailThemeData-class.html)

## Step 1. Window control backgrounds

Make standard GTK 4 window controls transparent at rest. The Close button turns red with a white glyph on hover and uses a darker red while pressed. Check apps with custom title bars separately.

The rule is in `$XDG_CONFIG_HOME/gtk-4.0/gtk.css` (usually `~/.config/gtk-4.0/gtk.css`). A GTK 4 test window showed the circles removed and the control icons still visible. Restart running apps if needed. [Libadwaita example](https://discourse.gnome.org/t/gnome-49-libadwaita-looking-for-help-to-change-close-button-shape-from-rounded-to-squared/33984)

```css
/* BEGIN Bogdanov window controls */
windowcontrols > button:not(:hover):not(:active) > image {
    background-color: transparent;
    background-image: none;
}

windowcontrols > button.close:hover > image,
windowcontrols > button.close:active > image {
    background-color: #c42b1c;
    background-image: none;
    color: white;
    -gtk-icon-shadow: none;
}

windowcontrols > button.close:active > image {
    background-color: #a4261b;
}
/* END Bogdanov window controls */
```

A text-only GTK 4 check confirmed both red shades and the white Close glyph in light and dark modes. For a local rollback of the Close highlight, remove the two `button.close` rules or restore `~/.local/state/bogdanov-gnome/close-button-hover.qfLk3l/gtk.css.before`. Reopen Files to reload the style. To roll back all window control styling, remove the marked block.

## Step 2. Libadwaita sidebar background

Standard Libadwaita sidebars use the theme's file-view color unless a more specific rule applies. It is white in light Yaru Blue and follows the dark theme when enabled. The same color applies to active and inactive windows. Step 10 adjusts the navigation split view used by Settings.

Add the following to the same `gtk.css`.

```css
/* BEGIN Bogdanov Libadwaita sidebar */
.sidebar-pane {
    --sidebar-bg-color: var(--view-bg-color);
    --sidebar-backdrop-color: var(--view-bg-color);
}
/* END Bogdanov Libadwaita sidebar */
```

Open Files on the regular GNOME session bus so it receives the desktop's appearance changes. The old `bogdanov-nautilus-preview.service` used a separate D-Bus session. After a GTK CSS edit, close Files once transfers are finished, then reload it from the active GNOME session.

```bash
nautilus --quit
gio open /usr/share/themes
```

To restore the Files-only background rule, replace this block with its earlier version from `~/.local/state/bogdanov-gnome/settings-sidebar.zEFAMl/gtk.css.before`. Reopen the affected applications. Later steps refer to this procedure when they say to restart the preview.

## Step 3. Win11 icons

Both variants of the Win11 icon theme use yellow folders. `Win11` is the light variant and `Win11-dark` is the dark variant. Both are installed under `~/.local/share/icons/` from commit `a5b460a407da143b32f19a503d7fcebb3edf2371`. [Theme page](https://www.opendesktop.org/p/1546069/) · [Source repository](https://github.com/yeyushengfan258/Win11-icon-theme/tree/a5b460a407da143b32f19a503d7fcebb3edf2371)

To reinstall, run `bash install.sh --dest "$HOME/.local/share/icons" --theme default` from that source revision. The installer creates both light and dark variants and overwrites existing `Win11` and `Win11-dark` directories. Back them up first if present. Activate the light variant with `gsettings set org.gnome.desktop.interface icon-theme Win11` and restart the preview as in step 2.

When Ubuntu switches between light and dark appearance, it can select its Yaru icon theme again. The following local `index.theme` files tell GTK which Win11 variant to use for regular Blue accent theme switches. Each file has an `[Icon Theme]` section, a display name, an empty `Directories=` key, and the stated inheritance order. [Ubuntu issue](https://bugs.launchpad.net/ubuntu/+source/gnome-control-center/+bug/2054856)

| User icon theme index | Inherits |
| --- | --- |
| `~/.local/share/icons/Yaru-blue/index.theme` | `Win11,Yaru` |
| `~/.local/share/icons/Yaru-blue-dark/index.theme` | `Win11-dark,Yaru-dark` |

To select the dark theme directly, run `gsettings set org.gnome.desktop.interface icon-theme Win11-dark`. GTK loaded standard folder and Documents icons from the matching Win11 variant for both local theme names. In the dark session it also loaded the PDF icon from `Win11-dark`.

To restore stock Yaru icons, move the two local Yaru override directories aside and select `Yaru-blue` or `Yaru-blue-dark` to match the current appearance. The prior icon setting is saved in `~/.local/state/bogdanov-gnome/win11-dark-appearance.OfnTyr/icon-theme.before`.

## Step 4. Color icons in the Nautilus sidebar

The leading icon in each Places row prefers the regular variant of the active theme. GTK can still fall back to a symbolic icon where a regular variant is unavailable. [GTK CSS properties](https://docs.gtk.org/gtk4/css-properties.html)

Add the following to `gtk.css`.

```css
/* BEGIN Bogdanov Nautilus sidebar icons */
.nautilus-window placessidebar row .sidebar-revealer > box > image:first-child {
    -gtk-icon-style: regular;
}
/* END Bogdanov Nautilus sidebar icons */
```

Restart the preview as in step 2. Rendering a GTK row with the Nautilus structure confirmed the color icon on the left and the original indicator styling on the right. To roll back, remove the marked block and restart the preview. The previous CSS is in `~/.local/state/bogdanov-gnome/nautilus-sidebar-icons.XUi4L9/gtk.css.before`.

### Filled blue star for Starred

Both Win11 variants use a local `actions/16/starred.svg` symlink to `../../emblems/16/rating.svg`. The star comes from the Win11 icon set and has a solid blue fill (`#3daee9`). GTK resolves it for the regular Starred icon in both modes and through both Yaru Blue aliases.

To restore the stock symbolic star, remove the two added symlinks and run `gtk-update-icon-cache -f` on each of `~/.local/share/icons/Win11` and `~/.local/share/icons/Win11-dark`. The previous Yaru links and icon caches are in `~/.local/state/bogdanov-gnome/nautilus-blue-star.mnAO4V/`.

## Step 5. Nautilus grid selection

In icon view, selected tiles use a 2 px corner radius. GTK draws the system accent at 25% opacity in the normal selected state. Reduce tile padding from 6 to 3 px for all tiles so the icon and label stay in place when selected. [Windows accent color guidelines](https://learn.microsoft.com/en-us/windows/apps/design/signature-experiences/color#accent-color)

Add the following to `gtk.css`.

```css
/* BEGIN Bogdanov Nautilus grid selection */
.nautilus-window .nautilus-grid-view {
    --bogdanov-file-accent: var(--accent-bg-color);
}

.nautilus-window .nautilus-grid-view gridview > child:selected {
    --accent-bg-color: var(--bogdanov-file-accent);
    border-radius: 2px;
}

.nautilus-window .nautilus-grid-view .nautilus-view-cell {
    padding: 3px;
}
/* END Bogdanov Nautilus grid selection */
```

The GTK test measured a 2 px radius, 3 px padding, and a blue system accent at 25% opacity. Restart the preview as in step 2. To roll back, remove the marked block and restart. The previous CSS is in `~/.local/state/bogdanov-gnome/nautilus-grid-selection.MZ7920/gtk.css.before`.

## Step 6. Start shortcut in Ubuntu Dock

The `bogdanov-arcmenu-launcher.desktop` shortcut under `~/.local/share/applications/` opens the enabled ArcMenu extension through D-Bus. Pin it first on the left. The nine-dot Show Applications button stays at the end. ArcMenu controls where its menu opens.

```ini
[Desktop Entry]
Type=Application
Name=Start Menu
Name[ru]=Пуск
Comment=Open ArcMenu
Comment[ru]=Открыть ArcMenu
Icon=/home/dev/.local/share/icons/Win11/categories/32/applications-all-symbolic.svg
Exec=gdbus call --session --dest com.Extensions.ArcMenu --object-path /com/Extensions/ArcMenu --method com.Extensions.ArcMenu.ToggleArcMenu
Terminal=false
StartupNotify=false
Categories=Utility;
```

Save the file and pin Start first in the dock. The favorites order and the response to ArcMenu's `ToggleArcMenu` were verified. To roll back, unpin Start and remove its desktop entry. The previous favorites order is in `~/.local/state/bogdanov-gnome/arcmenu-dock.zvFHLp/favorite-apps.before`.

The Start icon uses the exact Win11 SVG path. On another machine, use the corresponding absolute path. The launcher before the icon change is saved in `~/.local/state/bogdanov-gnome/arcmenu-icon.jnAw7I/launcher.desktop.before`.

## Step 7. Time at the right edge of the status bar

Keep the GNOME clock in Just Perfection's right panel section and set the offset to its maximum of 20. BOSS treats that combination as the right edge and moves the clock to the last position before the next redraw. The panel had 25 children including hidden items, so the fixed offset alone left two visible indicators after the clock. Install and enable BOSS as described in step 27. The clock keeps its 24-hour time display without date, weekday, or seconds.

```bash
jp_schemas="${XDG_DATA_HOME:-$HOME/.local/share}/gnome-shell/extensions/just-perfection-desktop@just-perfection/schemas"
gsettings --schemadir "$jp_schemas" set org.gnome.shell.extensions.just-perfection clock-menu-position-offset 20
gsettings set org.gnome.desktop.interface clock-show-date false
gsettings set org.gnome.desktop.interface clock-show-weekday false
```

GNOME's clock formatter returned only the time after applying the settings. To restore the previous values on this machine, reset the clock offset and date keys, which previously used their defaults, and set the weekday key back to `true`.

```bash
dconf reset /org/gnome/shell/extensions/just-perfection/clock-menu-position-offset
dconf reset /org/gnome/desktop/interface/clock-show-date
dconf write /org/gnome/desktop/interface/clock-show-weekday true
```

The original settings are saved in `~/.local/state/bogdanov-gnome/panel-clock.5gGkir/`. Disable BOSS to revert to the stock Just Perfection clock positioning.

## Step 8. Transparent Nautilus path bar

Make the breadcrumb background transparent in the toolbar so the header color shows through. The editable location field opened with Ctrl+L has its own GTK widget and keeps its usual background.

Add this block to `gtk.css`.

```css
/* BEGIN Bogdanov Nautilus pathbar */
.nautilus-window .nautilus-pathbar {
    background-color: transparent;
}

.nautilus-window .nautilus-pathbar button.nautilus-path-button label {
    font-weight: 400;
    font-variation-settings: "wght" 400;
}
/* END Bogdanov Nautilus pathbar */
```

The GTK render test showed a transparent breadcrumb background and the same editable entry background before and after the change. Restart the Nautilus preview as in step 2. To roll back, remove this block and restart the preview. The prior CSS is in `~/.local/state/bogdanov-gnome/nautilus-pathbar.317sgF/gtk.css.before`.

## Step 9. Color icons in GNOME Settings

Request regular icons for navigation rows and leading icons in preference cards in standard Libadwaita navigation split views. Settings uses the same Win11 artwork in light and dark modes. The icon theme also retains its symbolic variants for the status bar.

```css
/* BEGIN Bogdanov navigation sidebar icons */
navigation-split-view .sidebar-pane .navigation-sidebar > row image,
navigation-split-view > .content-pane preferencespage list.boxed-list > row .prefixes image,
navigation-split-view > .content-pane preferencespage list.boxed-list > row .header > image.icon {
    -gtk-icon-style: regular;
}
/* END Bogdanov navigation sidebar icons */
```

The aliases live in `~/.local/share/icons/Win11/apps/scalable/`, which the installed Win11-dark theme already shares. For example, `org.gnome.Settings-bluetooth.svg` points to `../../devices/scalable/bluetooth.svg`. After adding aliases, rebuild the cache with `gtk-update-icon-cache -f` for both themes and reopen Settings.

The Settings sidebar uses 26 aliases. The preference-card pass adds 17 aliases for rows such as Screen Lock, Location, Cameras, and Device Security. It also uses the colored Wi-Fi and Security Center artwork already available at other sizes in Win11. The paths and targets are in `~/.local/state/bogdanov-gnome/settings-content-icons.ihXb6P/icon-links.json`.

To undo the preference-card pass, restore `gtk.css.before` and the files under `original-icons/` from that directory, and remove the symlinks listed under `added`. Rebuild both caches and reopen Settings.

To undo the earlier sidebar pass, remove this CSS block and the symlinks listed in `~/.local/state/bogdanov-gnome/settings-sidebar.zEFAMl/icon-links.json`, then rebuild both caches and reopen Settings. This directory also contains the previous GTK CSS and icon caches.

## Step 10. Seamless navigation sidebar

In a standard Libadwaita navigation split view, use the window surface color for the sidebar, hide the vertical border, and make the list's horizontal group separators transparent. The group spacing remains. Settings uses a navigation split view. Resources uses an overlay split view and shares these rules. Step 11 keeps the file-view color for Files.

```css
/* BEGIN Bogdanov seamless navigation sidebar */
navigation-split-view > .sidebar-pane,
box.vertical > overlay-split-view > .sidebar-pane {
    --sidebar-bg-color: var(--window-bg-color);
    --sidebar-backdrop-color: var(--window-bg-color);
    --sidebar-border-color: transparent;
}

navigation-split-view .sidebar-pane .navigation-sidebar > separator,
box.vertical > overlay-split-view > .sidebar-pane .navigation-sidebar > separator {
    opacity: 0;
}
/* END Bogdanov seamless navigation sidebar */
```

Reopen Settings after changing GTK CSS. For rollback, remove the marked block and reopen Settings. The previous CSS is in `~/.local/state/bogdanov-gnome/settings-seamless-sidebar.Y2KHh3/gtk.css.before`.

## Step 11. Nautilus sidebar dividers

Make the vertical edge and horizontal group dividers transparent in the Files sidebar. The sidebar keeps its theme-derived background and group spacing.

```css
/* BEGIN Bogdanov Nautilus sidebar dividers */
window.nautilus-window overlay-split-view > .sidebar-pane {
    --sidebar-bg-color: var(--view-bg-color);
    --sidebar-backdrop-color: var(--view-bg-color);
    --sidebar-border-color: transparent;
}

.nautilus-window placessidebar .navigation-sidebar > separator {
    opacity: 0;
}
/* END Bogdanov Nautilus sidebar dividers */
```

Reopen Files after applying the GTK CSS. To roll back, remove this block and reopen Files. The previous CSS is in `~/.local/state/bogdanov-gnome/nautilus-sidebar-dividers.lJdMf9/gtk.css.before`.

## Step 12. Accent selection in navigation sidebars

Standard GTK navigation sidebars use the active theme accent at 16% opacity for selected items. This covers the navigation lists in Files and Settings. Hover on an unselected item keeps the theme's neutral feedback.

```css
/* BEGIN Bogdanov navigation sidebar selection */
.navigation-sidebar > row:selected,
.navigation-sidebar > child:selected,
.navigation-sidebar > flowboxchild:selected {
    background-color: color-mix(in srgb, var(--accent-bg-color) 16%, transparent);
}
/* END Bogdanov navigation sidebar selection */
```

Reopen affected applications after changing GTK CSS. To roll back, remove the marked block and reopen them. The previous CSS is in `~/.local/state/bogdanov-gnome/navigation-sidebar-selection.kOMjGH/gtk.css.before`.

## Step 13. Dividers inside Settings cards

Make the row borders inside standard preference cards transparent. Hide the vertical separators in the row controls, such as the one between the switch and the more-actions button on Search. The rules target preference cards in the content pane of a navigation split view and grouped cards in the Resources overlay layout. They preserve the card layout.

```css
/* BEGIN Bogdanov preferences card dividers */
navigation-split-view > .content-pane preferencespage list.boxed-list > row,
navigation-split-view > .content-pane preferencespage list.boxed-list > row.expander row.header,
navigation-split-view > .content-pane preferencespage list.boxed-list row.expander list.nested > row,
box.vertical > overlay-split-view > .content-pane > stack preferencesgroup list.boxed-list > row {
    border-bottom-color: transparent;
}

navigation-split-view > .content-pane preferencespage list.boxed-list > row .suffixes > separator.vertical {
    opacity: 0;
}
/* END Bogdanov preferences card dividers */
```

Reopen Settings after editing the CSS. To roll back, remove the block and reopen Settings. The previous CSS is in `~/.local/state/bogdanov-gnome/settings-card-dividers.suZzp1/gtk.css.before`.

## Step 14. Use color icons for ArcMenu categories and shortcuts

In ArcMenu Preferences, open **Menu → Fine Tune → Icon Style** and choose **Full Color** for **Category Icons** and **Shortcut Icons**. Set **Button Icons** to **Symbolic** for the Start menu system controls (step 21). ArcMenu picks regular icons from the active icon theme when they are available. This setting applies within the menu.

```sh
arcmenu_schemas="$HOME/.local/share/gnome-shell/extensions/arcmenu@arcmenu.com/schemas"
for kind in categories shortcuts; do
    gsettings --schemadir "$arcmenu_schemas" set org.gnome.shell.extensions.arcmenu "icon-style-$kind" Full_Color
done
```

To roll back on this host, reset the category and shortcut keys. The previous dconf values are recorded in `~/.local/state/bogdanov-gnome/settings-content-icons.ihXb6P/arcmenu-icon-styles.before`. An empty value records a key that used its default.

## Step 15. Share the search icon across Settings and Files

In both local themes (`~/.local/share/icons/Win11` and `Win11-dark`), link `actions/symbolic/edit-find-symbolic.svg` and `actions/symbolic/nautilus-folder-search-symbolic.svg` to `../16/edit-find.svg`. Both names now use the Win11 magnifier with a handle angled down and right. The symbolic names keep GTK's palette handling in light and dark mode.

Rebuild both caches with `gtk-update-icon-cache -f` and reopen Settings and Files. To roll back, copy the saved SVGs from `~/.local/state/bogdanov-gnome/search-icon.86f5hU` back to the corresponding theme's `actions/symbolic/` directory, replacing the links before rebuilding the caches.

## Step 16. Color the Nautilus shortcut emblem

Use a blue arrow on a light badge for symbolic links in the Files grid. The original SVG below goes in `~/.local/share/icons/Win11/emblems/16/emblem-symbolic-link.svg`. Point `emblems/22/emblem-symbolic-link.svg` at `../16/emblem-symbolic-link.svg` within the Win11 theme. Win11-dark already shares both directories.

```svg
<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16">
  <rect x="0.75" y="0.75" width="14.5" height="14.5" rx="1.6" fill="#f7f9fc" stroke="#aab9cb"/>
  <path d="M4 12l7.5-7.5M6.75 4.5h4.75v4.75" fill="none" stroke="#0875c1"
        stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/>
</svg>
```

Request regular icons for the grid's emblems in `~/.config/gtk-4.0/gtk.css`.

```css
/* BEGIN Bogdanov Nautilus grid emblems */
.nautilus-window .nautilus-grid-view .nautilus-view-cell > box.dim-label > image {
    -gtk-icon-style: regular;
}
/* END Bogdanov Nautilus grid emblems */
```

Nautilus 50.2 positions the emblem box in its grid cell layout code. It stays in the upper-right corner in left-to-right layouts. Rebuild both icon caches with `gtk-update-icon-cache -f` and reopen Files.

For rollback, remove the CSS block and restore `emblem-16.svg` and `emblem-22.svg` from `~/.local/state/bogdanov-gnome/nautilus-shortcut-emblem.flLBxH/` to the respective theme paths. Replace the size 22 symlink itself. Rebuild both caches and reopen Files.

## Step 17. Color Trash in Ubuntu Dock and show it on the desktop

Ubuntu Dock uses a 24 px icon on this host. Win11 ships outline Trash icons at that size and color artwork in `places/scalable/`. In both `~/.local/share/icons/Win11` and `Win11-dark`, link `places/24/user-trash.svg` and `places/24/user-trash-full.svg` to their counterparts in `../scalable/`. This keeps the system's separate empty and full states. Rebuild both theme caches with `gtk-update-icon-cache -f`.

Keep Ubuntu Dock's built-in Trash enabled and turn on the Desktop Icons NG Trash item. Both open the system Trash.

```sh
gsettings set org.gnome.shell.extensions.ding show-trash true
```

To refresh the dock item after changing the icon theme files, toggle its `show-trash` key under `org.gnome.shell.extensions.dash-to-dock` off and back on. On this host the key was unset and defaults to on, so reset it after toggling it off.

For rollback, restore the original files in each theme's `places/24/` from `~/.local/state/bogdanov-gnome/desktop-trash.eyGYDp/`, replacing the links themselves. Rebuild the caches and reset `org.gnome.shell.extensions.ding show-trash` to hide the desktop item again.

## Step 18. Match the Resources sidebar to its content

Resources uses an overlay split view, which is why the original Settings selectors missed it. The overlay selectors in steps 10 and 13 use the window surface for the sidebar and make the vertical edge, sidebar group dividers, and horizontal card dividers transparent. The explicit Files rule in step 11 keeps the file-view surface there.

Reopen Resources after changing GTK CSS. The stock Task Manager mapping is documented in SPEC. To undo this pass, restore `gtk.css.before` from `~/.local/state/bogdanov-gnome/resources-dividers.kbpC0T` and reopen Resources.

## Step 19. Soften card frames and shadows

The global GTK 4 override halves the alpha of the three standard Libadwaita card shadow layers. In the installed Yaru Blue light and dark styles, the outer frame goes from 3% to 1.5%, and the shadow layers go from 7% and 3% to 3.5% and 1.5%. The radius, offsets, blur, and spread retain their shipped values. This covers standard cards across Libadwaita applications, including Settings and Resources. High-contrast mode, on-screen display cards, and active drop targets retain their own styling.

In `~/.config/gtk-4.0/gtk.css`:

```css
/* BEGIN Bogdanov card shadows */
@media (prefers-contrast: no-preference) {
    list.boxed-list,
    list.content,
    list.boxed-list-separate > row:not(:drop(active)),
    .card {
        box-shadow: 0 0 0 1px rgb(0 0 6 / 1.5%),
                    0 1px 3px 1px rgb(0 0 6 / 3.5%),
                    0 2px 6px 2px rgb(0 0 6 / 1.5%);
    }

    .osd list.boxed-list,
    .osd list.content,
    .osd list.boxed-list-separate > row,
    list.osd.boxed-list,
    list.osd.content,
    list.boxed-list-separate > row.osd,
    .osd .card,
    .card.osd {
        box-shadow: none;
    }
}
/* END Bogdanov card shadows */
```

Reopen running apps to load the override. For rollback, remove the marked block and reopen them. The previous stylesheet is in `~/.local/state/bogdanov-gnome/card-shadows.lnGCIR/gtk.css.before`.

## Step 20. Start menu layout

In ArcMenu Preferences, choose **Menu → Menu Layout → Modern → 11**. In **11 Layout Tweaks**, keep **Show Frequent Apps** enabled. Keep Files and Settings as the extra bottom shortcuts. The layout adds the account and power controls itself. The pinned application list is shared across layouts.

```sh
arcmenu_schemas="$HOME/.local/share/gnome-shell/extensions/arcmenu@arcmenu.com/schemas"
schema=org.gnome.shell.extensions.arcmenu
gsettings --schemadir "$arcmenu_schemas" set "$schema" menu-layout 11
gsettings --schemadir "$arcmenu_schemas" set "$schema" eleven-show-frequent-apps true
gsettings --schemadir "$arcmenu_schemas" set "$schema" eleven-layout-extra-shortcuts \
    "[{'id': 'org.gnome.Nautilus.desktop', 'icon': 'folder-symbolic'}, {'id': 'org.gnome.Settings.desktop', 'icon': 'org.gnome.Settings-symbolic'}]"
```

To roll back, restore the previous values from `~/.local/state/bogdanov-gnome/arcmenu-eleven.uyS72V/`. Reset keys whose saved dconf files are empty.

## Step 21. Light colors in the Start menu

BOSS ships the ArcMenu 11 light palette in `extensions/boss@bogdanov-os/stylesheet-light.css`. Both variants import its shared `stylesheet.css`. The matching `stylesheet-dark.css` leaves the dark ArcMenu palette to GNOME Shell. GNOME Shell 50 needs both variant-specific filenames to restore the light override after switching back from dark.

The menu surface uses `#f1f1f1`, the search input uses `#ffffff`, and the footer uses `#ebebeb`. The footer is the last box in the 11 layout's main content. Its inset fill covers ArcMenu's inline background color while following the existing corner radius.

```css
.arcmenu-menu .popup-menu-content {
    background-color: #f1f1f1;
}

.arcmenu-menu #ArcMenuSearchEntry {
    background-color: #ffffff;
    border-color: #dddddd;
}

.arcmenu-menu .popup-menu-content > StBoxLayout > StBoxLayout:last-child > StBoxLayout:last-child {
    box-shadow: inset 0 0 0 100px #ebebeb;
}

.arcmenu-menu .popup-menu-content > StBoxLayout > StBoxLayout:last-child > StBoxLayout:last-child .arcmenu-button StIcon {
    color: #292929;
}
```

Repack and update BOSS as in step 27 after editing these colors. GNOME picks the matching variant after a color-scheme change.

The same variant stylesheets make the status bar and Ubuntu Dock follow the selected theme. Yaru hardcodes `#131313` for `#panel` and the dock background in both its light and dark Shell themes, so stock Ubuntu looks dark in light mode as well. The light variant overrides the panel and dock backgrounds to `#f1f1f1` with `#292929` text and icons, dark translucent hover and pressed highlights, and a dark translucent focused or checked dock tile. The dark variant restates the `#131313` panel and dock backgrounds with the light separator. Recording and sharing indicators keep their Yaru colors and white text in light mode. The lock and login screens keep Yaru's transparent panel with white buttons. To roll back, remove the panel and dock rules from both variant stylesheets and publish a new revision.

Set ArcMenu's `icon-style-buttons` to `Symbolic` under `org.gnome.shell.extensions.arcmenu`. The bottom Files and Settings shortcuts use the theme's symbolic icons from step 20, and ArcMenu supplies the symbolic power icon. The light stylesheet gives the three controls a dark glyph. App tiles retain their color icons.

To undo the system icon pass, restore the two dconf values from `~/.local/state/bogdanov-gnome/arcmenu-system-icons.BSuJ7q/` and remove the footer icon color override from the BOSS light stylesheet.

## Step 22. Pin the everyday apps in Start

Under ArcMenu Preferences → Menu → Pinned Apps, put Files, the default browser, Calculator, Text Editor, Settings, and App Center in that order. The current host's default browser is Google Chrome. A fresh profile should use its own default browser. The six installed launchers on this host resolve to `org.gnome.Nautilus.desktop, google-chrome.desktop, org.gnome.Calculator.desktop, org.gnome.TextEditor.desktop, org.gnome.Settings.desktop, snap-store_snap-store.desktop`.

The 11 layout keeps Frequent enabled and uses a fixed two-column grid. The installed version has no preference for the number of columns.

To roll back, reset the ArcMenu `pinned-apps` key. The previous dconf state is recorded in `~/.local/state/bogdanov-gnome/arcmenu-pins.LyXs20/pinned-apps.before`. It was unset and used the defaults.

## Step 23. Transparent Shell icon buttons

BOSS shares the icon-button rules in `extensions/boss@bogdanov-os/stylesheet.css` across both light and dark styles.

The right-hand Quick Settings actions and notification expand, collapse, and dismiss buttons have transparent backgrounds at rest. Modal icon buttons share the rule. Hover, press, and keyboard focus still give feedback. Labeled actions and toggles retain the Shell theme.

Remove the shared icon-button rules from BOSS and repack it to undo just this appearance change.

## Step 24. Follow the theme in the ArcMenu power submenu

The shared BOSS stylesheet targets ArcMenu power rows directly. Their symbolic icons inherit the row text color in either mode. Keep ArcMenu shortcut icons at `Full_Color` for other shortcuts.

```css
.arcmenu-menu Gjs_arcmenu_arcmenu_com_menuWidgets_PowerMenuItem StIcon {
    -st-icon-style: symbolic;
    color: inherit;
}
```

Remove this rule from the shared BOSS stylesheet and repack it to undo the power icon override.

## Step 25. Windows-style desktop shortcuts

Use the built-in GNOME bindings for the development profile.

| Schema | Key | Profile value |
| --- | --- | --- |
| `org.gnome.settings-daemon.plugins.media-keys` | `home` | `['<Super>e']` |
| `org.gnome.settings-daemon.plugins.media-keys` | `control-center` | `['<Super>i']` |
| `org.gnome.desktop.wm.keybindings` | `panel-run-dialog` | `['<Alt>F2', '<Super>r']` |
| `org.gnome.shell.keybindings` | `show-screenshot-ui` | `['Print', '<Super><Shift>s']` |
| `org.gnome.shell.keybindings` | `toggle-overview` | `['<Super>Tab']` |
| `org.gnome.shell.keybindings` | `toggle-message-tray` | `['<Super>m']` |

Remove Super+Tab and Shift+Super+Tab from the old application switcher bindings. Alt+Tab remains assigned to window switching. Add Ctrl+Shift+Esc as a custom shortcut for `/usr/bin/resources` under `/org/gnome/settings-daemon/plugins/media-keys/custom-keybindings/bogdanov-task-manager/`. Link `~/.local/bin/taskmgr` to `/usr/bin/resources` for Run.

The previous dconf values are in `~/.local/state/bogdanov-gnome/windows-shortcuts.Ceyr7J/dconf-before.json` and `~/.local/state/bogdanov-gnome/resources-taskmgr.FKr1uQ/dconf-before.json`. To roll back, write the saved values with `dconf write`, reset keys whose saved value is empty, and remove the local taskmgr link. Check unresolved bindings and clean-profile acceptance in PLAN.

## Step 26. Clipboard history and emoji shortcuts

Install [All-in-One Clipboard](https://extensions.gnome.org/extension/8671/all-in-one-clipboard/) from GNOME Extensions and enable it. The development host uses version 31. In the extension preferences, keep the Clipboard and Emoji tabs enabled. Under keyboard shortcuts, assign Super+V to Clipboard and Super+Period to Emoji.

```sh
extension=all-in-one-clipboard@NiffirgkcaJ.github.com
schemas="$HOME/.local/share/gnome-shell/extensions/$extension/schemas"
schema=org.gnome.shell.extensions.all-in-one-clipboard
gnome-extensions enable "$extension"
gsettings --schemadir "$schemas" set "$schema" shortcut-open-clipboard "['<Super>v']"
gsettings --schemadir "$schemas" set "$schema" shortcut-open-emoji "['<Super>period']"
```

GNOME notifications are already on Super+M from step 25. Remove Super+Period from `org.freedesktop.ibus.panel.emoji hotkey` to avoid a collision. On this host, the remaining IBus shortcut is Super+Semicolon. Auto-paste stays at the extension's existing setting, so on this host an item is copied for manual paste.

To roll back, restore the saved dconf values in `~/.local/state/bogdanov-gnome/clipboard-shortcuts.dAcvpm/dconf-before.json`. Reset keys whose saved values are empty.

## Step 27. Install the BOSS desktop extension

BOSS uses Ubuntu Dock, ArcMenu, and the Just Perfection clock settings from step 7. It adds Start directly before the dock's app area. Its first successful attachment removes only the old `bogdanov-arcmenu-launcher.desktop` favorite, so Super+1 remains the first application. The last Show Applications control remains available.

Start uses the same sizing and interaction styles as Ubuntu Dock app tiles. It uses the single colour `boss-logo.svg` from `extensions/boss@bogdanov-os/` on both dark and light docks — the petals mark needs no per-theme variant, so the extension no longer selects a logo by dock brightness.

From the repository root:

```sh
boss_bundle_dir=$(mktemp -d)
gnome-extensions pack --out-dir="$boss_bundle_dir" \
    --extra-source=lock-panel.js \
    --extra-source=stylesheet-light.css \
    --extra-source=stylesheet-dark.css \
    --extra-source=boss-logo.svg \
    extensions/boss@bogdanov-os
gnome-extensions install --force "$boss_bundle_dir/boss@bogdanov-os.shell-extension.zip"
```

After a new GNOME sign-in, enable BOSS with `gnome-extensions enable boss@bogdanov-os` if needed. On the development host BOSS is already listed among enabled extensions and will load on the next sign-in. Select Start with the left mouse button for ArcMenu. Use the right mouse button or Super+X for system tools.

The menu groups App Center, Power, Logs, System, Network, Disk Usage Analyzer, Disks, and Terminal above Resources, Settings, Files, Search, and Run a Command. The last group contains session power actions and Desktop. Available applications and permitted session actions are shown through GNOME.

To roll back, disable BOSS and pin the existing Start launcher first again. The previous favorites and enabled-extensions values were saved in `~/.local/state/bogdanov-gnome/bos-first-install.6seN54/`. For the earlier lock-screen and theme behavior, restore the old local bridge as described in step 28.

## Step 28. Keep the lock-screen panel at the bottom

The lock-screen panel integration is part of BOSS. When Just Perfection has moved the desktop panel to the bottom, BOSS keeps it there through lock and unlock and hands the placement back to Just Perfection after its desktop state is ready. A top panel stays a top panel. The lock screen keeps the stock GNOME authentication UI. Start and the system-tools popup are available on the unlocked desktop.

Install BOSS as in step 27 and sign in again. The ArcMenu and transparency rules from the old bridge are included in BOSS. For the development host, the legacy bridge metadata now declares no session modes. This leaves the already-running bridge and styles in place until sign-out and prevents it from loading alongside BOSS on the next sign-in. The original metadata, extension files, and dconf settings are backed up in `~/.local/state/bogdanov-gnome/bos-lock-panel.bnIRt6/`.

For rollback, restore the legacy bridge metadata from that backup, disable BOSS, ensure the old bridge is enabled, and sign in again. Re-pin the old Start launcher if BOSS already migrated it.

## Step 29. File chooser dialogs like Files

Apply the Files appearance from steps 4, 8, and 11 to file chooser dialogs (`GtkFileDialog`, portal file pickers, and embedded `GtkFileChooserWidget`s): regular (colored) icons in the places sidebar and path buttons, transparent sidebar group separators and paned divider, and a transparent path area at rest. The location entry opened with Ctrl+L keeps its own background, and hover/pressed path buttons keep their feedback.

```css
/* BEGIN Bogdanov file chooser appearance */
filechooser placessidebar row .sidebar-revealer > box > image:first-child,
filechooser pathbar button image {
    -gtk-icon-style: regular;
}

filechooser placessidebar .navigation-sidebar > separator {
    opacity: 0;
}

filechooser paned > separator {
    background-color: transparent;
    background-image: none;
}

filechooser #pathbarbox {
    background-color: transparent;
    border-bottom-color: transparent;
}

filechooser pathbar {
    background-color: transparent;
}

filechooser pathbar button:not(:hover):not(:active) {
    background-color: transparent;
    background-image: none;
    box-shadow: none;
}
/* END Bogdanov file chooser appearance */
```

The paned divider is painted by the theme as a 1 px `background-image`, so clearing `background-color` alone is not enough. A widget-tree dump of `Gtk.FileDialog` confirmed the selectors: the divider is `paned > separator`, the sidebar groups are direct `separator` children of `list.navigation-sidebar`, the path buttons are `pathbar button.toggle`, and the leading sidebar image is the first child in each row's revealer box.

Verify with a test chooser window (a `Gtk.FileChooserWidget` under Xvfb, read back pixel by pixel): colored sidebar pixels went from 0 to 722, the vertical divider column went from 400 shaded rows to 0, and both horizontal sidebar separator rows disappeared, with no other layout change. After editing the CSS, restart the GTK portal so browser file pickers reload it:

```sh
systemctl --user restart xdg-desktop-portal-gtk
```

Then open a file dialog in any app (for example, attach a file in the browser) and confirm the sidebar icons are colored, no divider lines show, and the path area has no background until hovered. To roll back, remove the marked block, restart the portal service, and reopen the dialog. The previous stylesheet is in `~/.local/state/bogdanov-gnome/file-dialog-appearance.SEwD26/gtk.css.before`.

## Step 30. Logs window seamless

Make the Logs window one surface, like Files: no vertical divider between the category pane and the event list, no horizontal row separators, the search bar without its bottom line, and the headerbar merged into the window. Colors use `var(--view-bg-color)` so light and dark both follow the theme (a hardcoded `#ffffff` leaves the left pane white in dark mode); the search field keeps a grey tint via `color-mix` so it stays visible on the view background in both themes. Horizontal separators in Adwaita lists are `row.separator` widgets with a bottom border, the vertical edge is the flap separator plus its shadow and the sidebar border, and the headerbar line is an inset shadow — all three mechanisms are cleared below. GTK 4.22's parser has no `:has()`, so the headerbar rule is unscoped (seamless headers are the BOSS-wide intent).

```css
/* BEGIN Bogdanov Logs seamless */
/* Window content (AdwFlap: category pane + event list) uses the
   view background in both light and dark themes. */
flap,
gleventviewlist,
flap listbox,
gleventviewlist listbox,
flap .navigation-sidebar,
gleventviewlist .navigation-sidebar {
    background-color: var(--view-bg-color);
    background-image: none;
}

flap .navigation-sidebar,
gleventviewlist .navigation-sidebar {
    --sidebar-bg-color: var(--view-bg-color);
    --sidebar-backdrop-color: var(--view-bg-color);
    --sidebar-border-color: transparent;
}

/* Vertical divider between categories and events: the flap
   separator widget, its shadow, and the sidebar right border. */
flap > separator,
flap separator,
gleventviewlist separator,
flap > shadow,
flap .sidebar {
    background-color: transparent;
    background-image: none;
    opacity: 0;
    min-width: 0;
    min-height: 0;
    border: none;
    box-shadow: none;
}

/* Horizontal row separators are row widgets with a bottom border
   in Adwaita, not <separator> elements. */
flap row.separator,
gleventviewlist row.separator,
flap .compressed-rows-group-separator {
    background-color: transparent;
    background-image: none;
    border-bottom-color: transparent;
    box-shadow: none;
    min-height: 0;
    padding-top: 0;
    padding-bottom: 0;
}

/* Header seamless with the window, like Files: no bottom line.
   GTK 4.22 parser has no :has(), so headerbar is unscoped. */
headerbar,
gleventtoolbar {
    background-color: var(--view-bg-color);
    background-image: none;
    box-shadow: inset 0 -1px transparent, inset 1px 0 transparent, inset -1px 0 transparent;
    border: none;
}

headerbar:backdrop,
gleventtoolbar:backdrop {
    background-color: var(--view-bg-color);
}

/* Search bar: view background, no bottom line (entry keeps its border). */
flap searchbar > revealer > box {
    background-color: var(--view-bg-color);
    background-image: none;
    box-shadow: none;
    border: none;
}

flap searchbar entry,
flap searchbar menubutton > button {
    /* Light grey on light theme, dark grey on dark, via fg tint. */
    background-color: color-mix(in srgb, currentColor 9%, transparent);
    background-image: none;
}
/* END Bogdanov Logs seamless */
```

Verify on the host first (same block in `~/.config/gtk-4.0/gtk.css`): reopen Logs and confirm no vertical or horizontal divider lines, a seamless header, a borderless search strip with a visible grey field — in both light and dark. To roll back, remove the marked block and reopen Logs. Shipped in `overlay/etc/skel/.config/gtk-4.0/gtk.css`.

## Step 31. Baobab table and chart surface

Make Disk Usage Analyzer (Baobab) feel continuous with Files: remove the
split-view divider, column/row rules and header seams; use the GTK view
background for the results and charts; keep row hover and selection visible;
and show a selected Rings/Treemap chart pill that remains visible when the
window is unfocused. Its colors come from GTK theme variables, and its corner
radius is inherited from the standard button styling. The selected chart's `AdwViewSwitcher` lives
inside the bottom bar of the chart pane's `AdwToolbarView`; its button is a
checked `button.toggle`, so style the checked and checked-backdrop states
explicitly. The location path bar is transparent, uses regular icons and
normal-weight labels. GTK CSS must use theme variables for the window
surfaces so dark mode does not leave a white pane.

```css
/* BEGIN Bogdanov Baobab seamless */
baobabfolderdisplay columnview,
columnview > listview,
columnview > listview > row,
toolbarview,
baobablocationlist {
    background-color: var(--view-bg-color);
    background-image: none;
}

columnview > listview > row > cell {
    background-color: transparent;
    background-image: none;
}

columnview > listview > row:hover:not(:selected) {
    background-color: color-mix(in srgb, currentColor 8%, transparent);
}

columnview > listview > row:selected {
    background-color: color-mix(in srgb, var(--accent-bg-color) 25%, transparent);
}

columnview > listview > row > cell:not(:first-child),
columnview > header > button {
    border-left-color: transparent;
}

columnview > listview.separators > row:not(.separator),
columnview > listview > row.separator {
    border-top-color: transparent;
    border-bottom-color: transparent;
    box-shadow: none;
}

columnview row.separator {
    background-color: transparent;
    background-image: none;
    min-height: 0;
    padding-top: 0;
    padding-bottom: 0;
}

overlay-split-view separator,
overlay-split-view > shadow {
    background-color: transparent;
    background-image: none;
    opacity: 0;
    border: none;
    box-shadow: none;
}

overlay-split-view > .sidebar-pane {
    --sidebar-bg-color: var(--view-bg-color);
    --sidebar-backdrop-color: var(--view-bg-color);
    --sidebar-border-color: transparent;
    background-color: var(--view-bg-color);
    border: none;
    box-shadow: none;
}

overlay-split-view stack,
overlay-split-view viewport,
ringschart,
treemap {
    background-color: var(--view-bg-color);
    background-image: none;
}

columnview > header,
toolbarview > .top-bar,
toolbarview > .bottom-bar,
toolbarview > .top-bar headerbar,
toolbarview > .bottom-bar headerbar {
    background-color: var(--view-bg-color);
    background-image: none;
    border-bottom-color: transparent;
    box-shadow: none;
}

columnview > listview > row {
    border-top-color: transparent;
}

baobablocationlist listbox {
    background-color: transparent;
    background-image: none;
}

/* Selected chart pill uses theme surfaces/foregrounds in both window states.
   Pill radius 999px matches .quick-toggle in the Yaru shell theme. */
overlay-split-view .content-pane toolbarview > .bottom-bar actionbar viewswitcher button.toggle:checked,
overlay-split-view .content-pane toolbarview > .bottom-bar actionbar viewswitcher button.toggle:checked:backdrop {
    color: var(--view-fg-color);
    background-color: color-mix(in srgb, var(--view-fg-color) 18%, var(--view-bg-color));
    background-image: none;
    border-radius: 999px;
    border-color: var(--border-color);
    box-shadow: none;
}

overlay-split-view .content-pane toolbarview > .bottom-bar actionbar viewswitcher button.toggle:checked > stack,
overlay-split-view .content-pane toolbarview > .bottom-bar actionbar viewswitcher button.toggle:checked:backdrop > stack,
overlay-split-view .content-pane toolbarview > .bottom-bar actionbar viewswitcher button.toggle:checked > stack > box.wide,
overlay-split-view .content-pane toolbarview > .bottom-bar actionbar viewswitcher button.toggle:checked:backdrop > stack > box.wide {
    color: var(--view-fg-color);
    background-color: color-mix(in srgb, var(--view-fg-color) 18%, var(--view-bg-color));
    background-image: none;
    border-radius: 999px;
}

baobabpathbar,
.pathbar {
    background-color: transparent;
    background-image: none;
    border: none;
    box-shadow: none;
}

baobabpathbar button label,
.pathbar button label {
    font-weight: 400;
}

baobabpathbar button image,
.pathbar button image {
    -gtk-icon-style: regular;
}

/* Baobab\'s own ringschart.subfolder-tip (white text on
   rgb(0 0 0 / 0.8)) loses to the USER-priority ringschart
   background above, leaving white text on the view background.
   Re-assert it explicitly. */
ringschart.subfolder-tip {
    color: white;
    background-color: rgb(0 0 0 / 0.85);
    background-image: none;
    background-clip: padding-box;
    border: 1px solid rgb(255 255 255 / 0.18);
    border-radius: 9px;
    padding: 6px 10px;
}
/* END Bogdanov Baobab seamless */
```

Verify on the host first: scan a folder and confirm the row hover, muted
selection, no column/split dividers, continuous header/chart surfaces,
visible selected-chart pill while focused and unfocused, and a transparent
normal-weight path bar with regular icons. Check light and dark themes. To
roll back, remove the marked block and reopen Baobab. Shipped in
`overlay/etc/skel/.config/gtk-4.0/gtk.css`.

Root cause of the invisible Rings subfolder labels: Baobab draws them with
its own `ringschart.subfolder-tip` style (white text on a dark 80% black
pill, `data/style.css` in the Baobab source), but the USER-priority
`ringschart` background above overrides the pill background while keeping
the white text — white on the view background. Re-assert the pill
explicitly (last block above). Hover the highlighted ring segment past the
1s subtip timeout and confirm the subfolder pills are readable in both
light and dark.

## Development-host NVIDIA Runtime D3 policy

This is a host-only power setting; it is not included in the BOSS image.
The owner requested disabling NVIDIA Runtime D3 on the development laptop so
applications do not incur the discrete GPU's wake-up delay. The owner applied
the override manually and rebooted on 2026-12-23. Verified afterward:
`/etc/modprobe.d/nvidia-runtimepm.conf` contains
`options nvidia NVreg_DynamicPowerManagement=0x00`, the effective `modprobe`
setting is `0x00`, and `/sys/module/nvidia/parameters/NVreg_DynamicPowerManagement`
reports `0`. The NVIDIA PCI function `0000:01:00.0` remained `active` after
the test launches; GPU telemetry showed P8, 0% utilization, and 6.28 W.

The currently active desktop uses the legacy development extension and the
host helper `~/.local/bin/bos-run-dialog` (a link to
`~/.local/bin/boss-run-dialog`), which differs from the helper in this
checkout. Three instrumented launches of that active helper mapped the window
in 0.335, 0.335, and 0.337 seconds, using `VulkanRenderer`. This verifies the
current host setup, not the helper as shipped in a newly installed BOSS system.

To apply from a terminal, create an `/etc` file with the same name as the
packaged file (this shadows the package default), rebuild initramfs, then
reboot. The command refuses to overwrite an existing local override:

```sh
sudo bash -c 'set -eu
file=/etc/modprobe.d/nvidia-runtimepm.conf
if [ -e "$file" ]; then
    echo "Refusing to overwrite existing $file; inspect it first." >&2
    exit 1
fi
printf "%s\n" "options nvidia NVreg_DynamicPowerManagement=0x00" > "$file"
chmod 0644 "$file"
update-initramfs -u -k all'
```

After reboot, verify
`cat /sys/module/nvidia/parameters/NVreg_DynamicPowerManagement` prints `0`.
This disables Runtime D3 on both AC and battery; the dGPU remains powered in
its idle performance state and uses more battery when unplugged.

To roll back this specific override, remove only the file created above,
rebuild initramfs, and reboot:

```sh
sudo rm -- /etc/modprobe.d/nvidia-runtimepm.conf
sudo update-initramfs -u -k all
sudo reboot
```
