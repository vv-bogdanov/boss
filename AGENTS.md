# Working agreements

- Before starting a task, read [ADR.md](ADR.md), [SPEC.md](SPEC.md), and the relevant section of [PLAN.md](PLAN.md). ADR records binding decisions, SPEC defines requirements, and PLAN tracks work and options. Listing an option does not authorize implementation.
- Work as a partner. Suggest simplifications, explain trade-offs, challenge needless complexity, and show the maintenance cost. Keep changes within the agreed product scope.
- Follow KISS, YAGNI, and DRY, and minimize code the project owns. Try configuration first, then existing components, and write project code where needed. Keep a straightforward solution when an abstraction would only save lines.
- Keep upstream intact and preserve its update path, security, and user settings. Make scripts safe to rerun and reuse shared resources.

## Conflicts and decision changes

1. If a new instruction conflicts with ADR or SPEC, stop the affected work. Cite the ADR ID or requirement, explain the conflict, and propose revised wording.
2. Ask for explicit approval before revising the decision or carrying out conflicting work. Continue independent work.
3. An explicit instruction to revise a decision or approval of proposed wording is sufficient. A request that merely conflicts with an accepted decision does not authorize a revision.
4. Once approved, update ADR first, then the affected sections of SPEC and PLAN, then the implementation. Follow the same process when the documents conflict with each other.
5. Routine technical details and necessary dependencies within accepted decisions need no separate approval.

## Documentation and verification

- Record one concise decision per ADR line. Keep each `ADR-NNN` ID permanent. Agree on product and architecture proposals before adopting them, and record them as options in PLAN in the meantime.
- When revising an ADR, keep the ID and record the previous decision and reason for the change in PLAN's history. Avoid unnecessary duplication.
- Add documents, modules, services, dependencies, and infrastructure when they serve current work. Record decisions, instructions, limitations, and results that readers can use.
- Commit completed milestones after the relevant checks. Keep build and VM artifacts out of Git. Add `origin` only on a separate user instruction.
- Before the MVP, keep smoke tests limited to the project's integration. For now, check that EXE and MSI files are passed to Wine. A backend invocation contract is sufficient. A real Wine run and application compatibility are separate checks. Expand coverage after MVP and skip custom test servers and third-party app matrices.
- Run quick smoke tests locally. Use the development commands and QEMU/KVM to verify the OS. Keep test dependencies and fixtures out of the ISO and avoid a custom framework or CI/CD.
- Claim compatibility, licensing, successful builds, or successful tests only when verified. Distinguish the Wine invocation check, an actual application run, and visual acceptance of the OS.
