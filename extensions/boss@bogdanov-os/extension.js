import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GioUnix from 'gi://GioUnix';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import St from 'gi://St';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import {ExtensionState} from 'resource:///org/gnome/shell/misc/extensionUtils.js';
import * as SystemActions from 'resource:///org/gnome/shell/misc/systemActions.js';
import {BaseIcon} from 'resource:///org/gnome/shell/ui/iconGrid.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';

import LockPanelBridge from './lock-panel.js';

const DOCK_UUID = 'ubuntu-dock@ubuntu.com';
const JP_UUID = 'just-perfection-desktop@just-perfection';
const LEGACY_START = 'bogdanov-arcmenu-launcher.desktop';
const LEGACY_BRIDGE = 'lock-panel-bridge@local';
const TOOLS_KEY = 'open-system-tools';
const ABOUT_PANEL = 'gnome-about-panel.desktop';

const shellText = text => GLib.dgettext('gnome-shell', text);

const ADMIN_TOOLS = [
    'snap-store_snap-store.desktop',
    'gnome-power-panel.desktop',
    'org.gnome.Logs.desktop',
    ABOUT_PANEL,
    'gnome-network-panel.desktop',
    'org.gnome.baobab.desktop',
    'org.gnome.DiskUtility.desktop',
    'org.gnome.Ptyxis.desktop',
];

const SYSTEM_TOOLS = [
    'net.nokyan.Resources.desktop',
    'org.gnome.Settings.desktop',
    'org.gnome.Nautilus.desktop',
];

const RUN_KEY = 'run-dialog';
const SEC_DESKTOP = 'org.bogdanov.SecurityCenter.desktop';
const SEC_BIN = '/usr/libexec/bogdanov-os/boss-security-center';
const SEC_STATE = ['.local', 'state', 'bogdanov-os', 'security-status.json'];
const RESOURCES_DESKTOP = 'net.nokyan.Resources.desktop';
// Windows console names typed in Run that run in a terminal window
// instead of opening a GUI app; values are the Linux command names.
const TERMINAL_COMMANDS = {
    'ping': 'ping',
    'tracert': 'traceroute',
    'hostname': 'hostname',
    'whoami': 'whoami',
    'nslookup': 'nslookup',
};

// Windows-style Run dialog (BOSS replacement for the stock prompt):
// known wrappers and app names launch GUI apps, console commands open
// a terminal with the command already running, paths open with the
// default handler. History dropdown, Browse (portal file chooser),
// Enter to run, Escape to close.
export default class BosExtension extends Extension {
    enable({strictDock = false} = {}) {
        this._settings = this.getSettings();
        this._clockSource = 0;
        this._rightBox = Main.panel._rightBox;
        this._rightBox.connectObject('notify::last-child', () => this._queueClock(), this);
        Main.extensionManager.connectObject('extension-state-changed', (_manager, extension) => {
            if (extension.uuid === DOCK_UUID)
                void this._connectDock();
            else if (extension.uuid === JP_UUID)
                this._queueClock();
            else if (extension.uuid === LEGACY_BRIDGE) {
                this._syncLockPanel();
                void this._connectDock();
            }
        }, this);
        Main.layoutManager.connectObject('startup-complete', () => {
            this._syncLockPanel();
            void this._connectDock();
        }, this);
        Main.sessionMode.connectObject('updated', () => {
            this._syncLockPanel();
            if (this._locked()) {
                this._disconnectDock();
            } else {
                this._queueClock();
                void this._connectDock();
            }
        }, this);

        Main.wm.addKeybinding(TOOLS_KEY, this._settings, Meta.KeyBindingFlags.IGNORE_AUTOREPEAT,
            Shell.ActionMode.NORMAL | Shell.ActionMode.OVERVIEW | Shell.ActionMode.POPUP,
            () => this._toggleTools());
        Main.wm.addKeybinding(RUN_KEY, this._settings, Meta.KeyBindingFlags.IGNORE_AUTOREPEAT,
            Shell.ActionMode.NORMAL | Shell.ActionMode.OVERVIEW | Shell.ActionMode.POPUP,
            () => this._toggleRunDialog());

        // Raise windows that demand attention instead of showing the
        // "is ready" notification. Idea: Grand Theft Focus by zalckos
        // (EGO 5410); this BOSS implementation is original code.
        this._attentionId = global.display.connect('window-demands-attention',
            (_display, window) => this._onWindowDemandsAttention(window));

        this._enableSecurityIndicator();
        this._syncLockPanel();
        this._queueClock();
        return this._connectDock(strictDock);
    }

