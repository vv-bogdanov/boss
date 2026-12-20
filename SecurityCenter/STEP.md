# STEP — BOSS Security Center MVP gates

Ordered execution plan for Security Center MVP v1, written per owner
decisions of 2026-12-20 (see [PLAN.md](PLAN.md) status block):
**ours is only the GUI and the settings**; all protection mechanisms
are stock Ubuntu components; scan-on-exec is deferred to v2; the host
prototype is built and verified before anything enters the OS build.

Latest owner direction (2026-12-20) supersedes older Applications-page
wording below: hide Applications from v1 navigation and Home, and do not
construct its status-only page. In Antivirus, keep only Quick, Full, and
Custom scan rows; show each saved result in its matching row subtitle,
with no separate recent-results or last-scan row. Keep virus definitions
in a separate settings group. UFW is installed by the host installer and
may also be installed only after the user explicitly turns the firewall on.
The short navigation title is provisionally “Firewall”; the final choice
between “Firewall” and “Network protection” remains open (see PLAN.md §10).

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
       "Firewall" as the working short label) so the content is familiar
      to Windows switchers (PLAN.md §10).
- [x] Settings only: timer/service units for the three scheduled
      checks, auditd watch rules, desktop entry,
      quarantine directory creation, ufw defaults — all as shipped
      files, installable by `install-host.sh`.
- [x] Severity aggregation and login-replay implemented in the GUI
      (reads journal; replays an unseen HIGH+ result once).
      *(2026-12-20: GUI aggregates debsums/reboot on open, keeps
      failed-unit count diagnostic-only, and writes the tray state
      file; the persistent tray
      shield is the login-time replay — visual check in step 3)*
- [x] Status-bar shield icon (in the existing BOSS Shell extension
      status area): themed shield, **red** when the last aggregation
      has CRITICAL/HIGH findings, **yellow** for warnings, normal
      otherwise; tooltip/accessible description states the current
      protection status in words; **left-click opens the GUI**; right-
      click opens the local menu (Open Security Center, protection
      status line).
