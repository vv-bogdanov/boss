import { readdir, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { at, exists, run, type CliOptions } from './common.ts';

// Disk hygiene for the (gitignored) build/VM trees. The tracked repo
// is small; unchecked local trees are what bloat the checkout.
// Default run is a dry report; pass --yes to actually delete.
// Groups (largest first):
//   build   - work/rootfs build tree incl. retained snapshots
//             (next build becomes a full one: keep = faster rebuilds).
//   archives- vm/*.previous* disks from --fresh starts (retention now
//             keeps one per profile in vm.ts; leftovers are swept here).
//   output  - superseded ISOs under output/ (the current release ISO
//             is kept; release artifacts also live on GitHub/R2).
//   caches  - work apt/ui caches, node_modules, ~/.cache entries we own.
//   extracted - original/iso unpacked tree (recreated by `npm run extract`).
// Nothing tracked is touched. Test fixtures under vm/tests/ and the
// visual acceptance VM (vm/desktop) are left alone; remove them by
// hand if disk pressure demands it.

interface Group {
  name: string;
  note: string;
}

const groups: Group[] = [
  { name: 'build', note: 'retained root snapshots; deleting makes the next build full' },
  { name: 'archives', note: '*.previous* VM disks only (one per profile is kept by vm.ts)' },
  { name: 'output-isos', note: 'superseded *.iso in output/ (current release ISO kept)' },
  { name: 'caches', note: 'apt/ui caches + work debris' },
  { name: 'extracted', note: 'stock ISO + unpacked tree; recreated by preload/extract' },
];

async function sizeOf(p: string): Promise<number> {
  try {
    if (!(await exists(p))) return 0;
    const out = await run('du', ['-sb', '--apparent-size', p], { capture: true });
    return Number(out.split(/\s+/)[0]) || 0;
  } catch {
    return 0;
  }
}

function fmt(bytes: number): string {
  if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(1)} GB`;
  if (bytes >= 1e6) return `${(bytes / 1e6).toFixed(0)} MB`;
  if (bytes >= 1e3) return `${(bytes / 1e3).toFixed(0)} KB`;
  return `${bytes} B`;
}

async function removeTree(p: string): Promise<boolean> {
  try {
    await rm(p, { recursive: true, force: true });
    return true;
  } catch {
    // Root-owned files from container builds (prev-root symlinks and
    // the xorriso-extracted tree) need elevated removal; the user is
    // asked once here rather than failing halfway.
    await run('sudo', ['rm', '-rf', '--', p]);
    return true;
  }
}

export async function cleanVm(options: Partial<CliOptions> = {}): Promise<void> {
  const apply = Boolean(options.yes);
  console.log(apply ? 'clean: deleting selected trees' : 'clean: dry run (pass --yes to delete)');
  let total = 0;

  // build: the whole work/rootfs tree is regenerable.
  {
    const p = at('work', 'rootfs');
    const size = await sizeOf(p);
    total += size;
    console.log(`  [${apply ? 'rm' : 'dry'}] build        ${fmt(size).padStart(8)}  ${p} — ${groups[0].note}`);
    if (apply && await exists(p)) await removeTree(p);
  }

  // archives: every *.previous* (and legacy *.previous-<ts>) under vm/.
  {
    const vmDir = at('vm');
    let size = 0;
    const victims: string[] = [];
    if (await exists(vmDir)) {
      for (const entry of await readdir(vmDir, { withFileTypes: true })) {
        if (entry.name.includes('.previous')) {
          victims.push(path.join(vmDir, entry.name));
          size += await sizeOf(path.join(vmDir, entry.name));
        }
      }
    }
    total += size;
    console.log(`  [${apply ? 'rm' : 'dry'}] archives     ${fmt(size).padStart(8)}  ${victims.length} VM archive(s) under ${vmDir}`);
    if (apply) for (const v of victims) await removeTree(v);
  }

  // output-isos: keep only the newest *.iso (by mtime).
  {
    const outDir = at('output');
    let size = 0;
    const victims: string[] = [];
    if (await exists(outDir)) {
      const entries = await readdir(outDir, { withFileTypes: true });
      const isos = entries.filter(e => e.isFile() && e.name.endsWith('.iso'));
      const withTimes = await Promise.all(isos.map(async e => ({
        name: e.name,
        p: path.join(outDir, e.name),
        mtime: (await stat(path.join(outDir, e.name))).mtimeMs,
      })));
      withTimes.sort((a, b) => b.mtime - a.mtime);
      for (const iso of withTimes.slice(1)) {
        victims.push(iso.p);
        size += (await stat(iso.p)).size;
      }
      if (withTimes[0]) console.log(`  [keep]            newest ISO ${withTimes[0].name}`);
    }
    total += size;
    console.log(`  [${apply ? 'rm' : 'dry'}] output-isos  ${fmt(size).padStart(8)}  superseded ISOs under ${outDir}`);
    if (apply) for (const v of victims) await rm(v, { force: true });
  }

  // caches: known regenerable caches under work/ and at the root.
  {
    const targets = [
      at('work', 'ui-cache'),
      at('work', 'apt-archives'),
      at('work', 'apt-lists'),
      at('work', 'initrd-inspect'),
      at('node_modules'),
    ];
    let size = 0;
    const present: string[] = [];
    for (const t of targets) {
      if (await exists(t)) {
        present.push(t);
        size += await sizeOf(t);
      }
    }
    total += size;
    console.log(`  [${apply ? 'rm' : 'dry'}] caches       ${fmt(size).padStart(8)}  ${present.length} cache tree(s)`);
    if (apply) for (const t of present) await removeTree(t);
  }

  // extracted: unpacked stock ISO + the downloaded ISO itself. Both
  // are recreated by preload/extract at build time; the project is
  // paused, so keeping 12 GB of re-downloadable identical content is
  // pointless. Use after a final verified build.
  {
    const dir = at('original', 'iso');
    const isos = [at('original'), at('original', 'ubuntu-26.04.1-desktop-amd64.iso')];
    let size = await sizeOf(dir);
    if (await exists(isos[1])) size += (await stat(isos[1])).size;
    total += size;
    console.log(`  [${apply ? 'rm' : 'dry'}] extracted    ${fmt(size).padStart(8)}  stock ISO + unpacked tree — ${groups[4].note}`);
    if (apply) {
      if (await exists(dir)) await removeTree(dir);
      await rm(isos[1], { force: true });
      await rm(path.join(isos[0], 'extracted.json'), { force: true });
    }
  }

  console.log(`clean: ${apply ? 'removed' : 'would remove'} ${fmt(total)}`);
  if (!apply) console.log('clean: rerun with --yes to delete');
}