    disable() {
        if (this._attentionId) {
            global.display.disconnect(this._attentionId);
            this._attentionId = null;
        }
        Main.wm.removeKeybinding(RUN_KEY);
        Main.wm.removeKeybinding(TOOLS_KEY);
        if (this._runDialogProcess) {
            try {
                this._runDialogProcess.force_exit();
            } catch {
                // Already exited.
            }
            this._runDialogProcess = null;
        }
        Main.extensionManager.disconnectObject(this);
        Main.sessionMode.disconnectObject(this);
        Main.layoutManager.disconnectObject(this);
        this._rightBox?.disconnectObject(this);
        if (this._clockSource)
            global.compositor.get_laters().remove(this._clockSource);
        this._clockSource = 0;
        this._disableSecurityIndicator();
        this._lockPanel?.disable();
        this._lockPanel = null;
        this._disconnectDock();
        this._settings = null;
        this._rightBox = null;
    }

    _locked() {
        return Main.sessionMode.isLocked || Main.sessionMode.currentMode === 'unlock-dialog';
    }

    // Security Center tray shield: reads the GUI-written state file
    // (~/.local/state/bogdanov-os/security-status.json). Red for
    // CRITICAL/HIGH findings, amber for warnings, normal otherwise.
    // Left-click opens the GUI; right-click opens the local menu.
    // Absent entirely when Security Center is not installed.
    _enableSecurityIndicator() {
        if (this._secIndicator || Main.panel.statusArea['bogdanov-security'])
            return;

        const app = Shell.AppSystem.get_default().lookup_app(SEC_DESKTOP);
        if (!app && !Gio.File.new_for_path(SEC_BIN).query_exists(null))
            return;

        const indicator = new PanelMenu.Button(0.5, 'BOSS Security Center', true);
        this._secIcon = new St.Icon({
            icon_name: 'security-high',
            icon_size: 16,
            reactive: true,
        });
        indicator.add_child(this._secIcon);
        this._secButton = indicator;

        this._secMenu = new PopupMenu.PopupMenu(indicator, 0.5, St.Side.TOP);
        this._secMenu.actor.add_style_class_name('panel-menu');
        Main.uiGroup.add_child(this._secMenu.actor);
        Main.panel.menuManager.addMenu(this._secMenu);
        this._secMenu.actor.hide();

        this._secStatusItem = new PopupMenu.PopupMenuItem(
            'Security status unknown — open BOSS Security Center');
        this._secStatusItem.reactive = false;
        this._secMenu.addMenuItem(this._secStatusItem);
        this._secMenu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        const openItem = new PopupMenu.PopupMenuItem('Open Security Center');
        openItem.connect('activate', () => this._launchSecurityCenter());
        this._secMenu.addMenuItem(openItem);

        this._secIcon.connect('button-press-event', (_icon, event) => {
            if (event.type() !== Clutter.EventType.BUTTON_PRESS)
                return Clutter.EVENT_PROPAGATE;
            const button = event.get_button();
            if (button === 1) {
                if (this._secMenu.isOpen)
                    this._secMenu.close();
                this._launchSecurityCenter();
                return Clutter.EVENT_STOP;
            }
            if (button === 3) {
                this._secMenu.toggle();
                return Clutter.EVENT_STOP;
            }
            return Clutter.EVENT_PROPAGATE;
        });

        Main.panel.addToStatusArea('bogdanov-security', indicator, 0, 'right');
        this._secIndicator = indicator;
        this._secStatusSig = '';
        this._refreshSecurityIndicator();
        this._secSource = GLib.timeout_add_seconds(
            GLib.PRIORITY_DEFAULT, 30, () => {
                this._refreshSecurityIndicator();
                return GLib.SOURCE_CONTINUE;
            });
    }

    _disableSecurityIndicator() {
        if (this._secSource) {
            GLib.source_remove(this._secSource);
            this._secSource = 0;
        }
        this._secMenu?.destroy();
        this._secMenu = null;
        this._secIndicator?.destroy();
        this._secIndicator = null;
        this._secButton = null;
        this._secIcon = null;
        this._secStatusItem = null;
    }

