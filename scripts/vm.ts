import { copyFile, mkdir, open, readFile, rename, rm, type FileHandle } from 'node:fs/promises';
import path from 'node:path';
import { at, config, exists, json, readJson, run, waitFor } from './common.ts';
import { builtIso, checkedBuild, preload, sourceIso } from './iso.ts';
import { Qmp } from './qmp.ts';

export interface VmState {
  isoSha256: string;
  machine: unknown;
  stage?: string;
  createdAt?: string;
  [key: string]: unknown;
}

export interface LaunchOptions {
  fresh?: boolean;
  withIso?: boolean;
  extraArgs?: string[];
  [key: string]: unknown;
}

export function profileDirectory(profile: string): string {
  if (!/^(manual|desktop|theme|tests\/[a-zA-Z0-9_-]+)$/.test(profile)) throw new Error(`Invalid VM profile: ${profile}`);
  return at('vm', profile);
}
const socket = (directory: string): string => path.join(directory, 'qmp.sock');
export async function running(directory: string): Promise<boolean> {
  try {
    const pid = Number((await readFile(path.join(directory, 'qemu.pid'), 'utf8')).trim());
    if (!Number.isSafeInteger(pid) || pid < 2) return false;
    const command = (await readFile(`/proc/${pid}/cmdline`, 'utf8')).split('\0');
    return command[0].includes('qemu-system-') && command.includes(path.join(directory, 'qemu.pid'));
  } catch { return false; }
}
export async function firmware() {
  for (const suffix of ['_4M', '']) {
    const code = `/usr/share/OVMF/OVMF_CODE${suffix}.fd`;
    const vars = `/usr/share/OVMF/OVMF_VARS${suffix}.fd`;
    if (await exists(code) && await exists(vars)) return { code, vars };
  }
  throw new Error('OVMF UEFI firmware not found. Run npm run setup.');
}
export function sameImage(state: VmState, image: { sha256: string }): boolean {
  return state.isoSha256 === image.sha256 && JSON.stringify(state.machine) === JSON.stringify(config.vm);
}
function escapeQemu(value: string): string { return value.replaceAll(',', ',,'); }
export function qemuArguments(directory: string, fw: { code: string; vars: string }, withIso: boolean, isoFile: string = builtIso): string[] {
  const args = ['-name', `bogdanov-${path.basename(directory)}`, '-machine', 'q35,accel=kvm', '-cpu', 'host', '-smp', String(config.vm.cpus), '-m', String(config.vm.memoryMiB),
    '-drive', `if=pflash,format=raw,readonly=on,file=${escapeQemu(fw.code)}`,
    '-drive', `if=pflash,format=raw,file=${escapeQemu(path.join(directory, 'uefi.fd'))}`,
    '-drive', `if=virtio,format=qcow2,file=${escapeQemu(path.join(directory, 'disk.qcow2'))}`,
    '-device', `virtio-vga,xres=${config.vm.width},yres=${config.vm.height}`,
    '-device', 'virtio-net-pci,netdev=net0', '-netdev', directory === profileDirectory('theme')
      ? 'user,id=net0,hostfwd=tcp:127.0.0.1:2224-:22'
      : 'user,id=net0',
    '-device', 'qemu-xhci', '-device', 'usb-tablet',
    '-spice', `unix=on,addr=${escapeQemu(path.join(directory, 'spice.sock'))},disable-ticketing=on`,
    '-display', 'none',
    '-qmp', `unix:${socket(directory)},server=on,wait=off`,
    '-serial', `file:${path.join(directory, 'serial.log')}`,
    '-pidfile', path.join(directory, 'qemu.pid'), '-D', path.join(directory, 'qemu.log'), '-daemonize'];
  if (withIso) args.push('-drive', `id=install-cd,if=none,media=cdrom,readonly=on,file=${escapeQemu(isoFile)}`, '-device', 'ide-cd,drive=install-cd', '-boot', 'order=c,once=d');
  else args.push('-boot', 'order=c');
  return args;
}
export async function launch(profile: string, { fresh = false, withIso = false, extraArgs = [] }: LaunchOptions = {}): Promise<{ directory: string; state: VmState; alreadyRunning: boolean }> {
  profileDirectory(profile);
  await mkdir(at('vm'), { recursive: true });
  const lockFile = at('vm', `${profile.replaceAll('/', '-')}.launch.lock`);
  let lock: FileHandle;
  try { lock = await open(lockFile, 'wx'); }
  catch (error) { if ((error as { code?: string }).code === 'EEXIST') throw new Error(`VM start is locked: ${lockFile}. Check for another command before removing a stale lock.`); throw error; }
  try { return await launchLocked(profile, { fresh, withIso, extraArgs }); }
  finally { await lock.close(); await rm(lockFile, { force: true }); }
}
async function launchLocked(profile: string, { fresh, withIso, extraArgs }: Required<LaunchOptions>): Promise<{ directory: string; state: VmState; alreadyRunning: boolean }> {
  const theme = profile === 'theme';
  const image = theme ? config.iso : await checkedBuild();
  const directory = profileDirectory(profile);
  await mkdir(directory, { recursive: true });
  if (await running(directory)) {
    if (fresh) throw new Error('VM is running. Stop it before requesting --fresh.');
    const state = await readJson<VmState>(path.join(directory, 'state.json'));
    if (!sameImage(state, image)) throw new Error('Running VM uses a different ISO/configuration. Stop it, then use --fresh.');
    return { directory, state, alreadyRunning: true };
  }
  const stateFile = path.join(directory, 'state.json');
  let state: VmState | null = !fresh && await exists(stateFile) ? await readJson<VmState>(stateFile) : null;
  if (!withIso && (!state || (profile !== 'manual' && !theme && state.stage !== 'installed' && state.stage !== 'ready'))) {
    throw new Error(`VM ${profile} has no installation to boot. Start it with its installation command.`);
  }
  if (state && !sameImage(state, image)) throw new Error('Saved VM uses a different ISO/configuration. Use --fresh; the old disk will be preserved.');
  if (theme && withIso) await preload();
  if (fresh && await exists(path.join(directory, 'disk.qcow2'))) {
    // Keep exactly one previous disk per profile: replace the old
    // archive instead of accumulating timestamped copies (a run of
    // --fresh starts once filled the tree with ~104 GB of them).
    const archive = `${directory}.previous`;
    await rm(archive, { recursive: true, force: true });
    await rename(directory, archive);
    await mkdir(directory, { recursive: true });
  }
  if (!state) {
    if (await exists(path.join(directory, 'disk.qcow2'))) throw new Error('Disk without metadata; refusing to overwrite it. Use --fresh.');
    await run('qemu-img', ['create', '-f', 'qcow2', path.join(directory, 'disk.qcow2'), `${config.vm.diskGiB}G`]);
    state = { isoSha256: image.sha256, machine: config.vm, stage: 'created', createdAt: new Date().toISOString() };
    await json(stateFile, state);
  }
  const fw = await firmware();
  if (!await exists(path.join(directory, 'uefi.fd'))) await copyFile(fw.vars, path.join(directory, 'uefi.fd'));
  for (const filename of ['qmp.sock', 'spice.sock', 'qemu.pid']) await rm(path.join(directory, filename), { force: true });
  const args = qemuArguments(directory, fw, withIso, theme ? sourceIso : builtIso);
  args.push(...extraArgs);
  if (theme) {
    for (const component of ['themes', 'icons']) {
      const source = at('overlay', 'usr', 'share', component);
      await mkdir(source, { recursive: true });
      args.push('-virtfs', `local,path=${escapeQemu(source)},mount_tag=bogdanov-${component},security_model=none,readonly=on`);
    }
  }
  await json(path.join(directory, 'launch.json'), { command: 'qemu-system-x86_64', args });
  await run('qemu-system-x86_64', args);
  await waitFor(() => running(directory), { timeout: 15_000, label: 'QEMU/KVM startup' });
  console.log(`VM ${profile}: ${image.sha256}\n${directory}`);
  return { directory, state, alreadyRunning: false };
}
export async function consoleVm(profile: string): Promise<void> {
  const directory = profileDirectory(profile);
  if (!await running(directory)) throw new Error('VM is not running. Start it first.');
  // The display client is independent of the VM lifetime; reconnecting does not touch its disk.
  await run('remote-viewer', [`spice+unix://${path.join(directory, 'spice.sock')}`]);
}
export async function stopVm(profile: string): Promise<void> {
  const directory = profileDirectory(profile);
  if (!await running(directory)) return;
  const qmp = await Qmp.connect(socket(directory));
  try {
    await qmp.command('system_powerdown');
    await waitFor(async () => !await running(directory), {
      timeout: 90_000, interval: 2000,
      label: 'guest shutdown; if the guest asks for confirmation, use vm:console (no forced termination)',
    });
  } finally { qmp.close(); }
}
export async function shellVm(profile: string): Promise<void> {
  const directory = profileDirectory(profile);
  const qmp = await Qmp.connect(socket(directory));
  try { await qmp.key('ctrl-alt-t'); } finally { qmp.close(); }
  await consoleVm(profile);
}
