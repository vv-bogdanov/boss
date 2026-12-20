# BOSS Security Center — Technical Specification

> Status: post-MVP workstream, scoped by [ADR-073](../ADR.md) and owner
> approval on 2026-12-20. Execution steps and gates are in [STEP.md](STEP.md).
> Build and validate the host prototype first. OS-build integration remains
> paused until the host gates pass and the owner separately says to proceed.
>
> Owner decisions recorded here:
>
> - **Ours is only the GUI and the settings.** No custom protection
>   mechanisms, no helper daemon, no database, no event store of our own.
> - **Scan-on-exec is postponed to v2** (see §11).
> - Build and verify on the host first, then integrate into the OS build.
> - Owner requested local polishing before any OS-build integration; Step 5
>   is not authorized to start yet.

## 1. Principles

- All protection mechanisms are ready-made Ubuntu components from the
  standard Ubuntu repositories (plus the already-approved WineHQ repo).
  No third-party repositories in v1.
- Project-owned code is the GUI only. Everything else we contribute is
  settings: systemd timer/service units, auditd rules,
  and configuration snippets for AIDE and ClamAV.
- The GUI calls the stock binaries directly (`clamdscan`, `aide`,
  `ausearch`, `ufw`, `apt-get download`, `dpkg-deb`, `systemctl`, `ss`),
  via `pkexec` with fixed arguments where privileges are needed. There
  is no separate privileged helper component.
- System components work independently of the GUI. Killing or closing
  the GUI changes nothing.
- Silence on a stock system: no findings during ordinary browsing,
  updates, printing, or Wine application launches. Few prompts, no
  forced restarts, no automatic deletion (ADR-045).
- Every destructive action (quarantine, disable autostart, firewall
  rule) is reversible.

## 2. Architecture

A single GNOME-Settings-style GUI (sidebar sections, preferences pages)
over stock tools:

- **Settings layer (ours, declarative):** timer units that run stock
  checks (`aide --check`, `clamdscan` over drop zones, `debsums`),
  auditd watch rules, desktop entry. Privileged GUI calls use the
  stock `pkexec` action (fresh admin authentication per call).
- **Stock layer:** clamd/freshclam, AIDE, auditd, debsums, ufw, ss,
  AppArmor, unattended-upgrades, systemd. Outputs land in the journal.
- **GUI layer (ours):** reads files, `ss`, and journal output; when
  opened it aggregates the scheduled checks into one severity summary
  and re-shows an unseen HIGH+ result once (per result identity —
  the "latest alert replay" pattern). No aggregation daemon: the GUI
  does it on open, the timers do the checking.

## 3. MVP v1 modules

| Module | Stock tool | GUI page |
| --- | --- | --- |
| Overview | journal aggregation of the timers below | Severity summary, tool states, "restart required" |
| Antivirus | `clamav-daemon`, `clamav-freshclam`, weekly `clamdscan` of drop zones | Quick scan, full-computer scan, custom file/folder scan, last-scan times, signature-update status/time, manual update check, automatic-update and scheduled-scan controls, infected list, quarantine / restore |
| Integrity | `aide` weekly check, `debsums`, APT provenance re-download | Changed files, provenance verdict per file, re-baseline after verification only |
| Startup | auditd watches + filesystem inventory | All autostart locations; reversible disable for XDG entries |
| Firewall | `ufw`, `ss` | Firewall on/off control, listening apps, advanced allow/remove-port rules |
| Events | auditd events grouped by message | What happened, object, initiator (uid/pid/ppid/exe), verdict, risk, actions |
| Updates | unattended-upgrades (already in the OS) | Status row + reboot-required notice |

AppArmor's status-only Applications page is hidden from v1 navigation and
Home; do not construct its page or add an Applications summary row.

The status-only Agents page is omitted from the v1 navigation and Home.
Revisit it after the OS MVP with an agreed scope; agent sandboxing remains
deferred to v2 (§11).

