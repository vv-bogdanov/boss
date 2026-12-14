import { mkdir, open, readFile, rename, rm, writeFile, type FileHandle } from 'node:fs/promises';
import path from 'node:path';
import { at, exists, json, readJson, run, waitFor, type CliOptions } from './common.ts';
import { checkedBuild } from './iso.ts';
import { launch, profileDirectory, running, sameImage, type VmState } from './vm.ts';
import { Qmp } from './qmp.ts';

// Development-only credentials and cloud-init data never enter the product ISO.
const password = '$6$bogdanov-boss$MhjozCWoQhMuC1VHqrwe4o8Tot4L0YgrzIaf4I/X1vzvV9BkZGOYRBATVRznZB2uc6hpUxWTf/fGsx3uBxnzi0';
export const devPasswordHash = password;
export async function desktopVm(options: Partial<CliOptions> = {}) {
  const directory = profileDirectory('desktop');
  await mkdir(directory, { recursive: true });
  const lockFile = at('vm/desktop.install.lock');
  let lock: FileHandle;
  try { lock = await open(lockFile, 'wx'); }
  catch (error) { if ((error as { code?: string }).code === 'EEXIST') throw new Error('Automatic installation is already running (vm/desktop.install.lock).'); throw error; }
  try {
    const image = await checkedBuild();
    const stateFile = path.join(directory, 'state.json');
    let state: VmState | null = !options.fresh && await exists(stateFile) ? await readJson<VmState>(stateFile) : null;
    if (options.fresh && await running(directory)) throw new Error('Stop the desktop VM before using --fresh.');
    if (state && !sameImage(state, image)) throw new Error('Saved desktop VM uses another ISO/configuration. Use --fresh to preserve it and start a new installation.');
    if (state?.stage === 'ready') return await launch('desktop');
    const installed = `BOGDANOV_INSTALL_COMPLETE ${image.sha256}`;
    if (!state) {
      // Seed outside the profile until launch has archived an old disk for --fresh.
      const seedDir = at('vm/desktop-seed');
      await mkdir(seedDir, { recursive: true });
      const ready = `BOGDANOV_DESKTOP_READY ${image.sha256}`;
      const cloud = { autoinstall: {
        version: 1, locale: 'en_US.UTF-8', keyboard: { layout: 'us' }, timezone: 'Asia/Tashkent',
        source: { id: 'ubuntu-desktop-minimal', search_drivers: false },
        identity: { hostname: 'bogdanov-boss', username: 'bogdanov', realname: 'Bogdanov OS', password },
        storage: { layout: { name: 'direct', match: { path: '/dev/vda' } } },
        'refresh-installer': { update: false }, shutdown: 'poweroff',
        'late-commands': [
          ['sh', '-c', "printf '[daemon]\\nAutomaticLoginEnable=true\\nAutomaticLogin=bogdanov\\n' > /target/etc/gdm3/custom.conf"],
          ['sh', '-c', `printf '\\n${installed}\\n' > /dev/ttyS0`],
        ],
        'user-data': {
          runcmd: [['sh', '-ec', `timeout 240 sh -c 'until pgrep -u "$(id -u bogdanov)" -x gnome-shell >/dev/null; do sleep 2; done'; . /etc/os-release; test "$NAME" = 'Bogdanov OS'; wine --version; printf '\\n${ready}\\n' >/dev/ttyS0`]],
        },
      } };
      // JSON is a YAML subset, so cloud-init accepts it after the standard header.
      await writeFile(path.join(seedDir, 'user-data'), `#cloud-config\n${JSON.stringify(cloud, null, 2)}\n`);
      await writeFile(path.join(seedDir, 'meta-data'), `instance-id: bogdanov-${image.sha256}\nlocal-hostname: bogdanov-boss\n`);
      const seed = path.join(seedDir, 'seed.iso');
      await run('xorriso', ['-as', 'mkisofs', '-o', seed, '-V', 'cidata', '-J', '-r', path.join(seedDir, 'user-data'), path.join(seedDir, 'meta-data')]);
      const started = await launch('desktop', { fresh: options.fresh, withIso: true, extraArgs: [
        '-kernel', at('work/rootfs/casper/vmlinuz'), '-initrd', at('work/rootfs/casper/initrd'),
        '-append', 'boot=casper layerfs-path=bogdanov-minimal.standard.live.squashfs autoinstall ds=nocloud console=tty0 console=ttyS0,115200 ---',
        '-drive', `if=none,id=seed,media=cdrom,readonly=on,file=${seed.replaceAll(',', ',,')}`, '-device', 'ide-cd,drive=seed,bus=ide.1,unit=0',
      ] });
      state = { ...started.state, stage: 'installing' };
      await json(stateFile, state);
    }
    if (state.stage === 'installing') {
      console.log('Ubuntu Autoinstall: waiting for installation and poweroff (VM account: bogdanov / bogdanov).');
      await waitFor(async () => !await running(directory), { timeout: 45 * 60_000, interval: 5000, label: 'Ubuntu Autoinstall; inspect vm/desktop/serial.log and vm:console -- --profile desktop' });
      const serial = await readFile(path.join(directory, 'serial.log'), 'utf8');
      if (!serial.split(/\r?\n/).includes(installed)) throw new Error('Installer exited without its completion marker. See vm/desktop/serial.log.');
      await rename(path.join(directory, 'serial.log'), path.join(directory, 'install-serial.log'));
      state = { ...state, stage: 'installed', installedAt: new Date().toISOString() };
      await json(stateFile, state);
    }
    if (state.stage !== 'installed') throw new Error('The previous installation is incomplete. Inspect its logs; use --fresh to preserve it and install to a new disk.');
    await launch('desktop');
    console.log('Booting installed disk without ISO; waiting for the GNOME session.');
    await waitFor(async () => {
      if (!await running(directory)) throw new Error('Installed VM stopped before the desktop became ready.');
      const serial = await readFile(path.join(directory, 'serial.log'), 'utf8');
      return serial.split(/\r?\n/).includes(`BOGDANOV_DESKTOP_READY ${image.sha256}`);
    }, { timeout: 8 * 60_000, interval: 3000, label: 'installed GNOME desktop and Wine readiness; inspect vm/desktop/serial.log' });
    const qmp = await Qmp.connect(path.join(directory, 'qmp.sock'));
    try { await qmp.screenshot(path.join(directory, 'desktop.png')); } finally { qmp.close(); }
    await json(stateFile, { ...state, stage: 'ready', verifiedAt: new Date().toISOString() });
    console.log('Installed desktop ready. VM account: bogdanov / bogdanov.');
  } catch (error) {
    if (await running(directory)) {
      try {
        const qmp = await Qmp.connect(path.join(directory, 'qmp.sock'));
        try { await qmp.screenshot(path.join(directory, 'failure.png')); } finally { qmp.close(); }
      } catch { /* The original failure and guest logs remain the primary diagnostic. */ }
    }
    throw error;
  } finally { await lock.close(); await rm(lockFile, { force: true }); }
}
