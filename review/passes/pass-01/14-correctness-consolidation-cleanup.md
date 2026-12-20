# Phase Report

- Pass: pass-01
- Phase: 14/41 — Correctness: Consolidation & Cleanup
- Slug: correctness-consolidation-cleanup
- Wave: Wave 3: Correctness
- Baseline commit: b2e51fe32985788bea142374830b8ded5f8a6610943b07fac6e61776eb65a68b
- Date: 2026-12-12
- Agent session: ses_d960e9ec2ffeqBqixQdoVSOET7
- Verdict: BLOCKED
- Files changed by reviewer: none

## Blockers

### B1. Устаревший wrapper `build-iso.sh` ссылается на несуществующий `scripts/cli.mjs`

- Evidence: `build-iso.sh:4` — `exec node scripts/cli.mjs build "$@"`; в репозитории есть только `scripts/cli.ts` (коммит `12b0e38` переименовал `cli.mjs → cli.ts`, `build-iso.sh` при этом не обновлён). При этом `SPEC.md:14` определяет `build-iso.sh` как локальную сборку из официального ISO, `PLAN.md:7` называет его «thin entry point», ADR-011/012 (`ADR.md:15-16`) фиксируют его в раскладке. Гейты дефект не ловят: `tests/unit.test.ts:80-84` и `scripts/check.ts:15` проверяют только `bash -n`/shellcheck.
- Impact: задокументированный в SPEC путь сборки не стартует никогда (`Cannot find module .../scripts/cli.mjs`, проверено исполнением); основной путь `npm run build` (`package.json:26`) не затронут, отказ громкий и немедленный, тихого повреждения результата нет.
- Recommendation: заменить `cli.mjs` на `cli.ts` в `build-iso.sh:4` (как во всех npm-скриптах) и добавить в существующий тест проверку существования файла-цели entrypoint; либо удалить wrapper и синхронно снять упоминания из SPEC/PLAN/ADR. Без новых зависимостей.

## Non-blockers

### N1. `docs/install.sh` — побайтовый дубликат `install-online.sh` вне всех гейтов

- Evidence: `diff install-online.sh docs/install.sh` пуст; копия обслуживает публичный Pages-URL (`README.md:21,49`, `docs/index.html:60`), но отсутствует в `shellScripts` (`scripts/check.ts:15`), в проверке версии (`scripts/check.ts:77-78` — только `install-online.sh`) и в `bash -n`-списке (`tests/unit.test.ts:81`); `git grep docs/install` по гейтам пуст.
- Note: сейчас копии идентичны, вреда нет; будущий бамп `RELEASE_VERSION`/`TARBALL_SHA256` в основной копии молча оставит Pages-копию устаревшей. Добавить копию в гейты или генерировать её из единого источника.

### N2. Lock-файловый паттерн повторён в четырёх местах

- Evidence: `open(lockFile, 'wx')` + EEXIST + `finally close/rm` — `scripts/iso.ts:29` (download), `scripts/iso.ts:92` (build), `scripts/vm.ts:71` (launch), `scripts/autoinstall.ts:15` (desktopVm).
- Note: семантика одна, тексты ошибок легитимно разные; кандидат на общий `withLock()` в `scripts/common.ts`. Поведение сейчас корректно везде.

### N3. Проба наличия бинарников в PATH реализована трижды

- Evidence: `scripts/cli.ts:21` (preflight) и `scripts/cli.ts:39` (doctor) — дословно одинаковый параллельный скан; `scripts/check.ts:24-29` — третья, последовательная реализация `findBinary`. Списки требуемого при этом разные: `scripts/cli.ts:18` (7) против `scripts/cli.ts:12` (15).
- Note: расхождений поведения не доказано; консолидация в один helper в `common.ts` снизит риск дрейфа наборов.

### N4. `scripts/media.py`: блок определения Live-листа продублирован дословно

- Evidence: строки 32–38 (`prepare`) и 57–63 (`finish`) идентичны в первых шести строках (чтение grub cfg, regex `layerfs-path=`, fallback glob, проверка единственности), отличается только последняя строка присваивания.
- Note: чистый кандидат на локальный helper в том же файле; поведение не меняется.

### N5. Литералы версии вне guard-а проверки консистентности

