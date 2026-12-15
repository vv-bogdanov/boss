import { chmod, copyFile, mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { at, config, exists, json, readJson, releaseVersion, run, sha256, waitFor, type CliOptions } from './common.ts';
import { builtIso, checkedBuild, extract, sourceIso } from './iso.ts';
import { firmware, profileDirectory, qemuArguments, running, stopVm } from './vm.ts';
import { Qmp } from './qmp.ts';
import { devPasswordHash } from './autoinstall.ts';

// Automated acceptance for the online installer (install.sh over a
// stock Ubuntu) on top of the manual ISO flow. A pristine stock
// Ubuntu disk is built once (vm:fixture) and kept read-only; every
// vm:script-test run boots a throwaway qcow2 overlay backed by it,
// applies the installer from a locally built source tarball, reboots
// and runs scripts/guest-checks.sh inside the guest. Development-only:
// the fixture, keys and test disks live under vm/ (gitignored) and
// never enter the product ISO.

export const FIXTURE_PROFILE = 'tests/fixture';
export const RUN_PROFILE = 'tests/script';
export const SSH_PORT = 2223;
const SSH_KEY_DIR = at('vm', 'tests', 'keys');
const SSH_KEY = path.join(SSH_KEY_DIR, 'id_ed25519');
const FIXTURE_MARKER = 'BOGDANOV_FIXTURE_INSTALLED';

export function fixtureDisk(): string {
  return path.join(profileDirectory(FIXTURE_PROFILE), 'disk.qcow2');
}

async function ensureSshKey(): Promise<string> {
  await mkdir(SSH_KEY_DIR, { recursive: true });
  if (!await exists(SSH_KEY)) await run('ssh-keygen', ['-t', 'ed25519', '-N', '', '-f', SSH_KEY, '-q']);
  return (await readFile(`${SSH_KEY}.pub`, 'utf8')).trim();
}

function sshArgs(): string[] {
  return ['-i', SSH_KEY, '-o', 'StrictHostKeyChecking=no', '-o', 'UserKnownHostsFile=/dev/null',
    '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=5', '-p', String(SSH_PORT)];
}

export function sshRun(command: string, capture = false): Promise<string> {
  return run('ssh', [...sshArgs(), 'bogdanov@127.0.0.1', command], { capture });
}

export async function waitSsh(): Promise<void> {
  await waitFor(async () => {
    try {
      await sshRun('true', true);
      return true;
    } catch {
      return false;
    }
  }, { timeout: 10 * 60_000, interval: 5000, label: 'guest SSH (fixture authorized key)' });
}

// Wait for an autoinstall to finish: its completion marker on the
// serial log is the success signal. Guest poweroff after install can
// hang for many minutes under QEMU (snap unmounts, rcu stalls), so
// after the marker allow a grace period and then quit via QMP — the
// install itself is already complete and synced by then.
async function waitInstallDone(directory: string, marker: string): Promise<void> {
  const serialFile = path.join(directory, 'serial.log');
  const markerSeen = async (): Promise<boolean> =>
    await exists(serialFile) && (await readFile(serialFile, 'utf8')).includes(marker);
  await waitFor(async () => !await running(directory) || await markerSeen(), {
    timeout: 45 * 60_000, interval: 5000, label: `autoinstall completion marker; inspect ${serialFile}`,
  });
  if (!await markerSeen()) throw new Error(`Installer exited without its completion marker. See ${serialFile}.`);
  if (await running(directory)) {
    try {
      await waitFor(async () => !await running(directory), { timeout: 10 * 60_000, interval: 5000, label: 'guest poweroff after install' });
    } catch {
      const qmp = await Qmp.connect(path.join(directory, 'qmp.sock'));
      try { await qmp.command('quit'); } finally { qmp.close(); }
      await waitFor(async () => !await running(directory), { timeout: 60_000, interval: 2000, label: 'QEMU quit' });
    }
  }
}

async function boot(directory: string, args: string[]): Promise<void> {
  for (const name of ['qmp.sock', 'spice.sock', 'qemu.pid']) await rm(path.join(directory, name), { force: true });
  await json(path.join(directory, 'launch.json'), { command: 'qemu-system-x86_64', args });
  await run('qemu-system-x86_64', args);
  await waitFor(() => running(directory), { timeout: 15_000, label: 'QEMU/KVM startup' });
}

// One-time pristine stock Ubuntu: autoinstall from the stock ISO
// (ubuntu-desktop-minimal, autologin, openssh with the test key),
// no BOSS customization. The resulting disk becomes the read-only
// backing image for script-test overlays.
export async function fixtureVm(options: Partial<CliOptions> = {}): Promise<void> {
  const directory = profileDirectory(FIXTURE_PROFILE);
  const disk = fixtureDisk();
  const stateFile = path.join(directory, 'state.json');
  await mkdir(directory, { recursive: true });
  if (await running(directory)) throw new Error('Fixture VM is running. Stop it before rebuilding the fixture.');
  if (!options.fresh && await exists(disk) && await exists(stateFile)) {
    console.log(`Stock fixture already exists: ${disk} (use --fresh to rebuild).`);
    return;
  }
  if (options.fresh) {
    await rm(disk, { force: true });
    await rm(stateFile, { force: true });
  }
  const tree = await extract();
  const kernel = path.join(tree, 'casper', 'vmlinuz');
  const initrd = path.join(tree, 'casper', 'initrd');
  if (!await exists(kernel) || !await exists(initrd)) throw new Error(`Stock kernel/initrd missing under ${tree}/casper.`);
  const pubkey = await ensureSshKey();
  const seedDir = at('vm', 'tests', 'fixture-seed');
  await mkdir(seedDir, { recursive: true });
  const cloud = { autoinstall: {
    version: 1, locale: 'en_US.UTF-8', keyboard: { layout: 'us' }, timezone: 'Asia/Tashkent',
    source: { id: 'ubuntu-desktop-minimal', search_drivers: false },
    identity: { hostname: 'bogdanov-stock', username: 'bogdanov', realname: 'Bogdanov', password: devPasswordHash },
    ssh: { 'install-server': true, 'authorized-keys': [pubkey] },
    storage: { layout: { name: 'direct', match: { path: '/dev/vda' } } },
    'refresh-installer': { update: false }, shutdown: 'poweroff',
    'late-commands': [
      ['sh', '-c', "printf '[daemon]\\nAutomaticLoginEnable=true\\nAutomaticLogin=bogdanov\\n' > /target/etc/gdm3/custom.conf"],
      ['sh', '-c', `printf '\\n${FIXTURE_MARKER}\\n' > /dev/ttyS0`],
    ],
  } };
  await writeFile(path.join(seedDir, 'user-data'), `#cloud-config\n${JSON.stringify(cloud, null, 2)}\n`);
  await writeFile(path.join(seedDir, 'meta-data'), 'instance-id: bogdanov-stock-fixture\nlocal-hostname: bogdanov-stock\n');
  const seed = path.join(seedDir, 'seed.iso');
  await run('xorriso', ['-as', 'mkisofs', '-o', seed, '-V', 'cidata', '-J', '-r', path.join(seedDir, 'user-data'), path.join(seedDir, 'meta-data')]);
  if (!await exists(disk)) await run('qemu-img', ['create', '-f', 'qcow2', disk, `${config.vm.diskGiB}G`]);
  const fw = await firmware();
  if (!await exists(path.join(directory, 'uefi.fd'))) await copyFile(fw.vars, path.join(directory, 'uefi.fd'));
  await rm(path.join(directory, 'serial.log'), { force: true });
  await json(stateFile, { stage: 'installing', createdAt: new Date().toISOString() });
  const args = qemuArguments(directory, fw, true, sourceIso);
  args.push('-kernel', kernel, '-initrd', initrd,
    '-append', 'boot=casper autoinstall ds=nocloud console=tty0 console=ttyS0,115200 ---',
    '-drive', `if=none,id=seed,media=cdrom,readonly=on,file=${seed.replaceAll(',', ',,')}`,
    '-device', 'ide-cd,drive=seed,bus=ide.1,unit=0');
  console.log('Building stock fixture (autoinstall, ~10-15 min)...');
  await boot(directory, args);
  await waitInstallDone(directory, FIXTURE_MARKER);
  await rename(path.join(directory, 'serial.log'), path.join(directory, 'install-serial.log'));
  await json(stateFile, { stage: 'ready', installedAt: new Date().toISOString() });
  await chmod(disk, 0o444);
  console.log(`Stock fixture ready: ${disk}`);
}

// Boot a throwaway overlay backed by the fixture disk, with SSH on
// SSH_PORT. Returns the run directory. The caller owns shutdown via
// stopRunVm() and cleanup of the overlay disk.
export async function bootRunVm(): Promise<string> {
  const base = fixtureDisk();
  if (!await exists(base)) throw new Error('Stock fixture missing. Run: npm run vm:fixture');
  const directory = profileDirectory(RUN_PROFILE);
  await mkdir(directory, { recursive: true });
  if (await running(directory)) throw new Error('script-test VM is already running. Stop it first (npm run vm:stop -- --profile tests/script).');
  const disk = path.join(directory, 'disk.qcow2');
  await rm(disk, { force: true });
  await run('qemu-img', ['create', '-f', 'qcow2', '-F', 'qcow2', '-b', base, disk]);
  await bootWithSsh(directory);
  return directory;
}

// Boot an existing disk in a test profile directory (no install CD)
// with SSH forwarded to SSH_PORT, and wait until SSH answers.
async function bootWithSsh(directory: string): Promise<void> {
  const fw = await firmware();
  if (!await exists(path.join(directory, 'uefi.fd'))) await copyFile(fw.vars, path.join(directory, 'uefi.fd'));
  await rm(path.join(directory, 'serial.log'), { force: true });
  const args = qemuArguments(directory, fw, false)
    .map(arg => arg === 'user,id=net0' ? `user,id=net0,hostfwd=tcp:127.0.0.1:${SSH_PORT}-:22` : arg);
  await boot(directory, args);
  await waitSsh();
}

// Inject guest-checks.sh, wait for the graphical session, run the
// checks in the guest and return their exit code and log.
async function runGuestChecks(): Promise<{ rc: number; log: string }> {
  const testDir = '/home/bogdanov/boss-test';
  await sshRun(`mkdir -p ${testDir}`);
  await scpTo(at('scripts', 'guest-checks.sh'), `${testDir}/guest-checks.sh`);
  await waitFor(async () => {
    try {
      await sshRun('pgrep -u bogdanov -x gnome-shell', true);
      return true;
    } catch {
      return false;
    }
  }, { timeout: 300_000, interval: 5000, label: 'guest GNOME session' });
  await sshRun('sleep 10');
  const rcOut = await sshRun(`bash ${testDir}/guest-checks.sh > ${testDir}/guest-checks.log 2>&1; echo rc=$?`, true);
  const log = await sshRun(`cat ${testDir}/guest-checks.log`, true).catch(() => '');
  return { rc: Number(rcOut.match(/rc=(\d+)/)?.[1] ?? -1), log };
}

export async function stopRunVm(): Promise<void> {
  await stopVm(RUN_PROFILE);
}

// Pre-announce smoke (STEP.md steps 1 and 3): download the published
// release ISO from R2 and verify it against the published checksum
// file. Development-only artifact under output/preannounce (gitignored).
export async function preannounceDownload(): Promise<string> {
  const dir = at('output', 'preannounce');
  await mkdir(dir, { recursive: true });
  await mkdir(at('vm', 'preannounce'), { recursive: true });
  const isoPath = path.join(dir, 'boss.iso');
  const shaPath = path.join(dir, 'boss.iso.sha256');
  await run('curl', ['-fsSL', '-o', shaPath, 'https://get.bogdanov.space/boss.iso.sha256']);
  const expected = (await readFile(shaPath, 'utf8')).match(/[0-9a-f]{64}/)?.[0];
  if (!expected) throw new Error(`No SHA-256 found in ${shaPath}`);
  if (await exists(isoPath) && await sha256(isoPath) === expected) {
    console.log(`Release ISO already downloaded and verified: ${isoPath}`);
  } else {
    console.log('Downloading published release ISO from R2 (boss.iso, ~11 GB)...');
    const download = async (resume: boolean): Promise<void> => {
      const args = ['-fL', '--http1.1', '--progress-bar'];
      if (resume) args.push('-C', '-');
      args.push('-o', isoPath, 'https://get.bogdanov.space/boss.iso');
      await run('curl', args);
    };
    try {
      await download(true);
    } catch {
      console.log('Resume download reported an error; verifying checksum before a full retry...');
    }
    if (!await exists(isoPath) || await sha256(isoPath) !== expected) {
      await rm(isoPath, { force: true });
      try {
        await download(false);
      } catch {
        console.log('Download reported an error; verifying checksum...');
      }
    }
    const actual = await sha256(isoPath);
    if (actual !== expected) throw new Error(`ISO checksum mismatch: expected ${expected}, got ${actual}`);
  }
  const size = (await stat(isoPath)).size;
  await json(at('vm', 'preannounce', 'download.json'), {
    url: 'https://get.bogdanov.space/boss.iso', sha256: expected, size,
    downloadedAt: new Date().toISOString(), path: isoPath,
  });
  console.log(`Release ISO verified: ${isoPath}\nSHA256 ${expected} (${size} bytes)`);
  return isoPath;
}

// Host-side check for the public online-install path (STEP.md step 3):
// the pin inside the publicly served install.sh must equal the SHA-256
// of the published release source tarball, otherwise the guest run
// would fail closed for the wrong reason.
async function verifyPublicPin(): Promise<void> {
  const dir = at('output', 'preannounce');
  await mkdir(dir, { recursive: true });
  await mkdir(at('vm', 'preannounce'), { recursive: true });
  const scriptPath = path.join(dir, 'public-install.sh');
  await run('curl', ['-fsSL', '-o', scriptPath, 'https://bogdanov.space/install.sh']);
  const text = await readFile(scriptPath, 'utf8');
  const pin = text.match(/TARBALL_SHA256="\$\{BOGDANOV_TARBALL_SHA256:-([0-9a-f]{64})\}"/)?.[1]
    ?? text.match(/TARBALL_SHA256="([0-9a-f]{64})"/)?.[1];
  if (!pin) throw new Error('No TARBALL_SHA256 pin found in the public install.sh');
  const tarballName = `bogdanov-os-${releaseVersion}-source.tar.gz`;
  const tarballPath = path.join(dir, tarballName);
  if (!await exists(tarballPath) || await sha256(tarballPath) !== pin) {
    await run('curl', ['-fL', '-o', tarballPath, `https://github.com/vv-bogdanov/boss/releases/download/v${releaseVersion}/${tarballName}`]);
  }
  const tarballSha = await sha256(tarballPath);
  if (tarballSha !== pin) throw new Error(`Public pin mismatch: install.sh pins ${pin}, release tarball is ${tarballSha}`);
  await json(at('vm', 'preannounce', 'public-pin.json'), {
    pin, tarball: tarballName, tarballSha256: tarballSha, verifiedAt: new Date().toISOString(),
  });
  console.log(`Public pin verified for ${tarballName}: ${pin}`);
}

function scpTo(local: string, remote: string): Promise<string> {
  return run('scp', ['-i', SSH_KEY, '-o', 'StrictHostKeyChecking=no', '-o', 'UserKnownHostsFile=/dev/null',
    '-P', String(SSH_PORT), local, `bogdanov@127.0.0.1:${remote}`]);
}

// Full online-installer acceptance over a stock Ubuntu: build the
// source tarball from HEAD, apply it to the fixture overlay via the
// standalone bootstrap path (file:// URL + test pin), reboot, and run
// scripts/guest-checks.sh in the guest. The overlay disk is deleted
// on success (or kept with --keep / on failure for inspection).
export async function scriptTestVm(options: Partial<CliOptions> = {}): Promise<void> {
  // --public true (--method python for the README python3 path) runs the
  // advertised public one-liner in the guest instead of the local
  // tarball path below; no BOGDANOV_TARBALL_URL/SHA256 overrides are set.
  const publicMode = options.public === true || options.public === 'true';
  const method = options.method === 'python' ? 'python' : 'curl';
  let tarball = '';
  let tarballName = '';
  let tarballSha = '';
  if (publicMode) {
    await verifyPublicPin();
  } else {
    try {
      await run('git', ['diff', '--quiet', 'HEAD', '--'], { capture: true });
    } catch {
      throw new Error('Working tree is dirty; commit first (the test tarball is built from HEAD).');
    }
    await run('bash', [at('scripts', 'package-source.sh')]);
    const { version } = await readJson<{ version: string }>(at('package.json'));
    tarballName = `bogdanov-os-${version}-source.tar.gz`;
    tarball = at('output', tarballName);
    if (!await exists(tarball)) throw new Error(`Source tarball missing after packaging: ${tarball}`);
    tarballSha = await sha256(tarball);
  }
  const directory = await bootRunVm();
  const disk = path.join(directory, 'disk.qcow2');
  const keep = Boolean(options.keep);
  let failed = false;
  let resultLog = '';
  try {
    // Artifacts live in the home directory: guest /tmp does not survive
    // the reboot below.
    const testDir = '/home/bogdanov/boss-test';
    await sshRun(`mkdir -p ${testDir}`);
    if (publicMode && method === 'python') {
      console.log('Applying BOSS installer via the advertised python3 path (public install.sh)...');
      await sshRun(`python3 -c "import urllib.request; urllib.request.urlretrieve('https://bogdanov.space/install.sh', '${testDir}/install.sh')"`);
      await sshRun(`printf '%s\\n' bogdanov | sudo -S env DEBIAN_FRONTEND=noninteractive bash ${testDir}/install.sh`);
    } else if (publicMode) {
      console.log('Applying BOSS installer via the advertised one-liner (public install.sh)...');
      await sshRun(`printf '%s\\n' bogdanov | sudo -S bash -c 'curl -fsSL https://bogdanov.space/install.sh | DEBIAN_FRONTEND=noninteractive bash'`);
    } else {
      await scpTo(tarball, `${testDir}/${tarballName}`);
      await scpTo(at('install.sh'), `${testDir}/boss-install.sh`);
      console.log('Applying BOSS installer over stock Ubuntu (standalone tarball path)...');
      await sshRun(`printf '%s\\n' bogdanov | sudo -S env BOGDANOV_TARBALL_URL=file://${testDir}/${tarballName} BOGDANOV_TARBALL_SHA256=${tarballSha} DEBIAN_FRONTEND=noninteractive bash ${testDir}/boss-install.sh`);
    }
    console.log('Rebooting guest...');
    await sshRun(`printf '%s\\n' bogdanov | sudo -S reboot`, true).catch(() => undefined);
    // SSH keeps answering until the reboot actually drops the
    // session; without waiting for the drop, waitSsh returns against
    // the dying guest and the next command races the shutdown.
    await waitFor(async () => {
      try {
        await sshRun('true', true);
        return false;
      } catch {
        return true;
      }
    }, { timeout: 180_000, interval: 3000, label: 'guest SSH drop on reboot' });
    await waitSsh();
    const { rc, log } = await runGuestChecks();
    resultLog = log;
    console.log(resultLog);
    if (rc !== 0) throw new Error(`guest checks failed (rc=${rc}); log kept in ${directory}`);
    console.log('vm:script-test PASSED');
  } catch (error) {
    failed = true;
    throw error;
  } finally {
    if (resultLog) await writeFile(path.join(directory, 'guest-checks.log'), resultLog).catch(() => undefined);
    await stopRunVm().catch(() => undefined);
    if (!keep && !failed) await rm(disk, { force: true });
    if (failed) console.log(`Overlay disk kept for inspection: ${disk}`);
  }
}

// ISO acceptance: autoinstall the built ISO to a fresh disk (with SSH
// in the seed, unlike the manual desktop profile), boot the installed
// system and run the same guest checks as vm:script-test.
export async function isoTestVm(options: Partial<CliOptions> = {}): Promise<void> {
  const directory = profileDirectory('tests/iso');
  const disk = path.join(directory, 'disk.qcow2');
  await mkdir(directory, { recursive: true });
  if (await running(directory)) throw new Error('iso-test VM is already running. Stop it first.');
  // --iso <path> tests an externally produced ISO (e.g. the downloaded
  // published release) instead of the freshly built one; kernel/initrd
  // are extracted from that image so the boot chain matches it.
  const externalIso = typeof options.iso === 'string'
    ? (path.isAbsolute(options.iso) ? options.iso : at(options.iso))
    : undefined;
  if (externalIso && !await exists(externalIso)) throw new Error(`ISO not found: ${externalIso}`);
  const image = externalIso ? { sha256: await sha256(externalIso) } : await checkedBuild();
  const isoFile = externalIso ?? builtIso;
  let kernel = at('work', 'rootfs', 'casper', 'vmlinuz');
  let initrd = at('work', 'rootfs', 'casper', 'initrd');
  if (externalIso) {
    const extractDir = at('vm', 'preannounce', 'iso-extract');
    kernel = path.join(extractDir, 'vmlinuz');
    initrd = path.join(extractDir, 'initrd');
    if (!await exists(kernel) || !await exists(initrd)) {
      await rm(extractDir, { recursive: true, force: true });
      await mkdir(extractDir, { recursive: true });
      await run('xorriso', ['-osirrox', 'on', '-indev', externalIso,
        '-extract', '/casper/vmlinuz', kernel, '-extract', '/casper/initrd', initrd]);
    }
  }
  await rm(disk, { force: true });
  const pubkey = await ensureSshKey();
  const seedDir = at('vm', 'tests', 'iso-seed');
  await mkdir(seedDir, { recursive: true });
  const marker = `BOGDANOV_ISO_TEST_INSTALLED ${image.sha256}`;
  const cloud = { autoinstall: {
    version: 1, locale: 'en_US.UTF-8', keyboard: { layout: 'us' }, timezone: 'Asia/Tashkent',
    source: { id: 'ubuntu-desktop-minimal', search_drivers: false },
    identity: { hostname: 'bogdanov-boss', username: 'bogdanov', realname: 'Bogdanov OS', password: devPasswordHash },
    ssh: { 'install-server': true, 'authorized-keys': [pubkey] },
    storage: { layout: { name: 'direct', match: { path: '/dev/vda' } } },
    'refresh-installer': { update: false }, shutdown: 'poweroff',
    'late-commands': [
      ['sh', '-c', "printf '[daemon]\\nAutomaticLoginEnable=true\\nAutomaticLogin=bogdanov\\n' > /target/etc/gdm3/custom.conf"],
      ['sh', '-c', `printf '\\n${marker}\\n' > /dev/ttyS0`],
    ],
    'user-data': {
      runcmd: [['sh', '-ec', `timeout 240 sh -c 'until pgrep -u "$(id -u bogdanov)" -x gnome-shell >/dev/null; do sleep 2; done'; . /etc/os-release; test "$NAME" = 'Bogdanov OS'; wine --version`]],
    },
  } };
  await writeFile(path.join(seedDir, 'user-data'), `#cloud-config\n${JSON.stringify(cloud, null, 2)}\n`);
  await writeFile(path.join(seedDir, 'meta-data'), `instance-id: bogdanov-iso-test-${image.sha256}\nlocal-hostname: bogdanov-boss\n`);
  const seed = path.join(seedDir, 'seed.iso');
  await run('xorriso', ['-as', 'mkisofs', '-o', seed, '-V', 'cidata', '-J', '-r', path.join(seedDir, 'user-data'), path.join(seedDir, 'meta-data')]);
  await run('qemu-img', ['create', '-f', 'qcow2', disk, `${config.vm.diskGiB}G`]);
  const fw = await firmware();
  if (!await exists(path.join(directory, 'uefi.fd'))) await copyFile(fw.vars, path.join(directory, 'uefi.fd'));
  await rm(path.join(directory, 'serial.log'), { force: true });
  const args = qemuArguments(directory, fw, true, isoFile);
  args.push('-kernel', kernel, '-initrd', initrd,
    '-append', 'boot=casper layerfs-path=bogdanov-minimal.standard.live.squashfs autoinstall ds=nocloud console=tty0 console=ttyS0,115200 ---',
    '-drive', `if=none,id=seed,media=cdrom,readonly=on,file=${seed.replaceAll(',', ',,')}`,
    '-device', 'ide-cd,drive=seed,bus=ide.1,unit=0');
  console.log('Installing built ISO via autoinstall (~10-15 min)...');
  await boot(directory, args);
  await waitInstallDone(directory, marker);
  await rename(path.join(directory, 'serial.log'), path.join(directory, 'install-serial.log'));
  let failed = false;
  let resultLog = '';
  try {
    await bootWithSsh(directory);
    const { rc, log } = await runGuestChecks();
    resultLog = log;
    console.log(resultLog);
    if (rc !== 0) throw new Error(`guest checks failed (rc=${rc}); log kept in ${directory}`);
    console.log('vm:iso-test PASSED');
  } catch (error) {
    failed = true;
    throw error;
  } finally {
    if (resultLog) await writeFile(path.join(directory, 'guest-checks.log'), resultLog).catch(() => undefined);
    await stopVm('tests/iso').catch(() => undefined);
    if (!failed) await rm(disk, { force: true });
    if (failed) console.log(`iso-test disk kept for inspection: ${disk}`);
  }
}
