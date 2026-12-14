import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import St from 'gi://St';

import {InjectionManager} from 'resource:///org/gnome/shell/extensions/extension.js';
import {ExtensionState} from 'resource:///org/gnome/shell/misc/extensionUtils.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

const JP_UUID = 'just-perfection-desktop@just-perfection';
const JP_SCHEMA = 'org.gnome.shell.extensions.just-perfection';
const DBUS_PATH = '/org/gnome/Shell/Extensions/LockPanelBridge';
const DBUS_XML = `<node>
  <interface name="org.gnome.Shell.Extensions.LockPanelBridge">
    <method name="GetStatus"><arg type="s" direction="out" name="status"/></method>
  </interface>
</node>`;

/**
 * BOSS deliberately supports unlock-dialog. Just Perfection relinquishes
 * the panel on lock; allowing its top strut to appear even briefly can move windows.
 * All changes below are restricted to lock/unlock handover. Nothing moves windows,
 * changes Just Perfection's settings, or replaces GNOME's authentication UI.
 */
export default class LockPanelBridge {
    enable() {
        this._enabled = true;
        this._holding = false;
        this._panelHeightBeforeLock = null;
        this._bannerOffset = 0;
        this._unlockNotifOffset = 0;
        this._panelBgLogged = null;
        this._syncing = false;
        this._connections = [];
        this._menus = new Set();
        this._events = [];
        this._regionChecks = 0;
        this._topStrutViolations = 0;
        this._jpSettings = null;
        this._injections = new InjectionManager();

        try {
            this._connect(Main.sessionMode, 'updated', () => this._sync('session'));
            this._connect(Main.extensionManager, 'extension-state-changed', (_manager, extension) => {
                if (extension.uuid === JP_UUID)
                    this._sync('just-perfection');
            });
            this._connect(Main.layoutManager, 'monitors-changed', () => this._sync('monitors'));
            for (const property of ['x', 'y', 'height']) {
                this._connect(Main.layoutManager.panelBox, `notify::${property}`,
                    () => this._sync(`panel-${property}`));
            }

            // A workareas-changed handler alone is too late: Mutter may already
            // have constrained windows. Prepare the panel BEFORE publishing struts.
            const bridge = this;
            this._injections.overrideMethod(Main.layoutManager, '_updateRegions', original => {
                return function (...args) {
                    bridge._sync('before-struts');
                    const guarded = bridge._holding;
                    const result = original.apply(this, args);
                    if (guarded)
                        bridge._checkWorkArea();
                    return result;
                };
            });

            this._dbus = Gio.DBusExportedObject.wrapJSObject(DBUS_XML, {
                GetStatus: () => JSON.stringify(this._status()),
            });
            this._dbus.export(Gio.DBus.session, DBUS_PATH);
            this._ensureSettings();
            this._sync('enable');
            this._record('enabled');
        } catch (error) {
            this.disable();
            throw error;
        }
    }

    _connect(object, signal, callback) {
        this._connections.push([object, object.connect(signal, callback)]);
    }

    _ensureSettings() {
        if (this._jpSettings)
            return;
        const extension = Main.extensionManager.lookup(JP_UUID);
        if (!extension)
            return;
        const directory = extension.dir.get_child('schemas').get_path();
        const source = Gio.SettingsSchemaSource.new_from_directory(
            directory, Gio.SettingsSchemaSource.get_default(), false);
        const schema = source.lookup(JP_SCHEMA, true);
        if (!schema)
            throw new Error(`Cannot find ${JP_SCHEMA}`);
        this._jpSettings = new Gio.Settings({settings_schema: schema});
        this._connect(this._jpSettings, 'changed::top-panel-position',
            () => this._sync('preference'));
        this._connect(this._jpSettings, 'changed::panel-size',
            () => this._sync('preference'));
    }

    _locked() {
        return Main.sessionMode.isLocked || Main.sessionMode.currentMode === 'unlock-dialog';
    }

    _requested() {
        this._ensureSettings();
        const extension = Main.extensionManager.lookup(JP_UUID);
        return Boolean(extension?.enabled && this._jpSettings?.get_int('top-panel-position') === 1);
    }

    // Just Perfection force-restores the stock panel height on lock, so
    // the locked panel would shrink to ~36px while the desktop uses the
    // configured panel-size (48px here). Reapply that size, exactly as
    // Just Perfection does on the desktop (Main.panel.height = size),
    // for as long as this bridge holds the panel. The height seen when
    // taking the panel is remembered and restored if the bridge lets
    // go without Just Perfection resuming (see _restoreStockPanel).
    _applyPanelHeight() {
        const size = this._jpSettings?.get_int('panel-size');
        if (!size || size < 0 || size > 100 || Main.panel.height === size)
            return;
        if (this._panelHeightBeforeLock === null)
            this._panelHeightBeforeLock = Main.panel.height;
        this._record(`lock: panel height ${Main.panel.height} -> ${size}px`);
        Main.panel.height = size;
    }

