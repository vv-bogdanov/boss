import { chmod, copyFile, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { at, config, exists, json, readJson, run, sha256, waitFor, type CliOptions } from './common.ts';
import { checkedBuild, extract, sourceIso } from './iso.ts';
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
  try {
    await run('git', ['diff', '--quiet', 'HEAD', '--'], { capture: true });
  } catch {
    throw new Error('Working tree is dirty; commit first (the test tarball is built from HEAD).');
  }
  await run('bash', [at('scripts', 'package-source.sh')]);
  const { version } = await readJson<{ version: string }>(at('package.json'));
  const tarballName = `bogdanov-os-${version}-source.tar.gz`;
  const tarball = at('output', tarballName);
  if (!await exists(tarball)) throw new Error(`Source tarball missing after packaging: ${tarball}`);
  const tarballSha = await sha256(tarball);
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
    await scpTo(tarball, `${testDir}/${tarballName}`);
    await scpTo(at('install.sh'), `${testDir}/boss-install.sh`);
    console.log('Applying BOSS installer over stock Ubuntu (standalone tarball path)...');
    await sshRun(`printf '%s\\n' bogdanov | sudo -S env BOGDANOV_TARBALL_URL=file://${testDir}/${tarballName} BOGDANOV_TARBALL_SHA256=${tarballSha} DEBIAN_FRONTEND=noninteractive bash ${testDir}/boss-install.sh`);
    console.log('Rebooting guest...');
    await sshRun(`printf '%s\\n' bogdanov | sudo -S reboot`, true).catch(() => undefined);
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
export async function isoTestVm(): Promise<void> {
  const directory = profileDirectory('tests/iso');
  const disk = path.join(directory, 'disk.qcow2');
  await mkdir(directory, { recursive: true });
  if (await running(directory)) throw new Error('iso-test VM is already running. Stop it first.');
  const image = await checkedBuild();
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
  const args = qemuArguments(directory, fw, true);
  args.push('-kernel', at('work', 'rootfs', 'casper', 'vmlinuz'), '-initrd', at('work', 'rootfs', 'casper', 'initrd'),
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
