# Phase Report

- Pass: pass-01
- Phase: 22/41 — Verification: Test Suite Cleanup & Stability
- Slug: verification-test-suite-cleanup-stability
- Wave: Wave 5: Verification
- Baseline commit: b2e51fe32985788bea142374830b8ded5f8a6610943b07fac6e61776eb65a68b
- Date: 2026-12-12
- Agent session: ses_d95ee9a81ffeyvXlHDHhg4YbGv
- Verdict: PASS
- Files changed by reviewer: none (orchestrator verifies with `git status`)

## Blockers

Нет.

## Non-blockers

### N1. `delta.test.ts` не убирает временный каталог: +1 утечка на каждый запуск

- Evidence: `tests/delta.test.ts:5,11` — импортируется только `mkdtempSync`, каталог создаётся на строке 11, в файле нет ни `rmSync`, ни `try/finally`; измерено: число `/tmp/bogdanov-delta-*` выросло 68 → 69 за один `npm test`, следов остальных сьютов (`boss-*`, `bogdanov-wine-*`) в tmp не осталось.
- Note: мусор в tmp на каждом прогоне; на порядок и корректность не влияет (каталоги уникальны), доверие к результатам не подрывает. Прочие тесты убирают за собой: `tests/boss-extension.test.ts:19-21,37-39`, `tests/run-dialog.test.ts:49-51,85-88,128-131`, `tests/windows-smoke.test.ts:16`.

### N2. Список shell-скриптов дублируется дословно в двух местах

- Evidence: `scripts/check.ts:15` и `tests/unit.test.ts:81` — одинаковые массивы из 7 скриптов (сверено скриптом, `equal: True`); восьмой отслеживаемый `*.sh`, `docs/install.sh` — симлинк mode 120000 → `../install-online.sh`, его содержимое покрыто целевой записью списка.
- Note: добавление/переименование скрипта требует синхронной правки в двух местах; рассинхрон молча уронит покрытие `bash -n` или ShellCheck именно для нового файла. Дублирование `bash -n` внутри гейта (тесты в `scripts/check.ts:57-60` плюс ShellCheck `scripts/check.ts:62-65`) дёшево (~26 мс) и оправдано автономным `npm test`.

### N3. Непоследовательная политика отсутствующих инструментов: где-то skip, где-то «голый» ENOENT

- Evidence: скип без причины/сообщения — `tests/boss-extension.test.ts:28-30` при отсутствии `gnome-extensions`, `tests/unit.test.ts:68,74` при запуске от root; напротив, без защиты вызываются `glib-compile-schemas` (`tests/boss-extension.test.ts:25`), `script` (`tests/run-dialog.test.ts:76,109`), `python3` (`tests/delta.test.ts:27`); в hosted-подготовке релиза (`/.github/workflows/release.yml:65`) `gnome-extensions` не устанавливается, а гейт запускается там же (`release.yml:89-90`), при этом `scripts/check.ts:57-60` смотрит только на exit code.
- Note: на хосте ревьюера скипов 0 (инструменты есть, uid не root), поэтому зелёный результат здесь полон; на hosted-раннере или root-окружении гейт может быть зелёным с 1–3 пропущенными тестами, а отсутствие прочих инструментов даст непонятный ENOENT вместо подсказки в духе `scripts/check.ts:6-7,63,69`. Вред ограничен: pack-тест покрывает только dev-инструмент (`scripts/boss-watch.ts:64`), продовый путь компилирует схемы в chroot без pack (`scripts/ui.sh:136`).

### N4. Тест `sameImage` не проверяет ветку machine config, заявленную в его имени

- Evidence: `tests/unit.test.ts:36-40` — варьируется только sha (`abc`/`xyz`), `machine` везде тождественен `config.vm`; сама функция сравнивает оба поля в `scripts/vm.ts:43-45` и на ней держатся отказы переиспользования чужой VM в `scripts/vm.ts:84,92`.
- Note: регрессия, выбрасывающая machine-сравнение, пройдёт тесты незамеченной; текущий код корректен, поэтому это пробел строгости, а не дефект продукта. Исправление — один ассерт на несовпадающий конфиг.

