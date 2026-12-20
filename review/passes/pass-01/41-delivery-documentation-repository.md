# Phase Report

- Pass: pass-01
- Phase: 41/41 — Delivery: Documentation & Repository
- Slug: delivery-documentation-repository
- Wave: Wave 9: Delivery
- Baseline commit: b2e51fe32985788bea142374830b8ded5f8a6610943b07fac6e61776eb65a68b
- Date: 2026-12-12
- Agent session: ses_d95bbaba0ffebGBwE0gps31YXs
- Verdict: PASS
- Files changed by reviewer: none (orchestrator verifies with `git status`)

## Blockers

Нет.

## Non-blockers

### N1. Публичный сайт обещает ISO из GitHub Releases, хотя релизный процесс кладёт ISO в R2

- Evidence: `docs/index.html:37` кнопка «Get the ISO» ведёт на Releases; `docs/index.html:65` — «Download the ISO and its checksum from GitHub Releases»; при этом `RELEASE.md:32-34` — ISO не помещается в GitHub Release assets (< 2 GiB) и для него нужен публичный R2-бакет, `RELEASE.md:58-62` — публикация в R2 под `releases/<version>/` и добавление URL в notes; баннера «not published yet» на сайте нет, в отличие от `README.md:33`.
- Note: до подключения R2 (`STEP.md:214-217` — оставшийся шаг перед первым публичным тегом) посетитель сайта упирается в пустую страницу релизов. Исправляется текстом в момент релиза: ссылка на R2/URL из release notes и статус pre-release на сайте. Канонический `README.md` при этом корректен, поэтому не blocker.

### N2. One-liner сейчас штатно отказывает: не заполнен пин tarball (внешнее условие публикации)

- Evidence: `README.md:21` и `README.md:49` — команда `curl -fsSL https://vv-bogdanov.github.io/boss/install.sh | sudo bash`; `install-online.sh:19` — `TARBALL_SHA256=""`, `install-online.sh:35-38` — отказ «no pinned tarball checksum is configured for this release yet»; `STEP.md:146-147` — настройка пина остаётся перед первой публикацией. Тот же файл раздаётся через симлинк `docs/install.sh -> ../install-online.sh` (git mode 120000); живой URL GitHub Pages в этом read-only ревью не проверялся.
- Note: отказ fail-safe и с понятным сообщением; не хватает только опубликованного релизного tarball и его SHA-256 (см. `RELEASE.md:43-47`). Внешнее условие — одной строкой: хостинг Pages/R2 и публикация tarball не верифицированы из репозитория.

### N3. Текущее состояние verify-гейта расходится: 72 checks в шапках против 74/74 в истории

- Evidence: `README.md:5` — «passes 72 post-build checks»; `STEP.md:6-7` — «72/72 verify checks», ISO `18090f88…dd19`; `PLAN.md:3` — 72 checks, ISO `7322076d…82128`; но `PLAN.md:218` (2026-12-12) — пересобранный ISO `05581827…`, verify 74/74.
- Note: гейтом является зелёный `npm run verify`, а не число; поправить шапки `README.md`/`STEP.md`/`PLAN.md` при следующем обновлении статуса, чтобы новичок не искал «пропавшие» 2 проверки.

### N4. Указатель на troubleshooting обещает раздел, которого в PLAN нет

- Evidence: `README.md:90` — «See the development workflow … and troubleshooting»; в `PLAN.md:5-66` (Development workflow / Visual verification) раздела troubleshooting нет, помощь разбросана: `PLAN.md:37` (ресурсы при ошибке), `PLAN.md:94-99` (SPICE-окружение), подсказки в ошибках `scripts/check.ts:63`, `scripts/check.ts:69`, `scripts/builder.ts:11`.
- Note: добавить короткий подраздел-указатель (Docker daemon/права, `/dev/kvm`, нет shellcheck/pyflakes3 → `npm run setup`, место на диске, SPICE) — сейчас новичку приходится собирать это по всему репозиторию.

### N5. Нет пользовательской инструкции отката/удаления online-установки; ограничение secureboot-варианта не в README

