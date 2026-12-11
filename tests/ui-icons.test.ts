import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { at } from '../scripts/common.ts';

test('custom shortcut emblem is installed into both Win11 icon themes', async () => {
  const svg = await readFile(at('assets/icons/emblem-symbolic-link.svg'), 'utf8');
  const ui = await readFile(at('scripts/ui.sh'), 'utf8');

  assert.match(svg, /M4 12l7\.5-7\.5M6\.75 4\.5h4\.75v4\.75/);
  assert.match(svg, /stroke="#0875c1"/);
  assert.ok(ui.includes('cp -- "$repo_dir/assets/icons/emblem-symbolic-link.svg" "$theme_dir/emblems/16/emblem-symbolic-link.svg"'));
  assert.match(ui, /apply_icon_fixups Win11\s+apply_icon_fixups Win11-dark/);
});