### N5. Хрупкие строковые пины и тавтологичный ассерт

- Evidence: `tests/ui-icons.test.ts:10-13` пинит точный path-data SVG, цвет обводки и дословную команду `cp -- …` из `ui.sh`; `tests/boss-extension.test.ts:34-36` после `readdirSync` проверяет `existsSync` для только что найденного файла.
- Note: легитимный рефакторинг `cp` → `install` или перерисовка эмблемы сломает тест без изменения поведения, а тавтология в pack-тесте ничего не добавляет к уже проверяемым факту pack (ошибка бросается на `tests/boss-extension.test.ts:33`) и числу zip. Идентичность именно кастомной эмблемы при этом защищается — компромисс осознанный, приоритет низкий.

### N6. У подпроцессов тестов, кроме wine-пробы, нет таймаутов

- Evidence: `timeout` в тестах встречается один раз — `tests/windows-smoke.test.ts:26` (5000 мс); без него: `tests/run-dialog.test.ts:15,76,109`, `tests/delta.test.ts:27`, `tests/boss-extension.test.ts:18,25,33`, `tests/unit.test.ts:69,75,82`.
- Note: зависший хелпер или pty-оболочка повесит `npm test`/`npm run check` вместо падения теста (в релизном воркфлоу — до общего таймаута задания, `release.yml:39`). Вероятность низкая: команды локальные и детерминированные, три прогона стабильны.

### N7. Внешние условия, недоступные в этом ревью

- Evidence: на хосте отсутствуют `shellcheck`/`pyflakes3`, поэтому `npm run check` падает только на этих шагах (`scripts/check.ts:63,69`); реальные прогоны Wine/VM запрещены условиями ревью (`review/context.md`), а backend-проба по ADR-052 достаточна до MVP.
- Note: не хватает хоста с `npm run setup` и VM-сессии с реальными EXE/MSI; по `ADR.md:44,56` и `SPEC.md:105` полная визуальная приёмка отложена до pre-release — non-blocker.

## Checked

- Все 6 тестовых файлов целиком (346 строк, 24 теста): `tests/boss-extension.test.ts`, `tests/delta.test.ts`, `tests/run-dialog.test.ts`, `tests/ui-icons.test.ts`, `tests/unit.test.ts`, `tests/windows-smoke.test.ts`; состав гейта — `scripts/check.ts:31-102`, команды — `package.json:34-37`.
- Дубли/устарелость: `git ls-files | grep -iE 'snap|fixture|__mocks__'` пуст; снапшотов, фикстурных каталогов и мок-фреймворка нет, моки — инлайн fake в tmp на каждый тест (`tests/windows-smoke.test.ts:19-22`, `tests/run-dialog.test.ts:62-70,95-103`), раннер встроенный `node:test`, dev-зависимости только biome/typescript (`package.json:39-43`) — в рамках ADR-041/050. Единственный дубль с риском — список скриптов (N2); пересечение двух alias-тестов (`tests/run-dialog.test.ts:58` и `:91`) по назначению не дублирует: разные наборы обёрток и проверяемых счётчиков.
- Порядок/зависимость от окружения: каждый тест создаёт уникальный `mkdtemp` и изолированное состояние (`XDG_RUNTIME_DIR` в `tests/run-dialog.test.ts:74,107`), общих изменяемых файлов нет, `git status` после прогонов не изменился; `Date.now`/`random`/sleep в тестах не найдены (grep); тест-хуки источника правды для слабых мест прочитаны: `scripts/vm.ts:43-45,84,92`, `scripts/delta.py:14-17,166-175` (осознанный fallback whiteout, которому соответствует двойной ассерт `tests/delta.test.ts:42-43`).
- Пропуски: условных скипов ровно три (`tests/boss-extension.test.ts:30`, `tests/unit.test.ts:68,74`), `.only`/todo нет; на этом хосте — 0 skipped во всех прогонах.
- Скорость: сьют целиком ~2.7 с, самый медленный тест 791 мс (консольные алиасы, `tests/run-dialog.test.ts:27-33` — python-спавн на каждый из 5 вводов через `tests/run-dialog.test.ts:15`); для минимального pre-MVP набора по ADR-041 этого достаточно, оптимизации не требуется.

