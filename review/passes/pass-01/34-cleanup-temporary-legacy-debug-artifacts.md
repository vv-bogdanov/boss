# Phase Report

- Pass: pass-01
- Phase: 34/41 — Cleanup: Temporary, Legacy & Debug Artifacts
- Slug: cleanup-temporary-legacy-debug-artifacts
- Wave: Wave 8: Cleanup
- Baseline commit: b2e51fe32985788bea142374830b8ded5f8a6610943b07fac6e61776eb65a68b
- Date: 2026-12-12
- Agent session: ses_d95ced8baffeqjxD5StjKlYEDI
- Verdict: BLOCKED
- Files changed by reviewer: none (orchestrator verifies with `git status`)

## Blockers

### B1. Мёртвый legacy-entrypoint `build-iso.sh` зовёт удалённый `scripts/cli.mjs`

- Evidence: `build-iso.sh:4` — `exec node scripts/cli.mjs build "$@"`; файла `scripts/cli.mjs` в трекинге нет (миграция в TS переименовала его в `scripts/cli.ts`, актуальный путь — `package.json:26`); `SPEC.md:14` и `PLAN.md:7` до сих пор называют `build-iso.sh` рабочим thin entrypoint сборки; тест `tests/unit.test.ts:80` проверяет только `bash -n` и не исполняет скрипт, поэтому поломка невидима гейту.
- Impact: `./build-iso.sh` падает на 100% с `MODULE_NOT_FOUND` (проверено исполнением, см. Tool findings): документированный в SPEC/PLAN путь сборки недоступен, а несведущий пользователь получает ошибку вместо сборки. Основной путь `npm run build` не затронут, поэтому вред ограничен, но устаревший shim, который числится entrypoint в спецификации, — именно тот класс clearly-obsolete артефакта, который фаза обязана убрать/починить.
- Recommendation: минимально — `scripts/cli.mjs` → `scripts/cli.ts` в `build-iso.sh:4` (Node 24 type stripping, как в `package.json:26`); альтернатива — удалить shim и синхронно поправить `SPEC.md:14`/`PLAN.md:7` (ADR-011/012 — только через процесс пересмотра). Добавить дешёвую проверку существования node-entry, на который ссылается shim, в существующий `bash -n`-тест, без нового фреймворка (ADR-041).

## Non-blockers

### N1. Игнорируемый `overlay/usr/libexec/__pycache__/` может утечь в ISO при сборке с dev-хоста

- Evidence: `install.sh:72` — `find "$script_dir/overlay" -type f` без исключения `__pycache__`; `install.sh:67` помечает `usr/libexec/*` managed; `scripts/builder.ts:16` монтирует весь репозиторий в контейнер, `scripts/components.sh:43` запускает оттуда `install.sh`, а `scripts/builder.ts:22` включает каждый файл overlay в stamp-хеш. В этом чекауте лежат игнорируемые (`.gitignore:16`) `overlay/usr/libexec/__pycache__/bos-run-dialogcpython-314.pyc` (pre-rename, 2026-12-11) и `boss-run-dialogcpython-314.pyc`.
- Note: вреда сейчас не доказано — чистый клон/CI такого файла не имеет, source-tarball его исключает (`scripts/package-source.sh:30`), а скрипт запускается как `__main__` и кэш не читает; итог утечки — ~50 КБ мёртвого байткода в ISO и лишние инвалидации stamp. Поэтому non-blocker, не blocker.

### N2. Отладочный D-Bus `GetStatus` и `console.log` в поставляемом lock-panel

- Evidence: `extensions/boss@bogdanov-os/lock-panel.js:10` — путь, `:13` — метод `GetStatus`, `:62` экспорт на session bus; `:201` `_record()` пишет `console.log` (`:205`) и держит кольцевой буфер событий (`:203`); потребителей GetStatus в репозитории нет (grep по трекингу), мост всегда включается из `extensions/boss@bogdanov-os/extension.js:149`.
- Note: метод только читает (геометрия панели, режим сессии, последние события), буфер ограничен 24 записями, лог — несколько строк на цикл lock/unlock; доказанного вреда нет, это кандидат в post-MVP диагностику — решить явно (оставить/гейтить/убрать), а не сносить молча.

