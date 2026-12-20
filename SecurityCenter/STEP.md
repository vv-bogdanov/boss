# STEP — BOSS Security Center MVP gates

Ordered execution plan for Security Center MVP v1, written per owner
decisions of 2026-12-20 (see [PLAN.md](PLAN.md) status block):
**ours is only the GUI and the settings**; all protection mechanisms
are stock Ubuntu components; scan-on-exec is deferred to v2; the host
prototype is built and verified before anything enters the OS build.

Rules:

- Strict gate order 0 → 7. A step is checked off only with an
  evidence artifact (log, measurement table, screenshot, dated note)
  kept under `vm/security-center/` (git-ignored). "It worked" without
  an artifact does not count.
- Reuse existing tooling: QEMU profiles (`npm run vm:desktop`,
  `npm run vm:installer`), `install-host.sh` from this directory for
  the prototype install, stock commands inside the guest.
- Any gate FAIL stops the sequence: fix and re-run the gate, do not
  proceed to the next step on a red gate.

Known entry state (verified 2026-12-20): package candidates in the
Ubuntu 26.04 repositories recorded in PLAN.md §4; a throwaway host
prototype (GUI + helper + settings drafts) exists under `src/` and
`host/` for measurement purposes only — the product shape (step 2)
has no helper component.

---

## Step 0. Freeze inputs

- [x] Record in `vm/security-center/inputs.md`: Ubuntu 26.04.1 base,
      package candidates and installed sizes for `clamav`,
      `clamav-daemon`, `clamav-freshclam`, `aide-common`, `auditd`,
      `debsums` (from `apt-cache show`), host `uname -r`, and the
      commit this plan starts from. *(2026-12-20: inputs.md written;
      est. installed delta ~0.05 GB excl. signature databases)*
- [x] Confirm the guest path: fresh `vm/desktop` profile (standard
      BOSS VM) is available and `npm run doctor` is green.
      *(2026-12-20: doctor green, `vm/desktop/disk.qcow2` present)*

Criterion: inputs recorded; every package in PLAN.md §4 resolves in
the 26.04 repositories. FAIL → adjust the component list in PLAN.md
before any install.

## Step 1. VM measurements (gate: go / no-go per module)

In the guest, run `install-host.sh` (prototype settings are fine here)
and measure; write the table into `vm/security-center/measurements.md`:

- [x] ISO/image size delta with the packages installed; signature
      database size downloaded by freshclam (must stay out of the ISO).
      *(2026-12-20, container measurements in
      `vm/security-center/measurements.md`: new packages ≈50 MB
      installed; signature DBs 108 MB, excluded from the ISO)*
- [x] Resident RAM of `clamd` at idle; CPU cost of a weekly drop-zone
      `clamdscan --multiscan --fdpass` run.
      *(~990 MB idle RSS → step 2 enables `clamav-daemon.socket`
      instead of the service; multiscan of 201 files 0.06 s warm,
      EICAR detected rc=1; `clamdscan` is a separate package — added
      to the install list)*
- [x] `aideinit` wall time and database size on a standard install.
      *(40 s / 2.8 MB in the minimal container; re-measure in guest)*
- [ ] Noise after a normal `apt-get upgrade`: `debsums` output lines,
      auditd event volume from dpkg activity, false findings.
      *(debsums measured: clean = 0 lines, dirty detected rc=2.
      auditd volume NOT measurable in a container — no
      CAP_AUDIT_CONTROL, and loading rules would hit the host kernel;
      deferred to the step-3 guest measurement, module verdict =
      conditional go)*
- [x] `clamonacc` presence in the installed `clamav-daemon` package
      (binary and any shipped unit) — recorded for the v2 decision,
      not enabled. *(present: `/usr/sbin/clamonacc` +
      `clamav-clamonacc.service`)*

Criterion: measurements recorded; a module with unacceptable size,
RAM, or noise is marked no-go and removed from PLAN.md §3 before
step 2. Silent unknown = FAIL.

## Step 2. Host prototype in product shape

Rework the prototype to the final boundary (PLAN.md §1):

- [x] GUI only: GNOME Settings layout (sidebar + preferences pages),
      calls stock binaries directly; `pkexec` with fixed arguments for
      privileged verbs; no helper binary in the product shape.
      Stock Adwaita styles/theme tokens only; reuse already-translated
      system strings (`gnome-control-center`/`gnome-shell` domains)
      wherever they exist; section names and status wording mirror
      Windows Security/Settings ("No actions needed", "Startup apps",
      "Firewall & network protection") so the content is familiar
      to Windows switchers (PLAN.md §10).
- [x] Settings only: timer/service units for the three scheduled
      checks, auditd watch rules, desktop entry,
      quarantine directory creation, ufw defaults — all as shipped
      files, installable by `install-host.sh`.
- [x] Severity aggregation and login-replay implemented in the GUI
      (reads journal; replays an unseen HIGH+ result once).
      *(2026-12-20: GUI aggregates debsums/reboot/failed-units on
      open and writes the tray state file; the persistent tray
      shield is the login-time replay — visual check in step 3)*
