# BOSS Security Center — Technical Specification

> Status: post-MVP proposal (ADR-042, ADR-044, ADR-045). MVP scope was
> defined by the owner on 2026-12-20; execution steps and gates are in
> [STEP.md](STEP.md). Implementation goes to the OS build only after the
> host prototype passes and the ADR revision is approved.
>
> Owner decisions recorded here:
>
> - **Ours is only the GUI and the settings.** No custom protection
>   mechanisms, no helper daemon, no database, no event store of our own.
> - **Scan-on-exec is postponed to v2** (see §11).
> - Build and verify on the host first, then integrate into the OS build.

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
| Antivirus | `clamav-daemon`, `clamav-freshclam`, weekly `clamdscan` of drop zones | Manual scan of a chosen folder, infected list, quarantine / restore |
| Integrity | `aide` weekly check, `debsums`, APT provenance re-download | Changed files, provenance verdict per file, re-baseline after verification only |
| Startup | auditd watches + filesystem inventory | All autostart locations; reversible disable for XDG entries |
| Network | `ufw` enabled at install (deny incoming), `ss` | Firewall status, listening ports with processes, allow/remove port, non-loopback listeners outside the allowlist are findings |
| Applications | AppArmor (stock, already active) | Status only; no custom profiles in v1 |
| Events | auditd events grouped by message | What happened, object, initiator (uid/pid/ppid/exe), verdict, risk, actions |
| Updates | unattended-upgrades (already in the OS) | Status row + reboot-required notice |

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

- Firewall baseline: `ufw` default deny incoming / allow outgoing,
  enabled by the installer settings; listening-port exceptions are
  argued per service (loopback-only where possible).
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
`Adw.PreferencesGroup`/`Adw.ActionRow` entries. Sections: Overview,
Antivirus, Integrity, Startup, Network, Applications, Agents (status
placeholder in v1 — sandbox profiles are a v2/AI-phase item), Events.
A status-bar shield icon (BOSS Shell extension status area) mirrors
the aggregated severity: red for CRITICAL/HIGH, yellow for warnings,
normal otherwise, with a textual status tooltip, a local menu, and
double-click to open the GUI.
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
  System integrity, Startup apps, Firewall & network protection,
  Applications, Agents, Protection history — and status wording
  follows the same plain language ("No actions needed").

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
  Lynis as a manual audit button.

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
built ISO. Dates and versions stay open, as in the main project.
