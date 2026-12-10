import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, cpSync, existsSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { at } from '../scripts/common.ts';

// Compile-time validation only: GJS runtime APIs (signals, St/Clutter
// methods) are exercised solely inside a live shell (host journal or VM).
const bosDir = at('extensions', 'bos@bogdanov-os');

test('BOS extension.js parses as an ES module', () => {
  const tmp = mkdtempSync(path.join(tmpdir(), 'bos-check-'));
  try {
    const copy = path.join(tmp, 'extension.mjs');
    cpSync(path.join(bosDir, 'extension.js'), copy);
    execFileSync('node', ['--check', copy]);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test('BOS schemas compile', () => {
  execFileSync('glib-compile-schemas', ['--dry-run', path.join(bosDir, 'schemas')]);
});

const hasGnomeExtensions = spawnSync('gnome-extensions', ['--version'], { encoding: 'utf8' }).status === 0;

test('BOS extension packs with gnome-extensions', { skip: !hasGnomeExtensions }, () => {
  const tmp = mkdtempSync(path.join(tmpdir(), 'bos-pack-'));
  try {
    execFileSync('gnome-extensions', ['pack', `--out-dir=${tmp}`, bosDir], { stdio: 'pipe' });
    const zips = readdirSync(tmp).filter(name => name.endsWith('.shell-extension.zip'));
    assert.equal(zips.length, 1);
    assert.ok(existsSync(path.join(tmp, zips[0] as string)));
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});
