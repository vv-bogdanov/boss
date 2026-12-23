import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, open, readFile, readdir, rename, rm, stat, writeFile, type FileHandle } from 'node:fs/promises';
import path from 'node:path';
import { at, config, exists, json, readJson, releaseVersion, run, sha256, type CliOptions } from './common.ts';
import { customize, type RootsStamp } from './builder.ts';

export interface BuildManifest {
  iso: string;
  sha256: string;
  source: string;
  sourceSha256: string;
  createdAt: string;
  size: number;
  gitCommit?: string;
  gitDirty?: boolean;
  rootsSha256?: Record<string, string>;
  scope?: string;
  [key: string]: unknown;
}

export const sourceIso = at('original', config.iso.filename);
export const isoVolid = `BOGDANOV_OS_${releaseVersion.toUpperCase().replace(/[^A-Z0-9]/g, '_')}`;
export const builtIso = at('output', `bogdanov-os-${releaseVersion}-amd64.iso`);

export async function download(url: string, file: string, expected?: string): Promise<string> {
  await mkdir(path.dirname(file), { recursive: true });
  const lockFile = `${file}.lock`;
  let lock: FileHandle;
  try { lock = await open(lockFile, 'wx'); }
  catch (error) {
    if ((error as { code?: string }).code === 'EEXIST') throw new Error(`Download is locked: ${file}; do not run concurrent downloads. Remove ${lockFile} only after confirming no download is running.`);
    throw error;
  }
  try {
  if (await exists(file)) {
    if (!expected || await sha256(file) === expected) return file;
    throw new Error(`Cached file checksum mismatch: ${file}; remove it explicitly to download again`);
  }
  const temporary = `${file}.part`;
  // Fast path when present: aria2c downloads in parallel segments
  // (the release server supports ranges), falling back to the
  // resumable curl transfer. Both resume and verify the same SHA-256.
  let fetched = false;
  try {
    await run('aria2c', ['--console-log-level=warn', '--summary-interval=0', '--dir', path.dirname(temporary),
      '--out', path.basename(temporary), '--allow-overwrite=true', '--auto-file-renaming=false',
      '--continue=true', '--max-connection-per-server=16', '--split=16', '--min-split-size=10M', url]);
    fetched = true;
  } catch {
    fetched = false;
  }
  if (!fetched)
    await run('curl', ['--fail', '--location', '--retry', '3', '--continue-at', '-', '--output', temporary, url]);
  if (expected && await sha256(temporary) !== expected) {
    await rm(temporary, { force: true });
    throw new Error(`Downloaded checksum mismatch: ${url}`);
  }
  await rename(temporary, file);
  return file;
  } finally {
    await lock.close();
    await rm(lockFile, { force: true });
  }
}

export async function preload() {
  await mkdir(at('original'), { recursive: true });
  // A previous release's signed manifest cannot serve as the cache for this ISO.
  const checksums = `${sourceIso}.SHA256SUMS`;
  const signature = `${checksums}.gpg`;
  for (const [filename, url] of [[checksums, 'SHA256SUMS'], [signature, 'SHA256SUMS.gpg']]) {
    if (!await exists(filename)) await download(`${config.iso.baseUrl}${url}`, filename);
  }
  const verified = await run('gpgv', ['--status-fd', '1', '--keyring', config.iso.keyring, signature, checksums], { capture: true });
  if (!verified.split('\n').some(line => line.startsWith(`[GNUPG:] VALIDSIG ${config.iso.signingFingerprint} `)))
    throw new Error('Checksum manifest was not signed by the pinned Ubuntu CD Image key');
  const sums = await readFile(checksums, 'utf8');
  if (!sums.split('\n').some(line => line.trim() === `${config.iso.sha256} *${config.iso.filename}` || line.trim() === `${config.iso.sha256}  ${config.iso.filename}`))
    throw new Error('Pinned ISO hash/filename is absent from the authenticated manifest');
  await download(`${config.iso.baseUrl}${config.iso.filename}`, sourceIso, config.iso.sha256);
  console.log(`Verified original: ${config.iso.filename}\nSHA256 ${config.iso.sha256}`);
  return sourceIso;
}

