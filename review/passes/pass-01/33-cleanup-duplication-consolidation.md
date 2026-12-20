# Phase Report

- Pass: pass-01
- Phase: 33/41 — Cleanup: Duplication & Consolidation
- Slug: cleanup-duplication-consolidation
- Wave: Wave 8: Cleanup
- Baseline commit: b2e51fe32985788bea142374830b8ded5f8a6610943b07fac6e61776eb65a68b
- Date: 2026-12-12
- Agent session: ses_d95d20295ffeu7mAQHSzxEGKFA
- Verdict: BLOCKED
- Files changed by reviewer: none (orchestrator verifies with `git status`)

## Blockers

### B1. Второй вход в сборку `build-iso.sh` ссылается на несуществующий `scripts/cli.mjs`

- Evidence: `build-iso.sh:4` — `exec node scripts/cli.mjs build "$@"`; файла `scripts/cli.mjs` в репозитории нет (есть `scripts/cli.ts`), канонический запуск — `package.json:26` (`node scripts/cli.ts build`). `SPEC.md:14` при этом описывает `build-iso.sh` как локальный механизм сборки.
- Impact: задокументированный в SPEC параллельный адаптер мёртв — запуск `./build-iso.sh` сразу падает с отсутствующим модулем, а не собирает ISO. Расхождение возникло при миграции CLI на TypeScript: дублирующий вход не обновили вслед за каноническим. Гейты этого не видят: `tests/unit.test.ts:81-83` проверяет только `bash -n`, shellcheck (`scripts/check.ts:15`) — тоже только текст скрипта. Основной путь `npm run build` не затронут, но расхождение двух входов в одну реализацию — именно материальный дрейф дубля.
- Recommendation: минимально — заменить расширение в `build-iso.sh:4` на `scripts/cli.ts` (тот же запуск, что в `package.json:26`), без новых обёрток и зависимостей.

## Non-blockers

### N1. Паттерн lock-файла повторён в четырёх местах TS-кода

- Evidence: `scripts/iso.ts:27-33,48-51` (download), `scripts/iso.ts:90-95` (build), `scripts/vm.ts:69-74` (launch), `scripts/autoinstall.ts:13-16,86` (desktopVm) — везде `open(lockFile,'wx')`, перехват `EEXIST` со своим текстом и `finally { close; rm }`.
- Note: семантика сейчас согласована во всех четырёх местах, бага нет. Кандидат в общий `withLock()` в `scripts/common.ts` при следующем касании; риск — тихое расхождение при правке одного сайта.

### N2. Поиск бинарей в PATH реализован трижды вместо одного помощника в `common.ts`

- Evidence: `scripts/cli.ts:20-23` (preflight) и `scripts/cli.ts:38-41` (doctor) — дословно одинаковый цикл `Promise.all` по PATH; `scripts/check.ts:24-29` — третий вариант (`findBinary`, последовательный). Рядом в `cli.ts` дважды повторяется проверка keyring (`scripts/cli.ts:29`, `scripts/cli.ts:44`). Списки бинарников тоже раздельные: `needed` (`cli.ts:18`), `binaries` (`cli.ts:12`), пакеты setup (`cli.ts:11`).
- Note: тексты ошибок и списки различаются намеренно (build-нужное vs doctor-полное), но сам поиск — один алгоритм. Экспорт `findBinary` в `common.ts` снял бы копипаст без изменения сообщений.

### N3. Потоковое хеширование и РАЗМЕР-ы PNG дублируются вместо общих утилит `common.ts`

- Evidence: `scripts/common.ts:65-69` (`sha256`), `scripts/verify.ts:21-25` (`hashStream`, используется один раз на `verify.ts:95` для md5), `scripts/iso.ts:174-176` (inline-md5 третья реализация того же цикла); `scripts/common.ts:53-56` (`pngDims`) против ручных `readUInt32BE(16/20)` в `scripts/qmp.ts:74-75` без проверки сигнатуры PNG.
- Note: поведения расходятся только в деталях, доказанного вреда нет. Обобщённый `hashFile(file, algo)` в `common.ts` и переиспользование `pngDims` в QMP-screenshot закрывают все три сайта одной правкой.

### N4. Определение Live-слоя продублировано дословно в двух ветках `media.py`

- Evidence: `scripts/media.py:32-38` (prepare) и `scripts/media.py:57-63` (finish) — одинаковые 7 строк: сбор `grub_text`, regex `layerfs-path=…`, fallback-glob `*.live.squashfs`, проверка «ровно один корень». Детектор 4-строчных блоков нашёл это как единственный точный блок вне тестов.
- Note: расхождение веток даст громкий `RuntimeError` при сборке, а не тихую порчу ISO. Чистый кандидат на локальную функцию `live_leaf()` в том же файле.

### N5. Литералы версии релиза и volume-id вне существующего guard-а проверки

