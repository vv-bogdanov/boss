import test from 'node:test';
import assert from 'node:assert/strict';
import { chmod, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';

const desktop = await readFile(new URL('../overlay/usr/share/applications/bogdanov-wine.desktop', import.meta.url), 'utf8');
const execMatch = desktop.match(/^Exec=(.+)$/m);
if (!execMatch?.[1]) throw new Error('bogdanov-wine.desktop has no Exec line');
const command = execMatch[1].split(/\s+/);

for (const extension of ['exe', 'msi']) {
  test(`${extension.toUpperCase()} is forwarded to Wine (probe)`, async t => {
    const directory = await mkdtemp(path.join(os.tmpdir(), 'bogdanov-wine-'));
    t.after(() => rm(directory, { recursive: true, force: true }));
    const file = path.join(directory, `Программа с пробелом.${extension}`);
    const log = path.join(directory, 'invocation.json');
    const probe = path.join(directory, 'wine');
    await writeFile(file, extension === 'exe' ? Buffer.from('MZ') : Buffer.from('d0cf11e0a1b11ae1', 'hex'));
    await writeFile(probe, `#!${process.execPath}\nrequire('node:fs').writeFileSync(process.env.WINE_SMOKE_LOG, JSON.stringify(process.argv.slice(2)));\n`);
    await chmod(probe, 0o755);
    assert.equal(command[0], 'wine');
    assert.match(desktop, extension === 'msi' ? /application\/x-msi;/ : /application\/x-ms-dos-executable;/);
    const result = spawnSync(command[0], command.slice(1).map(arg => arg === '%f' ? file : arg), {
      env: { ...process.env, PATH: directory + path.delimiter + process.env.PATH, WINE_SMOKE_LOG: log }, encoding: 'utf8', timeout: 5000,
    });
    assert.equal(result.status, 0, result.stderr || result.error?.message);
    assert.deepEqual(JSON.parse(await readFile(log, 'utf8')), ['start', '/unix', file]);
  });
}
