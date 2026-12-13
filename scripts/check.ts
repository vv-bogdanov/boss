// Static checks that gate every ISO build (preflight) and run on
// demand via `npm run check`: TypeScript strict compile, Biome lint,
// the unit/integration tests, ShellCheck on every shell script,
// pyflakes + syntax compile for the Python build helpers, and
// desktop-entry validation for the overlay applications. All steps
// run even when one fails, so one pass reports everything. Tools
// that are missing fail with the setup hint instead of being skipped.
import { spawnSync } from 'node:child_process';
import { constants } from 'node:fs';
import { access, lstat, readFile, readdir, readlink } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { at, exists, root } from './common.ts';

const shellScripts = ['install.sh', 'scripts/components.sh', 'scripts/rootfs.sh', 'scripts/ui.sh', 'scripts/package-source.sh', 'scripts/build-deb.sh', 'scripts/build-apt-repo.sh'];
const pythonScripts = ['scripts/media.py', 'scripts/delta.py'];

function run(command: string, args: string[]): void {
  const result = spawnSync(command, args, { stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${command} ${args.join(' ')} exited ${result.status}`);
}

async function findBinary(name: string): Promise<boolean> {
  for (const dir of (process.env.PATH ?? '').split(path.delimiter)) {
    if (await access(path.join(dir, name), constants.X_OK).then(() => true, () => false)) return true;
  }
  return false;
}

export async function runChecks(): Promise<void> {
  const failures: string[] = [];
  const step = async (name: string, fn: () => Promise<void>): Promise<void> => {
    try {
      await fn();
      console.log(`[check] ${name} ok`);
    } catch (error) {
      failures.push(name);
      console.log(`[check] FAIL ${name}: ${(error as Error).message}`);
    }
  };

  await step('typescript (tsc --strict)', async () => {
    const tsc = path.join(root, 'node_modules', '.bin', 'tsc');
    if (!await exists(tsc)) throw new Error('TypeScript not installed. Run npm ci first.');
    run(tsc, ['--noEmit']);
  });

  await step('biome lint', async () => {
    const biome = path.join(root, 'node_modules', '.bin', 'biome');
    if (!await exists(biome)) throw new Error('Biome not installed. Run npm ci first.');
    // Explicit paths: a bare `biome lint` would also traverse the
    // git-ignored work/ build trees (root-owned, unreadable).
    run(biome, ['lint', 'scripts', 'tests']);
  });

  await step('tests', async () => {
    const testFiles = (await readdir(at('tests'))).filter(file => file.endsWith('.test.ts')).sort().map(file => at('tests', file));
    run(process.execPath, ['--test', ...testFiles]);
  });

  await step('shellcheck', async () => {
    if (!await findBinary('shellcheck')) throw new Error('shellcheck missing. Run npm run setup.');
    // -x follows `source` directives (scripts/pins.sh via ui.sh).
    run('shellcheck', ['-x', ...shellScripts.map(file => at(file))]);
  });

  await step('python (pyflakes + compile)', async () => {
    const pyflakes = await findBinary('pyflakes3') ? 'pyflakes3' : await findBinary('pyflakes') ? 'pyflakes' : null;
    if (!pyflakes) throw new Error('pyflakes missing. Run npm run setup.');
    run(pyflakes, pythonScripts.map(file => at(file)));
    run('python3', ['-c', 'import sys; [compile(open(f).read(), f, "exec") for f in sys.argv[1:]]', ...pythonScripts.map(file => at(file))]);
  });

  await step('release version consistency', async () => {
    const pkg = JSON.parse(await readFile(at('package.json'), 'utf8')) as { version?: string };
    if (!pkg.version) throw new Error('package.json has no version');
    const online = await readFile(at('install.sh'), 'utf8');
    if (!online.includes(`RELEASE_VERSION="${pkg.version}"`)) throw new Error(`install.sh RELEASE_VERSION does not match package.json (${pkg.version}). Bump both together at release time.`);
    const docsStat = await lstat(at('docs/install.sh'));
    if (!docsStat.isSymbolicLink() || await readlink(at('docs/install.sh')) !== '../install.sh') throw new Error('docs/install.sh must be a symlink to ../install.sh (single-source online entry point).');
    const releaseTxt = await readFile(at('overlay/usr/share/bogdanov-os/release.txt'), 'utf8');
    if (!releaseTxt.includes(pkg.version)) throw new Error(`overlay release.txt does not mention ${pkg.version}.`);
    const lock = JSON.parse(await readFile(at('package-lock.json'), 'utf8')) as { version?: string };
    if (lock.version !== pkg.version) throw new Error(`package-lock.json version does not match package.json (${pkg.version}).`);
    const pinMatch = online.match(/^TARBALL_SHA256="\$\{BOGDANOV_TARBALL_SHA256:-([0-9a-f]*)\}"$/m);
    if (!pinMatch) throw new Error('install.sh TARBALL_SHA256 assignment line missing or malformed.');
    const pin = pinMatch[1];
    if (pin) {
      const tagCheck = spawnSync('git', ['tag', '--points-at', 'HEAD'], { encoding: 'utf8' });
      const tags = (tagCheck.stdout ?? '').split('\n').map(tag => tag.trim());
      if (tags.includes(`v${pkg.version}`)) {
        const pkgRun = spawnSync('bash', [at('scripts/package-source.sh')], { encoding: 'utf8', cwd: root });
        if (pkgRun.status !== 0) throw new Error(`package-source failed during pin verification: ${(pkgRun.stderr ?? '').slice(-500)}`);
        const builtSha = (await readFile(at('output', `bogdanov-os-${pkg.version}-source.tar.gz.sha256`), 'utf8')).split(/\s+/)[0];
        if (builtSha !== pin) throw new Error(`pinned tarball sha ${pin} != built ${builtSha} (repin after the last tree change).`);
      }
    }
  });

  await step('desktop entries', async () => {
    if (!await findBinary('desktop-file-validate')) throw new Error('desktop-file-validate missing. Run npm run setup.');
    const dir = at('overlay', 'usr', 'share', 'applications');
    for (const file of (await readdir(dir)).filter(name => name.endsWith('.desktop')).sort()) {
      run('desktop-file-validate', [path.join(dir, file)]);
    }
  });

  if (failures.length) throw new Error(`code checks failed: ${failures.join(', ')}`);
  console.log('[check] all checks passed');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    await runChecks();
  } catch (error) {
    console.error(`[check] ${(error as Error).message}`);
    process.exitCode = 1;
  }
}
