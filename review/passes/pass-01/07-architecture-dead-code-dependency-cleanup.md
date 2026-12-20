# Phase Report

- Pass: pass-01
- Phase: 7/41 — Architecture: Dead Code & Dependency Cleanup
- Slug: architecture-dead-code-dependency-cleanup
- Wave: Wave 2: Architecture
- Baseline commit: b2e51fe32985788bea142374830b8ded5f8a6610943b07fac6e61776eb65a68b
- Date: 2026-12-12
- Agent session: ses_d962b7a2dffeJT2WmG2XuQpQ4I
- Verdict: BLOCKED
- Files changed by reviewer: none (orchestrator verifies with `git status`)

## Blockers

### B1. Сломанный entrypoint `build-iso.sh` ссылается на удалённый `scripts/cli.mjs`

- Evidence: `build-iso.sh:4` — `exec node scripts/cli.mjs build "$@"`, но в репозитории есть только `scripts/cli.ts` (проверено `ls scripts/cli.*` и `git grep cli.mjs` — единственное совпадение); коммит `12b0e38` переименовал `scripts/cli.mjs → scripts/cli.ts` (R083) при миграции на TypeScript (ADR-067, `ADR.md:71`), а `build-iso.sh` не обновили. При этом `SPEC.md:14` заявляет, что `build-iso.sh` собирает локально из официального ISO, `PLAN.md:7` называет его «thin entry point», ADR-011/012 (`ADR.md:15`, `ADR.md:16`) фиксируют его как часть раскладки и переиспользования логики, а основной путь `package.json:26` запускает `node scripts/cli.ts build`. Тест `tests/unit.test.ts:80` проверяет только `bash -n`, поэтому отсутствие целевого файла не ловится.
- Impact: любой запуск по документированному shell-entrypoint (SPEC/ADR/PLAN) завершается `MODULE_NOT_FOUND`; мёртвая обёртка от до-TS-эпохи вводит в заблуждение и расходится с выбранной архитектурой (ADR-067: host CLI полностью TypeScript), хотя альтернативный путь `npm run build` работает.
- Recommendation: заменить в `build-iso.sh:4` `scripts/cli.mjs` на `scripts/cli.ts` (как в `package.json:26`) и расширить тест `tests/unit.test.ts:80` проверкой существования файла, на который ссылается entrypoint. Удаление скрипта возможно как вариант, но тогда нужно синхронно править `SPEC.md:14`, `PLAN.md:7` и ADR-011/012.

## Non-blockers

### N1. `docs/install.sh` — побайтовый дубликат `install-online.sh`, не покрытый гейтом

- Evidence: `diff install-online.sh docs/install.sh` пуст (файлы идентичны); копия обслуживает пользователей Pages (`docs/index.html:60`, `README.md:21`, `README.md:49`), но отсутствует в `scripts/check.ts:15` (список `shellScripts` для ShellCheck) и в списке `tests/unit.test.ts:81`; проверка версии в `scripts/check.ts:78` сверяет только `install-online.sh` с `package.json`.
- Note: сейчас расхождения нет, но будущий бамп `RELEASE_VERSION`/`TARBALL_SHA256` в `install-online.sh` молча оставит Pages-копию устаревшей, а ShellCheck её не увидит. Добавить `docs/install.sh` в оба списка либо генерировать копию из единого источника при сборке Pages.

### N2. Трекинговый набор курсоров `boss-cursor/themes/Yaru` не поставляется в продукт

- Evidence: `scripts/ui.sh:139` прямо фиксирует, что стоково-именованная тема Yaru не копируется (Ubuntu поставляет её сама), копируются только `yaru-white` и `Yaru Inverted` (`scripts/ui.sh:143`); `scripts/builder.ts:26` хэширует в stamp только эти две темы; дефолт dconf — `yaru-white` (`overlay/etc/dconf/db/local.d/00-bogdanov-ui:6`). Набор — 153 файла / ~13 МБ бинарей, скрипта регенерации, ссылающегося на него, в репозитории нет; `boss-cursor/README.md:5` описывает его лишь как «original Yaru cursor set», `source-cursors.svg` лежит в каждой теме.
- Note: вреда продукту/ISO нет (в образ не попадает) — только вес репозитория и вопрос «зачем хранится». Либо задокументировать роль (исходник/эталон для производных вариантов), либо оставить только SVG-source и notices.

### N3. Лишняя экспортная поверхность TS без внешних импортёров

