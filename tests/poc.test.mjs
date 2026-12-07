import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { chmod, mkdtemp, mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { at, config, exists, parseArgs, run } from '../scripts/common.mjs';
import { download } from '../scripts/iso.mjs';
import { Qmp, keyFor } from '../scripts/qmp.mjs';
import { profileDirectory, sameImage, qemuArguments } from '../scripts/vm.mjs';
import { clickWord } from '../scripts/install-ui.mjs';

test('download verifies contents, reuses valid cache, rejects tampering and removes corrupt partial files', async t => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'bogdanov-download-'));
  const data = Buffer.from('small authenticated fixture');
  let requests = 0;
  const server = createServer((request, response) => { requests++; response.end(data); });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); await rm(directory, { recursive: true }); });
  const url = `http://127.0.0.1:${server.address().port}/fixture`;
  const file = path.join(directory, 'fixture');
  const digest = createHash('sha256').update(data).digest('hex');
  await download(url, file, digest);
  assert.deepEqual(await readFile(file), data);
  await download(url, file, digest);
  assert.equal(requests, 1);
  await writeFile(file, 'tampered');
  await assert.rejects(download(url, file, digest), /Cached file checksum mismatch/);
  const bad = path.join(directory, 'bad');
  await assert.rejects(download(url, bad, '0'.repeat(64)), /Downloaded checksum mismatch/);
  assert.equal(await exists(bad), false);
  assert.equal(await exists(`${bad}.part`), false);
  await writeFile(`${bad}.lock`, 'another download');
  await assert.rejects(download(url, bad, digest), /Download is locked/);
});

test('overlay application is repeatable, preserves existing user content and refuses host/escaping targets', async t => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'bogdanov-overlay-'));
  t.after(() => rm(directory, { recursive: true }));
  await mkdir(path.join(directory, 'etc'));
  await writeFile(path.join(directory, 'etc/os-release'), 'ID=ubuntu\n');
  const args = [at('install.sh'), '--root', directory];
  await run('bash', args, { capture: true });
  const marker = path.join(directory, 'usr/share/bogdanov-os/poc.txt');
  assert.match(await readFile(marker, 'utf8'), /Bogdanov OS/);
  await writeFile(marker, 'user customization');
  await run('bash', args, { capture: true });
  assert.equal(await readFile(marker, 'utf8'), 'user customization');
  await assert.rejects(run('bash', [at('install.sh'), '--root', '/'], { capture: true }), /Refusing host root/);
  await rm(path.join(directory, 'usr'), { recursive: true });
  await symlink(os.tmpdir(), path.join(directory, 'usr'));
  await assert.rejects(run('bash', args, { capture: true }), /escapes root/);
});

test('VM names cannot escape project state, image identity includes install settings, and QEMU requires KVM', () => {
  assert.throws(() => profileDirectory('../outside'), /Invalid VM profile/);
  assert.throws(() => profileDirectory('tests/../../outside'), /Invalid VM profile/);
  assert.ok(profileDirectory('manual').endsWith('/vm/manual'));
  const state = { isoSha256: 'a', machine: config.vm };
  assert.ok(sameImage(state, { sha256: 'a' }));
  assert.equal(sameImage(state, { sha256: 'b' }), false);
  assert.equal(sameImage({ ...state, machine: { ...config.vm, user: 'different' } }, { sha256: 'a' }), false);
  const args = qemuArguments('/tmp/test', { code: '/tmp/firmware' }, true);
  assert.ok(args.includes('q35,accel=kvm'));
  assert.equal(args.some(arg => arg.includes('tcg')), false);
  assert.ok(args.some(arg => arg.includes('if=virtio,format=qcow2')));
  assert.ok(args.some(arg => arg.includes('media=cdrom,readonly=on')));
  assert.equal(args.some(arg => arg.includes('/dev/sd')), false);
});

