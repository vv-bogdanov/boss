import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { linkSync, lstatSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { at } from '../scripts/common.ts';

test('delta.py builds an overlay delta reproducing the child tree', () => {
  const base = mkdtempSync(path.join(tmpdir(), 'bogdanov-delta-'));
  const parent = path.join(base, 'parent');
  const child = path.join(base, 'child');
  const delta = path.join(base, 'delta');
  for (const root of [parent, child]) mkdirSync(path.join(root, 'sub'), { recursive: true });
  writeFileSync(path.join(parent, 'same.txt'), 'same\n');
  writeFileSync(path.join(child, 'same.txt'), 'same\n');
  writeFileSync(path.join(parent, 'changed.txt'), 'old\n');
  writeFileSync(path.join(child, 'changed.txt'), 'new\n');
  writeFileSync(path.join(parent, 'deleted.txt'), 'gone\n');
  writeFileSync(path.join(child, 'added.txt'), 'added\n');
  writeFileSync(path.join(parent, 'sub', 'gone.txt'), 'gone\n');
  writeFileSync(path.join(child, 'sub', 'kept.txt'), 'kept\n');
  symlinkSync('same.txt', path.join(parent, 'link'));
  symlinkSync('same.txt', path.join(child, 'link'));
  // New hardlinked pair in child only: exercises the hardlink path
  // in copy_file (second name must link to the first copy).
  writeFileSync(path.join(child, 'hard-a.bin'), 'hardlinked payload\n');
  linkSync(path.join(child, 'hard-a.bin'), path.join(child, 'hard-b.bin'));

  execFileSync('python3', [at('scripts/delta.py'), parent, child, delta]);

  // Unchanged files and links stay out of the delta.
  assert.equal(lstatSync(path.join(delta, 'same.txt'), { throwIfNoEntry: false }), undefined);
  assert.equal(lstatSync(path.join(delta, 'link'), { throwIfNoEntry: false }), undefined);
  // Changed and added files are copied from the child.
  assert.equal(readFileSync(path.join(delta, 'changed.txt'), 'utf8'), 'new\n');
  assert.equal(readFileSync(path.join(delta, 'added.txt'), 'utf8'), 'added\n');
  assert.equal(readFileSync(path.join(delta, 'sub', 'kept.txt'), 'utf8'), 'kept\n');
  assert.equal(readFileSync(path.join(delta, 'hard-a.bin'), 'utf8'), 'hardlinked payload\n');
  assert.equal(readFileSync(path.join(delta, 'hard-b.bin'), 'utf8'), 'hardlinked payload\n');
  assert.equal(lstatSync(path.join(delta, 'hard-a.bin')).ino, lstatSync(path.join(delta, 'hard-b.bin')).ino);
  // Deletions become whiteouts: char device 0,0 as root, or the loud
  // fallback marker file when run unprivileged.
  for (const rel of ['deleted.txt', path.join('sub', 'gone.txt')]) {
    const whiteout = path.join(delta, rel);
    const marker = `${whiteout}.whiteout`;
    const st = lstatSync(whiteout, { throwIfNoEntry: false });
    const isDevice = st !== undefined && (st.mode & 0o170000) === 0o020000 && st.rdev === 0;
    assert.ok(isDevice || lstatSync(marker, { throwIfNoEntry: false }) !== undefined, `${rel} whiteout missing`);
  }
});