- [x] Lint and unit tests green (`pyflakes3`, `shellcheck`,
      `python3 -m unittest discover -s SecurityCenter/tests`), GUI
      `--self-test` exits 0 on the host.
      *(2026-12-20: pyflakes3 + shellcheck clean, 14 unit tests OK,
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

- [x] Change a file under a watched path (`/etc/cron.d/test`) →
      Events page shows object, uid/pid/ppid/exe of the initiator.
      *(2026-12-20: `step3-redesign-protection-history-2026-12-20.png`,
      `step3-audit-readback-2026-12-20.log`; the temporary root-owned
      marker was removed and verified absent.)*
- [x] Plant a `clamav-testfiles` sample in Downloads → scheduled/manual
      scan finds it → quarantine → restore roundtrip works.
      *(2026-12-20: redesign detection/quarantine/restore screenshots and
      `step3-redesign-eicar-tray-*` logs; only the created sample was
      removed. The pre-existing EICAR fixture was moved outside the
      scheduled drop zones; `step3-eicar-relocate-2026-12-20.log` records
      its preserved SHA-256.)*
- [x] Start a throwaway listener (`python3 -m http.server`) →
      Network page identifies port and process; kill it → finding
      clears on next check.
      *(2026-12-20: `step3-redesign-listener-start/stop-2026-12-20.log`
      and redesign Network screenshots.)*
- [x] Add/remove an XDG autostart entry → Startup page reflects it;
      disable + re-enable roundtrip.
      *(2026-12-20: `step3-redesign-autostart-setup-2026-12-20.log`,
      `step3-startup-ui-roundtrip-2026-12-20.log` and redesign Startup
      screenshots; the entry was removed.)*
- [x] Normal APT update in the guest/host → no HIGH findings
      (provenance verdicts `verified-official` where applicable).
      *(2026-12-20: `step3-root-checks-2026-12-20.log` reports APT rc=0
      and clean debsums; `step3-provenance-2026-12-20.log` verifies
      `/usr/bin/true` and `/usr/bin/ls` as `verified-official`.)*
- [x] Kill the GUI mid-session → timers, clamd, auditd keep working;
      protection is independent of the window.
      *(2026-12-20: `step3-redesign-gui-exit-final-2026-12-20.log`;
      both timers, ClamAV services and auditd remained active after the
      GUI process exited.)*
- [ ] 24h soak on a stock system: zero false HIGH findings.
- [x] Tray shield states: clean → normal icon; warning-only finding →
      yellow; infected test file / HIGH finding → red; tooltip text
      matches the Overview severity; left-click opens the GUI; right-
      click shows the local menu with its status line and Open action.
      *(2026-12-20: `step3-redesign-tray-{clean-final,warning,high-eicar}-2026-12-20.png`,
      `step3-redesign-home-high-2026-12-20.png`,
      `step3-redesign-tray-left-click-open-final-2026-12-20.png`, and
      `step3-redesign-tray-final-reset-2026-12-20.log`. The warning state
      was simulated; HIGH came from the EICAR scan; a clean rescan reset
      the tray and Overview to OK.)*

Progress note (2026-12-20; redesign rerun): the GUI scenarios above have
been repeated against the refreshed host prototype and their screenshots
and logs are in `vm/security-center/`. The created EICAR sample and its
test directory are gone; the pre-existing EICAR fixture is preserved at
`~/Documents/SecurityCenter-test-fixtures/eicar.txt`, outside scheduled
drop zones. The root-owned audit marker is removed
(`step3-redesign-audit-probe-cleanup-final-2026-12-20.log`). The extension's
shield handles left-click on its icon and right-click for the local menu.
Fourteen unit tests, `pyflakes3`, `node --check`, and `git diff --check`
pass. The final GUI-exit check confirmed the timers, ClamAV and auditd
remained active.

Step 3 is still incomplete: per owner direction, do not run the 24-hour
soak in the disposable VM. Defer that observation until Security Center is
installed on the owner's computer; the soak remains required there. After
moving the fixture, ClamAV reported zero infected files in the now-empty
Downloads directory; the status file is `ok` / “No actions needed”. Step 4
is approved and recorded as ADR-073. The owner requested several days of
local polishing before OS-build integration; Step 5 has not started and
requires a separate go-ahead.

Criterion: all scenarios pass with artifacts. Any false HIGH on the
stock soak = FAIL back to step 1/2 tuning (allowlist, notes vs
findings), not a documentation workaround.

## Step 3 follow-up. UI/UX redesign before dense owner testing

Owner request: make the everyday path obvious and calm, keep diagnostic
complexity out of the way, and let power users open read-only logs and
configuration quickly. Match stock GNOME/Ubuntu Settings with Adwaita
widgets; no pill-shaped action buttons. Keep this host-prototype work only:
after the redesign is reviewed, the owner plans to test it locally for
several days. Do not start Step 5 or integrate anything into the OS build.

### Design and implementation plan

- [x] Review the saved GNOME Settings reference and current prototype
      screenshots for Home, Antivirus, Integrity, Startup, Network,
      Applications, and Protection history.
- [x] Review the visual contents of the eight owner-attached Windows
      Security screenshots as references for feature inventory and user
      flows (not for literal copying).
- [ ] Save the original screenshots in
      `SecurityCenter/references/windows-security/` (reference only, not
      product artwork). The images are visible in chat but their original
      files are not exposed in the workspace; copy accessible source files
      there when available.
- [x] Resolve the reference mismatch: screenshots 2–8 in the owner set
      show Windows Security, not Ubuntu Settings. Capture actual guest
      Ubuntu Settings pages for the visual reference instead.
- [x] Compare stock Settings pages for Network, Apps, Privacy & Security,
      Power, and Sharing. Screenshots are in the Git-ignored VM artifact
      directory `vm/security-center/shots/`:
      `reference-ubuntu-settings-{network,applications,privacy,power,sharing}-2026-12-20.png`.
      Reuse their stock Adwaita patterns rather than inventing a second
      visual language.

Ubuntu Settings reference review (GNOME Settings 50.3 in the development
guest): Network uses a concise page with connection state, a direct switch,
and contextual settings; Apps pairs search with a readable application
list and nested rows; Privacy & Security groups related controls under
plain-language headings; Power uses standard radio and switch rows with
dependent controls; Sharing keeps device identity and sharing state in
simple action rows. Across these pages, retain the stable sidebar, compact
centered page heading, clear group headings, short explanatory subtitles,
and right-aligned native controls/chevrons. Use stock Adwaita row/group
surfaces and separators; do not add a custom card style, oversized action,
or decorative status treatment.

Current prototype screens show the main usability gaps: Home's single
status dot doesn't show which checks are still loading; Antivirus has one
generic scan action and a hand-typed path; Integrity leads with
AIDE/provenance jargon; Startup shows `.desktop` paths and uses plus/minus
icons for a switch-like action; Network reports “Off” but offers no
firewall control and exposes raw listeners; Protection history shows audit
IDs and executables inline. Keep the existing Adwaita navigation and
grouped-row structure, but fix those information and action priorities.

Windows-to-Adwaita mapping: retain familiar protection-category names and
a clear overall state; make common actions such as Quick scan and Check for
updates easy to find; express settings as labeled switches with a brief
effect description. Render these as Ubuntu-style PreferencesGroups and
ActionRows rather than copying Windows branding, colors, or card layout.
The attached Windows set can inform content and flows; its images are not
Ubuntu Settings screenshots.

Owner direction (2026-12-20): order scan actions Quick → Full → Custom and
use compact, flat Ubuntu/GNOME symbolic-icon buttons. The ActionRow titles,
tooltips, and accessible names must keep icon actions understandable.
Custom scan offers Choose file and Choose folder icon buttons; choosing a
target starts that scan immediately. Do not show a separate “Scan selected
item” action or selected-target row. Use a magnifying-glass icon for Virus &
threat protection, distinct from Home's shield. Use icon-only buttons for
inline actions throughout the pages; retain clear row labels, tooltips, and
accessible names. Keep explicit text labels on confirmation-dialog actions.

Latest page-content decision (2026-12-20): keep only the three scan choices
in the main Antivirus scan group. Show the most recent result, coverage, and
time in the subtitle of its Quick, Full, or Custom row. Remove both the
separate “Recent scan results” group and the redundant “Last scan” row.
Keep signature readiness and update controls in the separate Virus
definitions/settings group. Applications is hidden from both navigation and
Home; its status-only page is not part of v1. The firewall row uses the
working title “Firewall” pending the short-label choice in PLAN.md §10.

Windows screenshot review notes (visual review complete; copying the
originals is still pending):

- **Home (1):** Windows uses a “Security at a glance” heading and a grid of
  category cards with icon, state, short explanation, and sometimes a
  direct action. Keep that information hierarchy and obvious destinations;
  for BOSS, use the already-planned immediately visible, clickable Adwaita
  rows with per-row async loading instead of a Windows-style card grid.
  Include only BOSS v1 areas; omit account protection, family options, and
  unsupported device/app security categories.
- **Virus & threat protection (2):** the page separates protection status
  (including last scan and result), the primary Quick scan action, scan
  options/history links, protection settings, and update status/time. Use
  this grouping as a content guide for BOSS's scan options, signature
  update button/time, and automatic/scheduled settings. Do not copy
  “No current threats”: BOSS is on-demand/scheduled scanning, so describe
  the last scan result and its coverage, not continuous protection.
- **Account protection (3):** Microsoft account, Windows Hello, and Dynamic
  Lock are not BOSS Security Center v1 features; do not create a placeholder
  page or prompt users to sign into an external account.
- **Firewall & network protection (4):** Windows presents Domain, Private,
  and Public network profiles and related links. BOSS v1 controls UFW as a
  single effective firewall; do not imply profile-specific protection.
  Keep the actual On/Off state and explanation first, with listeners and
  rule management in the planned advanced section.
- **App & browser control (5) and Device security (6):** Smart App Control,
  reputation/exploit controls, core isolation, TPM, Secure Boot, and
  encryption are Windows-specific in these screenshots, not equivalent
  BOSS v1 controls. Do not add misleading toggles or claim parity. The
  status-only Applications page is hidden from v1; keep System integrity
  truthful about the checks it actually performs.
- **Device performance & health (7):** storage/app health and “Fresh start”
  are outside this Security Center scope. Do not add a generic health report
  or recovery action; keep only the agreed security-update/restart status
  on Home.
- **Protection history (8):** borrow the scannable dated activity rows and
  expandable detail pattern. Only offer filters if they help users navigate
  the events BOSS actually records. State clearly that BOSS history covers
  monitored changes, not every protection event or threat on the computer;
  keep raw audit fields in expanded details.
- Omit the repeated right-rail “Get help”, feedback, provider, privacy, and
  Microsoft-account links unless a real BOSS destination and user task
  justify an equivalent.

### Second-pass UI/UX audit and proposed redesign plan

This audit compares the eight owner-provided Windows Security screens,
GNOME Settings 50.3 captures listed above, and the current BOSS screenshots
and widget construction in `src/boss-security-center`. Windows contributes
familiar category names, concise states, and direct next actions; Ubuntu
contributes the stable sidebar, centered page title, grouped Preferences
rows, short subtitles, and native right-aligned controls. Keep the existing
Adwaita navigation and group surfaces. Do not copy Windows card grids,
branding, colors, unrelated links, or protection claims that BOSS cannot
make.

#### Shared window, navigation, and interaction

- **Keep** the single Security Center window, the Adw split view, sidebar,
  page heading, and stock PreferencesGroup/ActionRow structure. They already
  resemble Ubuntu Settings; redesign content hierarchy before changing
  layout. Retain normal Adwaita spacing, separators, and native group
  surfaces; no custom card system, shadows, or pill buttons.
- **Simplify** the sidebar and page-title vocabulary so the selected row,
  page heading, and Home destination use exactly the same names. Use Home,
  Virus & threat protection, System integrity, Startup apps, Firewall
  (working title), and Protection history. Applications is hidden from v1.
  Keep icons
  consistent and semantically recognizable: Home uses a shield, Virus &
  threat protection uses a magnifying glass, and System integrity uses a
  system icon rather than a generic checkmark.
- **Remove** Agents from the v1 sidebar, Home, and page construction. The
  current screenshot still exposes it despite the accepted v1 decision.
  Do not replace it with a disabled placeholder.
- **Keep / simplify** short explanatory group subtitles, but make each say
  what the page actually checks or what the next action does. Avoid tool
  names, acronyms, and repeated descriptions in both the group subtitle
  and every row.
- **Improve the app-menu/dock icon contrast:** use a colored, recognizable
  Security Center launcher icon that remains visible on a light-colored
  dock. This is separate from the existing status-area shield; leave the
  tray icon and its severity behavior unchanged.
- **Keep** action names visible in their ActionRows, and use compact flat
  symbolic-icon buttons for inline actions throughout the pages. Give each
  icon button a tooltip and accessible name, keyboard focus, and visible
  feedback after activation. Keep explicit text labels on confirmation
  dialog actions. Never make color or hover the only state/action cue.
- **Unify** state presentation: plain-language text plus an appropriate
  icon where useful. Remove decorative green/red dots; do not use “Ready,”
  “Protected,” or “No actions needed” as a proxy for checks that are
  unknown, stale, disabled, incomplete, or unavailable. Give every
  asynchronous view explicit Loading, ready, empty, warning/error, and
  cancelled states.
- **Check contrast** in both themes. The prototype's secondary subtitles
  look faint at the captured size; keep secondary copy visually secondary,
  but never dim the only statement of an important condition such as Off,
  Unknown, stale, or authentication required.
- **Keep** the collapsed Technical details expander at the bottom of each
  relevant page. Keep logs/configuration read-only and allowlisted. Opening
  a page or expanding the section must not itself authenticate; if a
  protected read needs `pkexec`, request it only after the user activates
  its specifically named View action, and show cancellation/failure in the
  viewer. Avoid duplicate controls that open the same report in multiple
  places.
- **Preserve privilege separation.** Launch the GUI as the logged-in user.
  Passive startup, Home reads, page navigation, and ordinary status refresh
  must not show a password dialog. Trace every `pkexec` path and prevent
  auto-loading pages from invoking it; inspect the desktop entry and Shell
  shield launcher as well as the GUI call sites to locate both reported
  startup prompts before changing behavior. In particular, the current
  Protection history page calls the privileged audit read when selected;
  move that read behind an explicit action. Do not add blanket
  passwordless sudo/polkit rules or run the GUI as root. A scan, firewall
  change, or protected log read may request authentication only after its
  explicit user action.
- **Keep and align** the Shell shield, tooltip, and menu with the GUI's
  truthful aggregate status. Reuse the same words and severity; clicking
  Open Security Center must launch without authentication. Do not imply
  real-time/on-access monitoring.
- Use the native GTK file chooser and Adw confirmation/dialog patterns.
  Confirm consequential choices (Full scan cost/authentication, disabling
  automatic updates or firewall, quarantine/restore where appropriate);
  cancellation leaves actual state unchanged and never reports success.

#### Home

- **Simplify** “System check summary” to a plain overall-status heading and
  one concise result. Its current subtitle, “File integrity and restart
  status,” does not describe the aggregate and is repeated on the status
  row. State when checks are still running, when attention is needed, and
  when the result is incomplete; show last-checked time.
- **Fix the trust-breaking mismatch:** the captured Home says “No actions
  needed” while the Firewall row says Off. The current aggregate is based
  mainly on package-file checks, reboot state, and the remembered scan
  finding, not all required protection-area states. Include required
  disabled, stale, unknown, and unavailable states in the overall result,
  or use wording limited to the exact checks completed; never show an
  all-clear alongside a visible review state.
- **Remove** the colored status dot. **Keep** a calm text summary and add
  the refresh icon to the page header with an accessible name instead of
  using a full-width “Refresh status” row.
- **Keep** the protection-area list, but render all rows and their loading
  spinners before starting independent checks. Each row updates as soon as
  its own result arrives; a slow/failing check must not delay the rest.
  Keep the icon, readable status, short task description, and chevron.
  Make the full row keyboard-activatable and route it to the matching page.
- **Replace** vague or overly positive labels (“Ready,” “Protected,” “On”)
  with scope-aware states such as “Scan available,” “Check needed,”
  “Firewall off,” “Status unavailable,” or “View recent activity.” State
  what is known, not a universal protection guarantee.
- **Combine/remove duplicates:** show System integrity once as a
  protection-area row; do not repeat “System files” in a separate device
  group. Keep security-update state and restart-required as separate,
  concise Home-only rows because they are distinct facts and have no
  dedicated v1 page. Keep counters and failed-service diagnostics collapsed.
- The Home screenshot's rows look like navigation rows, which is useful;
  retain that Adwaita pattern rather than changing them to a Windows-style
  dashboard grid. Do not show the Agents row.

#### Virus & threat protection

- **Replace** the editable “Folder to scan” path with Quick, Full, and
  Custom scan ActionRows in that order. Use compact flat symbolic-icon
  buttons with tooltips and accessible names. Custom offers Choose file and
  Choose folder; selecting a target starts the scan immediately. Do not add
  a separate selected-item action or selected-target row. Explain the
  difference in short subtitles; keep Full scan's whole-computer scope,
  long duration, exclusions, and authentication warning explicit. Do not
  print raw paths in the novice-facing summary.
- **Keep / simplify** the no-auto-delete statement: “Nothing is removed
  without your action.” Do not lead with “ClamAV” or “on-demand” jargon.
- **Combine** the current Scan status and Scan results into one current/last
  scan summary with scan type, target/coverage, date/time, and a distinct
  result. During a scan show its type, indeterminate progress, and Stop;
  prevent overlapping scans. Stopped, unreadable, stale-definition, and
  failed scans are not clean results.
- **Keep** detected-item rows and an explicit Quarantine action; keep
  Restore available for quarantined items. **Combine** findings and
  quarantine into one Results group, with quarantine count/history available
  without a large empty panel. Hide the empty quarantine list rather than
  spending a full group on “No quarantined files.”
- In ordinary rows show a readable filename and outcome, not the full
  `/home/...` path or generated quarantine ID currently shown in the
  screenshots. Keep the original path, quarantine identifier, and raw
  scanner output in that item's expanded/technical details.
- **Remove** the separate “Quarantine a specific file” text field/action:
  arbitrary files without a scan finding should not be moved into the
  security quarantine. Keep quarantine actions attached to detected items.
- **Add (required, missing from current screenshots)** definition readiness,
  last successful update time, a named Check for updates action, and a
  separate Automatic signature updates switch. Add Scheduled scans with
  the agreed Daily/Weekly, weekday, local-time editor, Sunday 18:00 default,
  randomized delay, next/last run, missed-run-after-boot explanation, and
  reset-to-default. Group these as settings below the common scan action;
  do not bury key update/schedule controls in raw Technical details.
- Keep raw ClamAV report/log/configuration under Technical details. Explain
  unavailable/stale definitions before offering a scan that could be
  mistaken for a clean result.

#### System integrity

- **Simplify** the top description. The current “AIDE compares … signed APT
  repository” leads with implementation details. Say that the page checks
  system files for unexpected changes; put AIDE and package provenance
  terminology in Technical details.
- **Rename** “AIDE integrity check” to a user task such as “Check system
  files.” Pair the ActionRow label and compact icon-only Check now button
  (with tooltip and accessible name) with the last result, date/time, and a
  plain-language outcome: no changes found, changes to review, not ready,
  or could not complete.
- **Add** progress and a safe Stop action for the long check. Show changed
  objects in readable rows; expose package-origin verification in context
  for a changed item or under an explicitly advanced action, not as an
  unexplained path field.
- **Keep, simplify** the Technical details group for AIDE report/logs,
  configuration, and provenance evidence. **Defer** re-baselining until
  verification gates pass; an absent/uninitialized baseline must never
  display as clean.

#### Startup apps

- **Keep** the user-startup list and collapsed Other startup locations.
  Put system-wide entries and advanced methods in the collapsed group and
  keep them read-only.
- **Replace** the current plus/minus action with a native labeled switch
  and explicit enabled/disabled text. Use the desktop application's
  display name (and useful description) rather than the `.desktop` file
  stem. Keep paths and file extensions out of the ordinary subtitle.
- **Simplify** empty/loading/error states (“No apps added to start
  automatically,” “Could not load startup apps”). Avoid empty advanced
  containers when there are no other locations.
- **Move** Refresh to the compact page-header action; after a toggle,
  update the row state and report failure without silently reverting or
  presenting the change as successful.

#### Firewall (working title)

- **Replace** the “Incoming firewall” text-only row with an effective
  UFW On/Off switch and one plain-language explanation of what On means.
  Distinguish On, Off, not installed, updating/unknown, and command failure.
  Read runtime/effective state, not only the config flag.
- **Keep** incoming-app visibility, but make the common view readable:
  application name and a concise statement that it accepts connections
  from other devices. The current `Unknown app`, raw address/port, and PID
  rows are not useful novice labels. If an app name cannot be determined,
  say so and keep endpoint/PID/process data in the expanded details.
- **Combine** “Other network listeners” and “Manage firewall rules” under
  one collapsed Advanced group. Keep loopback/UDP details and rule editing
  there. Replace the guessed-port removal field with a list of existing
  allow rules and a remove action on the selected rule; add-rule input stays
  explicit and validated. Preserve existing rules.
- **Keep** confirmation and warning before disabling UFW or enabling it
  where remote access may be disrupted. On authentication cancel/failure,
  restore the actual switch state and explain the result. A state change
  never happens merely by visiting the page.
- **Move** Refresh to the header; keep UFW logs/configuration collapsed and
  read-only. Do not copy Windows Domain/Private/Public profiles: v1 reports
  one effective UFW state.

#### Applications — omitted from v1

The status-only AppArmor page is hidden from navigation and Home and is not
constructed in v1, per the latest owner direction. Do not add an AppArmor
summary row or imply that all applications are confined.

#### Protection history

- **Keep** the dated activity feed and a short coverage statement: it shows
  changes to monitored locations, not every event or threat on the
  computer. Do not title the novice view “Audit events.”
- **Combine** duplicate audit records for one action. The current screenshot
  repeats the same path/time/process several times; show one understandable
  activity row with date/time and object/action.
- **Move** uid, pid, ppid, executable, raw audit fields, and log source into
  per-event Technical details. Avoid dumping identifiers into every row.
- **Keep** a readable empty state (“No monitored changes recorded”) and
  distinct loading/unavailable/error states. Do not say “No threats.”
- **Replace** the unlabeled “Reload events” icon-only row with a compact,
  accessible Refresh action. Do not run the privileged audit read on
  navigation: the current page loader calls `pkexec`. If protected history
  still needs authentication, request it only after a clearly named,
  explicitly activated read action; cancellation should leave a neutral
  retry state.

#### Visual/interaction work order

1. **Trust and consistency first:** finalize shared names, status wording,
   loading/error/empty states, and passive-vs-explicit authentication
   boundaries; remove Agents and decorative status dots.
2. **Home and navigation:** implement immediate per-row asynchronous
   loading, truthful aggregate status, clickable/keyboard-accessible rows,
   compact refresh, and distinct update/restart summaries.
3. **Primary tasks:** reshape Antivirus around the three scan choices,
   results, signature state/update, and schedule controls; then add the
   actual firewall switch and safe selected-rule workflow.
4. **Secondary pages:** simplify Integrity, switch-based Startup, scoped
   AppArmor summary, and grouped Protection history.
5. **Finish and verify:** check dialogs, accessible names/focus, dark mode,
   narrow-window wrapping/scrolling, timestamps, and all loading/ready/
   empty/error/cancelled states. Compare new captures at the same guest
   resolution against the Ubuntu Settings references. Retest the current
   GUI in the host VM only; do not begin OS-build integration or add a new
   framework/service.

### Mandatory page-by-page and element-by-element audit

This second-pass review is complete for the current screenshots and
prototype. Use the decisions above as the element inventory for
implementation; re-audit any changed or newly added visible element.
For each title, summary, group, row, label, icon, status indicator, button,
switch, picker, dialog, and collapsed detail, ask:

- Does it support a real user task or provide necessary security context?
- Is it understandable and useful to a novice, and is its next action clear?
- Can it be removed, combined, or simplified without losing a necessary
  capability or safety warning?
- Is it repeated elsewhere or better handled by an existing GNOME/Adwaita
  control?
- Does its layout, wording, visual weight, and interaction match the
  surrounding pages and Ubuntu Settings patterns?
- Are its loading, empty, unavailable/error, and ready states clear and
  accessible by keyboard and assistive technology where applicable?

Record a decision and short reason for each element: **keep**, **simplify**,
**combine**, **remove**, or **defer**. Resolve the page/element inventory
before implementation; if a proposed removal changes approved product
scope, stop and get owner approval under AGENTS.md.

Audit coverage checklist:

- [x] Shared window and navigation: title/header actions, sidebar labels
      and icons, page transitions, refresh, dialogs, and technical-detail
      affordances.
- [x] Home: overall summary, every protection/status row, per-row icon and
      loading/status indicator, navigation cue, refresh action, update and
      restart-needed summaries, and any diagnostic counters.
- [x] Virus & threat protection: scan actions and choices, file/folder
      pickers, last-scan summaries, signature status and update action,
      automatic-update and scheduled-scan controls, progress/Stop, findings,
      quarantine/restore actions, empty states, and technical details.
- [x] System integrity: check/re-baseline actions, result summary, changed
      file list, provenance information, progress/Stop, warnings, and
      technical details.
- [x] Startup apps: each app row, enabled-state control, empty/error state,
      and advanced/system-entry details.
- [x] Firewall & network: firewall state and switch, confirmation/warning
      dialogs, listening-app rows, advanced rule controls, and technical
      details.
- [x] Applications: AppArmor summary, status labels, unavailable state,
      and profile/log details.
- [x] Protection history: activity rows, grouping, empty state, per-item
      expansion, any filters/actions, and raw audit details.

- [ ] Set shared interaction rules: use Adw `PreferencesPage`,
      `PreferencesGroup`, and `ActionRow`; use compact flat symbolic-icon
      buttons for inline actions, with clear ActionRow labels, tooltips, and
      accessible names. Keep confirmation-dialog actions text-labelled and
      remove pill styling. Every data-driven page must have
      explicit loading, ready, empty, warning/error states; loading must
      never look like “protected” or “clean”. Use text as well as color for
      status. Match Ubuntu Settings row spacing, separators, typography,
      header controls, and native dialogs; avoid custom CSS, shadow cards,
      and decorative status dots.
- [ ] **Home:** construct and show the complete page and all protection
      rows before starting status reads—never wait for a page-wide
      aggregation before the first display. Start independent asynchronous
       reads for antivirus, integrity, startup, firewall, security-update
       state, and restart-needed state; do not
      show Agents. Each row starts with an indeterminate spinner and changes
      to its plain-language state as soon as its own result arrives; a slow
      or failed check must not hold up the other rows. A failed/unavailable
      check replaces its spinner with an Unknown/error state, never an
      all-clear. Keep one calm overall summary and an explicit last-checked
      time.
      Make each protection-area row clickable and keyboard-activatable;
      activating it opens that area's matching page. Use a visible
      navigation cue (such as a chevron) so users know the rows open.
       Route antivirus, integrity, startup, firewall, and protection-history
       rows to their matching pages; update and
      restart-needed summaries have no separate page in v1.
      Refresh keeps the rows visible and reloads their states in place
      instead of clearing the page.
      Put refresh in a compact Settings-style icon action with tooltip and
      accessible name. Keep diagnostic counters collapsed and do not let
      an unavailable check produce an all-clear summary. “No actions
      needed” is allowed only after required checks finish; unavailable,
      stale, or disabled protection is shown as a review state, never as
      a clean scan result.
- [ ] **Virus and threat protection:** show the date/time, coverage, and
       outcome of the latest Quick, Full, and Custom scans in the subtitle
       of each matching scan row; retain this in the existing small user
       status file (no database or service). Do not add a separate Recent
       scan results group or Last scan row. Keep virus-definition readiness
       and update status in its own group. Add a named
      **Check for updates** action and show the last successful signature
      update time; distinguish checking, updated, already current, failure,
      authentication cancelled, and never updated. Also show whether
      signatures are ready, updating, missing, or stale, using stock
      database metadata/service state and an explicit freshness rule;
      don't offer a scan that would appear clean while definitions are
      unavailable. Use FreshClam's supported stock control path and ensure
      manual and automatic update checks cannot race or start competing
      updater processes. Request authentication only after an explicit
      user action, using fixed arguments.
      Quick scan covers the
      common v1 drop zones in §8; reconcile the GUI target list with
      the scheduled service so the two do not drift. Per owner choice,
      Full scan covers the whole computer: use the stock ClamAV binary
      through a fixed-argument `pkexec` call, include accessible mounted
      filesystems, and clearly warn that it can take a long time and asks
      for administrator authentication. Exclude pseudo-filesystems
      (`/proc`, `/sys`, `/dev`), ClamAV signature data, and the quarantine
      itself; do not silently skip mounted user volumes and document every
      exclusion.
- [ ] In Antivirus settings, provide **Automatic signature updates** and
      **Scheduled scans** switches. They control only the existing
      `clamav-freshclam.service` and `bogdanov-os-clamweekly.timer`,
      respectively; both are on by default. Confirm before disabling
      automatic updates and explain that definitions can become stale.
      Add a simple schedule editor for Daily or Weekly; show a weekday
      selector only for Weekly, plus a local-time control. Default to
      Sunday at 18:00 local time, retaining the existing up-to-one-hour
      randomized delay. Persist validated selections in a systemd timer
      drop-in (not a database); provide a clear reset-to-default action.
      Show the next run and last scheduled run from systemd/journal state.
      Explain that if the computer is off at the scheduled time, the
      persistent timer runs the missed scan after the next boot. Keep the
      existing service and timer; don't modify vendor ClamAV configuration
      or accept raw calendar strings.
- [ ] Replace the editable path field with Quick, Full, and Custom scan
      rows in that order, using compact flat symbolic-icon buttons with
      tooltips and accessible labels. Custom provides native GTK “Choose
      folder” and “Choose file” buttons; selecting a target starts the scan
      immediately. Do not add a separate selected-item action or target row.
      During Quick, Full, or custom scans, show an indeterminate progress
      indicator, current scan type, and an explicit Stop action. Stop only
      the foreground scan process (including an elevated scan), not the
      ClamAV service. Prevent overlapping scans. A stopped or incomplete
      scan must not be reported as clean; preserve findings until a
      successful scan resolves them. Keep quarantine and restore explicit
      and reversible. Distinguish “Not scanned yet”, “No threats found”,
      “Threats found”, “Some files could not be scanned”, and “Stopped”.
      Keep raw ClamAV output in collapsed details and avoid a large empty
      quarantine panel when there are no quarantined files.
- [ ] **System integrity:** lead with the last scheduled/manual check's
      date and a clear result (“No changes found”, “Changes to review”, or
      “Could not complete”), using existing journal evidence rather than
      adding a database. Provide a labeled Check system files row with a
      compact icon-only Check now button, tooltip, and accessible name.
      Show progress
      and a safe Stop action for the long AIDE check. Move AIDE terminology,
      raw output, file-provenance checks, and baseline/configuration details
      under collapsed Technical details. Never imply that an absent or
      uninitialized baseline means the system is clean. Make any
      re-baselining action explicit, explain its consequence, and keep it
      unavailable until the required provenance checks pass.
- [ ] **Startup apps:** show user startup apps by friendly app name and
      enabled state; use a Settings-style switch for reversible
      enable/disable. Use the app's display name/description rather than
      its `.desktop` filename. Hide paths and system-wide startup
      methods under a collapsed advanced section; system entries stay
      read-only. Add clear empty, loading, and error states.
- [ ] **Firewall:** show effective UFW state at the top with a
       prominent On/Off switch. Toggle only UFW enablement through fixed
       `pkexec` arguments and preserve existing rules/defaults. Read
       effective runtime state, not just the config-file flag. If UFW is
       missing, offer installation from standard Ubuntu repositories only
       after the user explicitly turns the firewall on; otherwise distinguish
       it from unknown state. Explain what “On” means; confirm before
       turning protection off, and warn before enabling if active remote
       access/listeners could be interrupted. On authentication cancel or
       command failure, restore the switch to the actual state and explain the
       result. Show
      listening application names in plain language;
      put port numbers, addresses, PIDs, raw UFW output, and rule editing
      under collapsed Advanced/Technical details. Distinguish Off from
      Not installed, Unknown, and Updating. In Advanced, show current
      allow rules and remove a selected rule; don't make users guess a
      port to remove or silently replace their rule set.
- [x] **Applications:** omitted from v1 navigation and Home; do not build
       the status-only AppArmor page or imply every application is confined.
- [ ] **Protection history:** describe the actual coverage—changes to
      monitored locations, not every event on the computer. Show recent
      activity as date + understandable change/object; group duplicate
      audit records for one action into one row. Tuck uid, pid, ppid,
      executable, raw audit fields, and audit logs into per-item or
      bottom-collapsed details. Empty state must say no monitored changes
      were recorded, not “no threats”.
- [ ] **Updates and restart state:** keep this as a short Home status row,
      not another sidebar destination. Report only what the stock
      unattended-upgrades state can verify; show restart-needed
      separately and provide no update/install action in this UI.
- [ ] **Shared navigation and dialogs:** verify the sidebar labels/icons
      match the visible page titles; use the native GTK file chooser and
      Adw confirmation dialogs for full scans, firewall changes, and
      quarantine actions where accidental activation would disrupt work.
      Keep keyboard navigation and narrow-window behavior usable; don't
      make essential actions depend on color, hover, or a tooltip alone.
      Use the current GNOME Settings page as the layout reference, including
      grouped rows, compact contextual controls, and a restrained header;
      avoid adding a new dashboard/card visual language.
- [ ] **Launch and authentication:** launch the GUI as the logged-in user,
      not through `sudo` or `pkexec`. Opening the app, loading Home, reading
      status, refreshing, and navigating between pages must not request an
      administrator password. Keep `pkexec` authentication for privileged
      operations only after an explicit user action; diagnose and eliminate
      the duplicate password prompt on launch. Do not add blanket
      passwordless `sudo`/polkit rules or run the GUI as root.
- [ ] Inline actions across all pages use compact flat symbolic-icon buttons;
      the row text, tooltip, and accessible name identify each action.
      Confirmation dialogs retain explicit text-labelled actions.
- [ ] On every page, show the user-facing status and next action first;
      move raw paths, PIDs, audit fields, package provenance, service
      names, and rule editing into collapsed “Technical details” at the
      bottom. Keep viewers read-only, limited to a fixed allowlist of
      relevant logs/configuration, and one action away.
- [ ] Remove Agents from the v1 sidebar and Home protection areas, and
      remove its status-only placeholder page. Revisit the section after
      the OS MVP; agent sandboxing/isolation remains deferred to v2.
- [ ] Update the page-specific loading/refresh behavior consistently.
      Long-running integrity checks should also show progress and a safe
      stop action where cancellation can be guaranteed.

### Redesign acceptance and retest

- [ ] Quick, Full, and Custom scan actions appear in that order with
       Ubuntu/GNOME symbolic icons, tooltips, and accessible names.
       Choosing a custom file or folder starts its scan immediately without
       a separate selected-item action; dates/outcomes survive GUI restart,
       and clean, infected, error, and cancelled results remain distinct.
- [ ] Antivirus shows signature readiness/update time truthfully. With
      signatures unavailable or a scan incomplete, it never presents a
      successful clean result.
- [ ] **Check for updates** reports in-progress, updated, already-current,
      failed, authentication-cancelled, and never-updated states truthfully;
      its timestamp reflects the last successful database update. A manual
      check does not race the enabled automatic FreshClam service.
- [ ] Automatic signature updates and scheduled scans can each be turned
      off and back on in the disposable VM; the displayed state follows
      the effective service/timer state, defaults remain on, and no
      configuration or history is lost. Disabling automatic updates
      explains the stale-signature consequence. Scheduled-scan history
      remains available after its timer is disabled. Change the scan
      schedule through daily and weekly settings, verify weekday/time and
      next-run reporting, reset to the default, and confirm the custom
      schedule survives a GUI restart and safe host-installer rerun.
      Authentication cancellation or a failed schedule change must leave
      the previous schedule intact and display a clear result.
- [ ] Each Home protection-area row opens its matching page by mouse
      click and keyboard activation; the navigation cue is visible and
      the row's status text remains readable in narrow-window and dark
      mode layouts.
- [ ] On first open, Home is already populated with all status rows and
      per-row loading indicators before checks finish. Verify delayed,
      independently completing, and failed checks: one slow/error result
      neither blanks the page nor blocks other rows from updating. Refresh
      keeps the page structure visible while states reload; no custom test
      server is added.
- [ ] Launch Security Center from the app menu as a normal user and verify
      there are no password prompts on startup, Home loading, refresh, or
      page navigation. Verify the GUI process is not root; a privileged
      action still requests authentication only after it is explicitly
      activated, and cancelling it does not report success.
- [ ] The Full scan command uses only fixed arguments, has the documented
      exclusions, authenticates only after an explicit user action, and
      can be stopped without leaving `pkexec`/ClamAV scan processes behind.
- [ ] All pages visibly distinguish loading from clean status. Empty and
      error states are understandable; icon-only controls expose a
      tooltip and accessible label; no pill-shaped controls remain.
- [ ] Home never shows “No actions needed” while a required status is
      loading, unavailable, stale, or in a review state; security updates
      and restart-required are distinct.
- [ ] Firewall can be enabled and disabled from its switch in the
      disposable VM. The displayed state follows the effective UFW state;
      existing rules are preserved; disabling requires confirmation;
      auth cancellation/failure restores the real state and shows a clear
      message. Test the enabled and disabled states without changing the
      owner's firewall. Advanced rule management lists existing rules and
      removes the selected rule; it never silently rewrites the rule set.
- [ ] Startup app toggles disable and re-enable a user XDG entry; the
      normal view shows friendly names and states, not file paths. System
      entries remain read-only.
- [ ] Integrity status uses the last available journal result, handles an
      absent baseline as “not ready”, and can cancel a running check
      without leaving a child process. Re-baselining remains gated by
      provenance verification.
- [ ] Protection history groups records from one audit event, has a
      readable empty state, and exposes actor/path/log details only when
      expanded.
- [ ] Agents is absent from both navigation and Home; no unsupported
      v1 agent-protection capability is implied.
- [ ] Technical details are collapsed by default and open the expected
      read-only log/configuration. Primary novice workflows remain usable
      without opening them.
- [ ] Review the window at the normal size and a narrow size, in light and
      dark modes; verify row text, switches, dialogs, keyboard focus, and
       reduced-width navigation remain usable.
- [ ] Verify the colored Security Center launcher icon is clearly visible
      against the light dock; confirm the tray shield remains unchanged.
- [ ] Re-run the affected Step 3 scenarios in the disposable VM using
       temporary test fixtures only; capture fresh screenshots for Home
       loading/ready, scan progress/stop/results, and each redesigned page.
       Run the existing unit/lint checks. Do not touch the preserved EICAR
       fixture or begin the deferred 24-hour soak in the VM.

Owner testing note (2026-12-20): UI/VM click-through is intentionally left
to the owner. The implementation now keeps GTK page construction in
`src/boss-security-center` and stock-component operations in
`src/security_center_core.py`; the host unit suite imports the core directly.
Forty-eight unit tests, Python compilation, pyflakes, shell syntax/ShellCheck,
and `git diff --check` pass. This does not mark the visual or interactive
redesign checks above complete.

Criterion: owner reviews the refreshed prototype and its evidence before
dense local testing. This does not complete the deferred Step 3 soak or
authorize Step 5 / OS-build integration.

## Step 4. ADR revision (approval gate)

- [x] Draft the ADR change: Security Center MVP scope is approved
      post-OS-MVP; package list fixed to PLAN.md §4 (Ubuntu
      repositories only); GUI+settings boundary recorded; v2 list
      (scan-on-exec, clamonacc, Falco, Wazuh, agents) stays deferred.
- [x] Owner approval recorded per AGENTS.md: ADR-073 added first, then
      SPEC §13 and PLAN.md synchronized (2026-12-20).

Criterion: approval written down. **Step 4 complete.** The owner has
separately requested no OS-build integration until local polishing is
finished and says to proceed; the prototype remains host-only meanwhile.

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
