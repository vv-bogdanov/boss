"""Read stock Casper sources and emit full filesystems for the PoC remaster."""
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
    roots = {}
    for entry in sources:
        if entry['type'] not in ('fsimage', 'fsimage-layered'):
            raise RuntimeError(f"Unsupported source: {entry['type']}")
        if not re.fullmatch(r'[a-zA-Z0-9_.-]+\.squashfs', entry['path']):
            raise RuntimeError('Unexpected source path')
        roots['bogdanov-' + entry['id']] = entry['path'].removesuffix('.squashfs')
    grub_text = '\n'.join(p.read_text() for p in (source / 'boot/grub').rglob('*.cfg'))
    live = set(re.findall(r'layerfs-path=([a-zA-Z0-9_.-]+)\.squashfs', grub_text))
    if not live:
        live = {p.name.removesuffix('.squashfs') for p in (source / 'casper').glob('*.live.squashfs')}
    if len(live) != 1:
        raise RuntimeError(f'Expected one Casper Live root, found {live}')
    roots['bogdanov-live'] = live.pop()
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
    # Preserve upstream variants, including enhanced-secureboot, unchanged.
    # PoC custom filesystems are separate, unambiguous single-layer images.
    for item in (source / 'casper').iterdir():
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
        kind = 'bogdanov-' + entry['id']
        original = entry['path']
        entry['path'] = kind + '.squashfs'
        entry['size'] = int((work / f'casper/{kind}.size').read_text())
        # The full root retains all languages. Skip upstream language-pruning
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
        text = re.sub(r'layerfs-path=[a-zA-Z0-9_.-]+\.squashfs', 'layerfs-path=bogdanov-live.squashfs', text)
        text = re.sub(r'(\blinux\s+/casper/vmlinuz\s+)(?![^\n]*layerfs-path=)', r'\1layerfs-path=bogdanov-live.squashfs ', text)
        # Casper derives live HOST/USERNAME from the first word of .disk/info
        # (flavour); pin the stock ubuntu identity explicitly so media
        # branding text cannot change the live user/hostname.
        if 'hostname=ubuntu' not in text:
            text = text.replace('layerfs-path=bogdanov-live.squashfs', 'layerfs-path=bogdanov-live.squashfs hostname=ubuntu username=ubuntu')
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
