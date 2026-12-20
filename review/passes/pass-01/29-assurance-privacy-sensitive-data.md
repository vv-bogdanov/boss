# Phase Report

- Pass: pass-01
- Phase: 29/41 — Assurance: Privacy & Sensitive Data
- Slug: assurance-privacy-sensitive-data
- Wave: Wave 7: Assurance
- Baseline commit: b2e51fe32985788bea142374830b8ded5f8a6610943b07fac6e61776eb65a68b
- Date: 2026-12-12
- Agent session: ses_d95db8c73ffeub0sRmVm67mHDg
- Verdict: PASS
- Files changed by reviewer: none (orchestrator verifies with `git status`)

## Blockers

Нет.

## Non-blockers

### N1. Plaintext-история Run-диалога без явного режима и документированного удаления

- Evidence: `overlay/usr/libexec/boss-run-dialog:25` — лимит 26 записей; `overlay/usr/libexec/boss-run-dialog:28` — путь `~/.local/share/boss/run-history`; `overlay/usr/libexec/boss-run-dialog:41` — `save_history` пишет открытым текстом без явного `mode`; `overlay/usr/libexec/boss-run-dialog:293` — каждая успешно выполненная строка сохраняется без редактирования
- Note: фича намеренная (история/выпадающий список, `extensions/boss@bogdanov-os/extension.js:59`) и минимизирована лимитом, но введённые команды/пути/аргументы могут содержать чувствительные строки, живут на диске локального пользователя бессрочно (до вытеснения) и удаляются только вручную без указания этого в доках. Вреда другим пользователям/третьим сторонам нет (тот же локальный пользователь, как shell history), поэтому не blocker.

### N2. Recents буфера обмена включён по умолчанию; хранение/очистка — в непроверяемом из репозитория upstream-расширении

- Evidence: `overlay/etc/dconf/db/local.d/00-bogdanov-ui:76` — `enable-recents-tab=true`, `remember-last-tab=true`; `SPEC.md:51` — Win+V Clipboard history как требование; `scripts/ui.sh:123` — пин upstream-расширения All-in-One Clipboard 31 (EGO 75818)
- Note: по требованию SPEC история буфера — продуктовая фича, но из репозитория нельзя подтвердить, как upstream хранит/очищает скопированное (включая пароли из менеджеров) и соблюдает ли secret-clipboard механизмы. Внешнее условие: проверить на пинящейся версии перед релизом, а не доказанный вред текущего кода.

### N3. Source-тарбол собирается из всего дерева, а не по реестру трекнутых файлов

- Evidence: `scripts/package-source.sh:28` — `tar` по `.` с исключениями только `.git/work/output/original/vm/node_modules/__pycache__/*.pyc/install-online.sh`; `RELEASE.md:40` — шаг «Clean working tree»; `.github/workflows/release.yml:101` — проверка равенства пина пересобранному в CI тарболу
- Note: локально собранный тарбол на грязном дереве включил бы git-ignored постороннее (`.idea/`, `boss-cursor/vendor/`, `review/`, случайные `.env*`/`*.log` в корне), но публикуемый артефакт собирается в чистом CI-чекауте и защищён гейтом равенства хеша (`release.yml:111`), поэтому утечки через официальный путь не доказано — только хрупкость локального шага пининга.

### N4. Публичные багрепорты просят excerpt'ы `journalctl` без предупреждения о редактировании

- Evidence: `CONTRIBUTING.md:11` — «relevant log excerpts (`journalctl` output)» в публичный issue; `CONTRIBUTING.md:17` — запрет только на крупные вложения; `.github/ISSUE_TEMPLATE/bug_report.md:16` — тот же запрос; `SECURITY.md:13` — приватная отчётность без напоминания о редактуре
- Note: excerpt'ы и скриншоты могут содержать имена пользователей, пути, IP/MAC и токены, а GitHub issues публичны и постоянны. Дешёвое исправление — одна строка предупреждения; доказанной утечки нет, пользователь действует добровольно и только excerpt'ами, поэтому не blocker.

### N5. Абсолютное утверждение «no telemetry» шире, чем проверяемое из репозитория «проект не добавляет телеметрии»