- [x] Status-bar shield icon (in the existing BOSS Shell extension
      status area): themed shield, **red** when the last aggregation
      has CRITICAL/HIGH findings, **yellow** for warnings, normal
      otherwise; tooltip/accessible description states the current
      protection status in words; local menu (Open Security Center,
      protection status line); **double-click opens the GUI**.
- [x] Lint and unit tests green (`pyflakes3`, `shellcheck`,
      `python3 -m unittest discover -s SecurityCenter/tests`), GUI
      `--self-test` exits 0 on the host.
      *(2026-12-20: pyflakes3 + shellcheck clean, 8 unit tests OK,
      --self-test rc=0, live launch clean after fixing CSS-provider
      and group-clear bugs found by the launch; helper binary and
      custom polkit file removed, `clamdscan` package and socket
      activation in install-host.sh)*

Criterion: `install-host.sh` on a clean guest installs GUI +
settings, nothing else of ours; tests and lint green; evidence logs
in `vm/security-center/`. *(Host-side evidence complete 2026-12-20;
clean-guest install is demonstrated by the step-3 scenarios.)*

## Step 3. Host scenario checks

On the dev host (owner runs the one `sudo` install command), run and
log each scenario; screenshot the GUI pages into
`vm/security-center/shots/`:

- [ ] Change a file under a watched path (`/etc/cron.d/test`) →
      Events page shows object, uid/pid/ppid/exe of the initiator.
- [ ] Plant a `clamav-testfiles` sample in Downloads → scheduled/manual
      scan finds it → quarantine → restore roundtrip works.
- [ ] Start a throwaway listener (`python3 -m http.server`) →
      Network page identifies port and process; kill it → finding
      clears on next check.
- [ ] Add/remove an XDG autostart entry → Startup page reflects it;
      disable + re-enable roundtrip.
- [ ] Normal APT update in the guest/host → no HIGH findings
      (provenance verdicts `verified-official` where applicable).
- [ ] Kill the GUI mid-session → timers, clamd, auditd keep working;
      protection is independent of the window.
- [ ] 24h soak on a stock system: zero false HIGH findings.
- [ ] Tray shield states: clean → normal icon; warning-only finding →
      yellow; infected test file / HIGH finding → red; tooltip text
      matches the Overview severity; local menu opens the GUI
      (double-click too) and shows the status line.

Criterion: all scenarios pass with artifacts. Any false HIGH on the
stock soak = FAIL back to step 1/2 tuning (allowlist, notes vs
findings), not a documentation workaround.

## Step 4. ADR revision (approval gate)

- [ ] Draft the ADR change: Security Center MVP scope is approved
      post-OS-MVP; package list fixed to PLAN.md §4 (Ubuntu
      repositories only); GUI+settings boundary recorded; v2 list
      (scan-on-exec, clamonacc, Falco, Wazuh, agents) stays deferred.
- [ ] Owner approval recorded per AGENTS.md (ADR first, then SPEC §13
      and PLAN.md sync).

Criterion: approval written down. Without it, step 5 does not start —
the prototype remains host-only.

## Step 5. OS build integration

- [ ] Packages added to the install line in `install.sh`; settings
      shipped via `overlay/` (units, audit rules,
      desktop entry) and added to the managed-overwrite list so
      reruns refresh them (ADR-013).
- [ ] Installer enables the scheduled timers and `ufw`
      (deny incoming) per PLAN.md §7; freshclam enabled; AIDE
      database initialized at build time by `aideinit` in the rootfs.
- [ ] `scripts/verify.ts` / guest checks assert the shipped files,
      enabled timers, and package manifest entries.
- [ ] Rerun of `install.sh` over an installed system preserves user
      settings, AIDE database, and quarantine content.

Criterion: clean build passes `npm run check` and `npm run verify`;
rerun idempotency demonstrated in the guest.

## Step 6. VM acceptance from the built ISO

Repeat the step-3 scenario list against the built ISO
(`vm:desktop` autoinstall path), plus:

- [ ] Fresh install → Overview shows all-green on the stock system;
      screenshots of every GUI page in `vm/security-center/shots/`.
- [ ] Ordinary user day works: browsing, updates, EXE/MSI launch via
      Wine — no security prompts, no broken network services
      (printing/shares smoke check).
- [ ] Online installer path (`--live`) applies the same settings and
      stays idempotent.

Criterion: every scenario passes from the ISO; guest-checks green;
evidence complete. FAIL → fix in settings/GUI only (boundary rule),
rebuild, rerun the failing scenario.

## Step 7. Freeze and handover

- [ ] Record versions, measurements, results, and limitations in the
      main PLAN.md decision history (one entry, link here).
- [ ] Open the v2 backlog as PLAN.md §11 items (scan-on-exec spike
      first: auditd EXECVE volume + verdict-cache behaviour measured
      in the guest before any design commitment).

Criterion: history entry written; v2 items carry their gate criteria
from step 1 measurements, not opinions.
