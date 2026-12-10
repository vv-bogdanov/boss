import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { at, parseArgs } from '../scripts/common.ts';
import { keyFor } from '../scripts/qmp.ts';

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

test('shell scripts pass bash -n', () => {
  for (const file of ['install.sh', 'build-iso.sh', 'scripts/components.sh', 'scripts/rootfs.sh', 'scripts/ui.sh']) {
    execFileSync('bash', ['-n', at(file)]);
  }
});