- Evidence: `README.md:29`, `SECURITY.md:19`, `docs/index.html:75` — «no telemetry»; `ADR.md:47` (ADR-043) — «the project adds no telemetry»; `ADR.md:9` (ADR-005) — upstream остаётся нетронутым
- Note: в собственном коде проекта телеметрии, аналитики и отправки данных не найдено (см. Checked/Tool findings), но образ собирается из стокового Ubuntu, и из репозитория нельзя подтвердить, какие стоковые коллекторы активны в готовом ISO. Внешнее условие: проверить в собранной VM либо ограничить формулировку словами ADR-043.

### N6. Ретеншн dev-артефактов не ограничен и не имеет команды очистки, но содержимое синтетическое

- Evidence: `scripts/autoinstall.ts:9` — закоммиченный хеш публичного тестового пароля `bogdanov/bogdanov` (указана как dev-only на `scripts/autoinstall.ts:8`, документирована в `README.md:92`); `scripts/autoinstall.ts:27` — сид только в `vm/desktop-seed`; `scripts/vm.ts:95` — `--fresh` архивирует старый профиль в `.previous-*` без удаления; `scripts/vm-scenes.ts:18` — скриншоты по умолчанию в `/tmp/opencode/scenes` вне `vm/`; `scripts/boss-watch.ts:79` — ревизии и бэкапы накапливаются без прунинга; команды очистки нет в `scripts/cli.ts:54`
- Note: все VM-артефакты лежат в git-ignored `vm/` (`.gitignore:9`, ADR-059 в `ADR.md:63`), гость — чистый синтетический autoinstall, хеш не является реальным секретом; риск только в неограниченном локальном накоплении на dev-хосте и ручном удалении (`rm -rf vm/...`).

## Checked

- Потоки передачи: загрузок с телом/авторизацией проект не делает — только GET: ISO через curl (`scripts/iso.ts:41`), расширения/иконки/лицензия через python `urllib` с SHA-256 (`scripts/ui.sh:59`, статичный `User-Agent: BogdanovOS-builder`, без пользовательских данных), онлайн-установщик скачивает tarball в `mktemp -d` с очисткой по trap и проверкой хеша (`install-online.sh:43`, `install-online.sh:49`, `install-online.sh:50`), apt-обновления стоковые (`overlay/etc/apt/apt.conf.d/90-bogdanov-unattended-upgrades:4`). Все URL в коде — только HTTPS (grep `http://` пуст вне исключённых зон).
- Сайт: `docs/index.html` — один инлайн-скрипт (`docs/index.html:90`), нет внешних скриптов/шрифтов/форм; cookies, analytics, `localStorage`, fetch/XHR в трекнутых файлах не найдены grep'ом; исходящие ссылки ведут только на GitHub (`docs/index.html:37`).
- Расширение BOSS: сети и хранилища нет; только локальный D-Bus session bus для статуса lock-панели (`extensions/boss@bogdanov-os/lock-panel.js:62`), события ограничены 24 записями с причинами без пользовательского содержимого (`extensions/boss@bogdanov-os/lock-panel.js:201`), `console.error` уходит в локальный journal (`extensions/boss@bogdanov-os/extension.js:206`, `extensions/boss@bogdanov-os/extension.js:410`). Обёртки команд выполняют нативные утилиты без логирования (`overlay/usr/local/bin/boss-alias-notice:3` — пустой маркер-файл на сессию в `XDG_RUNTIME_DIR`).
- Логирование CLI: только stdout/stderr и тайминги/хеши/пути репозитория (`scripts/iso.ts:210`, `scripts/vm.ts:119`); дампа окружения нет, стек — только при `DEBUG` (`scripts/cli.ts:92`); обрезанный stderr подпроцессов в тексте ошибки (`scripts/common.ts:82`). Файловые логи — только VM: `serial.log`/`qemu.log` в `vm/` (`scripts/vm.ts:60`), опубликованный `build.json` содержит хеш/размер/коммит/дату без путей пользователя (`scripts/iso.ts:206`).
- Хранение и изоляция тест-данных: сид autoinstall создаётся только под `vm/desktop-seed` и не входит во входы сборки (`scripts/autoinstall.ts:27`, `scripts/autoinstall.ts:45`; входы `scripts/builder.ts:21` — только overlay/расширения/темы; dev-инструменты в ISO не поставляются, `scripts/ui.sh:131`); тесты используют синтетические временные файлы и фейковый wine-probe (`tests/windows-smoke.test.ts:21`), тестовые зависимости вне ISO по `SPEC.md:17`; в бинарных скриншотах путей вида `/home/...` не найдено grep'ом по `assets/screenshot-desktop.png` и `docs/shots/*.jpg`.
- Ретеншн артефактов релиза: ISO как workflow artifact — 7 дней (`release.yml:140`), черновик релиза и rollback описаны в `RELEASE.md:72`; временные файлы установщиков/загрузок удаляются по trap/при ошибке (`install-online.sh:44`, `scripts/iso.ts:43`).
- Секреты: grep по password/token/secret/api_key/private-key/authorization в трекнутых файлах (без `boss-cursor/`) дал единственный реальный хит — публичный синтетический хеш VM (`scripts/autoinstall.ts:9`) плюс документальные упоминания; sudo-пароль хоста скрипты не читают и не хранят — только интерактивный `sudo apt-get` (`scripts/cli.ts:60`).

