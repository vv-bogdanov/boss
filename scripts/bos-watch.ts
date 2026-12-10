import {execFileSync} from 'node:child_process';
import {createHash, randomUUID} from 'node:crypto';
import {cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync} from 'node:fs';
import {homedir, tmpdir} from 'node:os';
import {dirname, join, relative} from 'node:path';
import {setTimeout} from 'node:timers/promises';
import {fileURLToPath} from 'node:url';

const uuid = 'bos@bogdanov-os';
const source = fileURLToPath(new URL(`../extensions/${uuid}/`, import.meta.url));
const loader = fileURLToPath(new URL('./bos-dev-loader.js', import.meta.url));
const installed = join(process.env.XDG_DATA_HOME || join(homedir(), '.local/share'), 'gnome-shell/extensions', uuid);
const revisions = join(installed, 'bos-revisions');
const once = process.argv.includes('--once');

function collectFiles(): Map<string, Buffer> {
    const files = readdirSync(source, {recursive: true, withFileTypes: true})
        .filter(entry => entry.isFile())
        .map(entry => relative(source, join(entry.parentPath, entry.name)))
        .filter(name => !name.split('/').some(part => part.startsWith('.') || part.endsWith('~')))
        .filter(name => name !== 'schemas/gschemas.compiled')
        .sort();
    return new Map(files.map(name => [name, readFileSync(join(source, name))]));
}

function startupFiles(files: Map<string, Buffer>): Map<string, Buffer> {
    return new Map([
        ['extension.js', readFileSync(loader)],
        ...[...files].filter(([name]) => name === 'metadata.json' || name.startsWith('schemas/')),
    ]);
}

function fingerprint(files: Map<string, Buffer>): string {
    const hash = createHash('sha256');
    for (const [name, bytes] of files)
        hash.update(JSON.stringify([name, bytes.length])).update(bytes);
    return hash.digest('hex');
}

function writeFiles(directory: string, files: Map<string, Buffer>): void {
    for (const [name, bytes] of files) {
        const target = join(directory, name);
        mkdirSync(dirname(target), {recursive: true});
        writeFileSync(target, bytes);
    }
}

function installLoader(files: Map<string, Buffer>): void {
    const matches = [...files].every(([name, bytes]) => {
        const path = join(installed, name);
        return existsSync(path) && bytes.equals(readFileSync(path));
    });
    const schemaDir = join(installed, 'schemas');
    const installedSchemas = existsSync(schemaDir) ? readdirSync(schemaDir).sort() : [];
    const expectedSchemas = ['gschemas.compiled', ...[...files.keys()]
        .filter(name => name.startsWith('schemas/'))
        .map(name => relative('schemas', name))].sort();
    if (matches && JSON.stringify(installedSchemas) === JSON.stringify(expectedSchemas))
        return;

    const staging = mkdtempSync(join(tmpdir(), 'bos-dev-'));
    try {
        writeFiles(staging, files);
        execFileSync('gnome-extensions', ['pack', '--out-dir', staging, staging], {stdio: 'inherit'});
        if (existsSync(installed)) {
            const backups = join(process.env.XDG_STATE_HOME || join(homedir(), '.local/state'), 'bogdanov-gnome');
            mkdirSync(backups, {recursive: true});
            const backup = mkdtempSync(join(backups, 'bos-dev-backup.'));
            cpSync(installed, join(backup, uuid), {recursive: true});
            console.log(`Previous installation backed up in ${backup}`);
        }
        execFileSync('gnome-extensions', ['install', '--force', join(staging, `${uuid}.shell-extension.zip`)], {stdio: 'inherit'});
    } finally {
        rmSync(staging, {recursive: true, force: true});
    }
    console.log('Development loader installed. Sign out and back in to load the new entry point.');
}

function publish(files: Map<string, Buffer>): void {
    const revision = randomUUID();
    const directory = join(revisions, revision);
    writeFiles(directory, files);
    cpSync(join(installed, 'schemas/gschemas.compiled'), join(directory, 'schemas/gschemas.compiled'));
    const temporaryPointer = join(revisions, `current-${revision}`);
    writeFileSync(temporaryPointer, `${revision}\n`);
    renameSync(temporaryPointer, join(revisions, 'current'));
    console.log(`Published BOS revision ${revision.slice(0, 8)}`);
}

const initialFiles = collectFiles();
const initialStartup = startupFiles(initialFiles);
const startupHash = fingerprint(initialStartup);
installLoader(initialStartup);
publish(initialFiles);

let published = fingerprint(initialFiles);
let observed = published;
let warned = false;
if (!once)
    console.log('Watching BOS files. Press Ctrl+C to stop.');

while (!once) {
    await setTimeout(350);
    try {
        const files = collectFiles();
        if (fingerprint(startupFiles(files)) !== startupHash) {
            if (!warned)
                console.log('Startup files changed. Restart bos:watch and sign in again to use them.');
            warned = true;
            continue;
        }
        warned = false;
        const next = fingerprint(files);
        if (next === observed && next !== published) {
            publish(files);
            published = next;
        }
        observed = next;
    } catch (error) {
        console.error(`BOS update deferred: ${(error as Error).message}`);
    }
}