### N3. Legacy-bridge compatibility guard в поставляемом расширении без срока годности

- Evidence: `extensions/boss@bogdanov-os/extension.js:20` (`LEGACY_START`), `:21` (`LEGACY_BRIDGE`), `:72` обработчик состояния, `:142` подавление собственного lock-panel при активном старом мосте, `:350` миграция favorites; процедура отката для dev-хоста описана в `COOKBOOK.md:609`.
- Note: на свежей установке старого моста и лаунчера никогда не было — ветки no-op; вреда нет. По углу фазы это migration-path, который по правилу «preserve required history and migrations» нельзя удалять без проверки dev-хоста; кандидат на удаление с expiry-условием после MVP.

### N4. Symlink `docs/install.sh` в source-tarball повиснет

- Evidence: `docs/install.sh` — git symlink mode 120000 → `../install-online.sh` (короткий URL из `docs/index.html:60`); `scripts/package-source.sh:31` исключает `./install-online.sh` из tarball, но не `docs/install.sh`.
- Note: локально symlink резолвится, установщик `docs/` не использует; в распакованном tarball получится висячий symlink — косметика, не поломка. Разрешение симлинка на GitHub Pages офлайн не проверяемо (см. N6).

### N5. Устаревшая PoC-строка в пользовательском выводе install.sh

- Evidence: `install.sh:124` — `Bogdanov OS PoC installed` в не-live ветке, тогда как live-ветка на `install.sh:122` пишет нормальное сообщение; `PLAN.md:200` фиксировал «stale PoC strings fixed» ещё 2026-12-10.
- Note: чисто косметика dev-сценария mounted-root; на надёжность не влияет.

### N6. Недоступные внешние проверки

- Note: на этом хосте отсутствуют `shellcheck`/`pyflakes3` для `npm run check`, а резолв `docs/install.sh` на GitHub Pages требует сети/хостинга — обе проверки отложены, на cleanup-вердикт не влияют.

## Checked

- `review/context.md`, `review/phases.yaml` (угол фазы дословно), `review/templates/phase-report.md`, релевантные части `ADR.md` (ADR-011/012, ADR-041, ADR-067) и `SPEC.md` (§3, §10, §14); `git status` — дерево грязно только вне трекинга в `review/`, HEAD совпадает с baseline.
- TODO/FIXME/XXX/HACK по всему трекингу (без исключённых `boss-cursor/vendor/`, `original/`, `work/`, `output/`, `vm/`): совпадений нет; единственные `- [ ]` в `STEP.md:148,178,181,189,192,202` — документированные deferred-by-decision пункты (Phase 2 APT, SBOM, signing, pre-release acceptance), не abandoned TODO.
- Комментированный код: эвристика по `//|#` + ключевым словам и блоки `/* … */` в `scripts/*.ts|js|sh|py`, расширении и тестах — закомментированного кода нет, длинные комментарии объясняющие.
- Debug logging: перебраны все `console.*` в трекинге — хостовый CLI (`scripts/check.ts`, `verify.ts`, `iso.ts`, `builder.ts`) логирует операции штатно; `scripts/cli.ts:92` `process.env.DEBUG` — документированный стек-трейс (`PLAN.md:200`); в поставляемом расширении `console.error` только на ошибках, кроме lock-panel (N2); `debugger`/`set -x`/pdb нет.
- Shim/compat/legacy/experimental: wrappers в `overlay/usr/local/bin/*` — требуемые SPEC §8 алиасы, не мусор; `boss-alias-notice` — документированный notice; `scripts/boss-dev-loader.js:8` и `scripts/vm-scenes.ts:8` — dev-only инструменты, явно «release uses the ordinary entry point» / «never shipped in the ISO», исключены из ISO (`scripts/ui.sh:131`); `--self-test` в `overlay/usr/libexec/boss-run-dialog` используется тестами (`tests/run-dialog.test.ts:15`) и verify-гейтом.
- Флаги/env: `scripts/common.ts:92` (`fresh`/`headless`), `--root`/`--profile` в `scripts/cli.ts:68` — все реально потребляются; `VM_SHOTS_DIR` (`scripts/vm-scenes.ts:18`) — документированный dev-параметр; stale feature flags в dconf/`config.json`/extension metadata не найдены.
- Generated leftovers: по трекингу нет `*.pyc/*.log/*.bak/*.orig/*.rej/~`, `__pycache__`, dist/build, ISO/образов — `git ls-files` пуст по этим шаблонам; `.part`-временные файлы `scripts/iso.ts:39` — намеренный resumable download в игнорируемой `original/`; `docs/shots/*` и `assets/screenshot-desktop.png` используются сайтом (`docs/index.html:42`) и README; курсорные бины + `source-cursors.svg` — продукт и его исходник.
- Ссылочная целостность: все встреченные в трекинге пути `scripts|tests/*.{ts,js,mjs,sh,py}` сверены с `git ls-files` — отсутствующий ровно один: `scripts/cli.mjs` (B1).