## 4. Components (Ubuntu 26.04 repositories)

Versions verified with `apt-cache` on 2026-12-20:

| Package | Candidate | Role |
| --- | --- | --- |
| `clamav`, `clamav-daemon`, `clamav-freshclam`, `clamdscan` | 1.5.5 | Antivirus daemon (socket-activated in v1: idle clamd measured ~990 MB RSS), client scan, signature updates |
| `aide`, `aide-common` | 0.19.2 | File-integrity baseline and checks |
| `auditd` | 4.1.2 | Change auditing with initiator attribution |
| `debsums` | 3.0.2.3 | Fast first pass over packaged files |
| `ufw` | stock, inactive by default | Firewall front-end (deny incoming when enabled) |
| `apparmor` | stock, active | Application confinement (status only in v1) |

Not in v1: Falco and Wazuh agent (not in Ubuntu repositories; heavy
platforms), `clamonacc` real-time mode (opt-in only after performance
measurements, see §11).

## 5. File Integrity — special requirement

Not just comparing against a local hash database. Independent
verification of provenance:

- Normal APT update — verified against the signed repository.
- User-installed program — provenance checked per file.
- Change without a known update — finding.
- Local checksum database also changed — re-download the official
  `.deb` of the installed version through APT (signature already
  verified by apt) and compare the payload.
- Cannot confirm provenance (offline, not from a package) — verdict
  `unverifiable` / `not-from-package`, never silently "OK".

`debsums` is only the fast first pass; the verdict comes from the
provenance check. Legitimate conffile edits downgrade to INFO.
Reference data (AIDE database) is root-owned and is re-baselined only
after provenance verification, from the GUI, on explicit user action.

## 6. Startup Protection

Monitored locations: systemd system/user units and timers, cron
(user and system), XDG Autostart, shell startup files, udev rules,
PAM, SSH `authorized_keys`, kernel module loads (auditd), bootloader
and initramfs package contents (covered by integrity checks).

On change: an audit event is recorded with the initiator; the GUI
shows it with the originating process, the executable's origin, the
verification result, and actions (disable entry, stop unit — where
stock tools allow it reversibly).

## 7. Network Security

- The host prototype installer installs `ufw` but leaves its firewall
  state and existing rules unchanged by default. Enabling it in the GUI is
  an explicit action; if the package is missing, install it from standard
  Ubuntu repositories before enabling. The separate explicit installer
  flag may set deny-incoming / allow-outgoing defaults.
- The GUI shows effective firewall state and provides an explicit On/Off
  control. Toggling uses fixed `pkexec` arguments and preserves existing
  rules; it must not silently rewrite policy. Explain the effect of each
  choice and confirm before disabling incoming protection.
- GUI lists listening ports and outbound connections from `ss`, with
  the owning process when privileges allow.
- A non-loopback TCP listener outside the settings allowlist
  (shipped empty) is a MEDIUM finding. UDP stays informational.
- Port allow/remove goes through `ufw` via pkexec.
- Known v1 limitation: no per-process outbound blocking (would need a
  custom eBPF component — excluded by §12).

## 8. Antivirus

- Scheduled weekly scan of drop zones only: `~/Downloads`, `~/Desktop`,
  `/tmp`, `/var/tmp`, autostart directories, `~/.local/bin`
  (file-list, one filesystem), preferring `clamdscan --multiscan
  --fdpass` when the daemon runs.
- Scan errors with zero infected files are a NOTE, not a finding
  (files that cannot be read are listed, not alarmed).
- Infected files are found, listed, and quarantined by explicit user
  action (move to a root-owned quarantine directory created by the
  installer settings; restore is one click). Nothing is auto-deleted
  (ADR-045).
