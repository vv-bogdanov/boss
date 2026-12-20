# Phase Report

- Pass: pass-01
- Phase: 31/41 — Cleanup: Dead Code & Unused Surface
- Slug: cleanup-dead-code-unused-surface
- Wave: Wave 8: Cleanup
- Baseline commit: b2e51fe32985788bea142374830b8ded5f8a6610943b07fac6e61776eb65a68b
- Date: 2026-12-12
- Agent session: ses_d95d737f4ffe8r77mMF3A4rt9g
- Verdict: BLOCKED
- Files changed by reviewer: none

## Blockers

### B1. `build-iso.sh` — сломанная точка входа: ссылается на несуществующий `scripts/cli.mjs`

- Evidence: `build-iso.sh:4` — `exec node scripts/cli.mjs build "$@"`; файла `scripts/cli.mjs` в репозитории нет, есть только `scripts/cli.ts` (канонический вызов — `package.json:26`, `"build": "node scripts/cli.ts build"`, а по ADR-067 хост-CLI полностью TypeScript — `ADR.md:71`). При этом `build-iso.sh` до сих пор документирован как точка входа сборки (`SPEC.md:14`, ADR-011 — `ADR.md:15`), а единственный покрывающий его тест — `bash -n` (`tests/unit.test.ts:81`), поэтому гейт зелёный при мёртвой цели.
- Impact: любой запуск `./build-iso.sh` завершается MODULE_NOT_FOUND до начала сборки — документированный в SPEC локальный путь сборки неработоспособен, в отличие от `npm run build`. Это stale-остаток миграции `.mjs → .ts`, ровно тот «unreachable surface», который фаза должна находить.
- Recommendation: одна строка — заменить `scripts/cli.mjs` на `scripts/cli.ts` в `build-iso.sh:4`; опционально в том же тесте (`tests/unit.test.ts:81`) проверять существование файла-цели `exec`, а не только `bash -n`.

## Non-blockers

### N1. Мёртвые константы в production-extension

- Evidence: `extensions/boss@bogdanov-os/extension.js:45` (`RESOURCES_DESKTOP`) и `extensions/boss@bogdanov-os/extension.js:48` (`TERMINAL_COMMANDS`, строки 48–54) — по одному вхождению в репозитории (только определение, grep-подтверждение в Tool findings); логика терминальных команд живёт в хелпере (`overlay/usr/libexec/boss-run-dialog:61` `resolve()`, `:96` terminal-план), а строка Resources продублирована литералом в `SYSTEM_TOOLS` (`extension.js:38`).
- Note: вреда в рантайме нет (модульные константы, динамического доступа по имени у GJS для них нет), но вводят в заблуждение при поддержке. Удалить оба определения.

### N2. Экспорты без внешних импортёров (мёртвая именно экспортная поверхность, не код)

- Evidence: import-aware скан всех `scripts/*.ts`+`tests/*.ts`: ноль внешних импортов у `scripts/builder.ts:6` (`RootMeta`), `scripts/builder.ts:9` (`prepareBuilder`), `scripts/builder.ts:14` (`containerArgs`), `scripts/common.ts:8` (`Config`), `scripts/common.ts:34` (`RunOptions`), `scripts/iso.ts:25` (`download`), `scripts/vm.ts:15` (`LaunchOptions`); все используются внутри своих модулей (внутренних вхождений ≥2, напр. вызовы `prepareBuilder()`/`containerArgs()` в `builder.ts:59,64,81`).
- Note: код достижим, лишним является только ключевое слово `export`. Снять `export` — дешёвая правка поверхности, без изменения поведения.

### N3. Тема курсоров `boss-cursor/themes/Yaru` недостижима из production-сборки

- Evidence: `git ls-files` — 153 трекаемых файла (~13M); из сборки копируются и хэшируются только две темы (`scripts/ui.sh:139` — комментарий «stock-named Yaru theme is not copied», цикл на `scripts/ui.sh:143`; перечень в `scripts/builder.ts:26`), а `THIRD_PARTY_LICENSES.md:19` перечисляет только `yaru-white, Yaru Inverted`. Тема упомянута лишь в описательном списке `boss-cursor/README.md:5` как «original Yaru cursor set».
- Note: вреда для ISO нет; если тема хранится как reference/source для регенерации вариантов — это стоит сказать явно в README, иначе удалить из трекаемого дерева (она также уезжает в source-тарбол через `scripts/package-source.sh`).