    _refreshSecurityIndicator() {
        if (!this._secIndicator)
            return;

        let severity = 'unknown';
        let text = 'Security status unknown — open BOSS Security Center';
        try {
            const path = GLib.build_filenamev(
                [GLib.get_home_dir(), ...SEC_STATE]);
            const [ok, bytes] = Gio.File.new_for_path(path).load_contents(null);
            if (ok) {
                const data = JSON.parse(new TextDecoder().decode(bytes));
                severity = data.severity ?? severity;
                text = data.text ?? text;
            }
        } catch {
            // No state file yet: keep the unknown presentation.
        }

        const sig = `${severity}|${text}`;
        if (sig === this._secStatusSig)
            return;
        this._secStatusSig = sig;

        const color = severity === 'high' ? '#e01b24' :
            severity === 'warning' ? '#d29a00' : null;
        this._secIcon.set_style(color ? `color: ${color};` : '');
        this._secButton.tooltip_text = text;
        this._secStatusItem.label.set_text(text);
    }

    _launchSecurityCenter() {
        if (this._locked())
            return;
        const app = Shell.AppSystem.get_default().lookup_app(SEC_DESKTOP);
        if (app) {
            app.activate();
            return;
        }
        try {
            new Gio.SubprocessLauncher().spawnv([SEC_BIN], null);
        } catch (error) {
            console.error('BOSS could not launch Security Center', error);
        }
    }

    _syncLockPanel() {
        const legacy = Main.extensionManager.lookup(LEGACY_BRIDGE);
        const legacyWillRun = legacy?.enabled && legacy.sessionModes?.length;
        if (this._lockPanel || legacyWillRun || legacy?.state === ExtensionState.ACTIVE ||
            legacy?.state === ExtensionState.ACTIVATING || legacy?.state === ExtensionState.DEACTIVATING)
            return;

        const bridge = new LockPanelBridge();
        bridge.enable();
        this._lockPanel = bridge;
    }

    _queueClock() {
        if (this._locked() || this._clockSource ||
            this._rightBox.get_last_child() === Main.panel.statusArea.dateMenu?.container)
            return;

        // Run after the panel update but before it can be painted.
        this._clockSource = global.compositor.get_laters().add(Meta.LaterType.BEFORE_REDRAW, () => {
            this._clockSource = 0;
            const clock = Main.panel.statusArea.dateMenu?.container;
            const right = this._rightBox;
            const jp = Main.extensionManager.lookup(JP_UUID);
            if (!this._locked() && clock?.get_parent() === right && right.get_last_child() !== clock &&
                jp?.state === ExtensionState.ACTIVE) {
                const settings = jp.stateObj.getSettings();
                if (settings.get_int('clock-menu-position') === 1 &&
                    settings.get_int('clock-menu-position-offset') === 20)
                    right.set_child_above_sibling(clock, null);
            }
            return false;
        });
    }

    async _connectDock(strict = false) {
        const dockExtension = Main.extensionManager.lookup(DOCK_UUID);
        if (this._locked() || dockExtension?.state !== ExtensionState.ACTIVE) {
            this._disconnectDock();
            return;
        }

        const settings = this._settings;
        try {
            // Ubuntu Dock exports its manager for integrations with other extensions.
            const module = await import(dockExtension.dir.get_child('extension.js').get_uri());
            if (this._settings !== settings || this._locked() || dockExtension.state !== ExtensionState.ACTIVE)
                return;

            const manager = module.dockManager;
            if (!manager || this._dockManager === manager)
                return;

            this._disconnectDock();
            this._dockManager = manager;
            this._dockSignals = [
                manager.connect('docks-ready', () => this._attachStart()),
                manager.connect('docks-destroyed', () => this._detachStart()),
                manager.connect('destroy', () => this._disconnectDock()),
            ];
            this._attachStart();
        } catch (error) {
            this._disconnectDock();
            if (strict)
                throw error;
            console.error('BOSS could not attach to Ubuntu Dock', error);
        }
    }

    _disconnectDock() {
        this._detachStart();
        for (const id of this._dockSignals ?? [])
            this._dockManager.disconnect(id);
        this._dockSignals = [];
        this._dockManager = null;
    }

