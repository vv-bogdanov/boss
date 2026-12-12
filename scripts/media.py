"""Read stock Casper sources and emit layered filesystems for the remaster.

The Bogdanov images form one dot-separated chain by prepending
'bogdanov-' to the stock leaf name: bogdanov-minimal (full base),
bogdanov-minimal.standard (delta over the base) and
bogdanov-minimal.standard.live (delta over standard). Casper and the
installer resolve such chains by stripping the last dot segment
repeatedly, exactly like the stock minimal[.standard[.live]] chain.
"""
from pathlib import Path
import json
import re
import shutil
import sys
import yaml

source = Path('/source')
work = Path('/work')
catalog = yaml.safe_load((source / 'casper/install-sources.yaml').read_text())
sources = catalog['sources'] if isinstance(catalog, dict) else catalog

if sys.argv[1] == 'prepare':
    if not isinstance(sources, list) or not sources:
        raise RuntimeError('Unsupported install-sources format')
    leaves = []
    for entry in sources:
        if entry['type'] not in ('fsimage', 'fsimage-layered'):
            raise RuntimeError(f"Unsupported source: {entry['type']}")
        if not re.fullmatch(r'[a-zA-Z0-9_.-]+\.squashfs', entry['path']):
            raise RuntimeError('Unexpected source path')
        leaves.append(entry['path'].removesuffix('.squashfs'))
    grub_text = '\n'.join(p.read_text() for p in (source / 'boot/grub').rglob('*.cfg'))
    live = set(re.findall(r'layerfs-path=([a-zA-Z0-9_.-]+)\.squashfs', grub_text))
    if not live:
        live = {p.name.removesuffix('.squashfs') for p in (source / 'casper').glob('*.live.squashfs')}
    if len(live) != 1:
        raise RuntimeError(f'Expected one Casper Live root, found {live}')
    live_leaf = live.pop()
    if live_leaf not in leaves:
        leaves.append(live_leaf)
    # Parents before children so rootfs.sh emits the chain in order:
    # base full image first, then the standard and live deltas.
    leaves.sort(key=lambda leaf: (leaf.count('.'), leaf))
    roots = {'bogdanov-' + leaf: leaf for leaf in leaves}
    layers = set()
    for leaf in roots.values():
        while True:
            if not (source / f'casper/{leaf}.squashfs').is_file():
                raise RuntimeError(f'Missing parent layer {leaf}')
            layers.add(leaf)
            if '.' not in leaf: break
            leaf = leaf.rsplit('.', 1)[0]
    (work / 'roots.txt').write_text(''.join(f'{kind} {leaf}\n' for kind, leaf in roots.items()))
    (work / 'layers.txt').write_text('\n'.join(sorted(layers)) + '\n')
    (work / 'sources.json').write_text(json.dumps({'installed': sources, 'roots': roots}, indent=2) + '\n')
