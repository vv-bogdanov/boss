# GNOME desktop cookbook

Apply changes to the local Ubuntu GNOME session in small steps. Back up the affected files and values first, check a sample application, and record how to roll back.

## Baseline

- GNOME 50 on Wayland, light Yaru Blue, and a blue accent. Minimize, maximize, and close controls are on the right.
- Just Perfection moves the status bar to the bottom. The compact Ubuntu Dock sits in the middle of the same bar, with the clock and system indicators on the right.
- Lock Panel Bridge manages the panel position when locking and unlocking. Tiling Shell arranges windows.

## Step 1. Window control backgrounds

Make standard GTK 4 window controls transparent at rest while keeping the hover and press feedback. The title bar supplies the background in both light and dark modes. Check apps with custom title bars separately.

The rule is in `$XDG_CONFIG_HOME/gtk-4.0/gtk.css` (usually `~/.config/gtk-4.0/gtk.css`). A GTK 4 test window showed the circles removed and the control icons still visible. Restart running apps if needed. [Libadwaita example](https://discourse.gnome.org/t/gnome-49-libadwaita-looking-for-help-to-change-close-button-shape-from-rounded-to-squared/33984)

```css
/* BEGIN Bogdanov window controls */
windowcontrols > button:not(:hover):not(:active) > image {
    background-color: transparent;
    background-image: none;
}
/* END Bogdanov window controls */
```

Check active and inactive windows, along with hover and press states. There was no user `gtk.css` before this step. The original state is recorded in `~/.local/state/bogdanov-gnome/window-controls.MzXdJB/gtk-css-state.txt`. To roll back, remove the marked block. If the file contains no other rules, remove it.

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