test('QMP handles fragmented greeting, concurrent out-of-order replies, events and protocol errors', async t => {
  const directory = await mkdtemp('/tmp/bogdanov-qmp-');
  const filename = path.join(directory, 'q.sock');
  const replies = [];
  let connection;
  const server = net.createServer(socket => {
    connection = socket;
    socket.write('{"QMP":');
    socket.write('{"version":{}}}\r\n');
    let buffer = '';
    socket.on('data', data => {
      buffer += data;
      while (buffer.includes('\n')) {
        const end = buffer.indexOf('\n');
        const msg = JSON.parse(buffer.slice(0, end)); buffer = buffer.slice(end + 1);
        if (msg.execute === 'qmp_capabilities') socket.write(JSON.stringify({ return: {}, id: msg.id }) + '\n');
        else if (msg.execute === 'error') socket.write(JSON.stringify({ error: { class: 'GenericError', desc: 'fixture failure' }, id: msg.id }) + '\n');
        else {
          replies.push(msg);
          if (replies.length === 2) {
            socket.write('{"event":"RESUME"}\n');
            for (const entry of replies.reverse()) socket.write(JSON.stringify({ return: entry.execute, id: entry.id }) + '\n');
          }
        }
      }
    });
  });
  await new Promise(resolve => server.listen(filename, resolve));
  t.after(async () => { connection?.destroy(); await new Promise(resolve => server.close(resolve)); await rm(directory, { recursive: true }); });
  const qmp = await Qmp.connect(filename);
  assert.deepEqual(await Promise.all([qmp.command('first'), qmp.command('second')]), ['first', 'second']);
  await assert.rejects(qmp.command('error'), /fixture failure/);
  qmp.close();
});

test('npm install cannot invoke OS installation and argument parsing does not accept missing values', async () => {
  const pkg = JSON.parse(await readFile(at('package.json'), 'utf8'));
  assert.equal(pkg.scripts.install, undefined);
  assert.ok(pkg.scripts['components:install']);
  assert.throws(() => parseArgs(['--root']), /Missing value/);
  assert.equal(keyFor('A'), 'shift-a');
  assert.throws(() => keyFor('я'), /Unsupported/);
});

test('installer action clicks the bottom Done button rather than the All done heading', async () => {
  const snapshot = { width: 1280, height: 800, words: [
    { text: 'done.', x: 719, y: 308, width: 73, height: 21 },
    { text: 'Done', x: 1226, y: 773, width: 32, height: 9 },
  ] };
  let clicked;
  await clickWord({ click: async (...args) => { clicked = args; } }, snapshot, 'Done', { bottom: true });
  assert.deepEqual(clicked, [1242, 777.5, 1280, 800]);
});

test('setup installs host dependencies through sudo and stops on apt failures', async t => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'bogdanov-setup-'));
  t.after(() => rm(directory, { recursive: true }));
  const log = path.join(directory, 'calls.jsonl');
  const sudo = path.join(directory, 'sudo');
  await writeFile(sudo, `#!${process.execPath}
import { appendFileSync } from 'node:fs';
appendFileSync(process.env.BOGDANOV_TEST_LOG, JSON.stringify(process.argv.slice(2)) + '\\n');
process.exit(process.argv[3] === process.env.BOGDANOV_TEST_FAIL ? 42 : 0);
`);
  await chmod(sudo, 0o755);
  const env = { ...process.env, PATH: directory + path.delimiter + process.env.PATH, BOGDANOV_TEST_LOG: log, BOGDANOV_TEST_FAIL: 'install' };
  await assert.rejects(run(process.execPath, [at('scripts/cli.mjs'), 'setup'], { capture: true, env }), /sudo failed \(42\)/);
  const calls = (await readFile(log, 'utf8')).trim().split('\n').map(line => JSON.parse(line));
  assert.deepEqual(calls[0], ['apt-get', 'update']);
  assert.deepEqual(calls[1].slice(0, 4), ['apt-get', 'install', '--no-install-recommends', '--yes']);
  for (const dependency of ['qemu-system-modules-spice', 'ovmf', 'virt-viewer', 'ubuntu-keyring', 'python3', 'tesseract-ocr-eng']) assert.ok(calls[1].includes(dependency));
  await writeFile(log, '');
  env.BOGDANOV_TEST_FAIL = 'update';
  await assert.rejects(run(process.execPath, [at('scripts/cli.mjs'), 'setup'], { capture: true, env }), /sudo failed \(42\)/);
  assert.deepEqual(JSON.parse((await readFile(log, 'utf8')).trim()), ['apt-get', 'update']);
});