// Verify an unpacked stock tree against the ISO's own manifest:
// every listed file must exist with the recorded md5. This is the
// gate that prevents a build from silently assembling a partial OS
// (interrupted extraction, partial cleanup, corrupted unpacking).
async function verifyExtractedTree(tree: string): Promise<void> {
  const manifest = path.join(tree, 'md5sum.txt');
  if (!await exists(manifest)) throw new Error(`Unpacked stock tree is incomplete: missing ${manifest}`);
  const lines = (await readFile(manifest, 'utf8')).trim().split('\n').filter(Boolean);
  const entries = lines.map(line => ({md5: line.slice(0, 32), rel: line.slice(34).replace(/^\.\//, '')}));
  let missing = 0;
  let mismatched = 0;
  let checked = 0;
  for (const {md5, rel} of entries) {
    const file = path.join(tree, rel);
    if (!await exists(file)) { missing++; continue; }
    const hash = createHash('md5');
    await new Promise<void>((resolve, reject) => {
      const stream = createReadStream(file);
      stream.on('data', (chunk: string | Buffer) => hash.update(chunk));
      stream.on('end', resolve);
      stream.on('error', reject);
    });
    checked++;
    if (hash.digest('hex') !== md5) mismatched++;
  }
  if (missing || mismatched || checked !== entries.length)
    throw new Error(`Unpacked stock tree failed verification: ${entries.length} entries, ${missing} missing, ${mismatched} md5 mismatch. Remove ${tree} and rerun extract.`);
  console.log(`Verified unpacked stock tree: ${entries.length} files match the ISO manifest.`);
}

export async function extract() {
  await preload();
  const stamp = at('original', 'extracted.json');
  const tree = at('original', 'iso');
  const stampMatches = await exists(stamp)
    && (await readJson<{ sha256: string }>(stamp)).sha256 === config.iso.sha256;
  if (stampMatches) {
    // A stamp alone does not prove the tree is whole (partial
    // cleanup, interrupted extraction): re-verify against the
    // manifest and fall through to a fresh extraction on failure.
    try {
      await verifyExtractedTree(tree);
      return tree;
    } catch (error) {
      console.log(`Unpacked stock tree needs re-extraction: ${(error as Error).message}`);
    }
  }
  const tmp = at('original', 'iso.extracting');
  await rm(tmp, { recursive: true, force: true });
  await mkdir(tmp, { recursive: true });
  await run('xorriso', ['-osirrox', 'on', '-indev', sourceIso, '-extract', '/', tmp]);
  await verifyExtractedTree(tmp);
  await rm(tree, { recursive: true, force: true });
  await rename(tmp, tree);
  await json(stamp, { sha256: config.iso.sha256, completedAt: new Date().toISOString() });
  return tree;
}

export async function build(options: Partial<CliOptions> = {}): Promise<string> {
  await mkdir(at('work'), { recursive: true });
  const lockFile = at('work/build.lock');
  let lock: FileHandle;
  try { lock = await open(lockFile, 'wx'); }
  catch (error) { if ((error as { code?: string }).code === 'EEXIST') throw new Error('A build is already running (work/build.lock).'); throw error; }
  try { return await buildLocked(options); }
  finally { await lock.close(); await rm(lockFile, { force: true }); }
}

async function buildLocked(options: Partial<CliOptions>): Promise<string> {
  let phaseStart = Date.now();
  const phase = (label: string): void => {
    const now = Date.now();
    console.log(`[timing] ${label}: ${((now - phaseStart) / 1000).toFixed(1)}s`);
    phaseStart = now;
  };
  const tree = await extract();
  phase('extract (incl. preload verify)');
  const customized = await customize(tree, options);
  phase('customize roots');
  // Skip re-assembling the ISO when every input that shapes it is
  // unchanged since the last successful build: the customized roots
  // stamp (covers install/UI inputs) plus the assembly inputs here.
  // The stamp pins the previous output by size+mtime, so a replaced
  // or touched ISO file never matches.
  const isoStampFile = at('work', 'iso-stamp.json');
  const isoKeyHash = createHash('sha256');
  const rootsStamp = await readJson<RootsStamp>(path.join(customized, 'completed.json'));
  // completedAt changes on every roots rebuild (incl. --fresh), so a
  // rebuilt-but-equivalent roots set still invalidates the ISO stamp.
  isoKeyHash.update(JSON.stringify(rootsStamp.key));
  isoKeyHash.update(JSON.stringify(rootsStamp.completedAt));
  for (const tracked of ['scripts/iso.ts', 'scripts/media.py', 'config.json']) {
    isoKeyHash.update(tracked);
    isoKeyHash.update(await readFile(at(tracked)));
  }
  const isoKey = isoKeyHash.digest('hex');
  try {
    const isoStamp = JSON.parse(await readFile(isoStampFile, 'utf8'));
    const current = await stat(builtIso);
    if (isoStamp.key === isoKey && isoStamp.size === current.size && isoStamp.mtimeMs === current.mtimeMs) {
      console.log(`[timing] iso assembly skipped (inputs unchanged, output ${isoStamp.sha256})`);
      return builtIso;
    }
    console.log('[timing] iso stamp mismatch, reassembling');
  } catch { /* no stamp yet: assemble */ }
  await mkdir(at('output'), { recursive: true });
  await mkdir(at('work'), { recursive: true });
  const marker = at('work', 'boss.json');
  await json(marker, { name: `BOSS ${releaseVersion}`, source: config.iso.filename, sourceSha256: config.iso.sha256, changes: 'WineHQ Stable (new WoW64), EXE/MSI associations, COOKBOOK UI (CSS/dconf/extensions/BOSS/icons/cursors/wallpapers), BOSS system name and GRUB', roots: await readJson(path.join(customized, 'sources.json')) });
  const temporary = `${builtIso}.part`;
  await rm(temporary, { force: true });
  const mappings = [[path.join(customized, 'casper'), '/casper'], [path.join(customized, 'grub'), '/boot/grub'], [path.join(customized, 'disk-info'), '/.disk/info'], [marker, '/bogdanov-boss.json']];
  // Regenerated Live initrd UUID (extracted by rootfs.sh, required by
  // media.py finish): Casper accepts only a medium whose
  // .disk/casper-uuid-generic matches the initrd's conf/uuid.conf.
  if (await exists(path.join(customized, 'casper-uuid-generic'))) {
    mappings.push([path.join(customized, 'casper-uuid-generic'), '/.disk/casper-uuid-generic']);
  }
  // Refresh changed media checksums; every other source file remains untouched.
  const originalSums = (await readFile(path.join(tree, 'md5sum.txt'), 'utf8')).split('\n').filter(Boolean);
  const checksummed = new Set(originalSums.map(line => line.slice(34).replace(/^\.\//, '/')));
  const sums = originalSums.filter(line => {
    const name = line.slice(34).replace(/^\.\//, '/');
    return line && name !== '/md5sum.txt' && !mappings.some(([, dest]) => name === dest || name.startsWith(`${dest}/`));
  });
  // Rehashing ~20 GB of mapped files every build is wasteful when the
  // customized roots are reused; cache hashes by (path, size, mtimeMs).
  const md5CacheFile = at('work', 'md5cache.json');
  let md5Cache: Record<string, { size: number; mtimeMs: number; md5: string }> = {};
  try { md5Cache = JSON.parse(await readFile(md5CacheFile, 'utf8')) as Record<string, { size: number; mtimeMs: number; md5: string }>; } catch { /* cold cache */ }
  const refreshedCache: Record<string, { size: number; mtimeMs: number; md5: string }> = {};
  for (const [file, dest] of mappings) {
    const files = (await stat(file)).isDirectory()
      ? (await readdir(file, { recursive: true, withFileTypes: true })).filter(entry => entry.isFile()).map(entry => path.join(entry.parentPath, entry.name)) : [file];
    for (const current of files) {
      const name = `${dest}${current === file ? '' : `/${path.relative(file, current)}`}`;
      // Keep upstream omissions for boot images patched by xorriso replay.
      if (dest === '/boot/grub' && !checksummed.has(name)) continue;
      const st = await stat(current);
      const cached = md5Cache[current];
      let md5: string;
      if (cached && cached.size === st.size && cached.mtimeMs === st.mtimeMs) {
        md5 = cached.md5;
      } else {
        const hash = createHash('md5');
        for await (const chunk of createReadStream(current)) hash.update(chunk);
        md5 = hash.digest('hex');
      }
      refreshedCache[current] = { size: st.size, mtimeMs: st.mtimeMs, md5 };
      sums.push(`${md5}  .${name}`);
    }
  }
  await writeFile(md5CacheFile, JSON.stringify(refreshedCache));
  const checksumFile = at('work/md5sum.txt');
  await writeFile(checksumFile, `${sums.join('\n')}\n`);
  phase('md5sum refresh');
  mappings.push([checksumFile, '/md5sum.txt']);
  // xorriso's native replay preserves the source's BIOS/UEFI boot equipment.
  await run('xorriso', ['-indev', sourceIso, '-outdev', temporary, '-boot_image', 'any', 'replay', '-compliance', 'iso_9660_level=3', '-volid', isoVolid, '-rm_r', '/casper', '--', ...mappings.flatMap(([file, dest]) => ['-map', file, dest]), '-commit', '-end']);
  phase('xorriso write');
  const digest = await sha256(temporary);
  await rename(temporary, builtIso);
  await writeFile(`${builtIso}.sha256`, `${digest}  ${path.basename(builtIso)}\n`);
  // Stable "latest" alias: the checksum for the unversioned
  // boss.iso name, so download links and verify instructions
  // never change between releases (the ISO object itself is copied
  // to that name at publication time, see RELEASE.md).
  await writeFile(at('output', 'boss.iso.sha256'), `${digest}  boss.iso\n`);
  const boot = await run('xorriso', ['-indev', builtIso, '-report_el_torito', 'plain', '-report_system_area', 'plain'], { capture: true });
  await writeFile(at('output', 'boot-layout.txt'), boot);
  let gitCommit = 'unknown';
  let gitDirty = true;
  try {
    gitCommit = (await run('git', ['rev-parse', 'HEAD'], { capture: true })).trim();
    gitDirty = (await run('git', ['status', '--porcelain'], { capture: true })).trim().length > 0;
  } catch { /* provenance is best-effort outside a git checkout */ }
  await json(at('output', 'build.json'), { iso: path.basename(builtIso), sha256: digest, source: config.iso.filename, sourceSha256: config.iso.sha256, createdAt: new Date().toISOString(), size: (await stat(builtIso)).size, gitCommit, gitDirty, rootsSha256: Object.fromEntries(Object.entries(rootsStamp.roots ?? {}).map(([name, meta]) => [name, meta.sha256])), scope: `BOSS ${releaseVersion}: Ubuntu Desktop 26.04.1 LTS + WineHQ + assembled COOKBOOK UI; pre-release acceptance pending` });
  phase('sha256+report');
  const builtStat = await stat(builtIso);
  await writeFile(isoStampFile, JSON.stringify({ key: isoKey, sha256: digest, size: builtStat.size, mtimeMs: builtStat.mtimeMs }));
  console.log(`Built: ${builtIso}\nSHA256 ${digest}`);
  return builtIso;
}

export async function checkedBuild() {
  if (!await exists(builtIso) || !await exists(at('output', 'build.json'))) throw new Error('No built ISO. Run npm run build first.');
  const meta = await readJson<BuildManifest>(at('output', 'build.json'));
  if (meta.sourceSha256 !== config.iso.sha256 || await sha256(builtIso) !== meta.sha256) throw new Error('Built ISO does not match its manifest/configuration. Run npm run build.');
  return meta;
}