- Evidence: guard в `scripts/check.ts:74-81` сверяет только `install-online.sh:13` и `release.txt` с `package.json:3`. Вне его: имя ISO `scripts/iso.ts:23`, marker/scope `scripts/iso.ts:138,206`, volid `scripts/iso.ts:188`, regex volid `scripts/verify.ts:58`. При этом release-workflow путь артефакта выводит из версии (`release.yml:139`), а сборка — из хардкода. Сейчас все значения равны `26.04.1-boss.1` / `BOGDANOV_OS_26_04_BOSS_1` (проверено; см. Tool findings).
- Note: при следующем бампе версии по существующему сообщению guard-а («bump both together») `iso.ts`/`verify.ts` можно пропустить — workflow начнёт искать файл, который сборка не пишет. Дешевле всего расширить существующий шаг в `check.ts` проверкой этих литералов или вывести имя/volid из версии в одном месте.

### N6. Ручные перечни-инвентари продублированы в нескольких гейтах и тестах

- Evidence: набор из 31 обёртки существует трижды — файлы на диске `overlay/usr/local/bin/` (31 файл), список в `scripts/rootfs.sh:63`, список в `scripts/verify.ts:142` (множества сейчас равны, сверено скриптом). Список shell-скриптов повторён в `scripts/check.ts:15` и `tests/unit.test.ts:81` (массивы равны сегодня, сверено скриптом).
- Note: пропуск записи при добавлении нового элемента даёт ложно-зелёный гейт (новый скрипт не линтуется, новая обёртка не проверяется в ISO), доказанного дрейфа сейчас нет. Инвентари можно выводить из диска (overlay-каталог, `git ls-files '*.sh'`) либо держать один экспортируемый список.

### N7. Мелкие дубли внутри расширения и dev-инструментов

- Evidence: `JP_UUID` — `extensions/boss@bogdanov-os/extension.js:19` и `lock-panel.js:8`; предикат `_locked()` — `extension.js:138-140` и `lock-panel.js:96-98`. `rightClick` в `scripts/vm-scenes.ts:21-29` повторяет abs-события из `scripts/qmp.ts:77-85` (`click`). Фикстура fake-bin (`mkdtemp` + запись исполняемых файлов + env) повторена в `tests/run-dialog.test.ts:62-75` и `:95-108`.
- Note: всё локально и коротко, риск только в расхождении констант расширения. Не требует выделения до очередного касания этих файлов; ради эстетики не трогать.

### N8. Живая отдача Pages-симлинка не проверена

- Evidence: `docs/install.sh` — симлинк (mode 120000) на `../install-online.sh`, короткий URL рекламируется в `docs/index.html:60` и `README.md:21`.
- Note: в репозитории дубля нет — источник один, это правильно. Что не хватает: внешней проверки, что Pages фактически отдаёт содержимое по этому пути; в рамках read-only ревью хостинг недоступен — одна строка, не блокер.

## Checked

- Прочитаны целиком: `ADR.md` (ADR-007, ADR-056, ADR-067 и смежные), `SPEC.md` §3, §10, §14; все `scripts/*.ts` (12 файлов), `scripts/media.py`, `scripts/delta.py`, все shell-скрипты (`install.sh`, `install-online.sh`, `build-iso.sh`, `scripts/ui.sh`, `scripts/rootfs.sh`, `scripts/components.sh`, `scripts/package-source.sh`), `extensions/boss@bogdanov-os/extension.js`, `lock-panel.js`, `scripts/boss-dev-loader.js`, все тесты (6 файлов), `config.json`, `package.json`, dconf-оверлей, desktop-файл Wine, все 31 обёртка в `overlay/usr/local/bin/`, `overlay/usr/libexec/boss-run-dialog`, стили расширения (diff).
- Дубликаты, признанные обоснованными границами, а не подлежащими слиянию: скачивание с проверкой SHA-256 в трёх средах — `scripts/iso.ts:41` (curl на хосте), `scripts/ui.sh:45-81` (python в builder-контейнере без curl, `ui.sh:30-31`), `install-online.sh:49-50` (bootstrap на стоковой системе, `install-online.sh:46-48`); прямое следствие ADR-067 (`ADR.md:71`) — общего кода между TS/bash/python быть не может без ломки standalone-режимов.
- Литералы-проверки у верификаторов оставлены как независимые значения: брендинг os-release в `install.sh:98` против гейтов `scripts/rootfs.sh:42-47` и `scripts/verify.ts:110-112`; пины расширений `scripts/ui.sh:121-123` против ui-манифеста `ui.sh:426-428` и проверок `scripts/rootfs.sh:52-60`, `scripts/verify.ts:128-138`. Слияние продюсера и проверяющего в одну константу ослабило бы гейты; гейты падают громко (fail-closed) при дрейфе.
- Обёртки оставлены отдельными файлами: каждая — отдельный исполняемый файл в PATH из 2–5 строк, общий `boss-alias-notice` уже вынесен (`overlay/usr/local/bin/boss-alias-notice:3-5`); symlink-диспетчер сломался бы на `find -type f` в `install.sh:72`. Два файла dconf-профилей (`overlay/etc/dconf/profile/user`, `ubuntu`) побайтно равны — это два разных системных пути, требуемых dconf.
- Стили уже консолидированы: `stylesheet-light.css:1` и `stylesheet-dark.css:1` делают `@import` базового `stylesheet.css`, дальше только вариантные переопределения.
- `docs/install.sh` проверен как симлинк на единый источник (mode 120000 → `../install-online.sh`), а не копия: дубля в репозитории нет.

