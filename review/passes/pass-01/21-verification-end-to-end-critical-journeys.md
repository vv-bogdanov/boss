# Phase Report

- Pass: pass-01
- Phase: 21/41 — Verification: End-to-End Critical Journeys
- Slug: verification-end-to-end-critical-journeys
- Wave: Wave 5: Verification
- Baseline commit: b2e51fe32985788bea142374830b8ded5f8a6610943b07fac6e61776eb65a68b
- Date: 2026-12-12
- Agent session: ses_d95f121d2ffeqiJsxF71n3K35S
- Verdict: PASS
- Files changed by reviewer: none (orchestrator verifies with `git status`)

## Blockers

Нет.

## Non-blockers

### N1. Регистрация дефолтного EXE/MSI-обработчика не покрыта сквозной проверкой

- Evidence: `install.sh:102-110` — mimeapps-дефолты для пяти MIME-типов пишет python-блок внутри chroot при установке; `tests/windows-smoke.test.ts:8` читает только overlay-десктоп напрямую, минуя этот шаг; в `scripts/verify.ts:110-168` проверяются os-release, схема, расширения и обёртки в ISO, но не `/etc/xdg/mimeapps.list`.
- Note: цепочка double-click → mimeapps → `bogdanov-wine.desktop:5-6` → `wine start /unix %f` верифицирована в середине (probe-тест зелёный), поломка именно шага регистрации прошла бы все тесты и verify молча. Доказанного вреда сейчас нет — non-blocker; одна строка проверки в `verify.ts` закрывает звено.

### N2. Ручной GUI-инсталлятор не автоматизирован; сквозной путь покрыт только autoinstall

- Evidence: `scripts/cli.ts:71-77` — профиль manual только запускает VM; программные маркеры завершения и готовности десктопа с Wine есть у autoinstall (`scripts/autoinstall.ts:41`, `scripts/autoinstall.ts:61`, `scripts/autoinstall.ts:69-73`).
- Note: ручной клик-through по стоковому инсталлятору отложен до pre-release визуальной приёмки (ADR-040, `SPEC.md:105-107`, `SPEC.md:115`) — внешнее условие (VM + визуальный проход), не дефект.

### N3. Реальный запуск EXE/MSI в настоящем Wine в автоматику не входит

- Evidence: `tests/windows-smoke.test.ts:20-29` — фейковый `wine` в PATH и файлы с magic-байтами `MZ`/D0CF; ассерт только на передачу аргументов `start /unix <path>` (включая пробел и кириллицу).
- Note: по ADR-052 (`ADR.md:56`) backend-invocation check — принятый минимум до MVP; реальные приложения и Wine-прогон отложены до pre-release — внешнее условие (VM + образцы приложений).

### N4. Live-boot сценарий не даёт машинно-читаемого ассерта

- Evidence: `scripts/vm-scenes.ts:129-154` — `liveCheck` печатает `whoami`, но результат фиксирует только скриншотом (`scripts/vm-scenes.ts:139`, `scripts/vm-scenes.ts:146-148`), assert отсутствует; у installed-пути ассерты есть (`scripts/autoinstall.ts:61-73`).
- Note: проверка Live-пользователя BOSS опирается на ручной просмотр PNG; улучшение без доказанного вреда — non-blocker.

### N5. Online-install путь из этого коммита по умолчанию не запускается (fail-closed)

- Evidence: `install-online.sh:19` — `TARBALL_SHA256` пуст по умолчанию; `install-online.sh:35-38` — отказ без пина; `install-online.sh:49-53` — скачивание → SHA-256 → `install.sh --live`; релизный гейт требует пин до тега (`.github/workflows/release.yml:101-115`), инструкция пина — `scripts/package-source.sh:34-36`.
- Note: так задумано (пин при релизе), но сквозной online-путь в baseline-коммите недоступен до релизного пина и публикации тарбола — внешнее условие, не блокер.

## Checked