- Evidence: откат описан только релизный (`RELEASE.md:70-81`) и порецептный в dev-COOKBOOK; про online-установку сказано лишь «rerunning refreshes» (`README.md:52-57`), инструкции uninstall/downgrade в репозитории нет (grep по `uninstall|downgrade` в `*.md`/`*.html` — пусто); `PLAN.md:33` — enhanced-secureboot остаётся стоковым Ubuntu без добавлений BOSS, но в ограничениях `README.md:61-65` этого нет.
- Note: до первого публичного релиза не blocker (recovery — post-MVP, `SPEC.md:117-119`); при публикации добавить абзац «как откатиться» (свежая ISO / повторный запуск с предыдущим пином) и перенести secureboot-оговорку в Known limitations.

### N6. `rebranding/COOKBOOK.md` местами описывает уже сделанное как «still to do»

- Evidence: `rebranding/COOKBOOK.md:101-103` — «Add LOGO to branding dict»; `rebranding/COOKBOOK.md:270-275` — «Still to do … rename menu entries в grub.cfg»; при этом `scripts/verify.ts:78` уже проверяет BOSS-записи GRUB, а `scripts/verify.ts:112` — `LOGO=boss-logo`; документ ссылается сам на себя как на план из `PLAN.md:89`.
- Note: внутри есть датированные статусы (2026-12-10), но шапки «superseded/done» нет — новичок, идущий по ссылке из PLAN, может переделывать готовое. Достаточно пометить выполненные шаги.

### N7. Индекс документации в README неполон

- Evidence: `README.md:96-105` перечисляет SPEC/PLAN/ADR/COOKBOOK/AGENTS/CONTRIBUTING/THIRD_PARTY/research, но не `RELEASE.md`, `SECURITY.md`, `STEP.md`, `CHANGELOG.md` (все в корне, на GitHub видны).
- Note: только находимость; добавить четыре ссылки одной строкой при ближайшей правке README.

## Checked

- `review/context.md`, шаблон отчёта, HEAD и чистота дерева (см. Tool findings).
- `README.md` (quick start, install, build, environment, limitations, documentation index), `CONTRIBUTING.md`, `SECURITY.md`, `RELEASE.md` (версии, гейты, cutting, rollback, signing), `CHANGELOG.md`, `LICENSE` (MIT), `THIRD_PARTY_LICENSES.md`, `STEP.md` (pre-release checklist), `AGENTS.md`.
- `ADR.md` (ADR-001–071, в релевантной части: ADR-041/070/071 CI и релизы, ADR-043 без телеметрии, ADR-053 USB post-MVP), `SPEC.md` (§2 архитектура, §3 репозиторий, §10 сборка/верификация, §11–13 вне MVP), `PLAN.md` (Development workflow, Visual verification, MVP smoke tests, USB, Decision history).
- `COOKBOOK.md` — заголовки и rollback-рецепты (grep); `rebranding/COOKBOOK.md` прочитан полностью как план ребрендинга.
- `package.json` (скрипты, engines Node ≥24 <25, license MIT, repository/bugs/homepage), `.nvmrc` (24.21.0), `config.json` (пины ISO/VM), `.gitignore` (original/work/output/vm/node_modules не трекаются), `.github/workflows/release.yml` сверен с `RELEASE.md:50-55` (tag==version, disk ≥80 GB, check → build → verify → package → пин → artifact → draft), `.github/ISSUE_TEMPLATE/bug_report.md` и `feature_request.md` сверены с `CONTRIBUTING.md`.
- `docs/index.html` и `docs/.nojekyll`, `docs/install.sh` (симлинк на `install-online.sh`), все 10 снимков `docs/shots/` существуют; `boss-cursor/README.md` и нотисы `LICENSE_CCBYSA` в темах курсоров; пины компонентов в `THIRD_PARTY_LICENSES.md` сверены с `scripts/ui.sh:121-123,186-188,425-430` (ArcMenu 74/tag 75483, Just Perfection 38/79677, All-in-One Clipboard 31/75818, Win11 `a5b460a`).
- Бейджи: grep по `badge|shield` в `*.md`/`*.html` — разметки бейджей нет (единственное совпадение — слово «badge» в `COOKBOOK.md:391`), то есть неподкреплённых бейджей нет.
- Относительные ссылки в markdown и якоря заголовков (скрипт в Tool findings); архитектура новичку собирается из `SPEC.md:9`, `PLAN.md:31-33` и `ADR.md` — связка достаточна, отдельного ARCHITECTURE.md не требуется.

