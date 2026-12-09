# GNOME desktop cookbook

Apply changes to the local Ubuntu GNOME session in small steps. Back up the affected files and values first, check a sample application, and record how to roll back.

## Baseline

- GNOME 50 on Wayland, light Yaru Blue, and a blue accent. Minimize, maximize, and close controls are on the right.
- Just Perfection moves the status bar to the bottom. The compact Ubuntu Dock sits in the middle of the same bar, with the clock and system indicators on the right.
- Lock Panel Bridge manages the panel position when locking and unlocking. Tiling Shell arranges windows.

## Develop BOS on Wayland

From the repository root, run `npm run bos:watch`. The first run backs up the current installation and installs a development loader under the same `bos@bogdanov-os` UUID. Sign out and back in once to load it. Enable BOS after signing in if it was disabled. Use `npm run bos:watch -- --once` to install the loader or publish one revision and exit.

Keep the watcher running while editing. It groups saves and publishes the complete extension tree to a new directory, so local imports and resources resolve within the same revision. It reloads JavaScript and the active CSS variant together. Updates wait until unlock when BOS is already running on the lock screen. A load or activation error keeps or restores the last working revision. Check the active and rejected revisions in GNOME Shell's journal with `journalctl --user -b -g 'BOS dev:'`.

After changing `scripts/bos-dev-loader.js`, extension metadata, or GSettings schemas, restart the watcher and sign in again. Ctrl+C stops the watcher and leaves the last running revision active. To return to the regular release extension, stop the watcher, install the regular BOS release bundle, and sign in again. The release bundle contains the original extension entry point and excludes the watcher and revision directories.