    _attachStart() {
        this._detachStart();
        const dock = this._dockManager.mainDock;
        const dash = dock?.dash;
        // This container holds the scroll view and Show Applications, outside the app list.
        const container = dash?._container;
        const background = dash?._background;
        if (!background || !container || dash._scrollView?.get_parent() !== container)
            return;

        const label = this.gettext('Start');
        const logo = new Gio.FileIcon({file: this.dir.get_child('boss-logo.svg')});
        const icon = new BaseIcon(label, {
            showLabel: false,
            setSizeManually: true,
            createIcon: size => {
                const actor = new St.Icon({gicon: logo, icon_size: size});
                actor.set_pivot_point(0.5, 0.5);
                return actor;
            },
        });
        icon.setIconSize(dash.iconSize);
        const button = new St.Button({
            style_class: 'overview-tile boss-start-button',
            accessible_name: label,
            child: icon,
            button_mask: St.ButtonMask.ONE | St.ButtonMask.THREE,
            can_focus: true,
            track_hover: true,
        });
        const item = new St.Bin({
            style_class: 'dash-item-container',
            x_align: Clutter.ActorAlign.CENTER,
            y_align: Clutter.ActorAlign.CENTER,
            child: button,
        });
        this._startItem = item;
        container.insert_child_below(item, dash._scrollView);

        const menu = new PopupMenu.PopupMenu(button, 0.25, dock.position);
        this._toolsMenu = menu;
        Main.uiGroup.add_child(menu.actor);
        menu.actor.hide();
        const manager = new PopupMenu.PopupMenuManager(button);
        manager.addMenu(menu);

        let popupPressWatch = 0;
        const updatePressed = () => {
            const scale = button.pressed || popupPressWatch ? 0.8 : 1;
            icon.icon?.ease({scale_x: scale, scale_y: scale, duration: 100, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
        };
        const capturePopupPress = (_actor, event) => {
            if (!popupPressWatch && event.type() === Clutter.EventType.BUTTON_PRESS) {
                const number = event.get_button();
                const target = global.stage.get_event_actor(event);
                if ((number === 1 || number === 3) && target && button.contains(target)) {
                    const mask = number === 1 ? Clutter.ModifierType.BUTTON1_MASK : Clutter.ModifierType.BUTTON3_MASK;
                    // The dismissed popup may swallow the matching release event.
                    popupPressWatch = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 16, () => {
                        if (global.get_pointer()[2] & mask)
                            return GLib.SOURCE_CONTINUE;
                        popupPressWatch = 0;
                        updatePressed();
                        return GLib.SOURCE_REMOVE;
                    });
                    updatePressed();
                }
            }
            return Clutter.EVENT_PROPAGATE;
        };
        button.connect('notify::pressed', updatePressed);
        menu.actor.connectObject('captured-event', capturePopupPress, button);
        button.connect('destroy', () => {
            if (popupPressWatch)
                GLib.source_remove(popupPressWatch);
        });

        let arcMenu;
        const updateSelected = () => {
            if (menu.isOpen || arcMenu?.isOpen)
                button.add_style_pseudo_class('checked');
            else
                button.remove_style_pseudo_class('checked');
        };
        const connectArcMenu = () => {
            const current = Main.panel.statusArea.ArcMenu?.arcMenu;
            if (arcMenu !== current) {
                arcMenu?.disconnectObject(button);
                arcMenu?.actor?.disconnectObject(button);
                arcMenu = current;
                arcMenu?.connectObject('open-state-changed', updateSelected, button);
                arcMenu?.actor.connectObject('captured-event', capturePopupPress, button);
            }
            updateSelected();
        };
        // ArcMenu can replace its panel button when its settings change.
        for (const box of [Main.panel._leftBox, Main.panel._centerBox, Main.panel._rightBox]) {
            box.connectObject('child-added', connectArcMenu, 'child-removed', connectArcMenu, button);
        }
        connectArcMenu();

        menu.connect('open-state-changed', (_menu, open) => {
            updateSelected();
            if (dash.get_parent())
                dash.emit(open ? 'menu-opened' : 'menu-closed');
        });
        button.connect('clicked', (_button, number) => {
            if (number === 3)
                this._toggleTools();
            else
                this._openStart();
        });
        button.connect('key-press-event', (_button, event) => {
            const symbol = event.get_key_symbol();
            if (symbol !== Clutter.KEY_Menu &&
                !(symbol === Clutter.KEY_F10 && event.get_state() & Clutter.ModifierType.SHIFT_MASK))
                return Clutter.EVENT_PROPAGATE;
            this._toggleTools();
            return Clutter.EVENT_STOP;
        });
        dash.connectObject('icon-size-changed', () => {
            icon.setIconSize(dash.iconSize);
            updatePressed();
        }, button);
        item.connect('destroy', () => {
            if (this._startItem === item) {
                this._startItem = null;
                this._toolsMenu = null;
                menu.destroy();
            }
        });

        // Migrate only the project launcher, once its replacement is attached.
        const favorites = global.settings.get_strv('favorite-apps');
        if (favorites.includes(LEGACY_START) && global.settings.is_writable('favorite-apps'))
            global.settings.set_strv('favorite-apps', favorites.filter(id => id !== LEGACY_START));
    }

    _detachStart() {
        this._toolsMenu?.destroy();
        this._toolsMenu = null;
        const item = this._startItem;
        this._startItem = null;
        item?.destroy();
    }

    _openStart() {
        if (this._locked())
            return;
        this._toolsMenu?.close();
        Gio.DBus.session.call(
            'com.Extensions.ArcMenu', '/com/Extensions/ArcMenu', 'com.Extensions.ArcMenu',
            'ToggleArcMenu', null, null, Gio.DBusCallFlags.NO_AUTO_START, -1, null,
            (connection, result) => {
                try {
                    connection.call_finish(result);
                } catch (error) {
                    Main.notifyError(this.gettext('BOSS'), this.gettext('ArcMenu is unavailable.'));
                    console.error(error);
                }
            });
    }

    _onWindowDemandsAttention(window) {
        if (Main.overview._shown || window.has_focus())
            return;
        Main.activateWindow(window);
    }

    _toggleRunDialog() {
        if (this._locked())
            return;
        // The dialog is a separate Gtk process (like extension prefs):
        // a real modeless, draggable window that cannot take the
        // shell down. See overlay/usr/libexec/boss-run-dialog.
        // If the dialog is already open, activate its window first:
        // present() from the helper alone cannot switch workspaces.
        for (const actor of global.get_window_actors()) {
            const metaWindow = actor.meta_window;
            if (metaWindow.get_gtk_application_id() === 'org.bogdanov.RunDialog')
                Main.activateWindow(metaWindow);
        }
        const helper = GLib.find_program_in_path('boss-run-dialog') || '/usr/libexec/boss-run-dialog';
        try {
            const process = Gio.Subprocess.new([helper], Gio.SubprocessFlags.NONE);
            this._runDialogProcess = process;
            process.wait_async(null, () => {
                if (this._runDialogProcess === process)
                    this._runDialogProcess = null;
            });
        } catch (error) {
            this._runDialogProcess = null;
            console.error('BOSS could not start the Run dialog', error);
        }
    }

    _toggleTools() {
        const menu = this._toolsMenu;
        if (this._locked() || !menu)
            return;
        if (menu.isOpen) {
            menu.toggle();
            return;
        }

        menu.removeAll();
        const hasAdminTools = this._addApps(menu, ADMIN_TOOLS);
        const hasSystemTools = SYSTEM_TOOLS.some(id => GioUnix.DesktopAppInfo.new(id));
        if (hasAdminTools && hasSystemTools)
            menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        this._addApps(menu, SYSTEM_TOOLS);
        menu.addAction(shellText('Search'), () => Main.overview.show());
        menu.addAction(shellText('Run a Command'), () => this._toggleRunDialog());
        menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());

        const actions = SystemActions.getDefault();
        const power = new PopupMenu.PopupSubMenuMenuItem(shellText('Power Off Menu'));
        menu.addMenuItem(power);
        for (const [label, available, activate] of [
            ['Log Out…', 'canLogout', 'activateLogout'],
            ['Suspend', 'canSuspend', 'activateSuspend'],
            ['Power Off…', 'canPowerOff', 'activatePowerOff'],
            ['Restart…', 'canRestart', 'activateRestart'],
        ]) {
            if (actions[available])
                power.menu.addAction(shellText(label), () => actions[activate]());
        }
        power.visible = !power.menu.isEmpty();

        menu.addAction(GLib.dgettext('gtk40', 'Desktop'), () => {
            Main.overview.hide();
            const workspace = global.workspace_manager.get_active_workspace();
            for (const window of workspace.list_windows()) {
                if (!window.skip_taskbar && window.showing_on_its_workspace() && window.can_minimize())
                    window.minimize();
            }
        });
        menu.toggle();
        menu.actor.navigate_focus(null, St.DirectionType.TAB_FORWARD, false);
    }

    _addApps(menu, rows) {
        let added = false;
        for (const id of rows) {
            const app = GioUnix.DesktopAppInfo.new(id);
            if (!app)
                continue;
            const label = id === ABOUT_PANEL ? shellText('System') : app.get_display_name();
            menu.addAction(label, () => {
                app.launch([], global.create_app_launch_context(global.get_current_time(), -1));
            });
            added = true;
        }
        return added;
    }
}