- **Startup / сборка:** полная цепочка `setup → doctor → preload → build → verify` прослежена по коду: подписанная загрузка источника с пиновым ключом и хешем (`scripts/iso.ts:62-68`), preflight-гейт `npm run check` до кастомизации (`scripts/cli.ts:25-28`), скачиваемый ISO верифицируется по хешу манифеста точки GPG (`scripts/iso.ts:63-67`). Релизный путь tag → check → build → verify → package → draft (`.github/workflows/release.yml:89-99`) согласован с ADR-070/071.
- **Core value flow (установка в систему):** единая логика для ISO и живой системы подтверждена: `scripts/rootfs.sh:95` → `scripts/components.sh:43` → `install.sh --root`; online-вариант — тот же `install.sh --root / --live` (`install-online.sh:53`).
- **Core value flow (EXE/MSI):** `overlay/usr/share/applications/bogdanov-wine.desktop:5-6` (`Exec=wine start /unix %f` + MIME-типы) → probe-тест с пробелом/кириллицей (`tests/windows-smoke.test.ts:13-29`); BAT/CMD — только явный Run (`tests/run-dialog.test.ts:19-56`), PS1 не зарегистрирован (SPEC §7–8).
- **Core value flow (инсталлятор):** autoinstall проходит весь путь стокового Subiquity программно: seed вне ISO (`scripts/autoinstall.ts:27-48`), маркер завершения инсталляции (`scripts/autoinstall.ts:61`), маркер готовности GNOME + `wine --version` (`scripts/autoinstall.ts:41`, `scripts/autoinstall.ts:69-73`), скриншот успеха и на успехе, и в catch (`scripts/autoinstall.ts:75`, `scripts/autoinstall.ts:78-85`).
- **Auth / permissions:** установка требует root и отказывает без него (`install.sh:21-24`, покрыто `tests/unit.test.ts:68-78`); хост-корень без `--live` запрещён (`install.sh:34-36`), `ui.sh` дублирует гард (`scripts/ui.sh:22-24`), `components:install` без явного `--root` не стартует (`scripts/cli.ts:67-69`), а `/` и корень репозитория отвергаются ещё раз (`scripts/builder.ts:79`); `components.sh` требует os-release цели (`scripts/components.sh:5`). Дев-креды `bogdanov/bogdanov` и autologin живут только в seed под `vm/` (`scripts/autoinstall.ts:8-9`, `scripts/autoinstall.ts:33-37`), в входы сборки не входят (`scripts/builder.ts:21-36`), `vm/` исключён из тарбола (`scripts/package-source.sh:29-31`); sudoers/polkit/AutomaticLogin в overlay отсутствуют (grep по трекаемым файлам). Сетевые слушатели проекта не добавляет: только loopback hostfwd и unix-сокеты (`scripts/vm.ts:53-59`).
- **Destructive actions:** VM `--fresh` не стирает, а архивирует старый каталог (`scripts/vm.ts:94-96`); диск без метаданных не перезаписывается (`scripts/vm.ts:99`); несовпадение ISO/конфига требует явного `--fresh` вместо тихого переиспользования (`scripts/vm.ts:84-92`, `scripts/autoinstall.ts:22`); сборка пишет во временный файл и переименовывает атомарно (`scripts/iso.ts:139-191`), кэш с неверным хешем не «чинится» молча (`scripts/iso.ts:35-37`); live-установка перезаписывает только управляемые Bogdanov-пути, остальное и пользовательские файлы сохраняет (`install.sh:52-69`). USB-пути в коде нет вообще (нет команды в `scripts/cli.ts:54-90`) — отложены после MVP по ADR-053.
- **Recovery:** повторный запуск — штатный путь восстановления: идемпотентный `install.sh` (managed-пути обновляются, прочее сохраняется), штампы переиспользования корней/ISO с инвалидацией по хешу входов (`scripts/builder.ts:39-55`, `scripts/iso.ts:126-134`), стадийная машина autoinstall с явным `--fresh` при незавершённой установке (`scripts/autoinstall.ts:57-66`, `scripts/autoinstall.ts:66`); блокировки сборки/VM/autoinstall при kill оставляют lock с объясняющим сообщением, а не молчаливый отказ (`scripts/iso.ts:31`, `scripts/vm.ts:72`). Отката живой установки кроме повторного запуска нет — backup/restore в SPEC отложены после MVP (SPEC §13), для pre-MVP это принятая модель.
- Exhaustive UI permutations и матрица сторонних приложений не ревьюились — ADR-041/052/062 сознательно ограничивают покрытие двумя smoke-контрактами; угол требует малого набора критических путей, и он собран.

## Not applicable

- Финансовые действия: в продукте нет платёжных, биллинговых и аккаунтных потоков (бесплатная ОС, регистрация опциональна — ADR-043/`ADR.md:47`); релизный workflow — сборка и публикация артефактов, финансовых операций не выполняет.
- Веб-auth, сессии, тенантность: серверной части, аккаунтов и мультитенантности нет; применимые права — только host sudo/root-гарды и стоковый пользователь инсталлера Ubuntu (см. Checked).
- USB-запись как критический путь: отсутствует в baseline (ADR-053, SPEC §13 — после VM-приёмки MVP); ревьюировать нечего до появления кода.

## Tool findings

- `git status --porcelain ':!review'` — чисто вне `review/` (только untracked `review/`), `git rev-parse HEAD` == baseline `b2e51fe…` → вердикт выносится по состоянию коммита.
- `npm test` — 24/24 pass, 0 fail (включая EXE/MSI probe, run-dialog, отказ install-скриптов без root, VM-аргументы/состояние, delta, BOSS extension).
- `npm run typecheck` — exit 0.
- `npm run check` — tsc, biome, tests, desktop entries, release-version consistency: ok; FAIL shellcheck и pyflakes — отсутствуют на этом хосте (`scripts/check.ts:62-72` честно падает с подсказкой `npm run setup`), exit 1 по среде, не по репозиторию.
- Grep-проверки: `mimeapps` (только `install.sh`), `NOPASSWD/sudoers/AutomaticLogin` в overlay — нет, деструктивные `rm -rf` — только в build/work-контекстах и staging-temp с гардами.

## Recommendations

- Кандидат в батч правок: добавить в `scripts/verify.ts` проверку `/etc/xdg/mimeapps.list` внутри squashfs (все пять типов → `bogdanov-wine.desktop;`) — закрывает N1 одной проверкой.
- Кандидат в батч правок: в `liveCheck` (`scripts/vm-scenes.ts:129-154`) добавить машинный ассерт (например, serial-вывод `whoami` вместо только скриншота) при следующем обновлении инструмента.
- Pre-release (не правка кода): ручной GUI-инсталлятор, Live-визуалка и реальный Wine-прогон реальных EXE/MSI — одним VM-проходом по SPEC §12 (N2, N3, N4); online-путь проверить сразу после релизного пина `TARBALL_SHA256` (N5).

## Decision

pending
