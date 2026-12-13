// Post-build verification for the built ISO: artifact integrity,
// boot layout, media branding files, and content checks inside the
// Live squashfs. Usage: npm run verify [-- /path/to/other.iso]
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { at, exists, parseKeyValues, pngDims, readJson, run, sha256 } from './common.ts';
import { builtIso, isoVolid, sourceIso, type BuildManifest } from './iso.ts';

const isoPath = process.argv[2] ? path.resolve(process.argv[2]) : builtIso;
const tmp = at('work', 'verify-tmp');
let total = 0;
let failures = 0;
function check(name: string, ok: boolean, detail = ''): void {
  total++;
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
}
async function hashStream(file: string, algo: string): Promise<string> {
  const hash = createHash(algo);
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}
// The Live root is a dot-chain of three squashfs layers (base full
// image plus standard/live deltas); reading a file tries the top layer
// first and falls through to the parents, like Casper's overlay mount.
const layerFiles = ['bogdanov-minimal.squashfs', 'bogdanov-minimal.standard.squashfs', 'bogdanov-minimal.standard.live.squashfs'];
let layerPaths: string[] = [];
function catSquash(_squash: string, inner: string): Buffer {
  let lastError: unknown = null;
  for (const layer of [...layerPaths].reverse()) {
    const result = spawnSync('unsquashfs', ['-cat', layer, inner], { maxBuffer: 64 * 1024 * 1024 });
    if (result.status === 0) return result.stdout as Buffer;
    lastError = new Error(`unsquashfs -cat ${layer} ${inner} exited ${result.status}`);
  }
  throw lastError ?? new Error(`layered squashfs not extracted yet: ${inner}`);
}
try {
  const manifestPath = at('output', 'build.json');
  const manifest: BuildManifest | null = await exists(manifestPath) ? await readJson<BuildManifest>(manifestPath) : null;
  check('build.json manifest exists', !!manifest);
  if (manifest) {
    const actual = await sha256(isoPath);
    check('ISO SHA-256 matches build.json', actual === manifest.sha256, actual.slice(0, 12));
    const stablePath = at('output', 'bogdanov-os.iso.sha256');
    const stable = await exists(stablePath) ? (await readFile(stablePath, 'utf8')).trim() : '';
    check('stable bogdanov-os.iso.sha256 alias', stable === `${actual}  bogdanov-os.iso`, stable.slice(0, 20));
  }

  for (const [label, file] of [['built', isoPath], ['source', sourceIso]]) {
    const report = await run('xorriso', ['-indev', file, '-report_el_torito', 'plain'], { capture: true });
    const boots = report.match(/El Torito boot img/g) ?? [];
    check(`El Torito ${label} platforms`, boots.length === 2 && report.includes('BIOS') && report.includes('UEFI'), `${boots.length} images`);
    if (label === 'built') {
      const pvd = await run('xorriso', ['-indev', file, '-pvd_info'], { capture: true });
      check('built volume id', new RegExp(`Volume Id\\s*: ${isoVolid}`).test(pvd));
    }
  }

  await rm(tmp, { recursive: true, force: true });
  await mkdir(tmp, { recursive: true });
  layerPaths = layerFiles.map(file => path.join(tmp, file));
  await run('xorriso', ['-osirrox', 'on', '-indev', isoPath,
    '-extract', '/.disk/info', path.join(tmp, 'disk-info'),
    '-extract', '/boot/grub/grub.cfg', path.join(tmp, 'grub.cfg'),
    ...layerFiles.flatMap(file => ['-extract', `/casper/${file}`, path.join(tmp, file)]),
    '-extract', '/casper/initrd', path.join(tmp, 'initrd.img'),
    '-extract', '/.disk/casper-uuid-generic', path.join(tmp, 'casper-uuid-generic'),
    '-extract', '/md5sum.txt', path.join(tmp, 'md5sum.txt')]);
  await run('xorriso', ['-osirrox', 'on', '-indev', sourceIso,
    '-extract', '/.disk/info', path.join(tmp, 'disk-info-stock')]);

  check('.disk/info identical to stock (installer parser)',
    (await readFile(path.join(tmp, 'disk-info'))).equals(await readFile(path.join(tmp, 'disk-info-stock'))));
  const grub = await readFile(path.join(tmp, 'grub.cfg'), 'utf8');
  check('GRUB entries are BOSS', grub.includes('Try or Install BOSS') && grub.includes('BOSS (safe graphics)') && !grub.includes('Try or Install Ubuntu'));
  check('GRUB pins live BOSS user', grub.includes('hostname=ubuntu username=BOSS userfullname=BOSS'));

  const casperListing = await run('xorriso', ['-indev', isoPath, '-lsdl', '/casper/*.squashfs'], { capture: true });
  const casperNames = new Set([...casperListing.matchAll(/'\/casper\/([^']+)'/g)].map(match => match[1] as string));
  check('dead stock layers pruned (stock live delta + language layers)',
    !casperNames.has('minimal.standard.live.squashfs') && !casperNames.has('minimal.en.squashfs') && !casperNames.has('minimal.standard.en.squashfs'));
  check('stock parents retained for enhanced-secureboot variations',
    casperNames.has('minimal.squashfs') && casperNames.has('minimal.standard.squashfs') && casperNames.has('minimal.enhanced-secureboot.squashfs') && casperNames.has('minimal.standard.enhanced-secureboot.squashfs'));

  const squash = path.join(tmp, 'bogdanov-minimal.standard.live.squashfs');
  for (const file of layerFiles) {
    const expected = manifest?.rootsSha256?.[file];
    if (expected) check(`${file} SHA-256 vs manifest`, await sha256(path.join(tmp, file)) === expected);
  }
  const md5sums = await readFile(path.join(tmp, 'md5sum.txt'), 'utf8');
  const md5line = md5sums.split('\n').find(line => line.includes('./casper/bogdanov-minimal.standard.live.squashfs'));
  check('md5sum.txt entry for live layer', !!md5line && await hashStream(squash, 'md5') === md5line.slice(0, 32));

  const initrdOut = path.join(tmp, 'initrd-out');
  await mkdir(initrdOut, { recursive: true });
  await run('unmkinitramfs', [path.join(tmp, 'initrd.img'), initrdOut]);
  const bossPngHash = createHash('sha256').update(catSquash(squash, 'usr/share/pixmaps/boss-logo-text-dark.png')).digest('hex');
  const initrdWatermark = await readFile(path.join(initrdOut, 'usr/share/pixmaps/ubuntu-logo-text-dark.png'));
  check('initrd Plymouth watermark is BOSS', createHash('sha256').update(initrdWatermark).digest('hex') === bossPngHash);
  const fallbackHash = createHash('sha256').update(catSquash(squash, 'usr/share/plymouth/themes/spinner/bgrt-fallback.png')).digest('hex');
  const initrdFallback = await readFile(path.join(initrdOut, 'usr/share/plymouth/themes/spinner/bgrt-fallback.png'));
  check('initrd Plymouth fallback is BOSS', createHash('sha256').update(initrdFallback).digest('hex') === fallbackHash);
  const initrdUuid = (await readFile(path.join(initrdOut, 'conf/uuid.conf'))).toString().trim();
  const mediumUuid = (await readFile(path.join(tmp, 'casper-uuid-generic'))).toString().trim();
  check('casper uuid sync (initrd conf/uuid.conf == .disk/casper-uuid-generic)', initrdUuid === mediumUuid && initrdUuid.length > 0, initrdUuid.slice(0, 8));

  const osRelease = parseKeyValues(catSquash(squash, 'etc/os-release').toString());
  check('os-release NAME/PRETTY/VERSION', osRelease.NAME === 'Bogdanov OS' && osRelease.PRETTY_NAME === 'Bogdanov OS Suite (BOSS)' && osRelease.VERSION === '26.04.1 LTS (BOSS)');
  check('os-release technical ids retained', osRelease.VERSION_CODENAME === 'resolute' && osRelease.ID === 'ubuntu' && osRelease.LOGO === 'boss-logo');

  const override = catSquash(squash, 'usr/share/glib-2.0/schemas/99_bogdanov.gschema.override').toString();
  check('schema override wallpapers+login logo', override.includes('bogdanov-wallpaper-light.jpg') && override.includes('bogdanov-wallpaper-dark.jpg') && override.includes("logo='/usr/share/pixmaps/boss-logo-text-dark.svg'"));
  check('schema override terminal palette is gnome', override.includes('[org.gnome.Ptyxis.Profile]') && override.includes("palette='gnome'"));
  const unattended = catSquash(squash, 'etc/apt/apt.conf.d/90-bogdanov-unattended-upgrades').toString();
  // biome-ignore lint/suspicious/noTemplateCurlyInString: the ${...} text is a literal apt pattern from the drop-in, not a JS template.
  check('unattended upgrades cover WineHQ and updates pocket', unattended.includes("${distro_id}:${distro_codename}-updates") && unattended.includes('dl.winehq.org:${distro_codename}'));
  check('schema override fonts are Noto', override.includes("font-name='Noto Sans 11'") && override.includes("monospace-font-name='Noto Sans Mono 11'"));

  const uiManifest = catSquash(squash, 'usr/share/bogdanov-os/ui.txt').toString();
  const shortcutEmblem = await readFile(at('assets/icons/emblem-symbolic-link.svg'));
  for (const theme of ['Win11', 'Win11-dark']) {
    check(`shortcut emblem ${theme} matches project SVG`,
      catSquash(squash, `usr/share/icons/${theme}/emblems/16/emblem-symbolic-link.svg`).equals(shortcutEmblem));
  }
  const manifestVersions = new Map<string, number>();
  for (const line of uiManifest.split('\n')) {
    const match = line.match(/^extension\t(\S+) (\d+) \(EGO tag/);
    if (match) manifestVersions.set(match[1] as string, Number(match[2]));
  }
  check('ui manifest records EGO pins', manifestVersions.size === 3, `${manifestVersions.size} entries`);
  for (const uuid of ['arcmenu@arcmenu.com', 'just-perfection-desktop@just-perfection', 'all-in-one-clipboard@NiffirgkcaJ.github.com']) {
    const want = manifestVersions.get(uuid);
    const meta = JSON.parse(catSquash(squash, `usr/share/gnome-shell/extensions/${uuid}/metadata.json`).toString());
    check(`extension ${uuid} v${want}`, want !== undefined && meta.version === want);
  }
  const bossMeta = JSON.parse(catSquash(squash, 'usr/share/gnome-shell/extensions/boss@bogdanov-os/metadata.json').toString());
  check('BOSS extension present', bossMeta.uuid === 'boss@bogdanov-os');
  check('BOSS run dialog helper present', catSquash(squash, 'usr/libexec/boss-run-dialog').toString().includes('--self-test'));
  check('OpenCode Desktop entry present', catSquash(squash, 'usr/share/applications/ai.opencode.desktop.desktop').toString().includes('Exec=/opt/OpenCode/ai.opencode'));
  check('OpenCode pinned on dock', catSquash(squash, 'etc/dconf/db/local.d/00-bogdanov-ui').toString().includes('ai.opencode.desktop.desktop'));
  for (const msi of ['usr/share/wine/mono/wine-mono-11.3.0-x86.msi', 'usr/share/wine/gecko/wine-gecko-2.47.4-x86_64.msi', 'usr/share/wine/gecko/wine-gecko-2.47.4-x86.msi']) {
    const listing = spawnSync('unsquashfs', ['-l', layerPaths[0] as string, msi], { encoding: 'utf8' });
    check(`wine component ${msi.split('/').pop()} in image`, listing.status === 0 && listing.stdout.includes(msi));
  }
  for (const wrapper of ['boss-alias-notice', 'taskmgr', 'cmd', 'cmd.exe', 'explorer', 'notepad', 'regedit', 'control', 'diskmgmt.msc', 'appwiz.cpl', 'tracert', 'ipconfig', 'dir', 'cls', 'copy', 'move', 'ren', 'md', 'rd', 'findstr', 'where', 'ver', 'path', 'tasklist', 'calc', 'edit', 'del', 'erase', 'netstat', 'route', 'arp']) {
    const body = catSquash(squash, `usr/local/bin/${wrapper}`).toString();
    check(`wrapper ${wrapper} in ISO`, body.startsWith('#!/bin/sh'));
  }
  for (const wrapper of ['calc', 'edit']) {
    check(`gui alias ${wrapper} marker in ISO`, catSquash(squash, `usr/local/bin/${wrapper}`).toString().includes('# boss-gui-alias'));
  }
  check('AIO GPL LICENSE installed', catSquash(squash, 'usr/share/gnome-shell/extensions/all-in-one-clipboard@NiffirgkcaJ.github.com/LICENSE').toString().includes('GNU GENERAL PUBLIC LICENSE'));

  const diverted = catSquash(squash, 'usr/share/pixmaps/ubuntu-logo-text-dark.svg');
  const sourceHash = createHash('sha256').update(await readFile(at('overlay/usr/share/pixmaps/boss-logo-text-dark.svg'))).digest('hex');
  check('diverted ubuntu-logo-text-dark.svg == boss source', createHash('sha256').update(diverted).digest('hex') === sourceHash);
  check('pixmaps diversions registered', catSquash(squash, 'var/lib/dpkg/diversions').toString().includes('ubuntu-logo-text-dark.svg.bogdanov-stock'));

  for (const [file, want] of [
    ['usr/share/icons/Yaru/256x256/places/distributor-logo.png', [256, 256]],
    ['usr/share/pixmaps/boss-logo-text.png', [187, 72]],
    ['usr/share/pixmaps/boss-logo-text-dark.png', [187, 72]],
    ['usr/share/plymouth/themes/spinner/bgrt-fallback.png', [128, 128]],
  ] as Array<[string, [number, number]]>) {
    const dims = pngDims(catSquash(squash, file));
    check(`PNG ${file} ${want[0]}x${want[1]}`, dims?.[0] === want[0] && dims?.[1] === want[1], dims ? dims.join('x') : 'bad png');
  }
  for (const file of ['usr/share/backgrounds/bogdanov-wallpaper-light.jpg', 'usr/share/backgrounds/bogdanov-wallpaper-dark.jpg']) {
    const head = catSquash(squash, file).subarray(0, 2);
    check(`wallpaper JPEG ${file.split('/').pop()}`, head[0] === 0xff && head[1] === 0xd8);
  }

} catch (error) {
  check(`verification completed (${(error as Error).message})`, false);
} finally {
  await rm(tmp, { recursive: true, force: true });
}
console.log(`[verify] ${total - failures}/${total} checks passed`);
process.exitCode = failures ? 1 : 0;