## Not applicable

- HTTP-эндпоинты/роуты/webhook: в проекте нет HTTP-сервера (grep по `createServer|listen|express|fetch(` пуст); единственный «эндпоинт» — D-Bus `GetStatus`, разобран в N2.
- Миграции БД/persistent data: БД нет (context.md:53); миграционные пути — только legacy-guard расширения (N3), удалять без проверки нельзя по правилу фазы.

## Tool findings

- `git status --porcelain` → только `?? review/`; `git rev-parse HEAD` → `b2e51fe32985788bea142374830b8ded5f8a6610943b07fac6e61776eb65a68b` (совпадает с baseline).
- `./build-iso.sh` → exit 1, `Error: Cannot find module '.../scripts/cli.mjs'` (код `MODULE_NOT_FOUND`); `bash -n build-iso.sh` → ok.
- `npm test` → exit 0, 24/24 pass.
- `npm run typecheck` → exit 0.
- `npm run check` → exit 1 только из-за отсутствующих на хосте `shellcheck` и `pyflakes` («Run npm run setup»); tsc strict, Biome lint, тесты, release-version и desktop-entries — ok.
- grep `\b(TODO|FIXME|XXX|HACK)\b` по трекингу → exit 1, совпадений нет.
- `git ls-files` по шаблонам generated-остатков (`*.pyc|*.log|*.bak|*.orig|*~|__pycache__|*.iso|*.zip…`) → exit 1, ничего не найдено.
- `git ls-files -s docs/install.sh` → mode `120000` (symlink → `../install-online.sh`), `diff install-online.sh docs/install.sh` → exit 0 локально.
- `git status --porcelain --ignored overlay/ scripts/` → `!! overlay/usr/libexec/__pycache__/`, `!! scripts/__pycache__/`; сами `.pyc` датированы 2026-12-11 (не созданы ревьюером).
- Кросс-чек ссылок на скрипты трекинга → единственный отсутствующий: `scripts/cli.mjs`; история: `git log --diff-filter=D -- scripts/cli.mjs` → коммит `12b0e38` «Migrate Node CLI to TypeScript».

## Recommendations

- B1: поправить `build-iso.sh:4` на `cli.ts` и закрыть дыру в тесте одной проверкой существования entrypoint (без новых зависимостей).
- N1: зеркально `scripts/package-source.sh:30` исключить `__pycache__`/`*.pyc` в `install.sh:72` find и в inputs `scripts/builder.ts:22`; локально удалить `overlay/usr/libexec/__pycache__/`; отдельный verify-гейт не добавлять без нужды (KISS).
- N2/N3: одной записью в PLAN зафиксировать судьбу после MVP — диагностика lock-panel и legacy-guard либо остаются осознанно, либо уходят после проверки dev-хоста и сброса его legacy bridge/laucher favorites.
- N4: добавить `--exclude='./docs/install.sh'` в `scripts/package-source.sh:29` tarball, чтобы в release-артефакте не было висячего symlink.
- N5: выровнять текст `install.sh:124` с live-веткой (`:122`).

## Decision

pending