GNOME retains imported modules for the lifetime of the Shell process. Revisions use unique paths so GJS loads fresh modules. A new sign-in clears those old in-memory modules. A nested GNOME Shell is also available for isolated development. [GNOME Shell extension debugging](https://gjs.guide/extensions/development/debugging.html)

The dock Start logo scales to 80% on the mouse press that opens or closes the menu, then returns to full size on release. When a popup owns the pointer, BOS observes the click on its actor and tracks the button until it is released. Its tile uses the dock's checked style while ArcMenu or the system-tools menu is open. BOS tracks the actual ArcMenu state, including keyboard activation and dismissal.

### System tools menu shortcuts

In the Start button's right-click menu and the Super+X menu, BOS reads localized application names from the installed desktop entries. **Resources** uses the stock application name. **Disk Usage Analyzer** appears immediately before **Disks**. The target installer includes Ubuntu's `baobab` package.

**System** uses the GNOME Shell translation and opens Settings directly on **About** via `gnome-about-panel.desktop`. Search, Run, and session power actions use GNOME Shell translations. **Desktop** uses the GTK 4 translation. Missing translations fall back to the source string.

## Status bar button highlights

The shared BOS Shell stylesheet sets the panel button radius to zero, including the clock's inner highlight. Yaru supplies the colors for hover, keyboard focus, and open menus. To restore the original corners, remove the panel rule from `extensions/bos@bogdanov-os/stylesheet.css` and publish a new revision.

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

In the Nautilus pathbar block in `~/.config/gtk-4.0/gtk.css`, set `font-weight: 400` and `font-variation-settings: "wght" 400` on `.nautilus-window .nautilus-pathbar button.nautilus-path-button label`. Nautilus applies a bold Pango attribute to the text, so the appearance of Ubuntu Sans depends on setting its variable-font weight axis explicitly. Reopen Files. To roll back the breadcrumb styling, remove the label rule.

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

## Step 2. Nautilus sidebar background

The Files sidebar uses the file pane color, which is white in light Yaru Blue. Both active and inactive windows use the current theme color. Row highlights remain visible.

Add the following to the same `gtk.css`.

```css
/* BEGIN Bogdanov Nautilus sidebar */
.nautilus-window overlay-split-view > .sidebar-pane {
    --sidebar-bg-color: var(--view-bg-color);
    --sidebar-backdrop-color: var(--view-bg-color);
}
/* END Bogdanov Nautilus sidebar */
```

After changing GTK CSS, restart the Files preview with `systemctl --user restart bogdanov-nautilus-preview.service`. If the service has been unloaded, start it again from the active GNOME session.

```bash
systemd-run --user --collect --unit=bogdanov-nautilus-preview \
  --setenv="WAYLAND_DISPLAY=$WAYLAND_DISPLAY" \
  --setenv="XDG_CURRENT_DESKTOP=$XDG_CURRENT_DESKTOP" \
  /usr/bin/dbus-run-session -- /usr/bin/nautilus --new-window /usr/share/themes
```

To roll back, remove the marked block and restart the preview. The previous CSS is in `~/.local/state/bogdanov-gnome/nautilus-sidebar.UVoGTd/gtk.css.before`.

## Step 3. Window corner radius

Set an 8 px corner radius on ordinary Libadwaita windows through the theme variable. Maximized, fullscreen, and tiled windows retain square corners. [Libadwaita variables](https://gnome.pages.gitlab.gnome.org/libadwaita/doc/1-latest/css-variables.html#window-radius)

Add the following to the same `gtk.css`.

```css
/* BEGIN Bogdanov window radius */
window.csd:not(.maximized):not(.fullscreen):not(.tiled):not(.tiled-top):not(.tiled-right):not(.tiled-bottom):not(.tiled-left):not(.solid-csd) {
    --window-radius: 8px;
}
/* END Bogdanov window radius */
```

The Libadwaita render test showed 8 px on ordinary windows and 0 px on maximized, fullscreen, and tiled windows. Restart the Nautilus preview as in step 2. To roll back, remove the marked block. The previous CSS is in `~/.local/state/bogdanov-gnome/window-radius.5eRhee/gtk.css.before`.

## Step 4. Win11 icons

GNOME uses the `Win11` icon theme with default yellow folders. The light variant was installed under `~/.local/share/icons/Win11` from commit `a5b460a407da143b32f19a503d7fcebb3edf2371`. [Theme page](https://www.opendesktop.org/p/1546069/) · [Source repository](https://github.com/yeyushengfan258/Win11-icon-theme/tree/a5b460a407da143b32f19a503d7fcebb3edf2371)

To reinstall, run `bash install.sh --dest "$HOME/.local/share/icons" --theme default` from that source revision. The installer creates both light and dark variants and overwrites existing `Win11` and `Win11-dark` directories. Back them up first if present. Activate the light variant with `gsettings set org.gnome.desktop.interface icon-theme Win11` and restart the preview as in step 2.

GTK loaded the folder, PDF, plain text, and Documents icons from `Win11`. To roll back, run `gsettings set org.gnome.desktop.interface icon-theme Yaru-blue` and restart the preview. The original value is in `~/.local/state/bogdanov-gnome/win11-icons.lpvZxx/icon-theme.before`.

## Step 5. Color icons in the Nautilus sidebar

The leading icon in each Places row prefers the regular variant of the active theme. In Win11, GTK falls back to monochrome icons for Starred and Network because the theme lacks regular variants with the requested names. [GTK CSS properties](https://docs.gtk.org/gtk4/css-properties.html)

Add the following to `gtk.css`.

```css
/* BEGIN Bogdanov Nautilus sidebar icons */
.nautilus-window placessidebar row .sidebar-revealer > box > image:first-child {
    -gtk-icon-style: regular;
}
/* END Bogdanov Nautilus sidebar icons */
```

Restart the preview as in step 2. Rendering a GTK row with the Nautilus structure confirmed the color icon on the left and the original indicator styling on the right. To roll back, remove the marked block and restart the preview. The previous CSS is in `~/.local/state/bogdanov-gnome/nautilus-sidebar-icons.XUi4L9/gtk.css.before`.

## Step 6. Nautilus pop-up menu corners

Reduce the outside corner radius of Files menus from 15 to 8 px. This applies to context menus and menu buttons that use `GtkPopoverMenu` inside the Nautilus window.

Add the following to `gtk.css`.

```css
/* BEGIN Bogdanov Nautilus menu radius */
.nautilus-window popover.menu > contents {
    border-radius: 8px;
}
/* END Bogdanov Nautilus menu radius */
```

The GTK render test measured 8 px for a menu in a Nautilus window and 15 px for a control menu outside it and a popover without the `menu` class. Restart the preview as in step 2. To roll back, remove the marked block and restart. The previous CSS is in `~/.local/state/bogdanov-gnome/nautilus-menu-radius.oirgCJ/gtk.css.before`.

## Step 7. Nautilus grid selection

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

## Step 8. Start shortcut in Ubuntu Dock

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

See the [engineering notes](PLAN.md#engineering-notes) for the archived KDE experiment.
