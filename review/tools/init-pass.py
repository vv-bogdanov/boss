#!/usr/bin/env python3
"""Create a review pass skeleton passes/pass-NN/INDEX.md from ../phases.yaml.

Safe to rerun: refuses to overwrite an existing pass directory.
Stdlib only. Phase titles are read from flat mapping lines `"Title": |`;
waves from `# Wave N: ...` comments above them (same format as pre2prod
resources/phases.yaml). Slug rule mirrors pre2prod src/phases.ts toPhaseId.
"""

import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent  # review/
PHASES = ROOT / "phases.yaml"
PASSES = ROOT / "passes"

PHASE_RE = re.compile(r'^"([^"]+)":\s*\|\s*$')
WAVE_RE = re.compile(r"^#\s*(Wave\s+.+?)\s*$")


def slugify(title: str) -> str:
    slug = title.lower()
    slug = re.sub(r"""["'`]""", "", slug)
    slug = re.sub(r"[^a-z0-9]+", "-", slug)
    slug = re.sub(r"-+", "-", slug)
    return slug.strip("-")


def parse_phases(text: str) -> list[tuple[str, str, str]]:
    phases: list[tuple[str, str, str]] = []
    wave = ""
    for line in text.splitlines():
        wm = WAVE_RE.match(line)
        if wm:
            wave = wm.group(1)
            continue
        pm = PHASE_RE.match(line)
        if pm:
            title = pm.group(1)
            phases.append((wave, title, slugify(title)))
    return phases


def next_pass_number(passes_dir: Path) -> int:
    nums = []
    if passes_dir.is_dir():
        for entry in passes_dir.iterdir():
            m = re.fullmatch(r"pass-(\d+)", entry.name)
            if m:
                nums.append(int(m.group(1)))
    return (max(nums) + 1) if nums else 1


def main(argv: list[str]) -> int:
    if not PHASES.is_file():
        print(f"error: phases file not found: {PHASES}", file=sys.stderr)
        return 1

    if len(argv) > 1:
        print(__doc__.strip(), file=sys.stderr)
        return 2

    number = int(argv[0]) if argv else next_pass_number(PASSES)
    if number < 1:
        print("error: pass number must be >= 1", file=sys.stderr)
        return 1

    pass_id = f"pass-{number:02d}"
    pass_dir = PASSES / pass_id
    if pass_dir.exists():
        print(f"error: {pass_dir} already exists, refusing to overwrite", file=sys.stderr)
        return 1

    phases = parse_phases(PHASES.read_text(encoding="utf-8"))
    if not phases:
        print(f"error: no phases parsed from {PHASES}", file=sys.stderr)
        return 1
    waves = sorted({w for w, _, _ in phases})
    if waves != list(dict.fromkeys(w for w, _, _ in phases)):
        print("warning: wave order is not contiguous in phases.yaml", file=sys.stderr)

    pass_dir.mkdir(parents=True)
    rows = []
    for idx, (wave, title, slug) in enumerate(phases, start=1):
        report = f"{idx:02d}-{slug}.md"
        rows.append(
            f"| {idx:02d} | {wave} | {title} | `{slug}` | pending | | | [{report}]({report}) |"
        )

    index = (
        f"# {pass_id} — index\n\n"
        f"- Baseline commit: TBD (fill at start: `git rev-parse HEAD`)\n"
        f"- Started: TBD\n"
        f"- Phases: {len(phases)} ({len(waves)} waves)\n"
        f"- Summary: [SUMMARY.md](SUMMARY.md) (after all phases, template: `templates/summary.md`)\n\n"
        "| # | Wave | Phase | Slug | Status | Blockers | Non-blockers | Report |\n"
        "|---|---|---|---|---|---|---|---|\n"
        + "\n".join(rows)
        + "\n"
    )
    (pass_dir / "INDEX.md").write_text(index, encoding="utf-8")
    print(f"created {pass_dir / 'INDEX.md'} ({len(phases)} phases)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
