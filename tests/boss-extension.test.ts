import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, cpSync, existsSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { at } from '../scripts/common.ts';

// Compile-time validation only: GJS runtime APIs (signals, St/Clutter
// methods) are exercised solely inside a live shell (host journal or VM).
const bossDir = at('extensions', 'boss@bogdanov-os');

test('BOSS extension.js parses as an ES module', () => {
  const tmp = mkdtempSync(path.join(tmpdir(), 'boss-check-'));
  try {
    const copy = path.join(tmp, 'extension.mjs');
    cpSync(path.join(bossDir, 'extension.js'), copy);
    execFileSync('node', ['--check', copy]);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test('BOSS schemas compile', () => {
  execFileSync('glib-compile-schemas', ['--dry-run', path.join(bossDir, 'schemas')]);
});

const hasGnomeExtensions = spawnSync('gnome-extensions', ['--version'], { encoding: 'utf8' }).status === 0;

test('BOSS extension packs with gnome-extensions', { skip: !hasGnomeExtensions }, () => {
  const tmp = mkdtempSync(path.join(tmpdir(), 'boss-pack-'));
  try {
    execFileSync('gnome-extensions', ['pack', `--out-dir=${tmp}`, bossDir], { stdio: 'pipe' });
    const zips = readdirSync(tmp).filter(name => name.endsWith('.shell-extension.zip'));
    assert.equal(zips.length, 1);
    assert.ok(existsSync(path.join(tmp, zips[0] as string)));
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});