    // While locked, Just Perfection's bottom banner placement persists
    // into the unlock dialog, but the banner does not account for the
    // bottom panel, so balloons overlap the panel strip. Shift the
    // banner bin up by the held panel height. Translation only, so the
    // show/hide tweens are untouched, and only in bottom mode: banners
    // anchored at the top have nothing to do with the bottom panel.
    _applyBannerOffset() {
        const bin = Main.messageTray?._bannerBin;
        if (!bin)
            return;
        if (bin.get_y_align() !== Clutter.ActorAlign.END) {
            // Banner-only clear: Just Perfection flickers the alignment
            // during the lock rebase, and that must not reset the unlock
            // notification offset below.
            if (this._bannerOffset) {
                this._bannerOffset = 0;
                bin.translation_y = 0;
            }
            return;
        }
        const offset = Main.panel.height;
        if (!offset || this._bannerOffset === offset)
            return;
        this._bannerOffset = offset;
        bin.translation_y = -offset;
        this._record(`lock: notification banner offset ${offset}px`);
    }

    _clearBannerOffset() {
        if (this._bannerOffset) {
            this._bannerOffset = 0;
            const bin = Main.messageTray?._bannerBin;
            if (bin)
                bin.translation_y = 0;
        }
        if (this._unlockNotifOffset) {
            this._unlockNotifOffset = 0;
            const box = this._findUnlockNotifications();
            if (box)
                box.translation_y = 0;
        }
    }

    // Lock-screen balloons are not MessageTray banners: the unlock
    // dialog shows its own notification box at the bottom of the
    // dialog layout, over the held panel. Shift that box up by the
    // panel height plus the standard 4px banner margin.
    _findUnlockNotifications() {
        const visit = actor => {
            if (actor?.name === 'unlockDialogNotifications')
                return actor;
            for (const child of actor?.get_children?.() ?? []) {
                const found = visit(child);
                if (found)
                    return found;
            }
            return null;
        };
        return visit(global.stage);
    }

    _applyUnlockNotificationOffset() {
        const box = this._findUnlockNotifications();
        if (!box)
            return;
        const offset = Main.panel.height + 4;
        if (this._unlockNotifOffset === offset)
            return;
        this._unlockNotifOffset = offset;
        box.translation_y = -offset;
        this._record(`lock: unlock notification offset ${offset}px`);
    }

    // The effect follows the style variant actually in effect on the
    // lock screen, not the desktop/user theme (the unlock-dialog
    // session mode resolves dark even when the desktop is light):
    // light glyphs on the dark variant get a dark shadow halo, dark
    // glyphs on the light variant get a light glow halo.
    _applyLockPanelStyle() {
        if (Main.panel.has_style_class_name('boss-lock-panel'))
            return;
        const variant = Main.getStyleVariant();
        const effect = variant === 'light' ? 'boss-lock-glow' : 'boss-lock-shadow';
        Main.panel.add_style_class_name('boss-lock-panel');
        Main.panel.add_style_class_name(effect);
        const bg = Main.panel.get_theme_node?.()?.get_background_color?.();
        this._record(`lock: style variant ${variant || '(none)'} -> ${effect}; panel bg ${bg?.to_string() ?? '?'}`);
    }

    _clearLockPanelStyle() {
        this._panelBgLogged = null;
        for (const name of ['boss-lock-panel', 'boss-lock-glow', 'boss-lock-shadow']) {
            if (Main.panel.has_style_class_name(name))
                Main.panel.remove_style_class_name(name);
        }
    }

    _target() {
        const monitor = Main.layoutManager.primaryMonitor;
        const height = Main.layoutManager.panelBox.height;
        if (!monitor || height <= 0)
            return null;
        return {x: monitor.x, y: monitor.y + monitor.height - height};
    }

    _atTarget() {
        const target = this._target();
        const box = Main.layoutManager.panelBox;
        return target && Math.abs(box.x - target.x) < 1 && Math.abs(box.y - target.y) < 1;
    }

