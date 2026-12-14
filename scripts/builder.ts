import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, realpath, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { at, config, exists, json, readJson, root, run, sha256 } from './common.ts';

export interface RootMeta { sha256: string; size: number; mtimeMs: number }
export interface RootsStamp { key: string; keyNonOverlay?: string; completedAt?: string; roots?: Record<string, RootMeta> }

export async function prepareBuilder() {
  try { await run('docker', ['info', '--format', '{{.ServerVersion}}'], { capture: true }); }
  catch { throw new Error('The build needs access to a running Docker daemon. Run npm run setup; start Docker and check your Docker permissions on the host.'); }
  await run('docker', ['build', '-t', 'bogdanov-builder:local', '-f', at('scripts/Builder.Dockerfile'), at('scripts')]);
}
export function containerArgs() {
  return ['run', '--rm', '--init', '--cap-add', 'SYS_ADMIN', '--security-opt', 'apparmor=unconfined',
    '--mount', `type=bind,source=${root},target=/project,readonly`];
}
export async function customize(tree: string, { fresh = false }: { fresh?: boolean } = {}): Promise<string> {
  const work = at('work/rootfs');
  await mkdir(work, { recursive: true });
  const inputs = ['install.sh', 'scripts/Builder.Dockerfile', 'scripts/rootfs.sh', 'scripts/media.py', 'scripts/delta.py', 'scripts/components.sh', 'scripts/ui.sh', 'scripts/pins.sh'];
  for (const entry of await readdir(at('overlay'), { recursive: true, withFileTypes: true })) {
    if (entry.isFile()) inputs.push(path.relative(root, path.join(entry.parentPath, entry.name)));
  }
  // ui.sh copies these cursor themes (including symlinks) into the target.
  for (const theme of ['Yaru-White', 'Yaru-Inverted']) {
    for (const entry of await readdir(at('boss-cursor', 'themes', theme), { recursive: true, withFileTypes: true })) {
      if (entry.isFile() || entry.isSymbolicLink()) inputs.push(path.relative(root, path.join(entry.parentPath, entry.name)));
    }
  }
  // ui.sh copies the BOSS extension source into the target as well.
  for (const entry of await readdir(at('extensions', 'boss@bogdanov-os'), { recursive: true, withFileTypes: true })) {
    if (entry.isFile() || entry.isSymbolicLink()) inputs.push(path.relative(root, path.join(entry.parentPath, entry.name)));
  }
  const hash = createHash('sha256').update(config.iso.sha256);
  const hashNonOverlay = createHash('sha256').update(config.iso.sha256);
  for (const file of inputs.sort()) {
    const content = await readFile(at(file));
    hash.update(file).update(content);
    // overlay/** and the BOSS extension are refresh-safe: refresh
    // rsyncs overlay/ and replays ui.sh on the snapshots, and the
    // extension install in ui.sh is post-apt and idempotent
    // (rm -rf + copy + schema compile). Everything else ui.sh or
    // rootfs.sh consumes (pins, scripts, cursors) stays non-overlay:
    // refresh skips the apt sections those inputs feed.
    if (!file.startsWith('overlay/') && !file.startsWith('extensions/boss@bogdanov-os/'))
      hashNonOverlay.update(file).update(content);
  }
  const key = hash.digest('hex');
  const nonOverlayKey = hashNonOverlay.digest('hex');
  const stamp = path.join(work, 'completed.json');
  let prevStamp: RootsStamp | null = null;
  if (!fresh && await exists(stamp) && await exists(path.join(work, 'casper/install-sources.yaml'))) {
    const prev = await readJson<RootsStamp>(stamp).catch(() => null);
    prevStamp = prev;
    const prevRoots = prev?.key === key ? prev.roots : undefined;
    let rootsOk = Boolean(prevRoots);
    if (prevRoots) {
      for (const [name, meta] of Object.entries(prevRoots)) {
        try {
          const st = await stat(path.join(work, 'casper', name));
          if (st.size !== meta.size || st.mtimeMs !== meta.mtimeMs) rootsOk = false;
        } catch { rootsOk = false; }
      }
    }
    if (rootsOk) {
      console.log('Reusing customized root filesystems.');
      return work;
    }
    console.log('[verify] roots stamp mismatch (inputs or root files changed), rebuilding');
  }
  // Overlay-only fast path: non-overlay inputs unchanged but
  // overlay/** changed and merged-root snapshots from the last full
  // build survive -> refresh them instead of reinstalling roots.
  let refresh = false;
  if (!fresh && prevStamp?.keyNonOverlay && prevStamp.keyNonOverlay === nonOverlayKey && prevStamp.key !== key) {
    try {
      const sources = await readJson<{ roots?: Record<string, string> }>(path.join(work, 'sources.json'));
      const kinds = Object.keys(sources.roots ?? {});
      refresh = kinds.length > 0
        && await exists(path.join(work, 'overlay-manifest.txt'))
        && (await Promise.all(kinds.map(kind => exists(path.join(work, 'snapshots', kind))))).every(Boolean);
    } catch { refresh = false; }
  }
  await rm(stamp, { force: true });
  const imageStart = Date.now();
  await prepareBuilder();
  console.log(`[timing] builder image: ${((Date.now() - imageStart) / 1000).toFixed(1)}s`);
  const getuid = process.getuid;
  const getgid = process.getgid;
  if (!getuid || !getgid) throw new Error('POSIX getuid/getgid are unavailable on this platform.');
  if (refresh) {
    console.log('[timing] overlay-only change: refreshing roots from snapshots');
    await run('docker', [...containerArgs(), '--mount', `type=bind,source=${tree},target=/source,readonly`,
      '--mount', `type=bind,source=${work},target=/work`, 'bogdanov-builder:local',
      'bash', '/project/scripts/refresh-overlay.sh', String(getuid()), String(getgid())]);
  } else {
    await run('docker', [...containerArgs(), '--mount', `type=bind,source=${tree},target=/source,readonly`,
      '--mount', `type=bind,source=${work},target=/work`, 'bogdanov-builder:local',
      'bash', '/project/scripts/rootfs.sh', String(getuid()), String(getgid())]);
  }
  const roots: Record<string, RootMeta> = {};
  for (const entry of await readdir(path.join(work, 'casper'))) {
    if (!/^bogdanov-.*\.squashfs$/.test(entry)) continue;
    const file = path.join(work, 'casper', entry);
    const st = await stat(file);
    roots[entry] = { sha256: await sha256(file), size: st.size, mtimeMs: st.mtimeMs };
  }
  await json(stamp, { key, keyNonOverlay: nonOverlayKey, completedAt: new Date().toISOString(), roots });
  return work;
}
export async function installComponents(directory: string): Promise<void> {
  const target = await realpath(directory);
  if (target === '/' || target === root) throw new Error('Select a separate Ubuntu root filesystem.');
  await prepareBuilder();
  await run('docker', [...containerArgs(), '--mount', `type=bind,source=${target},target=/target`,
    'bogdanov-builder:local', 'bash', '/project/scripts/components.sh', '/target']);
}