- Evidence: `scripts/builder.ts:6` (`RootMeta`), `scripts/builder.ts:9` (`prepareBuilder`), `scripts/builder.ts:14` (`containerArgs`), `scripts/iso.ts:25` (`download`), `scripts/common.ts:8` (`Config`), `scripts/common.ts:34` (`RunOptions`), `scripts/vm.ts:15` (`LaunchOptions`) экспортируются, но по всему репозиторию (scripts/tests/docs) используются только внутри своих модулей; Biome/tsc экспорты не флагают.
- Note: мёртвого кода нет — только лишний публичный интерфейс. Снимать `export` можно батчем при ближайшей правке этих файлов; отдельной чистки ради эстетики не требуется.

### N4. Legacy-бридж `lock-panel-bridge@local` в расширении — compat только для dev-хоста

- Evidence: `extensions/boss@bogdanov-os/extension.js:21`, `extension.js:72`, `extension.js:143` — гард от параллельно работающего старого моста; такого расширения в репозитории/ISO нет, сценарий описан только для dev-хоста в `COOKBOOK.md:609`.
- Note: на свежей установке `lookup()` возвращает undefined, гард безвреден; удалять без проверки хост-профиля нельзя (динамическое использование на апгрейде dev-хоста). Пересмотреть при отказе от хост-профиля.

### N5. `scripts/vm-scenes.ts` достижим только прямым `node`, без npm-скрипта

- Evidence: `scripts/vm-scenes.ts:2` документирует запуск `node scripts/vm-scenes.ts [live]`, в `package.json:19`–`package.json:37` скрипта для него нет (в отличие от `boss:watch` в `package.json:20`); при этом модуль типчекается (`tsconfig.json:14` включает `scripts/**/*.ts`) и использовался в последних коммитах (`PLAN.md:218`).
- Note: не мёртв, но обнаруживаемость entrypoint ниже остальных. При желании добавить `vm:scenes` в `package.json` одной строкой.

### N6. Непроверенные из-за отсутствующих host-tools шаги гейта

- Evidence: `npm run check` на этом хосте: шаги typescript/biome/tests/desktop-entries/version — ok, шаги shellcheck и python (pyflakes) — FAIL «missing. Run npm run setup» (`scripts/check.ts:63`, `scripts/check.ts:69`).
- Note: не хватает установленных `shellcheck`/`pyflakes3` на хосте ревьюера; это внешнее условие среды, не дефект кода. Ручные `bash -n` по всем 8 shell-скриптам и compile-проверка обоих py-файлов пройдены (см. Tool findings).

## Checked

- Дерево и baseline: `git status --porcelain` — только `?? review/`; `HEAD` равен заданному baseline `b2e51fe…` — вердикт выносится.
- Инвентарь: `git ls-files` (592 файла; исключения `.git`, `node_modules`, `boss-cursor/vendor/`, `review/` не ревьюились); каталоги scripts/overlay/extensions/tests/docs.
- TS-экспорты и импортёры: скриптовый подсчёт всех `export` в `scripts/*.ts` с поиском использований в `scripts/`, `tests/`, shell, docs, workflows — почти все экспорты имеют внешних потребителей; исключения сведены в N3. Внутренние функции и shell-обёртки перепроверены поиском вызовов (функции `scripts/ui.sh` — `fetch/unpack_zip/install_extension/unpack_tar/apply_icon_fixups/divert_pixmap`, `scripts/rootfs.sh` — `cleanup/verify_root`, python-функции `scripts/delta.py` — все вызываются).
- Entrypoints: все скрипты `package.json:19`–`package.json:37` ведут на существующие `scripts/*.ts`/`scripts/package-source.sh`; динамические потребители GNOME (файловые конвенции: `stylesheet.css` + варианты, `metadata.json` сессионные режимы в `extensions/boss@bogdanov-os/metadata.json`), GitHub (`.github/workflows/release.yml` входы check/build/verify/package:source, issue-templates, `docs/.nojekyll`), Pages (`docs/index.html` → `docs/shots/*`, все 10 снимков referenced) проверены как не мёртвые.
- CLI-флаги: `parseArgs` (`scripts/common.ts:86`) — boolean `--fresh`/`--headless` и valued `--profile`/`--root` имеют потребителей (`scripts/cli.ts:68`–`88`, `scripts/autoinstall.ts:20`, `scripts/vm.ts:66`); модель `tests/*` профиля (`scripts/vm.ts:23`) достижима через CLI.
- Конфиг: все ключи `config.json:1`–`config.json:16` используются (`config.iso.*` в `scripts/iso.ts`, `config.vm.*` в `scripts/vm.ts:48`/`scripts/vm.ts:100`); env-переменные (`BOGDANOV_TARBALL_URL/SHA256`, `VM_SHOTS_DIR`, `DEBUG`) имеют потребителей; закомментированного кода и TODO/FIXME в ts/sh/py не найдено.
- Зависимости: только dev (`package.json:39`–`package.json:43`: `@biomejs/biome`, `@types/node`, `typescript`), runtime-зависимостей нет — соответствует ADR-067 (`ADR.md:71`); все три реально используются (`scripts/check.ts:44`–`54`, `tsconfig.json:12`, `package-lock.json` присутствует, `npm ls --depth=0` чист). Host-пакеты `scripts/cli.ts:11` (`seabios`, `ipxe-qemu`, `qemu-system-gui`) без VM-прогона мёртвыми не доказаны (打包-зависимости QEMU) — не флагуются.
- Overlay/ассеты: список из 31 обёртки `overlay/usr/local/bin` бит-в-бит совпал со списком гейта `scripts/verify.ts:142`; `assets/icons/emblem-symbolic-link.svg` используется в `scripts/ui.sh:229` и `tests/ui-icons.test.ts:7`; pixmaps/logo — через `scripts/ui.sh:343`–`scripts/ui.sh:369`; dconf-ключи расширений соответствуют пинам `scripts/ui.sh:121`–`scripts/ui.sh:127` и гейту `scripts/verify.ts:134`.
- Документация от мёртвых экспериментов: `research/` referenced из `README.md:105` и `PLAN.md:160`, `rebranding/COOKBOOK.md` — из `PLAN.md:89`, `PLAN.md:148`; `RELEASE.md` — из `STEP.md:214`; перспективное переименование в `docs/` уже отложено решением в `PLAN.md:188` — не находка.