    _sync(reason) {
        if (!this._enabled || this._syncing)
            return;
        this._syncing = true;
        try {
            const locked = this._locked();
            const jp = Main.extensionManager.lookup(JP_UUID);
            if (!this._requested()) {
                if (this._holding) {
                    this._holding = false;
                    this._restoreStockPanel(locked);
                    this._record('released: bottom panel no longer requested');
                }
                return;
            }

            if (locked && !this._holding) {
                this._holding = true;
                this._record(`lock: taking panel (${reason})`);
            }

            // Do not release merely because the session is unlocked: extension
            // re-enabling is asynchronous. Wait for JP's completed bottom placement.
            if (!locked && this._holding && jp?.state === ExtensionState.ACTIVE && this._atTarget()) {
                this._holding = false;
                // Just Perfection owns the height again; nothing to restore.
                this._panelHeightBeforeLock = null;
                this._clearBannerOffset();
                this._clearLockPanelStyle();
                this._menus.clear();
                this._record('unlock: handed panel back to Just Perfection');
            }

            if (!this._holding)
                return;
            this._applyPanelHeight();
            this._applyBannerOffset();
            this._applyUnlockNotificationOffset();
            this._applyLockPanelStyle();
            const bgNow = Main.panel.get_theme_node?.()?.get_background_color?.()?.to_string();
            if (bgNow && bgNow !== this._panelBgLogged) {
                this._panelBgLogged = bgNow;
                this._record(`lock: panel bg settled ${bgNow}`);
            }
            const target = this._target();
            if (target && !this._atTarget())
                Main.layoutManager.panelBox.set_position(target.x, target.y);
            this._fixMenus();
        } finally {
            this._syncing = false;
        }
    }

    _fixMenus() {
        const visit = actor => {
            const pointer = actor.menu?._boxPointer;
            if (pointer?.updateArrowSide && pointer._userArrowSide !== St.Side.BOTTOM) {
                pointer.updateArrowSide(St.Side.BOTTOM);
                this._menus.add(pointer);
            }
            for (const child of actor.get_children?.() ?? [])
                visit(child);
        };
        visit(Main.panel);
    }

    _restoreStockPanel(moveToTop) {
        for (const pointer of this._menus) {
            // Removed indicators may already have destroyed their actors.
            try {
                pointer.updateArrowSide(St.Side.TOP);
            } catch (_error) {
                // The originating extension owns the menu's lifetime.
            }
        }
        this._menus.clear();
        this._clearBannerOffset();
        this._clearLockPanelStyle();
        if (this._panelHeightBeforeLock !== null) {
            Main.panel.height = this._panelHeightBeforeLock;
            this._panelHeightBeforeLock = null;
        }
        const monitor = Main.layoutManager.primaryMonitor;
        if (moveToTop && monitor)
            Main.layoutManager.panelBox.set_position(monitor.x, monitor.y);
    }

    _checkWorkArea() {
        this._regionChecks++;
        const monitor = Main.layoutManager.primaryMonitor;
        if (!monitor)
            return;
        const area = Main.layoutManager.getWorkAreaForMonitor(monitor.index);
        if (area.y > monitor.y) {
            this._topStrutViolations++;
            if (this._topStrutViolations === 1)
                this._record(`unexpected top reservation: ${area.y - monitor.y}px`);
        }
    }

    _record(message) {
        this._events.push({time: new Date().toISOString(), message});
        if (this._events.length > 24)
            this._events.shift();
        console.log(`[BOSS lock panel] ${message}`);
    }

    _status() {
        const box = Main.layoutManager.panelBox;
        const jp = Main.extensionManager.lookup(JP_UUID);
        return {
            enabled: this._enabled,
            holding: this._holding,
            locked: this._locked(),
            session: Main.sessionMode.currentMode,
            styleVariant: Main.getStyleVariant(),
            panelBg: Main.panel.get_theme_node?.()?.get_background_color?.()?.to_string() ?? null,
            justPerfectionState: jp?.state ?? null,
            bottomRequested: this._requested(),
            panel: {x: box.x, y: box.y, width: box.width, height: box.height},
            banner: (() => {
                const bin = Main.messageTray?._bannerBin;
                return bin ? {yAlign: bin.get_y_align(), y: bin.y, height: bin.height,
                    translationY: bin.translation_y, visible: bin.visible} : null;
            })(),
            unlockNotifications: (() => {
                const found = this._findUnlockNotifications();
                return found ? {y: found.y, height: found.height,
                    translationY: found.translation_y, visible: found.visible} : null;
            })(),
            workAreas: Main.layoutManager.monitors.map(monitor => {
                const area = Main.layoutManager.getWorkAreaForMonitor(monitor.index);
                return {monitor: monitor.index, x: area.x, y: area.y,
                    width: area.width, height: area.height};
            }),
            guardedRegionUpdates: this._regionChecks,
            topReservationViolations: this._topStrutViolations,
            events: this._events,
        };
    }

    disable() {
        // unlock-dialog support is essential to retain the panel's bottom strut.
        // Still clean up fully on every disable(), including Shell's temporary
        // extension rebasing. enable() can immediately resume in the locked mode.
        this._enabled = false;
        this._injections?.clear();
        this._injections = null;
        for (const [object, id] of this._connections ?? [])
            object.disconnect(id);
        this._connections = [];
        this._dbus?.unexport();
        this._dbus = null;
        if (this._holding)
            this._restoreStockPanel(this._locked());
        this._clearBannerOffset();
        this._clearLockPanelStyle();
        this._holding = false;
        this._jpSettings = null;
    }
}
