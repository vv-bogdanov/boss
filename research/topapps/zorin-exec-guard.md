# Zorin Exec Guard after MVP

Source review dated 2026-12-07. The code was not run on the Kubuntu base used at the time. EXE/MSI interception and native app suggestions are deferred until after MVP. Forking and integration require separate approval and have not been performed. [ADR-051](../../ADR.md)

## Findings

- Zorin Exec Guard provides executable-file handlers and a suggestion dialog. Reviewed commit `bf126e4ba2cd846ee48ce17b7979d2fb5ffa711e` dated 2026-04-29. [Source](https://github.com/ZorinOS/zorin-exec-guard)
- Version 1.6.3 of the separate database contained 432 records with Windows rules. The count describes records. No application tests were counted. Reviewed commit `546b6edc3ffdc543ba2378c9c8d2d21e69377585` dated 2026-12-02. [Application database](https://github.com/ZorinOS/zorin-exec-guard-app-db)
- Windows App Support is the user-facing Wine layer. Exec Guard and its database identify apps and offer suggestions. Evaluate the handler on its own before considering the Zorin metapackage. [Windows App Support documentation](https://help.zorin.com/docs/apps-games/windows-app-support/)

## How it works

1. The desktop entry accepts one file through `%f` and declares EXE, MSI, and MSIX MIME types. Check actual MIME detection in the target file manager, now Nautilus. MSIX is outside MVP. [Desktop entry](https://github.com/ZorinOS/zorin-exec-guard/blob/bf126e4ba2cd846ee48ce17b7979d2fb5ffa711e/desktop/com.zorin.exec-guard.windows.desktop.in)
2. Exec Guard reads `/usr/share/zorin-exec-guard/app_db.json` and selects the first case-insensitive regex match against the file's basename. Renaming a file can change the result. The matcher does not inspect the installer contents or signature and cannot establish safety. [Shared implementation](https://github.com/ZorinOS/zorin-exec-guard/blob/bf126e4ba2cd846ee48ce17b7979d2fb5ffa711e/zorin_exec_guard/exec_guard.py)
3. The database can point to an installed application, APT or Flatpak, a web link, Steam, or an alternative. The UI should label the same Linux application, a separate alternative, and a web edition distinctly.
4. The Windows handler supports `wine start /unix` and offers to install `zorin-windows-app-support` when Wine is missing. Proton selection is outside its behavior. [Windows handler](https://github.com/ZorinOS/zorin-exec-guard/blob/bf126e4ba2cd846ee48ce17b7979d2fb5ffa711e/bin/zorin-exec-guard-windows)

## Integration constraints

| Source observation | Implication for Bogdanov OS |
| --- | --- |
| GTK3, Python GI, python3-apt, APTDaemon GTK widgets, and Flatpak GI are dependencies. [Package metadata](https://github.com/ZorinOS/zorin-exec-guard/blob/bf126e4ba2cd846ee48ce17b7979d2fb5ffa711e/debian/control) | Check availability and dependency cost on Ubuntu Desktop. GTK alone has no GNOME Shell requirement. |
| The store opens through the `org.gnome.Software` D-Bus name and APT installation uses AptClient. | Store interoperability, previously considered for Discover, remains unverified on Ubuntu App Center. Check supported handoff and stock installation paths. A custom package manager is outside scope. |
| The package name, links, and copy are Zorin-specific, with one fixed JSON database. | The reviewed code exposed no external extension mechanism. A package copy or second JSON file alone would leave integration gaps. |
| The database maps Acrobat to Evince, WinRAR to p7zip-rar, and 7-Zip to p7zip-full, among other specific targets. | Verify package names and desktop IDs on Ubuntu Desktop. The original review listed Okular and Ark as candidates. Also check the chosen base's existing PDF and archive tools. |
| An unknown EXE gets a warning and a Run Anyway choice. There is a separate Linux handler. | Agree on a future flow with few repeated prompts. DEB and AppImage handling are outside this proposal. |

The reviewed license metadata lists GPL-3+ for the code and GPL-2+ for the database. Source headers also mention GPLv3. Before redistribution, review the included licenses, notices, and exact terms for selected files. The full audit is pending. [Code license metadata](https://github.com/ZorinOS/zorin-exec-guard/blob/bf126e4ba2cd846ee48ce17b7979d2fb5ffa711e/debian/copyright) · [Database license metadata](https://github.com/ZorinOS/zorin-exec-guard-app-db/blob/546b6edc3ffdc543ba2378c9c8d2d21e69377585/debian/copyright)

## Proposed post-MVP workflow

Open an EXE or MSI, identify it, offer the same application for Linux when available or clearly label an alternative or web edition, and allow the user to continue with the Windows version. Treat unknown files as unclassified. Install only after the user chooses an option. Cancellation should leave packages untouched. A Chrome suggestion is independent of ISO preinstallation.

Test current upstream in a clean VM, then assess narrow database and desktop integration changes for the target base. Keep any necessary adaptation small and offer appropriate changes upstream. Avoid a long-lived fork and keep database rule work separate from engine changes.

### Decisions before integration

The earlier proposal to include interception in MVP was superseded by the decision to defer it. When work resumes, choose an existing package or justify a narrow Exec Guard/database adaptation. Any exception to ADR-004 or ADR-035 requires approval under [the working agreements](../../AGENTS.md). Verify known and unknown files, user choice and cancellation, missing native targets, false matches, and fallback to the Windows launch path. No approval request is currently open.