### N4. `docs/install.sh` — байт-в-байт дубликат `install-online.sh` без гейта синхронизации

- Evidence: `diff install-online.sh docs/install.sh` — exit 0, оба по 2432 байта; при этом копия достижима динамически (GitHub Pages: `README.md:21`, `docs/index.html:60`), а шаг консистентности в `scripts/check.ts:74` проверяет только `install-online.sh` (`RELEASE_VERSION` на `install-online.sh:13`, проверка — `scripts/check.ts:78`).
- Note: не мёртвая поверхность, а риск рассинхрона при бампе версии/чека. Достаточно проверки равенства файлов в том же шаге `check.ts`.

### N5. Внешнее условие: локально отсутствуют shellcheck и pyflakes3

- Evidence: `npm run check` в этой среде упал только на шагах shellcheck/python (`scripts/check.ts:62`, `scripts/check.ts:67` — «missing. Run npm run setup»); в CI инструменты ставятся явно (`.github/workflows/release.yml:65`).
- Note: не хватает host-тулзов; `npm run setup` в ревью запрещён, поэтому полный гейт локально не воспроизведён — дефектом baseline это не считается.

### N6. Внешнее условие: визуальная/рантайм-проверка в VM не выполнялась

- Evidence: загрузка вариантом `stylesheet-light.css`/`stylesheet-dark.css` в production подтверждена только кодом dev-loader (`scripts/boss-dev-loader.js:155`, `:169`) и утверждением `COOKBOOK.md:486`, а не прогоном GNOME Shell 50 в VM.
- Note: не хватает VM-прогона; по правилам фазы это non-blocker, файлы стилей мёртвыми не объявлялись именно из-за динамического пути загрузки.

## Checked

- Карта точек входа: `package.json:20`–`package.json:36` (`boss:watch`, все `cli.ts`-команды, `check`, `verify`, `package:source`, `test`) → диспетчер `scripts/cli.ts:51`–`scripts/cli.ts:89`; прямые точки входа `scripts/check.ts:95`, `scripts/verify.ts:12`, `scripts/boss-watch.ts:11` (loader), `scripts/vm-scenes.ts:2` (usage в шапке) + диспетчер `scripts/vm-scenes.ts:156`; standalone-точки `install.sh`, `install-online.sh`, `docs/install.sh`, `build-iso.sh` (B1), release-workflow.
- TypeScript: import-aware анализ всех экспортов `scripts/*.ts` против импортёров в `scripts/` и `tests/` — недостижимых production-экспортов не найдено, кроме лишнего `export` (N2); test-only импорты `keyFor` (`scripts/qmp.ts:95`) и `qemuArguments` (`scripts/vm.ts:47`) достижимы и в production (вызовы из `Qmp.type` и `launch`).
- Bash/Python: все функции `scripts/ui.sh` (`fetch:36`, `unpack_zip:84`, `install_extension:106`, `unpack_tar:150`, `apply_icon_fixups:194`, `divert_pixmap:332`) имеют вызывающие места; `scripts/media.py` и `scripts/delta.py` достижимы из `scripts/rootfs.sh:20`, `scripts/rootfs.sh:145`, `scripts/rootfs.sh:153`; `scripts/components.sh` — через `scripts/builder.ts:81`.
- Расширение и динамические пути: `extensions/boss@bogdanov-os/extension.js:16` (import lock-panel), `:186` (динамический import дока), `:229` (`boss-logo.svg` через `this.dir`); `scripts/boss-dev-loader.js` достижим через `boss:watch`; override-методы GTK в `boss-run-dialog` (`do_activate`) не ошибочно приняты за мёртвые.
- Overlay/ассеты: все 31 файлов `overlay/usr/local/bin/*` присутствуют в гейтах `scripts/verify.ts:142` и `scripts/rootfs.sh:63`; копирование всего `overlay/` — рекурсивный `find` в `install.sh`, расширения — `cp -a` в `scripts/ui.sh:135`, `assets/icons/emblem-symbolic-link.svg` — `scripts/ui.sh:229`, `assets/screenshot-desktop.png` — `README.md:7`; бинарные курсоры сэмплированы по темам (исключение контекста).
- Флаги/env/config: `--fresh/--headless/--profile/--root` (`scripts/common.ts:92`, использование в `scripts/cli.ts:68`–`scripts/cli.ts:88`), `DEBUG` (`scripts/cli.ts:92`), `VM_SHOTS_DIR` (`scripts/vm-scenes.ts:18`), `SOURCE_DATE_EPOCH` (`scripts/package-source.sh:27`), `BOGDANOV_TARBALL_URL/SHA256` (`install-online.sh:15`, `install-online.sh:19`); все поля `config.json` (`iso.*`, `vm.*`) имеют читателей в `scripts/iso.ts`, `scripts/vm.ts`, `scripts/builder.ts`. TODO/FIXME в production-коде не найдены.

