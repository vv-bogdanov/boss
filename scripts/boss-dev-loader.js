import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import St from 'gi://St';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

// Installed as extension.js only by boss:watch. The release uses the ordinary entry point.
export default class BosDevelopmentLoader extends Extension {
    async enable() {
        const directory = this.dir.get_child('boss-revisions');
        const state = {
            directory,
            monitor: directory.monitor_directory(Gio.FileMonitorFlags.WATCH_MOVES, null),
            running: null,
        };
        this._state = state;
        state.monitor.connect('changed', (_monitor, file, destination) => {
            if (file.get_basename() === 'current' || destination?.get_basename() === 'current')
                this._schedule(state);
        });
        St.Settings.get().connectObject(
            'notify::color-scheme', () => this._updateStyle(state),
            'notify::shell-color-scheme', () => this._updateStyle(state), this);
        Main.sessionMode.connectObject('updated', () => {
            this._updateStyle(state);
            this._schedule(state);
        }, this);

        await this._schedule(state);
    }

    disable() {
        const state = this._state;
        this._state = null;
        if (!state)
            return;
        state.monitor.cancel();
        St.Settings.get().disconnectObject(this);
        Main.sessionMode.disconnectObject(this);
        this._stop(state);
    }

    _schedule(state) {
        if (this._state !== state)
            return;
        state.pending = true;
        state.task ??= this._drain(state).finally(() => {
            state.task = null;
            if (state.pending)
                this._schedule(state);
        });
        return state.task;
    }

    async _drain(state) {
        while (this._state === state && state.pending) {
            state.pending = false;
            try {
                await this._refresh(state);
            } catch (error) {
                console.error('BOSS dev: reload failed', error);
            }
        }
    }

    _readPointer(directory, name) {
        const path = directory.get_child(name).get_path();
        if (!GLib.file_test(path, GLib.FileTest.EXISTS))
            return null;
        const [, bytes] = GLib.file_get_contents(path);
        const revision = new TextDecoder().decode(bytes).trim();
        if (!/^[a-f0-9-]{36}$/.test(revision))
            throw new Error(`Invalid BOSS revision in ${name}`);
        return revision;
    }

    async _prepare(state, revision) {
        const dir = state.directory.get_child(revision);
        const {default: Implementation} = await import(dir.get_child('extension.js').get_uri());
        const instance = new Implementation({...this.metadata, dir, path: dir.get_path()});
        return {revision, dir, instance};
    }

    async _refresh(state) {
        // A replacement must not briefly change panel placement during lock.
        if (state.running && Main.sessionMode.isLocked)
            return;
        const good = this._readPointer(state.directory, 'good');
        const revision = Main.sessionMode.isLocked && good
            ? good
            : this._readPointer(state.directory, 'current');
        if (!revision || revision === state.running?.revision || revision === state.failed)
            return;

        const previous = state.running;
        try {
            const next = await this._prepare(state, revision);
            if (this._state !== state || (previous && Main.sessionMode.isLocked))
                return;
            this._stop(state);
            await this._start(state, next);
        } catch (error) {
            if (this._state !== state)
                return;
            state.failed = revision;
            if (state.running !== previous) {
                this._stop(state);
                if (previous)
                    await this._start(state, previous);
            }
            if (!state.running && good && good !== revision) {
                const fallback = await this._prepare(state, good);
                if (this._state === state)
                    await this._start(state, fallback);
            }
            console.error(`BOSS dev: rejected ${revision.slice(0, 8)}; active revision: ${state.running?.revision.slice(0, 8) ?? 'none'}`, error);
            return;
        }

        if (this._state === state) {
            state.failed = null;
            GLib.file_set_contents(state.directory.get_child('good').get_path(), `${revision}\n`);
            console.log(`BOSS dev: active revision ${revision.slice(0, 8)}`);
        }
    }

    async _start(state, prepared) {
        state.running = prepared;
        this._applyStyle(state);
        await prepared.instance.enable({strictDock: true});
    }

    _stop(state) {
        const running = state.running;
        state.running = null;
        try {
            running?.instance.disable();
        } catch (error) {
            console.error('BOSS dev: could not fully stop revision', error);
        } finally {
            this._applyStyle(state);
        }
    }

    _updateStyle(state) {
        try {
            this._applyStyle(state);
        } catch (error) {
            console.error('BOSS dev: stylesheet update failed', error);
        }
    }

    _applyStyle(state) {
        const variant = Main.getStyleVariant();
        const names = [
            `${global.sessionMode}-${variant}.css`,
            `stylesheet-${variant}.css`,
            `${global.sessionMode}.css`,
            'stylesheet.css',
        ];
        const file = names.map(name => state.running?.dir.get_child(name))
            .find(candidate => candidate?.query_exists(null));
        if (file && state.stylesheet?.equal(file))
            return;

        const theme = St.ThemeContext.get_for_stage(global.stage).get_theme();
        if (file)
            theme.load_stylesheet(file);
        if (state.stylesheet)
            theme.unload_stylesheet(state.stylesheet);
        state.stylesheet = file;
    }
}