## Not applicable

- Серверная регистрация, согласие на обработку и cookies-баннеры: аккаунтов и серверного бэкенда в репозитории нет, регистрация опциональна по ADR-043 (`ADR.md:47`, `SPEC.md:111`); собственных cookies/трекеров проект не ставит (см. Checked), поэтому баннер не применим — логирование платформы GitHub Pages извне репозитория не верифицируется.
- Экспорт/удаление серверных данных и API на удаление: серверного хранилища пользовательских данных нет; все данные локальны на машине пользователя/разработчика, удаление — файловые операции ОС.
- Соглашения с обработчиками (DPA), возрастные/отраслевые ограничения, медицинские/финансовые/геоданные: хостинг-бэкенда нет; третьи стороны — только инфраструктура скачивания/обновлений (GitHub, репозитории Ubuntu/WineHQ, extensions.gnome.org) по ADR-006 (`ADR.md:10`), такие коллекции код проекта не собирает.

## Tool findings

- `git status --porcelain` → только `?? review/`; `git rev-parse HEAD` → `b2e51fe32985788bea142374830b8ded5f8a6610943b07fac6e61776eb65a68b` (совпадает с baseline); `git diff --stat` пуст — дерево вне `review/` чисто, вердикт вынесен.
- `git ls-files` (без исключённых зон по context.md) + grep секретов (`password|secret|token|api[_-]?key|credential|PRIVATE KEY|ghp_|github_pat`): единственный кодовый хит — `scripts/autoinstall.ts:9`; остальных секретов нет.
- Grep аналитики/телеметрии/cookie/storage/fetch по трекнутым файлам: только документальные утверждения «no telemetry» (`ADR.md:47`, `README.md:29`, `SECURITY.md:19`, `SPEC.md:111`) и имя shell-функции `fetch()` в `scripts/ui.sh:36`; сетевых вызовов из расширения/сайта нет.
- Grep `http://` по `*.sh/*.ts/*.py/*.html/*.yml/*.json` вне исключённых зон: совпадений нет (кроме xmlns `www.w3.org` в SVG).
- `npm test` → 24/24 pass, 0 fail.
- `npm run typecheck` → ошибок нет (пустой вывод `tsc --noEmit`).
- `npm run check` → biome и тесты ok, но `[check] FAIL shellcheck: shellcheck missing` и `[check] FAIL python (pyflakes + compile): pyflakes missing` в этом окружении; к приватности отношения не имеет, зафиксирован как факт окружения.

## Recommendations

- N1: задокументировать путь и удаление `run-history`, рассмотреть явный режим `0600` при создании файла/каталога.
- N2: перед релизом проверить на закреплённой версии All-in-One Clipboard хранение/очистку истории и поведение с секретами из менеджеров паролей; отразить вывод в COOKBOOK/STEP.
- N3: собирать source-тарбол по трекнутым файлам (`git archive`) или добавить исключения `.idea/`, `boss-cursor/vendor/`, `review/`, `.env*`, `*.log`.
- N4: добавить в `CONTRIBUTING.md`, issue-template и `SECURITY.md` одну строку о редактировании имён/путей/токенов/IP перед публикацией логов и скриншотов.
- N5: верифицировать в собранной VM активность стоковых коллекторов Ubuntu либо сузить формулировки в `README.md`/`SECURITY.md`/`docs/index.html` до «проект не добавляет телеметрии» по ADR-043.
- N6: задокументировать ручное удаление `vm/`-архивов и `/tmp/opencode/scenes`; опционально — прунинг `.previous-*` и ревизий `boss-watch`.

## Decision

pending
