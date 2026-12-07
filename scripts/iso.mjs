import { mkdir, open, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { at, config, exists, json, readJson, run, sha256 } from './common.mjs';

export const sourceIso = at('original', config.iso.filename);
export const builtIso = at('output', 'bogdanov-os-poc-amd64.iso');

export async function download(url, file, expected) {
  await mkdir(path.dirname(file), { recursive: true });
  const lockFile = `${file}.lock`;
  let lock;
  try { lock = await open(lockFile, 'wx'); }
  catch (error) {
    if (error.code === 'EEXIST') throw new Error(`Download is locked: ${file}; do not run concurrent downloads. Remove ${lockFile} only after confirming no download is running.`);
    throw error;
  }
  try {
  if (await exists(file)) {
    if (!expected || await sha256(file) === expected) return file;
    throw new Error(`Cached file checksum mismatch: ${file}; remove it explicitly to download again`);
  }
  const temporary = `${file}.part`;
  // curl handles redirects, retries and resumable large downloads without buffering the ISO in RAM.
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
  // Cached signed metadata allows offline rebuilds; the selected release/hash stays pinned.
  for (const filename of ['SHA256SUMS', 'SHA256SUMS.gpg']) {
    if (await exists(at('original', filename))) continue;
    const tmp = at('original', `${filename}.download`);
    await run('curl', ['--fail', '--location', '--retry', '2', '--silent', '--show-error', `${config.iso.baseUrl}${filename}`, '-o', tmp]);
    await rename(tmp, at('original', filename));
  }
  const verified = await run('gpgv', ['--status-fd', '1', '--keyring', config.iso.keyring, at('original', 'SHA256SUMS.gpg'), at('original', 'SHA256SUMS')], { capture: true });
  if (!verified.split('\n').some(line => line.startsWith(`[GNUPG:] VALIDSIG ${config.iso.signingFingerprint} `)))
    throw new Error('Checksum manifest was not signed by the pinned Ubuntu CD Image key');
  const sums = await readFile(at('original', 'SHA256SUMS'), 'utf8');
  if (!sums.split('\n').some(line => line.trim() === `${config.iso.sha256} *${config.iso.filename}` || line.trim() === `${config.iso.sha256}  ${config.iso.filename}`))
    throw new Error('Pinned ISO hash/filename is absent from the authenticated manifest');
  await download(`${config.iso.baseUrl}${config.iso.filename}`, sourceIso, config.iso.sha256);
  console.log(`Verified original: ${config.iso.filename}\nSHA256 ${config.iso.sha256}`);
  return sourceIso;
}

export async function extract() {
  await preload();
  const stamp = at('original', 'extracted.json');
  const tree = at('original', 'iso');
  if (await exists(stamp) && await exists(tree) && (await readJson(stamp)).sha256 === config.iso.sha256) return tree;
  const tmp = at('original', 'iso.extracting');
  await rm(tmp, { recursive: true, force: true });
  await mkdir(tmp, { recursive: true });
  await run('xorriso', ['-osirrox', 'on', '-indev', sourceIso, '-extract', '/', tmp]);
  await rm(tree, { recursive: true, force: true });
  await rename(tmp, tree);
  await json(stamp, { sha256: config.iso.sha256, completedAt: new Date().toISOString() });
  return tree;
}

export async function build() {
  const tree = await extract();
  await mkdir(at('output'), { recursive: true });
  await mkdir(at('work'), { recursive: true });
  const marker = at('work', 'poc.json');
  await json(marker, { name: 'Bogdanov OS PoC', source: config.iso.filename, sourceSha256: config.iso.sha256, changes: 'media marker only; upstream root filesystem unchanged' });
  const temporary = `${builtIso}.part`;
  await rm(temporary, { force: true });
  // Derive boot flags from this exact authenticated image, including its appended EFI partition.
  // shlex parses quoting as data; no generated text is ever evaluated by a shell.
  const recipe = await run('xorriso', ['-indev', sourceIso, '-report_el_torito', 'as_mkisofs'], { capture: true });
  const bootArgs = JSON.parse(await run('python3', ['-c', 'import json,shlex,sys; print(json.dumps(shlex.split(sys.argv[1])))', recipe], { capture: true }));
  if (!bootArgs.includes('-b') || !bootArgs.includes('-e')) throw new Error('Expected BIOS and EFI boot recipe is missing');
  await run('xorriso', ['-as', 'mkisofs', '-iso-level', '3', '-r', '-J', '-o', temporary, ...bootArgs, tree, '-graft-points', `bogdanov-poc.json=${marker}`]);
  const digest = await sha256(temporary);
  await rename(temporary, builtIso);
  await writeFile(`${builtIso}.sha256`, `${digest}  ${path.basename(builtIso)}\n`);
  const boot = await run('xorriso', ['-indev', builtIso, '-report_el_torito', 'plain', '-report_system_area', 'plain'], { capture: true });
  await writeFile(at('output', 'boot-layout.txt'), boot);
  await json(at('output', 'build.json'), { iso: path.basename(builtIso), sha256: digest, source: config.iso.filename, sourceSha256: config.iso.sha256, createdAt: new Date().toISOString(), size: (await stat(builtIso)).size, scope: 'PoC media round-trip, not full MVP' });
  console.log(`Built: ${builtIso}\nSHA256 ${digest}`);
  return builtIso;
}

export async function checkedBuild() {
  if (!await exists(builtIso) || !await exists(at('output', 'build.json'))) throw new Error('No built ISO. Run npm run build first.');
  const meta = await readJson(at('output', 'build.json'));
  if (meta.sourceSha256 !== config.iso.sha256 || await sha256(builtIso) !== meta.sha256) throw new Error('Built ISO does not match its manifest/configuration. Run npm run build.');
  return meta;
}

export async function checkPayload() {
  const meta = await checkedBuild();
  const payload = at('work', 'check-payload.squashfs');
  await rm(payload, { force: true });
  await run('xorriso', ['-osirrox', 'on', '-indev', builtIso, '-extract', '/casper/filesystem.squashfs', payload], { capture: true });
  const [before, after] = await Promise.all([sha256(at('original', 'iso', 'casper', 'filesystem.squashfs')), sha256(payload)]);
  await rm(payload, { force: true });
  if (before !== after) throw new Error('Upstream root filesystem contents changed during ISO rebuild');
  const boot = await readFile(at('output', 'boot-layout.txt'), 'utf8');
  if (!boot.includes('BIOS') || !boot.includes('UEFI')) throw new Error('BIOS/UEFI boot entries are missing');
  await rm(at('work', 'extracted-poc.json'), { force: true });
  await run('xorriso', ['-osirrox', 'on', '-indev', builtIso, '-extract', '/bogdanov-poc.json', at('work', 'extracted-poc.json')], { capture: true });
  const marker = await readJson(at('work', 'extracted-poc.json'));
  if (marker.sourceSha256 !== config.iso.sha256) throw new Error('ISO marker has wrong source identity');
  await json(at('output', 'iso-test.json'), { status: 'PASS', isoSha256: meta.sha256, tests: ['output checksum', 'BIOS and UEFI boot records', 'upstream squashfs contents unchanged', 'PoC marker extracted from rebuilt ISO'], checkedAt: new Date().toISOString() });
  return meta;
}