## Not applicable

- Бейджи под реальными проверками — неприменимо как объект проверки: бейджей в README/на сайте нет; PR-CI отсутствует по ADR-041, релизный workflow существует только по тегам (ADR-070/071).
- Staging-окружение и hosted-production деплой — не определены проектом: сборка локальная (ADR-039), публикация — tag workflow + R2 (RELEASE.md), staging не предусмотрен.
- Подписанные релизы — отложены решением (`RELEASE.md:83-89`, `STEP.md:189-191`): до выбора процесса подписи поставки checksum-only, что честно задокументировано.
- Проектные USB-команды (`flash`/`install`) — post-MVP (ADR-053, `SPEC.md:107`); пользователю сейчас описана только стандартная запись ISO на USB (`README.md:40-43`).
- Визуальная приёмка сайта/VM и живые настройки GitHub (Pages, private vulnerability reporting, labels) — внешние условия вне read-only ревью репозитория; в репозитории зафиксированы намерения (`STEP.md:239-241`).

## Tool findings

- `git status --porcelain` → только `?? review/` (вне `review/` дерево чисто, вердикт выносится); `git rev-parse HEAD` → `b2e51fe32985788bea142374830b8ded5f8a6610943b07fac6e61776eb65a68b` — совпадает с baseline; `git diff` пуст до и после проверок.
- `git ls-files` → 592 файла; трекаемых `original/|work/|output/|vm/|node_modules|.idea/` нет.
- Скрипт проверки ссылок (python3, относительные `[]()` в `*.md` без `.git/node_modules/original/work/review/vm/output/vendor`): битых файловых ссылок нет; якорей по GitHub-slug приближённо не битых; все `src/href` в `docs/index.html` (10 снимков) существуют.
- `diff -u install-online.sh docs/install.sh` пуст, потому что `docs/install.sh` — симлинк `120000 … docs/install.sh` → `../install-online.sh` (`ls -l`, `git ls-files -s`); дрейфа копий нет, а `scripts/check.ts:15` и `tests/unit.test.ts:81` покрывают целевой файл.
- `npm test` → 24 pass, 0 fail (node v24.21.0, соответствует `.nvmrc`).
- `npm run typecheck` → `tsc --noEmit` без ошибок.
- `npm run check` → typescript ok, biome ok (17 files), tests ok, release version consistency ok, desktop entries ok; FAIL только шаги `shellcheck` и `python (pyflakes + compile)` — на этом хосте отсутствуют бинарники (подсказки «Run npm run setup», `scripts/check.ts:63,69`); итоговая строка «code checks failed: shellcheck, python (pyflakes + compile)» — ограничение окружения проверки, не находка репозитория (`setup` запрещён условиями ревью).
- Grep кириллицы в `*.md` → только намеренные `Name[ru]/Comment[ru]` (`COOKBOOK.md:213,215`, см. `STEP.md:170-172`); grep бейджей → совпадений разметки нет.

## Recommendations

- Одним docs-батчем перед первой публикацией: текст сайта `docs/index.html` (ISO через R2/URL из release notes, баннер pre-release), ограничения в `README.md` (secureboot-вариант, откат online-установки), индекс документации в `README.md:96-105` (+RELEASE/SECURITY/STEP/CHANGELOG).
- Обновить шапки текущего состояния в `README.md:5`, `STEP.md:6-7`, `PLAN.md:3` под verify 74/74 / SHA `05581827…` (или убрать точное число/хеш из шапок) и пометить выполненные шаги в `rebranding/COOKBOOK.md`.
- Добавить короткий раздел Troubleshooting в `PLAN.md` Development workflow по фактам из `PLAN.md:37,94-99` и сообщений ошибок CLI.
- При первой публикации выполнить уже задокументированное (`RELEASE.md:63-66`): запинить `TARBALL_SHA256`, проверить живой Pages URL симлинка и smoke one-liner в disposable VM; новых зависимостей не требуется.

## Decision

pending