- The GUI offers Quick scan over the common drop zones above, Full scan
  over the whole computer, and a user-selected file/folder scan. Full
  scan is explicitly launched through fixed-argument `pkexec`, includes
  accessible mounted filesystems, and explains that it may take a long
  time and require administrator authentication. It excludes only
  pseudo-filesystems (`/proc`, `/sys`, `/dev`), ClamAV signature data, and
  the quarantine; every exclusion is documented. The user can stop the
  foreground scan without stopping the ClamAV service.
- Persist the last Quick, Full, and Custom scan time/outcome in the existing
  small user status file; show it beside the matching scan option rather than
  in a separate recent-results group. Do not add a database or daemon. A cancelled,
  incomplete, or errored scan must never be shown as clean.
- Provide a user-invoked **Check for updates** action and show the last
  successful signature-database update time. Distinguish “Checking”,
  “Updated”, “Already up to date”, “Could not check”, and “Never updated”;
  derive status from stock FreshClam/service state and database metadata,
  not a new database. Use the supported stock mechanism so a manual check
  cannot race the automatic FreshClam service; never launch a competing
  updater process.
- Provide an **Automatic signature updates** switch backed by the existing
  `clamav-freshclam.service`. It is enabled by default; disabling requires
  an explicit confirmation and leaves a clear warning when signatures
  become stale. Provide a **Scheduled scans** switch backed by the existing
  `bogdanov-os-clamweekly.timer`, enabled by default. Let users choose
  daily or weekly; for weekly scans, choose a weekday; choose a local
  start time. The default is weekly on Sunday at 18:00 local time, with
  the current up-to-one-hour systemd randomized delay retained. Store schedule
  changes in a systemd timer drop-in, not a database or custom scheduler;
  validate only supported frequency/day/time values and never accept raw
  calendar expressions. The timer is persistent: if the computer is off
  at the scheduled time, explain that the missed scan will run after the
  next boot. Do not write to vendor ClamAV configuration.
- Read the last scheduled scan time/result from the journal; disabling
  the timer does not erase its history. When automatic updates are off or
  definitions are stale/unavailable, never represent a scan as current and
  fully clean.
- Signature databases are not shipped in the ISO; freshclam downloads
  them after installation. Until then the page says so plainly.
- Real-time on-access scanning (`clamonacc`) and **scan-on-exec** are
  v2 (see §11).

## 9. Events and findings

One event/finding shape everywhere: what happened, object, initiator
process and user, executable origin, verification result, severity
(`CRITICAL/HIGH/MEDIUM/LOW/INFO`), available actions. Severities, the
findings-vs-notes split, and the "0 infected but scan errors" nuance
are adopted from the CASTLE workstation scan
(`castle-security-scan`: logic ported as settings + GUI aggregation,
not copied code; its hardcoded user/uid/paths and WireGuard allowlist
are not ported).

Adopted from CASTLE into v1: severity model + notes, drop-zone scan
targets, `debsums` as first pass, non-loopback listener check,
login-time replay of an unseen HIGH+ result (once per result).

Explicitly not adopted (majority home users): Docker-group HIGH
finding (informational at most), Lynis (noisy for a desktop), nmap
port scans (`ss` already answers the question), failed-units as a
finding (counter in Overview diagnostics only).

## 10. GUI

GNOME Settings layout: `Adw.NavigationSplitView` sidebar with section
rows and icons; per-section `Adw.PreferencesPage` with
`Adw.PreferencesGroup`/`Adw.ActionRow` entries. Sections: Home, Virus & threat
protection, System integrity, Startup apps, Firewall (working title), and
Protection history. Applications and Agents are omitted from v1 navigation
and Home.
A status-bar shield icon (BOSS Shell extension status area) mirrors
the aggregated severity: red for CRITICAL/HIGH, yellow for warnings,
normal otherwise, with a textual status tooltip, a local menu, and
left-click to open the GUI and right-click to show the local menu.
Python + GTK4/Adwaita, the same stack as the existing BOSS Run dialog:
no new runtime dependencies in the image.

GUI rules:

- **Standard styles only:** stock Adwaita widgets and theme tokens
  (`@success_color`, `@warning_color`, `@error_color`); no custom
  palette, fonts, or spacing beyond Adwaita defaults. Bogdanov
  Default applies through the normal theme mechanisms.
- **Reuse translated strings:** labels go through the system
  translation domains that already ship on Ubuntu
  (`gnome-control-center`, `gnome-shell` via `GLib.dgettext`, the
  same trick the Run dialog uses) wherever a stock string exists;
  our own strings stay English until a translation source exists —
  no invented partial localizations.
- **Windows-familiar content:** section names mirror Windows
  Security/Settings vocabulary — Home, Virus & threat protection,
  System integrity, Startup apps, Firewall, and Protection history; status
  wording follows the same plain language ("No actions needed").

**Open label choice (2026-12-20):** shorten “Firewall & network protection”
to either “Firewall” or “Network protection”. The installed development
guest has no `gnome-control-center` translation catalogs. The current upstream
Russian catalog translates the stock label “Network” as “Сеть”; it has no
entries for “Firewall”, “Network protection”, or “Firewall & network
protection” ([upstream `po/ru.po`](https://github.com/GNOME/gnome-control-center/blob/main/po/ru.po),
PO revision 2026-08-25). Keep “Firewall” as the working label because v1
controls UFW; confirm the final short label with the owner.

## 11. Deferred to v2

- **Scan-on-exec** (owner decision): trigger on process execution
  (auditd EXECVE / audisp plugin), scan each distinct binary content
  (sha256) once via a verdict cache, skip dpkg-owned verified
  binaries, react asynchronously (notify + quarantine action).
  Blocking fanotify mode only as an opt-in after measurements.
- `clamonacc` real-time mode (opt-in toggle after perf measurements).
- Falco runtime detection and Wazuh FIM (external repositories, heavy
  platforms — need a separate ADR if ever).
- Agent sandboxing (bubblewrap profiles, MCP/tool control in the
  agent host) — tied to the AI phase in SPEC §13.
- Per-process outbound firewall control; custom AppArmor profiles;
  Lynis as a manual audit button (placement and workflow pending review).

Owner proposal (2026-12-20; **not approved for v1 and not part of the
current package list**): evaluate `chkrootkit` and `rkhunter` as sources
of rootkit indicators, and review Lynis as an opt-in manual system audit.
After the current UI refresh, discuss which existing page(s) should host
these checks—or whether a separate section is warranted—and how to label
confidence, false positives, evidence, and follow-up actions. Until that
discussion records a decision, do not install these tools, add status
claims, or change the v1 scope in §4.

## 12. Hard constraints

- No custom low-level protection mechanisms, no custom antivirus
  engine, no custom EDR.
- No heavy server platforms; no Redis/databases/extra daemons — the
  journal is the event log, timers are settings, the GUI aggregates.
- No third-party APT repositories in v1.
- Do not block legitimate operations without a clear reason.
- All delete/stop/quarantine actions reversible where possible.
- System components work independently of the GUI.
- Package sources verified; stock Ubuntu update flow untouched
  (ADR-005, ADR-006, ADR-014).

## 13. Delivery order

Host first, OS build second, gated by [STEP.md](STEP.md):
VM measurements → host prototype scenarios → ADR revision →
integration into `install.sh`/`overlay/` → VM acceptance from the
built ISO. For the repeatable host-VM iteration commands, see
[DEV.md](DEV.md). Dates and versions stay open, as in the main project.

## 14. UI refresh

Owner request (2026-12-20): make the default experience clear to ordinary
users, keep technical complexity out of the way, provide quick read-only
access to logs and configuration for power users, and match stock GNOME /
Ubuntu Settings. The guest reference is GNOME Settings 50.3
(`vm/security-center/shots/reference-gnome-settings-network-2026-12-20.png`).
Additional guest captures for Network, Apps, Privacy & Security, Power, and
Sharing are in `vm/security-center/shots/reference-ubuntu-settings-*-2026-12-20.png`.
They are VM artifacts and remain Git-ignored, consistent with ADR-059.
Avoid oversized pill-shaped actions; prefer compact, accessible controls.
Owner-provided Windows Security screenshots are inspiration, not a
pixel-copy requirement: borrow recognizable protection categories,
plain-language status summaries, and grouped settings with clear labels.
Keep Ubuntu's familiar vertical PreferencesGroup / ActionRow layout; cards
are optional. Do not add Windows-only controls or v2 protection features
such as real-time scanning or scan-on-exec just to resemble the reference.

- **Option A (recommended): contextual details.** Keep the existing
  `Adw.NavigationSplitView` and feature pages. On Home, use clickable,
  keyboard-activatable rows with an icon, a short status, a visible
  navigation affordance, and a direct route to the matching feature page.
  Put plain-language status and the primary action first; move raw output
  and fixed, read-only log/configuration viewers into collapsed “Technical
  details” sections on the relevant pages. Use compact Adwaita icon actions
  with tooltips and accessible labels; keep text labels on important user
  actions. Cost: modest additional GUI code for the viewers and curated
  paths.
- **Option B: separate Diagnostics page.** Keep feature pages very simple
  and put log/config viewers in one “Advanced” destination. This keeps
  technical content centralized but makes it less contextual and adds a
  navigation surface.

**Owner choice (2026-12-20):** implement Option A. Option B was not chosen.
Both options retain stock GTK4/Adwaita styling, the GUI + settings boundary,
fixed-argument `pkexec` calls, and no new service, helper, or runtime
dependency.

**Owner direction (2026-12-20):** hide the Agents section from v1 and
revisit it after the OS MVP. This removes a status-only page that offers
no current user action; agent sandboxing/isolation remains deferred to v2.

**Owner UI requirements (2026-12-20):** Home shows per-area loading and
plain-language states. Construct and show every protection row before
starting status reads; load each row asynchronously and update it as its
own result arrives, without waiting for a page-wide aggregate. Clickable
rows navigate to their matching feature pages. Antivirus offers Quick,
Full-computer, and custom file/folder scans with persistent last-scan
times/outcomes shown in each matching row, progress, Stop, a manual
signature-update check and timestamp, and controls for automatic signature
updates and the existing scheduled scan. Keep virus definitions in their
own settings group. Network exposes a safe UFW On/Off control. The detailed
page hierarchy, warnings, and retest evidence are specified in [STEP.md](STEP.md).

**Scheduled-scan editor (owner choice, 2026-12-20):** implement the
frequency/day/time editor (daily or weekly, weekday when weekly, local
time) in addition to the enable/disable switch. The default is weekly on
Sunday at 18:00 with the existing randomized delay; because the timer is
persistent, an offline computer runs a missed scan after its next boot.
Persist custom values in a systemd timer drop-in so they survive GUI
restarts and safe installer reruns; no database, helper, daemon, arbitrary
calendar input, or vendor unit edit. This adds validation, privilege/error
handling, reset behavior, and VM coverage compared with a simple switch,
but reuses the supported systemd timer mechanism.

**Windows Security references (owner supplied 2026-12-20):** use familiar
protection categories, a clear overall state, direct common actions, and
recognizable on/off settings, translated into Ubuntu's Adwaita
PreferencesGroup/ActionRow layout. Do not copy Defender branding, colors,
or card styling. The eight attachment images were reviewed visually;
screenshots 2–8 also show Windows Security rather than Ubuntu Settings.
Their original files are visible in chat but not available in the
workspace, so copying them to `SecurityCenter/references/windows-security/`
remains pending. Actual Ubuntu Settings pages were captured from the
development guest and reviewed for visual patterns; see [STEP.md](STEP.md)
and the ignored screenshot files above. Use those Ubuntu captures—not the
Windows references—for visual styling.
