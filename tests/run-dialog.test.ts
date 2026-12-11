import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { at } from '../scripts/common.ts';

const helper = at('overlay', 'usr/libexec/bos-run-dialog');

function selfTest(input: string): Record<string, string> {
  const out = execFileSync('python3', [helper, '--self-test', input], { encoding: 'utf8' });
  return JSON.parse(out) as Record<string, string>;
}

test('run dialog resolution: bash fallback preserves the typed command', () => {
  for (const input of ['pwsh', 'dir', 'definitely-not-a-command-xyz', 'echo "a b" | tr a-z A-Z']) {
    const plan = selfTest(input);
    assert.equal(plan.kind, 'terminal', input);
    assert.equal(plan.inner, `${input}; exec "$SHELL"`);
  }
});

test('run dialog resolution: system aliases go to bash unchanged', () => {
  for (const input of ['taskmgr', 'cmd', 'cmd.exe /c dir', 'ipconfig', 'tracert example.com', 'ping 127.0.0.1']) {
    const plan = selfTest(input);
    assert.equal(plan.kind, 'terminal', input);
    assert.ok(plan.inner?.startsWith(`${input}; exec`), input);
  }
});

test('run dialog resolution: existing path opens by path', () => {
  assert.deepEqual(selfTest('/tmp'), { kind: 'path', path: '/tmp' });
});
