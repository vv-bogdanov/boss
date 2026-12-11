import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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

test('alias notice: wrappers print once per session and still run', () => {
  const fake = mkdtempSync(path.join(tmpdir(), 'boss-fakebin-'));
  const state = mkdtempSync(path.join(tmpdir(), 'boss-alias-state-'));
  try {
    for (const [name, body] of [
      ['wine', '#!/bin/sh\nprintf "FAKEWINE:%s\\n" "$*"\n'],
      ['tracepath', '#!/bin/sh\nprintf "FAKETRACEPATH:%s\\n" "$*"\n'],
      ['ip', '#!/bin/sh\nprintf "FAKEIP:%s\\n" "$*"\n'],
    ] as const) {
      const file = path.join(fake, name);
      writeFileSync(file, body);
      chmodSync(file, 0o755);
    }
    const env = {
      ...process.env,
      PATH: `${fake}:${at('overlay', 'usr', 'local', 'bin')}:${process.env.PATH ?? ''}`,
      XDG_RUNTIME_DIR: state,
    };
    const out = execFileSync('script', ['-qec', 'cmd /c dir; cmd /c dir; cmd.exe /c dir; tracert example.com; tracert example.com; ipconfig; ipconfig', '/dev/null'], { encoding: 'utf8', env });
    assert.equal(out.match(/is an alias for/g)?.length, 3, out);
    assert.match(out, /'cmd' is an alias for 'wine cmd'/);
    assert.match(out, /'tracert' is an alias for 'tracepath'/);
    assert.match(out, /'ipconfig' is an alias for 'ip address and ip route'/);
    assert.equal(out.match(/FAKEWINE:cmd \/c dir/g)?.length, 3, out);
    assert.equal(out.match(/FAKETRACEPATH:example\.com/g)?.length, 2, out);
    assert.equal(out.match(/FAKEIP:address/g)?.length, 2, out);
    assert.equal(out.match(/FAKEIP:route/g)?.length, 2, out);
  } finally {
    rmSync(fake, { recursive: true, force: true });
    rmSync(state, { recursive: true, force: true });
  }
});

test('windows aliases: notice once per session and native runs', () => {
  const fake = mkdtempSync(path.join(tmpdir(), 'boss-win-fake-'));
  const state = mkdtempSync(path.join(tmpdir(), 'boss-alias-state2-'));
  try {
    for (const [name, marker] of [
      ['ls', 'FAKELS'], ['clear', 'FAKECLEAR'], ['cp', 'FAKECP'], ['mv', 'FAKEMV'],
      ['mkdir', 'FAKEMKDIR'], ['rmdir', 'FAKERMDIR'], ['grep', 'FAKEGREP'],
      ['which', 'FAKEWHICH'], ['uname', 'FAKEUNAME'], ['ps', 'FAKEPS'], ['ss', 'FAKESS'], ['ip', 'FAKEIP'], ['rm', 'FAKERM'],
    ] as const) {
      const file = path.join(fake, name);
      writeFileSync(file, `#!/bin/sh\nprintf "${marker}:%s\\n" "$*"\n`);
      chmodSync(file, 0o755);
    }
    const env = {
      ...process.env,
      PATH: `${fake}:${at('overlay', 'usr', 'local', 'bin')}:${process.env.PATH ?? ''}`,
      XDG_RUNTIME_DIR: state,
    };
    const out = execFileSync('script', ['-qec', 'dir; dir; cls; copy a b; move a b; ren a b; md d; rd d; findstr pat f; where ls; ver; path; tasklist; tasklist; del a.txt; del a.txt; erase a.txt; netstat; netstat; route; arp', '/dev/null'], { encoding: 'utf8', env });
    assert.equal(out.match(/is an alias for/g)?.length, 17, out);
    assert.match(out, /'dir' is an alias for 'ls'/);
    assert.match(out, /'ver' is an alias for 'uname -a'/);
    assert.match(out, /'path' is an alias for 'echo \$PATH'/);
    assert.ok(out.includes('boss-win-fake-'), out);
    assert.equal(out.match(/FAKELS:/g)?.length, 2, out);
    assert.equal(out.match(/FAKECP:a b/g)?.length, 1, out);
    assert.equal(out.match(/FAKEMV:a b/g)?.length, 2, out);
    assert.equal(out.match(/FAKEUNAME:-a/g)?.length, 1, out);
    assert.equal(out.match(/FAKEPS:aux/g)?.length, 2, out);
    assert.equal(out.match(/FAKESS:-tun/g)?.length, 2, out);
    assert.equal(out.match(/FAKEIP:route/g)?.length, 1, out);
    assert.equal(out.match(/FAKEIP:neigh/g)?.length, 1, out);
    assert.equal(out.match(/FAKERM:a\.txt/g)?.length, 3, out);
    for (const name of ['calc', 'edit']) {
      const body = readFileSync(at('overlay', 'usr', 'local', 'bin', name), 'utf8');
      assert.match(body, /# boss-gui-alias/, name);
    }
  } finally {
    rmSync(fake, { recursive: true, force: true });
    rmSync(state, { recursive: true, force: true });
  }
});
