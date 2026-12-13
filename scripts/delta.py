#!/usr/bin/env python3
"""Build an overlay delta directory: CHILD merged over PARENT.

Usage: delta.py PARENT CHILD DELTA

DELTA (created empty when missing) receives every file, symlink or
special node whose content or metadata differs between PARENT and
CHILD, plus character-device 0,0 whiteouts for paths present in
PARENT but deleted in CHILD. Mounting DELTA over PARENT (overlayfs
lowerdir order: DELTA above PARENT) reproduces CHILD.

Both trees are merged views; whiteouts never appear in them. Top
level dev/proc/sys/run/tmp are excluded, matching the squashfs
excludes in rootfs.sh. Creating whiteout device nodes needs root
(the builder container runs as root); without the privilege a loud
fallback file is written so unprivileged smoke tests still exercise
the change detection.
"""
import hashlib
import os
import shutil
import stat
import sys
from concurrent.futures import ThreadPoolExecutor

EXCLUDE_TOP = {"dev", "proc", "sys", "run", "tmp"}


def lstat_or_none(path):
    try:
        return os.lstat(path)
    except FileNotFoundError:
        return None


def xattrs(path):
    try:
        return {name: os.getxattr(path, name, follow_symlinks=False) for name in os.listxattr(path, follow_symlinks=False)}
    except OSError:
        return {}


def meta_equal(a_st, b_st, a_path, b_path):
    return (
        stat.S_IMODE(a_st.st_mode) == stat.S_IMODE(b_st.st_mode)
        and a_st.st_uid == b_st.st_uid
        and a_st.st_gid == b_st.st_gid
        and xattrs(a_path) == xattrs(b_path)
    )