## Not applicable

- Удаление снапшотов/фикстур/мок-библиотек — объектов нет: поиск по `git ls-files` пуст, используется только встроенный `node:test` (обоснование ADR-041).
- Нестабильные UI-селекторы/браузерная автоматизация — в сьюте нет DOM/браузера; ближайший аналог (строковые пины) разобран в N5.
- Шардинг, coverage-гейты и CI-матрицы — ADR-041 прямо исключает кастомный фреймворк и CI/CD до MVP, а при 2.7 с сьюта шардинг не нужен; релизный воркфлоу запускает тот же `npm run check` (`release.yml:89-90`).

## Tool findings

- `git status --porcelain=v1` → только `?? review/`; HEAD = `b2e51fe32985788bea142374830b8ded5f8a6610943b07fac6e61776eb65a68b` (дерево чисто вне `review/`).
- `npm test` ×2 → 24 pass / 0 fail / 0 skipped / 0 todo, `duration_ms` 2713.6 и 2710.9, wall ~2.84 с; третий прогон внутри `npm run check` — те же 24/24.
- `npm run typecheck` → exit 0.
- `npm run check` → exit 1 только по среде: typescript ok, biome ok (17 файлов), tests ok, release version ok, desktop entries ok; FAIL `shellcheck missing. Run npm run setup.` и `pyflakes missing` (wall 3.7 с).
- Подсчёт tmp до/после второго `npm test`: `/tmp/bogdanov-delta-*` 68 → 69; `/tmp/boss-*` и `/tmp/bogdanov-wine-*` не осталось.
- Grep по `tests/`: `skip` — 3 условных, `timeout` — 1 (`tests/windows-smoke.test.ts:26`), `snapshot|fixture|mock|todo|only` — ни одного; наличие инструментов на хосте: `glib-compile-schemas`, `gnome-extensions`, `script`, `python3`, `bash`, `desktop-file-validate` есть, `shellcheck`/`pyflakes3` отсутствуют; node v24.21.0.
- Сверка списков скриптов `scripts/check.ts:15` vs `tests/unit.test.ts:81` python-скриптом → `equal: True`; `git ls-files '*.sh'` → 8 файлов, `docs/install.sh` — симлинк mode 120000 на `../install-online.sh`.

## Recommendations

- Убрать утечку delta-теста по существующему паттерну соседей: `try/finally` + `rmSync` как в `tests/boss-extension.test.ts:19-21` (N1).
- Один источник списка shell-скриптов: экспортировать массив из `scripts/check.ts:15` и импортировать в тест (файл уже защищён main-гардом `scripts/check.ts:95-102`), либо оставить комментарий-ссылку между двумя местами (N2).
- Единая политика инструментов без нового фреймворка: либо добавить `gnome-extensions` в hosted-подготовку релиза (`release.yml:65`), либо печатать причину скипа; для незащищённых вызовов (`script`, `glib-compile-schemas`) — та же подсказка про setup, что в `scripts/check.ts:63` (N3).
- Добавить один ассерт на несовпадающий `machine` в тест `sameImage` (N4); ослабить пины `ui-icons` до проверки наличия ассета и обоих тематических назначений в `ui.sh`, убрать тавтологичный `existsSync` (N5); добавить `timeout` подпроцессам по образцу `tests/windows-smoke.test.ts:26` (N6). Батч N1+N4+N5+N6 — правки только в `tests/`, без новых зависимостей.

## Decision

pending