elif sys.argv[1] == 'finish':
    grub_text = '\n'.join(p.read_text() for p in (source / 'boot/grub').rglob('*.cfg'))
    live = set(re.findall(r'layerfs-path=([a-zA-Z0-9_.-]+)\.squashfs', grub_text))
    if not live:
        live = {p.name.removesuffix('.squashfs') for p in (source / 'casper').glob('*.live.squashfs')}
    if len(live) != 1:
        raise RuntimeError(f'Expected one Casper Live root, found {live}')
    live_image = 'bogdanov-' + live.pop() + '.squashfs'
    # Preserve upstream variants, including enhanced-secureboot, unchanged.
    # The Bogdanov chain replaces the three full roots with one full
    # base image plus standard/live deltas over it. Dead stock layers are
    # pruned (user decision 2026-12-11): the stock live delta and the
    # per-language pruning layers are unused now (GRUB points at the
    # Bogdanov live layer and the roots retain all languages), while the
    # stock minimal/minimal.standard parents stay for the retained
    # enhanced-secureboot variations.
    langs = {'de', 'en', 'es', 'fr', 'it', 'pt', 'ru', 'zh', 'no-languages'}
    for entry in sources:
        langs.update(lang for lang in entry.get('preinstalled_langs', []) if lang)
    live_leaf = live_image.removeprefix('bogdanov-').removesuffix('.squashfs')
    def dead_layer(name):
        stem = name
        for suffix in ('.squashfs', '.manifest.full', '.manifest', '.size'):
            if stem.endswith(suffix):
                stem = stem.removesuffix(suffix)
                break
        parts = stem.split('.')
        if 'enhanced-secureboot' in parts:
            return False
        if stem == live_leaf or stem.startswith(live_leaf + '.'):
            return True
        return parts[0] == 'minimal' and len(parts) >= 2 and parts[-1] in langs
    for item in (source / 'casper').iterdir():
        if dead_layer(item.name):
            continue
        if item.is_dir(): shutil.copytree(item, work / 'casper' / item.name)
        else: shutil.copy2(item, work / 'casper' / item.name)
    regenerated_initrd = work / 'initrd-boss.img'
    if regenerated_initrd.is_file():
        # The regenerated initrd carries a fresh Casper UUID (see
        # rootfs.sh); iso.ts maps casper-uuid-generic onto
        # /.disk/casper-uuid-generic so Casper accepts this medium.
        # Without the sync the stock UUID rejects our initrd.
        if not (work / 'casper-uuid-generic').is_file():
            raise RuntimeError('Regenerated initrd present but casper-uuid-generic missing (rootfs.sh extracts it from the initrd)')
        shutil.copy2(regenerated_initrd, work / 'casper' / 'initrd')
    for entry in sources:
        original = entry['path']
        kind = 'bogdanov-' + original.removesuffix('.squashfs')
        entry['path'] = kind + '.squashfs'
        entry['size'] = int((work / f'casper/{kind}.size').read_text())
        # The layered roots retain all languages. Skip upstream language-pruning
        # layers, which also contain an older dpkg database without Wine.
        entry['preinstalled_langs'] = []
        for variation in entry.get('variations', {}).values():
            if variation['path'] == original:
                variation['path'] = entry['path']
                variation['size'] = entry['size']
    (work / 'casper/install-sources.yaml').write_text(yaml.safe_dump(catalog, sort_keys=False, allow_unicode=True))
    shutil.rmtree(work / 'grub', ignore_errors=True)
    shutil.copytree(source / 'boot/grub', work / 'grub')
    for cfg in (work / 'grub').rglob('*.cfg'):
        text = cfg.read_text()
        text = re.sub(r'layerfs-path=[a-zA-Z0-9_.-]+\.squashfs', f'layerfs-path={live_image}', text)
        text = re.sub(r'(\blinux\s+/casper/vmlinuz\s+)(?![^\n]*layerfs-path=)', rf'\1layerfs-path={live_image} ', text)
        # Casper derives live HOST/USERNAME from the first word of .disk/info
        # (flavour); pin the identity explicitly so media branding text
        # cannot change it. The live user is BOSS (user decision
        # 2026-12-12); hostname stays ubuntu.
        if 'hostname=ubuntu' not in text:
            text = text.replace(f'layerfs-path={live_image}', f'layerfs-path={live_image} hostname=ubuntu username=BOSS userfullname=BOSS')
        # Menu entries use the short codename BOSS (user decision
        # 2026-12-10), like stock entries use the short name Ubuntu.
        text = text.replace('Try or Install Ubuntu', 'Try or Install BOSS')
        text = text.replace('Ubuntu (safe graphics)', 'BOSS (safe graphics)')
        cfg.write_text(text)
    # Keep the stock .disk/info verbatim: ubuntu-desktop-bootstrap parses
    # it (flavour/disk-info format) and a custom first line makes the
    # installer fail with a generic error page (verified 2026-12-10 by
    # bind-mounting the stock text in a running guest). Branding the
    # installer name is part of the deferred rebranding work.
    (work / 'disk-info').write_bytes((source / '.disk' / 'info').read_bytes())
else:
    raise RuntimeError('Expected prepare or finish')
