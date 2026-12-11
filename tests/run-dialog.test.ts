import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { at } from '../scripts/common.ts';

const helper = at('overlay', 'usr/libexec/boss-run-dialog');

function selfTest(input: string, pathPrefix?: string): Record<string, string> {
  const env = pathPrefix
    ? { ...process.env, PATH: `${pathPrefix}:${process.env.PATH ?? ''}` }
    : process.env;
  const out = execFileSync('python3', [helper, '--self-test', input], { encoding: 'utf8', env });
  return JSON.parse(out) as Record<string, string>;
}

test('run dialog resolution: bash fallback preserves the typed command', () => {
  for (const input of ['pwsh', 'dir', 'definitely-not-a-command-xyz', 'echo "a b" | tr a-z A-Z']) {
    const plan = selfTest(input);
    assert.equal(plan.kind, 'terminal', input);
    assert.equal(plan.inner, `${input}; exec "$SHELL"`);
  }
});

test('run dialog resolution: console aliases go to bash unchanged', () => {
  for (const input of ['cmd', 'cmd.exe /c dir', 'ipconfig', 'tracert example.com', 'ping 127.0.0.1']) {
    const plan = selfTest(input);
    assert.equal(plan.kind, 'terminal', input);
    assert.ok(plan.inner?.startsWith(`${input}; exec`), input);
  }
});

test('run dialog resolution: gui alias marker launches without a terminal', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'boss-run-'));
  try {
    const gui = path.join(dir, 'bosgui');
    writeFileSync(gui, '#!/bin/sh\n# boss-gui-alias\nexec true\n');
    chmodSync(gui, 0o755);
    assert.deepEqual(selfTest('bosgui', dir), { kind: 'commandline', commandline: 'bosgui' });

    const cli = path.join(dir, 'boscli');
    writeFileSync(cli, '#!/bin/sh\nexec true\n');
    chmodSync(cli, 0o755);
    const plan = selfTest('boscli', dir);
    assert.equal(plan.kind, 'terminal');
    assert.equal(plan.inner, 'boscli; exec "$SHELL"');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('run dialog resolution: existing path opens by path', () => {
  assert.deepEqual(selfTest('/tmp'), { kind: 'path', path: '/tmp' });
});