## Not applicable

- Единая общая реализация между TS-, bash- и python-слоями — неприменимо: builder-контейнер и chroot не имеют Node (ADR-067, `ADR.md:71`), а online-установщик скачивается до того, как код проекта доступен на целевой системе. Применима только внутрирантаймная консолидация (см. N1–N4).
- Дублирование бинарных cursor-тем в `boss-cursor/themes/{Yaru,Yaru Inverted,yaru-white}` и `boss-cursor/vendor/` — неприменимо: исключены по context.md, это upstream-производные ассеты; формат Xcursor и установка по именам тем (`scripts/ui.sh:143-148`) требуют полных копий на тему.
- Дублирование схем БД, API-контрактов и миграций — неприменимо: БД и сетевого API нет (context.md); доменные «схемы» проекта — gschema-расширения и dconf-дефолты, они проверены по существу в разделах выше.

## Tool findings

- `git status --porcelain` → только `?? review/`; `git rev-parse HEAD` → `b2e51fe32985788bea142374830b8ded5f8a6610943b07fac6e61776eb65a68b` (совпадает с baseline; дерево чисто вне `review/`).
- `git ls-files` → 592 файла; `scripts/cli.mjs` отсутствует, `scripts/cli.ts` присутствует. `git log --oneline -- scripts/cli.mjs` → история заканчивается `12b0e38 Migrate Node CLI to TypeScript...`; `build-iso.sh` последний раз тронут в `e3689ea` (факт дрейфа адаптера для B1). `git ls-files -s docs/install.sh` → mode `120000` (симлинк на `../install-online.sh`).
- Собственный duplicate-детектор (python, нормализованные строки по TS/JS/PY/SH вне исключений): точные 4-строчные блоки — `scripts/media.py:32`≡`:57` (N4), частично `scripts/delta.py:107/139` (copy-варианты, см. Checked/N7-стиль), env-блок в `tests/run-dialog.test.ts:71`≡`:104`. Повторяющиеся длинные строки: `open(lockFile,'wx')` ×4 (N1), PATH-цикл `cli.ts:21`≡`cli.ts:39` (N2), `JP_UUID`/`_locked` в расширении (N7), импорты — шум, не находки.
- Сверки множеств (python): обёртки на диске (31) == список `rootfs.sh:63` == список `verify.ts:142`; массивы `shellScripts` в `check.ts:15` и `unit.test.ts:81` равны; поиск по версии `26.04.1-boss.1|BOGDANOV_OS_26_04_BOSS_1` — все литералы в коде согласованы с `package.json:3` на baseline (основание N5 как риска, не текущего дефекта).
- `npm test` → 24/24 pass, 0 fail. `npm run typecheck` → чисто (exit 0, без вывода ошибок).
- `npm run check` → exit 1 только из-за отсутствующих на хосте инструментов: `[check] FAIL shellcheck: shellcheck missing` и `[check] FAIL python (pyflakes + compile): pyflakes missing`; шаги typescript, biome lint, tests, release version consistency, desktop entries — ok. Это ограничение окружения проверки, не находка по дублям.

## Recommendations

- R1 (из B1): пофиксить `build-iso.sh:4` на `scripts/cli.ts` одной строкой — канонический запуск уже задан в `package.json:26`; новых адаптеров не вводить.
- R2 (из N1–N3): один батч в `scripts/common.ts`: `withLock(file, message, fn)`, экспорт `findBinary`, обобщённый `hashFile(file, algo)` (+ `pngDims` в QMP-screenshot). Мигрировать 4 lock-сайта, 3 PATH-сайта, 3 hash-сайта без изменения сообщений об ошибках.
- R3 (из N5): расширить существующий шаг version-consistency в `scripts/check.ts:74-81` на литералы `scripts/iso.ts:23,188` и `scripts/verify.ts:58`, либо выводить имя ISO и volid из версии в одном месте `iso.ts` с экспортом в `verify.ts`.
- R4 (из N4, N6): вынести определение Live-слоя в функцию `media.py`; инвентари обёрток и shell-скриптов выводить из диска/репо вместо ручных списков в гейтах и тестах.

## Decision

pending