- Evidence: guard в `scripts/check.ts:74-81` сверяет только `install-online.sh` и `release.txt` с `package.json`. Вне его: `scripts/iso.ts:23` (имя ISO), `scripts/iso.ts:138,206` (marker/scope), `scripts/iso.ts:188` (volid), `scripts/verify.ts:58` (volid regex), `docs/install.sh:13` (см. N1). Сейчас все значения равны `26.04.1-boss.1`/`BOGDANOV_OS_26_04_BOSS_1`.
- Note: при бампе только в `package.json` расхождение всплывёт лишь на upload-шаге релиза (`if-no-files-found: error`); предлагается выводить имя/volid из версии либо расширить guard.

### N6. Инвентари скриптов и wrapper-ов закодированы в нескольких местах

- Evidence: wrapper-имена (31) — каталог `overlay/usr/local/bin/`, `scripts/rootfs.sh:63` и `scripts/verify.ts:142` (множества проверены программно — равны); список shell-скриптов дословно повторён в `scripts/check.ts:15` и `tests/unit.test.ts:81`.
- Note: гейты в разных рантаймах (контейнер/host), поэтому полная консолидация не везде возможна; как минимум host-стороны могли бы читать каталог `overlay/usr/local/bin` вместо литералов.

### N7. Мелкие параллельные хелперы и незааннотированные типы штампов

- Evidence: `scripts/verify.ts:21-25` (`hashStream`) дублирует `scripts/common.ts:65-69` (`sha256`, но с параметром алгоритма для md5); PNG-размеры инлайн в `scripts/qmp.ts:74-75` вместо `scripts/common.ts:53-56` (`pngDims`); `rightClick` в `scripts/vm-scenes.ts:21-29` повторяет `Qmp.click` (`scripts/qmp.ts:77-85`) с другой кнопкой; писатель `build.json` (`scripts/iso.ts:206`) не аннотирован типом `BuildManifest` (`scripts/iso.ts:8-20`), т.к. `json()` принимает `unknown` (`scripts/common.ts:47`), а `iso-stamp.json` читается без типа (`scripts/iso.ts:127`).
- Note: вреда сейчас нет; обобщить hash-хелпер, переиспользовать `pngDims`, аннотировать писатель манифеста — микроправки без расширения scope.

### N8. `(error as Error).message` в пяти catch-сайтах

- Evidence: `scripts/cli.ts:93`, `scripts/check.ts:39,99`, `scripts/verify.ts:171`, `scripts/boss-watch.ts:120`.
- Note: если бросить не-Error, напечатается `undefined`; по коду все броски — `Error`, поэтому риск только гипотетический. При консолидации можно завести один `errorMessage()` в `common.ts`.

### N9. Внешнее условие на хосте ревьюера

- Evidence: `shellcheck` и `pyflakes` отсутствуют в окружении; `npm run check` падает только на этих двух шагах.
- Note: не хватает инструментов из `npm run setup`; коду не относится.

## Checked

- `review/context.md`, `review/templates/phase-report.md`, `ADR.md`, `SPEC.md` (целиком); `PLAN.md:7,76`, `package.json`, `tsconfig.json`, `config.json` — по точкам.
- Все `scripts/*.ts` целиком: `cli.ts`, `common.ts`, `builder.ts`, `iso.ts`, `verify.ts`, `check.ts`, `vm.ts`, `qmp.ts`, `autoinstall.ts`, `vm-scenes.ts`, `boss-watch.ts`; `scripts/media.py`, `scripts/delta.py` целиком.
- Bash целиком: `install.sh`, `install-online.sh`, `docs/install.sh`, `build-iso.sh`, `scripts/ui.sh`, `scripts/rootfs.sh`, `scripts/components.sh`, `scripts/package-source.sh`, `scripts/Builder.Dockerfile`.
- Все `tests/*.ts`; все 29 файлов `overlay/usr/local/bin/*` (3-строчные alias-wrapper-ы + централизованный `boss-alias-notice`); `scripts/boss-dev-loader.js` целиком; расширение BOSS — по экспортам и stylesheet-логике (loader сам управляет стилями ревизий, `extension.js` этого не дублирует); `.github/workflows/release.yml` целиком.
- Использование экспортов: мёртвых экспортов в TS не найдено (все проверенные символы имеют вызовы вне файла определения); единственная ссылка на `.mjs` в треке — `build-iso.sh:4` и тестовый временный `extension.mjs` (`tests/boss-extension.test.ts:16`).
- Типы: единый `Config` (`scripts/common.ts:8-23`, cast в `:41`); `CliOptions`/`LaunchOptions` пересекаются только по `fresh`, конфликта нет; штампы (`RootsStamp`, extraction, md5cache, VmState, BuildManifest) описывают разные файлы, конкурирующих типов одного объекта нет, кроме N7.
- Валидаторы: гейт `verify_root` в контейнере (`scripts/rootfs.sh:39-80`) и пост-сборочный `verify.ts` проверяют overlapping-инварианты на разных стадиях (до сжатия vs готовый ISO) — это defense-in-depth по комментариям (`scripts/rootfs.sh:37-38`), не дубль для удаления.
- `git status`: дерево чисто вне `review/` (только untracked `review/`), `HEAD` равен baseline — вердикт выносится.