## Not applicable

- HTTP-эндпоинты и серверные маршруты: продукта-сервера в репозитории нет — хост-CLI (Node), bash/python в контейнере сборщика, статичный сайт в `docs/`; «эндпоинтов» как поверхности не существует.
- Bundler/tree-shaking и готовые dead-code инструменты (`ts-prune`/`knip`): бандлера нет (Node 24 type-stripping, GJS, bash, python), а новые зависимости ради анализа противоречат KISS/ADR-007/ADR-049 — применён ручной import-aware grep-скан.
- `boss-cursor/vendor/`, `original/`, `work/`, `output/`, `vm/`, `review/`, `.git/`, `node_modules/`: исключены контекстом (`review/context.md:29`), не ревьюировались.

## Tool findings

- `git status --porcelain` → только `?? review/` (вне review/ дерево чистое, вердикт выносится); `git rev-parse HEAD` → `b2e51fe32985788bea142374830b8ded5f8a6610943b07fac6e61776eb65a68b` (совпадает с baseline); `git ls-files | wc -l` → 592.
- Import-aware скан экспортов (python3, regex по `import {...}` во всех `scripts/*.ts` и `tests/*.ts`) → внешние импортёры отсутствуют только у семи имён из N2; все прочие экспорты имеют импортёров или внутреннее использование.
- `grep -rn "cli\.mjs"` по репозиторию (без исключённых директорий) → единственное вхождение `build-iso.sh:4`; `test -e scripts/cli.mjs` → MISSING; `test -e scripts/cli.ts` → EXISTS; `bash -n build-iso.sh` → ok (единственная проверка в тестах проходит).
- `grep -c TERMINAL_COMMANDS` / `grep -c RESOURCES_DESKTOP` в `extensions/boss@bogdanov-os/extension.js` → 1 и 1 (только определения); репозиторный grep по обоим именам → только эти две строки.
- `diff -u install-online.sh docs/install.sh` → exit 0 (байт-в-байт идентичны).
- Сверка обёрток (python3): все 31 имён файлов `overlay/usr/local/bin/` встречаются в `scripts/verify.ts` и в `scripts/rootfs.sh`.
- `npm run typecheck` → PASS (tsc --strict, exit 0); `npm test` → 24/24 PASS; `npm run check` → typescript/biome (17 файлов)/tests/release-version/desktop-entries OK, FAIL только «shellcheck missing» и «pyflakes missing» (exit 1, см. N5).
- `du -sh boss-cursor/themes/*` → по ~13M на тему; `grep -rn TODO|FIXME|XXX|HACK` по `scripts/`, `extensions/boss@bogdanov-os/`, overlay-обёрткам, `tests/` → пусто.

## Recommendations

- Кластер 1 (из B1): починить `build-iso.sh:4` (`cli.mjs` → `cli.ts`) одной строкой; в существующем тесте на `bash -n` (`tests/unit.test.ts:81`) добавить проверку существования цели `exec`-строки.
- Кластер 2 (из N1+N2): удалить мёртвые константы `extension.js:45,48-54` и снять `export` с семи имён из N2 — один механический батч без изменения поведения.
- Кластер 3 (из N3+N4): решить судьбу `boss-cursor/themes/Yaru` (удалить из трека или пометить reference-only в `boss-cursor/README.md` и исключить из source-тарбола) и добавить проверку равенства `docs/install.sh` ↔ `install-online.sh` в шаг release-консистентности `scripts/check.ts:74`.
- Не добавлять dead-code линтеры/зависимостей: для этого репозитория достаточно import-aware grep при ревью и существующего `npm run check` (Biome + tsc + тесты).

## Decision

pending