## Not applicable

- Веб-endpoints/HTTP API и remote feature flags: в проекте нет HTTP-сервера — только UNIX-сокеты QMP/SPICE (`scripts/vm.ts:57`–`scripts/vm.ts:60`) и статичный сайт на GitHub Pages (`docs/index.html`); «эндпоинты» как таковые неприменимы, сетевые URL (реестр Ubuntu, EGO, codeload) проверены как живые потребители.
- UI-роуты/компоненты веб-приложения: продукта-интерфейса в веб-смысле нет; оболочка — GNOME Shell extension, её конвенционные файлы проверены в Checked как динамически используемые.

## Tool findings

- `git status --porcelain` → `?? review/` (только); `git rev-parse HEAD` → `b2e51fe32985788bea142374830b8ded5f8a6610943b07fac6e61776eb65a68b`.
- `npm test` → 24 pass / 0 fail / 0 skipped.
- `npm run typecheck` → exit 0, без диагностики.
- `npm run check` → typescript ok, biome ok (17 files, no fixes), tests ok (24), release-version ok, desktop-entries ok; shellcheck FAIL и python FAIL (pyflakes) — инструменты отсутствуют на хосте; exit 1.
- `npx biome lint scripts tests` → `Checked 17 files in 8ms. No fixes applied.`; `npm ls --depth=0` → ровно три dev-зависимости из `package.json:39`–`package.json:43`.
- `bash -n` вручную по 8 shell-файлам (включая `docs/install.sh`, не входящий в гейт) → все OK.
- `python3 -c compile(...)` по `scripts/media.py` и `scripts/delta.py` (read-only, как шаг в `scripts/check.ts:71`) → compile ok.
- `diff -u install-online.sh docs/install.sh` → идентичны (пустой diff).
- `ls scripts/cli.*` → только `scripts/cli.ts`; `git grep cli.mjs` → единственное совпадение `build-iso.sh:4`; `git log --all --oneline -- scripts/cli.mjs` + `git show 12b0e38` → переименование `cli.mjs → cli.ts` (R083) при TS-миграции.
- Подсчёт экспортов/использований (python по `scripts/*.ts` + `tests/*.ts`) → экспорты без внешних импортёров перечислены в N3; остальные имеют потребителей в `scripts/` или `tests/`.
- Сравнение списков обёрток: overlay (`overlay/usr/local/bin`, 31) vs гейт `scripts/verify.ts:142` (31) → расхождений нет.

## Recommendations

- Батч 1 (из B1): `scripts/cli.mjs → scripts/cli.ts` в `build-iso.sh:4` + проверка существования целевого файла в тесте `tests/unit.test.ts:80`.
- Батч 2 (из N1): включить `docs/install.sh` в `shellScripts` (`scripts/check.ts:15`), тест `tests/unit.test.ts:81` и version-consistency (`scripts/check.ts:78`), либо генерировать Pages-копию из `install-online.sh`.
- Позднее, без срочности (N2/N3/N5): решить судьбу `boss-cursor/themes/Yaru`, снять лишние `export` при соседних правках, опционально добавить npm-скрипт `vm:scenes`.
- После `npm run setup` на хосте повторно прогнать `npm run check` для закрытия шагов shellcheck/pyflakes (N6).

## Decision

pending
