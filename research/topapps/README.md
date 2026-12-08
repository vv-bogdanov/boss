# Windows application download research

Observed on 2026-12-07. The sample contains 58 normalized entries from 80 listings across three sites. It excludes 17 mobile or ISO entries and merges architecture duplicates. The figures describe the selected download lists and do not estimate global popularity or installed share.

## Sources and limitations

| Code | Source | Sample |
| --- | --- | --- |
| FH | [FileHippo — Popular Windows](https://filehippo.com/popular/) | First 20 cards. The time window and formula are unspecified and the cards have no download counts. |
| TW | [TechSpot — This week](https://www.techspot.com/downloads/popular-this-week/) | First 40 cards in the cross-platform main list. Original ranks are retained after filtering. |
| MG | [MajorGeeks — Top Downloads](https://www.majorgeeks.com/mg/topdownloads/index.html) | First 20 rows of the main This Week list with its Downloaded counts. The sidebar ranks differently and was excluded. |
| CNET | [Download.com](https://download.cnet.com/) | HTTP 412 prevented access to the ranking. |

[sources.json](sources.json) preserves original names, positions, published counts, and exclusion reasons. Keep each site's numbers separate because time windows, audiences, and methods differ. A rank without a count gives no download volume. TechSpot's all-time list was reviewed separately. Antivirus and optimizer entries reflect demand for Windows tasks.

The research priority is a proposal. **P0** covers the first routing investigations after MVP. **P1** covers the next group or candidates for direct Wine testing. **P2** covers complex or specialized workflows. **P3** covers runtimes, Windows system utilities, or out-of-scope scenarios. Native availability and functional equivalence require separate checks on Ubuntu Desktop. These are untested candidates for research. The current MVP tests use direct EXE/MSI cases. [MVP smoke tests](../../PLAN.md#mvp-smoke-tests)

## Shortlist

| Priority | Application | Source ranks | Proposed route or limitation |
| --- | --- | --- | --- |
| P0 | Google Chrome | FH:5, TW:4 | Offer the same Linux app from its official source. Keep installation optional. |
| P0 | Adobe Acrobat Reader | FH:3, FH:20 | Consider Okular for reading and annotation. Check forms, signatures, and Acrobat-specific features separately. |
| P0 | Adobe Photoshop | FH:12 | Distinguish the Windows app, web edition, and alternatives. GIMP and Krita are candidates with their own feature sets. |
| P0 | Adobe Premiere Pro | TW:19 | Evaluate Kdenlive against an actual editing workflow. |
| P0 | AnyDesk | FH:2 | Offer the same Linux app. Check Wayland, inbound connections, and required features. |
| P0 | CCleaner | FH:7 | Explain the Windows-specific role. A Linux replacement is optional. |
| P0 | Mozilla Firefox ESR (Legacy) | MG:18 | Offer the current supported Firefox release for Linux and exclude the legacy build. |
| P0 | Steam | TW:34 | Consider native Steam as optional. Check games and Proton separately. |
| P0 | VLC | FH:11, FH:17 | Consider native VLC and select an official or distribution source. |
| P0 | WinRAR | FH:9, FH:14 | Consider Ark and archive backends. Check RAR and 7z, passwords, and required operations. |
| P1 | Adobe Illustrator | TW:36 | Consider Inkscape and verify formats and workflows separately. |
| P1 | Adobe Lightroom | TW:26 | Consider darktable or RawTherapee. Check catalog management and RAW workflows. |
| P1 | CapCut | TW:14 | Investigate the web edition and alternatives. Verify feature coverage individually. |
| P1 | Format Factory | FH:15 | Consider HandBrake or an FFmpeg GUI for the required formats. |
| P1 | ImgBurn | MG:9 | Candidate for Wine testing. Check device access and disc writing separately. K3b is an alternative to evaluate. |
| P1 | Minecraft | TW:3 | Identify the edition. The Java edition's Linux support does not cover Bedrock. |
| P1 | MusicBee | MG:3 | Candidate for Wine testing. Review native Linux players separately. |
| P1 | TinyTask | MG:8 | Candidate for Wine testing. Verify input capture and automation separately. |
| P2 | Apple iTunes | TW:31 | Evaluate music, the store, device sync, and recovery as separate workflows. |
| P2 | Avast Secure Browser | FH:10 | Identify the need and discuss native browsers. Compatibility remains unverified. |
| P2 | AVG Secure Browser | FH:13 | Identify the need and discuss native browsers. Compatibility remains unverified. |
| P2 | Euro Truck Simulator 2 Demo | TW:10 | Verify the Linux edition and demo availability independently of its ranking. |
| P2 | GS Auto Clicker | MG:1 | Evaluate input automation and check Wayland and Wine limitations separately. |
| P2 | GTA: Vice City | FH:6 | Evaluate separately under Wine or Proton. Verify the game release and installer rights. |
| P2 | Hide.me VPN | TW:22 | Investigate the official Linux client or profiles. Keep installation optional. |
| P2 | Microsoft Phone Link | TW:30 | Evaluate KDE Connect for selected features. Full replacement is unverified. |
| P2 | PhotoCraft | MG:13 | Check provenance, Linux support, and suitability before recommending. |
| P2 | Proton VPN | TW:37 | Investigate the official Linux client and desktop integration, including the previously noted KDE question. |
| P2 | Roblox | TW:12 | Check platform and anti-cheat restrictions before making launch claims. |
| P2 | SketchUp | TW:39 | Identify the version and whether the workflow is web or desktop. Test 3D and plug-ins separately. |
| P2 | SRWare Iron | MG:12 | Check current maintenance and the official Linux build. Avoid a duplicate browser. |
| P2 | VirtualDJ | FH:18 | Evaluate Mixxx and hardware needs. Wine compatibility remains unverified. |
| P2 | VMware Player | TW:8 | Identify the current product and migration path. Keep it out of the default application set. |
| P2 | VMware Workstation Pro | TW:1 | Verify the official Linux build and kernel modules. Virtualization is outside the current product bundle. |
| P3 | Office 2007 Save as PDF/XPS | FH:8, TW:33 | Historical Office add-in. Evaluate PDF export on Linux by use case. |
| P3 | 3DMark | TW:35 | Defer graphics benchmarks to separate testing. |
| P3 | Avast Cleanup | FH:16 | Keep this Windows optimizer out of scope. An automatic cleaner replacement is unnecessary. |
| P3 | Avast Free Antivirus | FH:1 | Keep Windows antivirus out of Wine and retain Ubuntu's stock security. |
| P3 | AVG AntiVirus Free | FH:4 | Keep Windows antivirus out of Wine and retain Ubuntu's stock security. |
| P3 | AVG PC TuneUp | FH:19 | Keep this Windows optimizer out of scope. |
| P3 | ChipGenius | MG:20 | Investigate USB controller diagnostics separately. Windows driver scenarios are outside the Wine checks. |
| P3 | Cinebench R23 | TW:5 | Keep the Windows benchmark outside the mandatory Linux checks. |
| P3 | DLSS Swapper | TW:18 | Windows game customization outside the base scenario. |
| P3 | Fortect | MG:16 | Keep this Windows repair and optimizer tool out of scope. Ranking does not establish suitability. |
| P3 | K-Lite Mega Codec Pack | MG:15 | Use stock Linux multimedia components for the scenarios served by this Windows DirectShow bundle. |
| P3 | Macrium Reflect FREE Edition | MG:2 | Windows imaging and backup are outside Wine testing. Recovery belongs to a later roadmap phase. |
| P3 | McAfee Removal Tool (MCPR) | MG:14 | Windows antivirus removal is outside the product bundle. |
| P3 | Microsoft .NET Desktop Runtime | MG:4 | Treat this as a runtime. Windows Desktop UI support remains unverified. |
| P3 | Microsoft Visual C++ Redistributable | TW:16 | Consider this runtime only where a specific Wine scenario needs it. |
| P3 | Sergei Strelec's WinPE | MG:6 | Treat this as bootable Windows maintenance media outside the Wine app scenarios. |
| P3 | Smart Defrag | MG:11 | Keep this Windows file system utility away from Linux disks. |
| P3 | SpeedFan | TW:40 | Low-level hardware access is outside the Linux management workflow. |
| P3 | Unlocker | MG:17 | Use Linux file handling mechanisms for lock-related tasks. |
| P3 | Visual C++ Redistributable Runtimes AIO Repack | MG:7 | Keep this third-party runtime repack separate from official runtimes and exclude it as a dependency. |
| P3 | Visual Studio 2022 | TW:25 | Development software outside MVP and the default application set. |
| P3 | WinNTSetup 64-Bit | MG:5 | Windows installation is outside the intended workflow. |
| P3 | Winstep Nexus | MG:10 | Windows shell utility outside the GNOME desktop workflow. |
| P3 | wushowhide | MG:19 | Windows Update management falls outside Ubuntu's update path. |

## Research scenarios

Scenarios 1–3 belong to post-MVP interception. Scenarios 4–5 are candidates for direct Windows launches and require testing.

1. Check identification of Chrome, Firefox, VLC, and AnyDesk. Offer the same application for Linux.
2. Evaluate Reader → Okular, WinRAR → Ark, and Premiere → Kdenlive. Name the alternatives explicitly and verify the features the workflow needs.
3. Use Photoshop and CCleaner to check that the UX explains the limitations and keeps alternative installation optional.
4. Evaluate MusicBee, TinyTask, and ImgBurn as direct Wine candidates from these rankings. Choose a specific official version and demonstrate a useful operation.
5. Use 7-Zip and Notepad++ as manually selected EXE/MSI controls. Their rules are present in the reviewed Zorin database. The sampled rankings did not include them.

Test the exact version, official installer and SHA-256, EXE/MSI and architecture, file name and MIME type, identification, native target or Wine, menu entry, reboot, relaunch, and a useful operation. Also cover unknown or renamed files, spaces and Cyrillic in paths, cancellation, unavailable networks or packages, and false matches. Results remain unverified.

Verify the official distribution channel and target release for VLC, Steam, and other candidates before testing. [Chrome for Linux](https://support.google.com/chrome/answer/95346) · [AnyDesk for Linux](https://anydesk.com/en/downloads/linux) · [Minecraft edition downloads](https://www.minecraft.net/en-us/download) · [Okular](https://apps.kde.org/okular/) · [Ark](https://apps.kde.org/ark/)

Interception is deferred until after MVP and forking requires approval. Direct EXE/MSI launch remains in scope for MVP. [Zorin Exec Guard evaluation](zorin-exec-guard.md)