## Not applicable

- Миграции: БД и версионируемых схем нет; JSON-штампы (`completed.json`, `iso-stamp.json`, `extracted.json`, `md5cache.json`, `state.json`) не имеют миграционных путей — несовпадение означает пересборку (`scripts/builder.ts:39-55`, `scripts/iso.ts:126-134`) или отказ (`scripts/vm.ts:92`). Механизмов миграций для консолидации нет.
- Продуктовые compatibility-wrapper-ы `overlay/usr/local/bin/*`: это обязательная поверхность SPEC §8, а не оставленные шимы; общий notice уже вынесен в `boss-alias-notice`.
- Дубли между рантаймами (host TS / контейнер bash-python / целевой Ubuntu): загрузка (curl в `scripts/iso.ts` против python-urllib в `scripts/ui.sh:36-82` и `install-online.sh:49`), `run()` async против sync в `scripts/check.ts:18-22` — вынужденно по ADR-067 (в контейнере и на целевом профиле Node/curl нет); «консолидировать» здесь нечего.

## Tool findings

- `git status --porcelain` — только untracked `review/`; `git rev-parse HEAD` = baseline; `git diff baseline HEAD` пуст.
- `bash build-iso.sh` → exit 1, `Error: Cannot find module '/run/media/dev/Data/Slava/Home/BogdanovOS/scripts/cli.mjs'` (доказательство B1 исполнением); `git show --stat 12b0e38` — переименование `cli.mjs → cli.ts`, `build-iso.sh` не тронут.
- `diff install-online.sh docs/install.sh` → идентичны; `git grep docs/install` по `scripts/ tests/ .github/ package.json` → нет совпадений.
- `npm test` → 24 pass, 0 fail. `npm run typecheck` → exit 0. `npm run check` → FAIL только `shellcheck` и `python (pyflakes...)` («missing. Run npm run setup»); tsc/biome/tests/version/desktop — ok.
- Программная сверка множеств wrapper-ов (overlay vs `scripts/rootfs.sh:63` vs `scripts/verify.ts:142`) → все равны, по 31 имени.
- `git grep` по сущностям угла: lock-паттерн — 4 сайта; PATH-скан — `scripts/cli.ts:21,39` + `scripts/check.ts:24-25`; `(error as Error)` — 5 сайтов; литералы версии — `scripts/iso.ts:23,138,188,206`, `scripts/verify.ts:58` (+ guarded места).

## Recommendations

- Батч 1 (из B1, блокер): `cli.mjs → cli.ts` в `build-iso.sh:4` + проверка существования цели в `tests/unit.test.ts` — одна правка, закрывает единственный блокер фазы.
- Батч 2 (N1+N5): `docs/install.sh` в гейты равенства/версии в `scripts/check.ts` либо генерация копии; имя ISO/volid выводить из `package.json` в `scripts/iso.ts` и экспортировать в `scripts/verify.ts`.
- Батч 3 (N2+N3+N8): общие `withLock()` и проба бинарника в `scripts/common.ts`; один `errorMessage()` вместо пяти кастов.
- Батч 4 (N4+N6+N7): helper в `media.py`; host-списки wrapper/shell выводить из файловой системы; `pngDims` в `qmp.screenshot`, обобщение hash-хелпера, аннотация писателя `build.json`.

## Decision

pending
