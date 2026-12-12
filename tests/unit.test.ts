import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { at, config, parseArgs, parseKeyValues, pngDims, releaseVersion } from '../scripts/common.ts';
import { keyFor } from '../scripts/qmp.ts';
import { profileDirectory, qemuArguments, sameImage } from '../scripts/vm.ts';

test('releaseVersion matches package.json', () => {
  const pkg = JSON.parse(readFileSync(at('package.json'), 'utf8')) as { version: string };
  assert.equal(releaseVersion, pkg.version);
});

test('parseArgs: boolean flags and valued options', () => {
  assert.deepEqual(parseArgs(['--fresh', '--headless']), { _: [], fresh: true, headless: true });
  assert.equal(parseArgs(['--profile', 'manual']).profile, 'manual');
  assert.equal(parseArgs(['--root', '/path/to/root']).root, '/path/to/root');
});

test('parseArgs: positionals and missing values', () => {
  assert.deepEqual(parseArgs(['vm:installer'])._, ['vm:installer']);
  assert.throws(() => parseArgs(['--root']), /Missing value/);
  assert.throws(() => parseArgs(['--profile', '--fresh']), /Missing value/);
});

test('keyFor maps printable characters to QEMU key names', () => {
  assert.equal(keyFor('a'), 'a');
  assert.equal(keyFor('A'), 'shift-a');
  assert.equal(keyFor('_'), 'shift-minus');
  assert.equal(keyFor('/'), 'slash');
  assert.equal(keyFor('\n'), 'ret');
  assert.throws(() => keyFor('€'), /Unsupported/);
});

test('profileDirectory accepts known profiles and rejects others', () => {
  assert.ok(profileDirectory('manual').endsWith('vm/manual'));
  assert.ok(profileDirectory('tests/smoke-1').endsWith('vm/tests/smoke-1'));
  assert.throws(() => profileDirectory('bogus'));
  assert.throws(() => profileDirectory('../outside'));
});

test('sameImage matches ISO sha and machine config', () => {
  const state = { isoSha256: 'abc', machine: config.vm };
  assert.equal(sameImage(state, { sha256: 'abc' }), true);
  assert.equal(sameImage(state, { sha256: 'xyz' }), false);
});

test('qemuArguments includes install CD and boot order only with ISO', () => {
  const fw = { code: '/fw/CODE.fd', vars: '/fw/VARS.fd' };
  const withIso = qemuArguments('/tmp/vmtest', fw, true, '/tmp/test.iso').join(' ');
  assert.ok(withIso.includes('ide-cd,drive=install-cd'));
  assert.ok(withIso.includes('order=c,once=d'));
  const noIso = qemuArguments('/tmp/vmtest', fw, false).join(' ');
  assert.ok(!noIso.includes('install-cd'));
  assert.ok(noIso.includes('order=c'));
});

test('pngDims parses IHDR dimensions', () => {
  const buf = Buffer.alloc(24);
  buf.set([137, 80, 78, 71, 13, 10, 26, 10], 0);
  buf.writeUInt32BE(187, 16);
  buf.writeUInt32BE(72, 20);
  assert.deepEqual(pngDims(buf), [187, 72]);
  assert.equal(pngDims(Buffer.alloc(4)), null);
});

test('parseKeyValues parses os-release style lines', () => {
  assert.deepEqual(parseKeyValues('NAME="Bogdanov OS"\nVERSION_CODENAME=resolute\nnot a kv line\n'), {
    NAME: 'Bogdanov OS',
    VERSION_CODENAME: 'resolute',
  });
});

test('install.sh --live refuses an unprivileged run', { skip: process.getuid?.() === 0 }, () => {
  const result = spawnSync('bash', [at('install.sh'), '--root', '/', '--live'], { encoding: 'utf8' });
  assert.equal(result.status, 2);
  assert.match(result.stderr, /without root/);
});

test('install.sh online bootstrap refuses an unprivileged standalone run', { skip: process.getuid?.() === 0 }, () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'bogdanov-install-'));
  try {
    cpSync(at('install.sh'), path.join(dir, 'install.sh'));
    const result = spawnSync('bash', [path.join(dir, 'install.sh')], { encoding: 'utf8' });
    assert.equal(result.status, 2);
    assert.match(result.stderr, /sudo/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('shell scripts pass bash -n', () => {
  for (const file of ['install.sh', 'scripts/components.sh', 'scripts/rootfs.sh', 'scripts/ui.sh', 'scripts/package-source.sh']) {
    execFileSync('bash', ['-n', at(file)]);
  }
});
