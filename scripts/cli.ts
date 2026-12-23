import { constants } from 'node:fs';
import { access, statfs } from 'node:fs/promises';
import path from 'node:path';
import { config, exists, parseArgs, root, run } from './common.ts';
import { build, extract, preload } from './iso.ts';
import { consoleVm, firmware, launch, shellVm, stopVm } from './vm.ts';
import { installComponents } from './builder.ts';
import { desktopVm } from './autoinstall.ts';
import { fixtureVm, isoTestVm, preannounceDownload, scriptTestVm } from './vm-test.ts';
import { runChecks } from './check.ts';
import { cleanVm } from './clean.ts';

const packages = ['qemu-system-x86', 'qemu-system-gui', 'qemu-system-modules-spice', 'qemu-utils', 'ovmf', 'seabios', 'ipxe-qemu', 'virt-viewer', 'xorriso', 'squashfs-tools', 'curl', 'gnupg', 'ubuntu-keyring', 'python3', 'docker.io', 'shellcheck', 'pyflakes3', 'desktop-file-utils', 'gh', 'gir1.2-gtk-4.0', 'libgtk-4-1', 'gir1.2-adw-1', 'libadwaita-1-0', 'gir1.2-pango-1.0'];
const binaries = ['curl', 'gpgv', 'xorriso', 'unsquashfs', 'mksquashfs', 'qemu-img', 'qemu-system-x86_64', 'remote-viewer', 'python3', 'docker', 'shellcheck', 'pyflakes3', 'desktop-file-validate'];
function checkNode() {
  if (Number(process.versions.node.split('.')[0]) !== 24) throw new Error('Use the project Node version: nvm use');
}
async function preflight() {
  checkNode();
  const needed = ['docker', 'xorriso', 'mksquashfs', 'unsquashfs', 'python3', 'curl', 'gpgv'];
  const missing = [];
  for (const binary of needed) {
    const found = (await Promise.all((process.env.PATH ?? '').split(path.delimiter).map(dir => access(path.join(dir, binary), constants.X_OK).then(() => true, () => false)))).some(Boolean);
    if (!found) missing.push(binary);
  }
  if (missing.length) throw new Error(`Missing build tools: ${missing.join(', ')}. Run npm run setup.`);
  // Static checks gate the build: a failure here stops before any
  // expensive root customization starts (see scripts/check.ts).
  await runChecks();
  console.log('[preflight] code checks ok');
  if (!await exists(config.iso.keyring)) throw new Error('Ubuntu signing keyring not found. Run npm run setup.');
  const stats = await statfs(root);
  const free = Number(stats.bavail) * Number(stats.bsize);
  if (free < 50e9) throw new Error(`Only ${(free / 1e9).toFixed(1)} GB free in the repository filesystem; the build needs ~50 GB for work/ and output/.`);
  console.log(`[preflight] tools ok, ${Math.round(free / 1e9)} GB free`);
}
async function doctor() {
  checkNode();
  const missing = [];
  for (const binary of binaries) {
    const found = (await Promise.all((process.env.PATH ?? '').split(path.delimiter).map(dir => access(path.join(dir, binary), constants.X_OK).then(() => true, () => false)))).some(Boolean);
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
const [command = 'doctor', ...argv] = process.argv.slice(2);
const options = parseArgs(argv);
try {
  switch (command) {
    case 'doctor': await doctor(); break;
    case 'check': await runChecks(); break;
    case 'setup':
      checkNode();
      console.log(`Installing host dependencies (Ubuntu 26.04): ${packages.join(' ')}`);
      await run('sudo', ['apt-get', 'update']);
      await run('sudo', ['apt-get', 'install', '--no-install-recommends', '--yes', ...packages]);
      await doctor();
      break;
    case 'preload': await preload(); break;
    case 'extract': await extract(); break;
    case 'build': await preflight(); await build(options); break;
    case 'clean': await cleanVm(options); break;
    case 'components:install':
      if (!options.root) throw new Error('Provide --root /path/to/target-rootfs; the host root is never the default.');
      await installComponents(options.root);
      break;
    case 'vm:installer': {
      const profile = options.profile ?? 'manual';
      if (profile !== 'manual' && profile !== 'theme') throw new Error('vm:installer supports --profile manual or --profile theme.');
      await doctor(); await launch(profile, { ...options, withIso: true });
      if (!options.headless) await consoleVm(profile);
      break;
    }
    case 'vm:desktop':
      await doctor(); await desktopVm(options);
      if (!options.headless) await consoleVm('desktop');
      break;
    case 'vm:fixture':
      await doctor(); await fixtureVm(options);
      break;
    case 'vm:script-test':
      await doctor(); await scriptTestVm(options);
      break;
    case 'vm:iso-test':
      await doctor(); await isoTestVm(options);
      break;
    case 'preannounce:download':
      await preannounceDownload();
      break;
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
  if (process.env.DEBUG) console.error(error);
  else console.error(`ERROR: ${(error as Error).message}`);
  process.exitCode = 1;
}
