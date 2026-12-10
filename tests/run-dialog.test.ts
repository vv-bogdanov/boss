import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { at } from '../scripts/common.ts';

const helper = at('overlay', 'usr/libexec/bos-run-dialog');

function selfTest(input: string): Record<string, string> {
  const out = execFileSync('python3', [helper, '--self-test', input], { encoding: 'utf8' });
  return JSON.parse(out) as Record<string, string>;
}

test('run dialog resolution: terminal commands', () => {
  const ping = selfTest('ping 127.0.0.1');
  assert.equal(ping.kind, 'terminal');
  assert.ok(ping.inner?.startsWith('ping 127.0.0.1'));
  const ipconfig = selfTest('ipconfig');
  assert.equal(ipconfig.kind, 'terminal');
  assert.ok(ipconfig.inner?.startsWith('ip address'));
});

test('run dialog resolution: taskmgr and unknown command', () => {
  assert.deepEqual(selfTest('taskmgr'), { kind: 'app_id', id: 'net.nokyan.Resources.desktop' });
  assert.equal(selfTest('definitely-not-a-command-xyz').kind, 'error');
});
