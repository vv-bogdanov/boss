import { constants } from 'node:fs';
import { access } from 'node:fs/promises';
import path from 'node:path';
import { at, config, exists, json, parseArgs, run } from './common.mjs';
import { build, extract, preload } from './iso.mjs';
import { consoleVm, firmware, launch, profileDirectory, shellVm, stopVm } from './vm.mjs';

const packages = ['qemu-system-x86', 'qemu-system-gui', 'qemu-system-modules-spice', 'qemu-utils', 'ovmf', 'seabios', 'ipxe-qemu', 'virt-viewer', 'xorriso', 'squashfs-tools', 'curl', 'gnupg', 'ubuntu-keyring', 'python3', 'tesseract-ocr', 'tesseract-ocr-eng'];
const binaries = ['curl', 'gpgv', 'xorriso', 'unsquashfs', 'mksquashfs', 'qemu-img', 'qemu-system-x86_64', 'remote-viewer', 'python3', 'tesseract'];
function checkNode() {
  if (Number(process.versions.node.split('.')[0]) !== 24) throw new Error('Use the project Node version: nvm use');
}
async function doctor() {
  checkNode();
  const missing = [];
  for (const binary of binaries) {
    const found = (await Promise.all(process.env.PATH.split(path.delimiter).map(dir => access(path.join(dir, binary), constants.X_OK).then(() => true, () => false)))).some(Boolean);
    if (!found) missing.push(binary);
  }
  if (missing.length) throw new Error(`Missing: ${missing.join(', ')}. Run npm run setup.`);
  await firmware();
  if (!await exists(config.iso.keyring)) throw new Error('Ubuntu signing keyring not found. Run npm run setup.');
  try { await access('/dev/kvm', constants.R_OK | constants.W_OK); }
  catch { throw new Error('Cannot access /dev/kvm. Enable hardware virtualization and check host KVM permissions, then rerun npm run doctor.'); }
  const spice = await run('qemu-system-x86_64', ['-spice', 'help'], { capture: true, combined: true, okCodes: [0, 1] });
  if (!spice.includes('spice options:')) throw new Error('QEMU SPICE module is unavailable. Install qemu-system-modules-spice (npm run setup).');
  console.log(`Node ${process.version}; tools found; /dev/kvm accessible. Actual acceleration is checked when QEMU starts.`);
}
async function desktop(profile, options) {
  const { autoInstall } = await import('./install-ui.mjs');
  const directory = profileDirectory(profile);
  const stateFile = path.join(directory, 'state.json');
  const { readJson } = await import('./common.mjs');
  const saved = await exists(stateFile) ? await readJson(stateFile) : null;
  if (saved && saved.stage !== 'ready' && !options.fresh) throw new Error('Previous automatic installation is incomplete. Inspect its logs/screens, then use --fresh.');
  const vm = await launch(profile, { ...options, withIso: !saved || options.fresh || saved.stage !== 'ready' });
  if (vm.state.stage !== 'ready') await autoInstall(vm.directory, vm.state);
  if (!options.headless) await consoleVm(profile);
  return vm.directory;
}
const [command = 'doctor', ...argv] = process.argv.slice(2);
const options = parseArgs(argv);
try {
  switch (command) {
    case 'doctor': await doctor(); break;
    case 'setup':
      checkNode();
      console.log(`Installing host dependencies (Ubuntu 26.04): ${packages.join(' ')}`);
      await run('sudo', ['apt-get', 'update']);
      await run('sudo', ['apt-get', 'install', '--no-install-recommends', '--yes', ...packages]);
      await doctor();
      break;
    case 'preload': await preload(); break;
    case 'extract': await extract(); break;
    case 'build': await build(); break;
    case 'components:install':
      if (!options.root) throw new Error('Provide --root /path/to/target-rootfs; the host root is never the default.');
      await run('bash', [at('install.sh'), '--root', options.root]);
      break;
    case 'vm:installer':
      await doctor(); await launch('manual', { ...options, withIso: true });
      if (!options.headless) await consoleVm('manual');
      break;
    case 'vm:desktop': await doctor(); await desktop('desktop', options); break;
    case 'vm:start':
      await doctor(); await launch(options.profile ?? 'desktop', options);
      if (!options.headless) await consoleVm(options.profile ?? 'desktop');
      break;
    case 'vm:console': await consoleVm(options.profile ?? 'desktop'); break;
    case 'vm:shell': await shellVm(options.profile ?? 'desktop'); break;
    case 'vm:stop': await stopVm(options.profile ?? 'desktop'); break;
    default: throw new Error(`Unknown command: ${command}`);
  }
} catch (error) {
  console.error(`ERROR: ${error.message}`);
  process.exitCode = 1;
}