def hash_file(path):
    digest = hashlib.sha256()
    with open(path, "rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.digest()


def content_equal(a_path, a_st, b_path, b_st):
    # Hash on equal size instead of trusting mtime: files written in
    # the same second (or with preserved timestamps) can share an
    # mtime while differing in content. Slower, but correct.
    if a_st.st_size != b_st.st_size:
        return False
    return hash_file(a_path) == hash_file(b_path)


class DeltaBuilder:
    def __init__(self, parent, child, delta):
        self.parent = parent
        self.child = child
        self.delta = delta
        self.copied = 0
        self.whiteouts = 0
        self.dir_meta = []  # (rel, child stat) applied after all copies
        self.hardlinks = {}  # (dev, ino) -> delta rel of first copy
        # Two-phase hashing: a collection pass gathers same-size
        # regular-file pairs, they are compared in parallel
        # (hashlib releases the GIL on large reads), then the copy
        # walk reuses the results. The collection pass copies
        # nothing — deferring only same-size files while copying
        # the rest immediately would double-copy those in phase 2.
        self.hash_candidates = []  # (rel, parent_path, child_path)
        self.hash_equal = {}  # rel -> bool

    def ensure_ancestors(self, rel):
        parts = rel.split(os.sep)[:-1]
        current = ""
        for part in parts:
            current = os.path.join(current, part) if current else part
            target = os.path.join(self.delta, current)
            if not os.path.isdir(target):
                os.makedirs(target, exist_ok=True)
                st = lstat_or_none(os.path.join(self.child, current))
                if st is not None and stat.S_ISDIR(st.st_mode):
                    self.dir_meta.append((current, st))

    def apply_meta(self, path, st, follow=True):
        try:
            os.chown(path, st.st_uid, st.st_gid, follow_symlinks=follow)
        except OSError:
            pass
        if follow:
            os.chmod(path, stat.S_IMODE(st.st_mode), follow_symlinks=False)
            os.utime(path, ns=(st.st_atime_ns, st.st_mtime_ns), follow_symlinks=follow)

    def copy_xattrs(self, src, dst):
        for name, value in xattrs(src).items():
            try:
                os.setxattr(dst, name, value, follow_symlinks=False)
            except OSError:
                pass

    def copy_file(self, rel, src_st):
        self.ensure_ancestors(rel)
        src = os.path.join(self.child, rel)
        dst = os.path.join(self.delta, rel)
        if os.path.lexists(dst):
            os.unlink(dst)
        if src_st.st_nlink > 1:
            key = (src_st.st_dev, src_st.st_ino)
            if key in self.hardlinks:
                os.link(os.path.join(self.delta, self.hardlinks[key]), dst)
                self.copied += 1
                return
            self.hardlinks[key] = rel
        shutil.copyfile(src, dst)
        self.copy_xattrs(src, dst)
        self.apply_meta(dst, src_st)
        self.copied += 1

    def copy_symlink(self, rel, src_st):
        self.ensure_ancestors(rel)
        src = os.path.join(self.child, rel)
        dst = os.path.join(self.delta, rel)
        if os.path.lexists(dst):
            os.unlink(dst)
        os.symlink(os.readlink(src), dst)
        try:
            os.chown(dst, src_st.st_uid, src_st.st_gid, follow_symlinks=False)
        except OSError:
            pass
        os.utime(dst, ns=(src_st.st_atime_ns, src_st.st_mtime_ns), follow_symlinks=False)
        self.copied += 1

    def copy_special(self, rel, src_st):
        self.ensure_ancestors(rel)
        dst = os.path.join(self.delta, rel)
        if os.path.lexists(dst):
            if os.path.isdir(dst) and not os.path.islink(dst):
                shutil.rmtree(dst)
            else:
                os.unlink(dst)
        mode = stat.S_IFMT(src_st.st_mode)
        if stat.S_ISFIFO(src_st.st_mode):
            os.mkfifo(dst, stat.S_IMODE(src_st.st_mode))
        else:
            os.mknod(dst, mode | stat.S_IMODE(src_st.st_mode), src_st.st_rdev)
        try:
            os.chown(dst, src_st.st_uid, src_st.st_gid, follow_symlinks=False)
        except OSError:
            pass
        os.utime(dst, ns=(src_st.st_atime_ns, src_st.st_mtime_ns), follow_symlinks=False)
        self.copied += 1

    def whiteout(self, rel):
        self.ensure_ancestors(rel)
        dst = os.path.join(self.delta, rel)
        if os.path.lexists(dst):
            if os.path.isdir(dst) and not os.path.islink(dst):
                shutil.rmtree(dst)
            else:
                os.unlink(dst)
        try:
            os.mknod(dst, stat.S_IFCHR | 0o644, os.makedev(0, 0))
        except PermissionError:
            # Unprivileged fallback (builder runs as root and never
            # reaches this): visible marker so tests can assert the
            # deletion was detected, without pretending to be a layer.
            with open(dst + ".whiteout", "w", encoding="utf-8") as handle:
                handle.write("whiteout without root\n")
            print(f"[delta] WARNING: no privilege for whiteout {rel}, wrote fallback marker", file=sys.stderr)
        self.whiteouts += 1

    def walk_child(self, rel=""):
        child_dir = os.path.join(self.child, rel) if rel else self.child
        parent_dir = os.path.join(self.parent, rel) if rel else self.parent
        for entry in os.scandir(child_dir):
            name = entry.name
            child_rel = os.path.join(rel, name) if rel else name
            if not rel and name in EXCLUDE_TOP:
                continue
            c_st = entry.stat(follow_symlinks=False)
            p_st = lstat_or_none(os.path.join(parent_dir, name))
            if stat.S_ISDIR(c_st.st_mode) and not entry.is_symlink():
                if p_st is None or not stat.S_ISDIR(p_st.st_mode) or not meta_equal(p_st, c_st, os.path.join(parent_dir, name), entry.path) or p_st.st_mtime_ns != c_st.st_mtime_ns:
                    self.ensure_ancestors(child_rel + os.sep + "x")
                    self.dir_meta.append((child_rel, c_st))
                self.walk_child(child_rel)
            elif stat.S_ISLNK(c_st.st_mode):
                if p_st is None or not stat.S_ISLNK(p_st.st_mode) or os.readlink(entry.path) != os.readlink(os.path.join(parent_dir, name)) or not meta_equal(p_st, c_st, os.path.join(parent_dir, name), entry.path):
                    self.copy_symlink(child_rel, c_st)
            elif stat.S_ISREG(c_st.st_mode):
                p_path = os.path.join(parent_dir, name)
                if p_st is not None and stat.S_ISREG(p_st.st_mode) and p_st.st_size == c_st.st_size:
                    equal = self.hash_equal.get(child_rel)
                    if equal is None:
                        equal = content_equal(p_path, p_st, entry.path, c_st)
                    if not equal or not meta_equal(p_st, c_st, p_path, entry.path):
                        self.copy_file(child_rel, c_st)
                else:
                    self.copy_file(child_rel, c_st)
            elif stat.S_ISFIFO(c_st.st_mode) or stat.S_ISCHR(c_st.st_mode) or stat.S_ISBLK(c_st.st_mode):
                if p_st is None or stat.S_IFMT(p_st.st_mode) != stat.S_IFMT(c_st.st_mode) or getattr(p_st, "st_rdev", 0) != getattr(c_st, "st_rdev", 0) or not meta_equal(p_st, c_st, os.path.join(parent_dir, name), entry.path):
                    self.copy_special(child_rel, c_st)
            # Sockets cannot be represented in a layer; roots have none outside run/.

    def walk_parent(self, rel=""):
        parent_dir = os.path.join(self.parent, rel) if rel else self.parent
        child_dir = os.path.join(self.child, rel) if rel else self.child
        for entry in os.scandir(parent_dir):
            name = entry.name
            parent_rel = os.path.join(rel, name) if rel else name
            if not rel and name in EXCLUDE_TOP:
                continue
            c_st = lstat_or_none(os.path.join(child_dir, name))
            if c_st is None:
                # One whiteout for the deleted path; a deleted
                # directory needs no whiteouts for its contents.
                self.whiteout(parent_rel)
                continue
            p_st = entry.stat(follow_symlinks=False)
            if stat.S_ISDIR(p_st.st_mode) and not entry.is_symlink() and stat.S_ISDIR(c_st.st_mode):
                self.walk_parent(parent_rel)

    def finish_dirs(self):
        # Deepest first so parent mtimes are set after child entries exist.
        seen = set()
        for rel, st in sorted(self.dir_meta, key=lambda item: item[0].count(os.sep), reverse=True):
            if rel in seen:
                continue
            seen.add(rel)
            target = os.path.join(self.delta, rel)
            if os.path.isdir(target) and not os.path.islink(target):
                self.apply_meta(target, st)

    def collect_candidates(self, rel=""):
        child_dir = os.path.join(self.child, rel) if rel else self.child
        parent_dir = os.path.join(self.parent, rel) if rel else self.parent
        for entry in os.scandir(child_dir):
            name = entry.name
            if not rel and name in EXCLUDE_TOP:
                continue
            child_rel = os.path.join(rel, name) if rel else name
            c_st = entry.stat(follow_symlinks=False)
            if stat.S_ISDIR(c_st.st_mode) and not entry.is_symlink():
                self.collect_candidates(child_rel)
            elif stat.S_ISREG(c_st.st_mode):
                p_path = os.path.join(parent_dir, name)
                p_st = lstat_or_none(p_path)
                if p_st is not None and stat.S_ISREG(p_st.st_mode) and p_st.st_size == c_st.st_size:
                    self.hash_candidates.append((child_rel, p_path, entry.path))

    def build(self):
        os.makedirs(self.delta, exist_ok=True)
        self.collect_candidates()
        if self.hash_candidates:
            with ThreadPoolExecutor(max_workers=8) as pool:
                for rel, equal in pool.map(lambda c: (c[0], hash_file(c[1]) == hash_file(c[2])), self.hash_candidates):
                    self.hash_equal[rel] = equal
        self.walk_child()
        self.walk_parent()
        self.finish_dirs()
        print(f"[delta] copied {self.copied} paths, {self.whiteouts} whiteouts")


def main(argv):
    if len(argv) != 4:
        raise SystemExit("usage: delta.py PARENT CHILD DELTA")
    DeltaBuilder(argv[1], argv[2], argv[3]).build()


if __name__ == "__main__":
    main(sys.argv)
