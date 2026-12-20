# Phase Report

- Pass: pass-01
- Phase: 10/41 — Correctness: Runtime Contracts
- Slug: correctness-runtime-contracts
- Wave: Wave 3: Correctness
- Baseline commit: b2e51fe32985788bea142374830b8ded5f8a6610943b07fac6e61776eb65a68b
- Date: 2026-12-12
- Agent session: ses_d961dc84affeZ2j7lxo4ZAajEK
- Verdict: BLOCKED
- Files changed by reviewer: none (orchestrator verifies with `git status`)

## Blockers

### B1. Сломанный entrypoint `build-iso.sh` ссылается на несуществующий `scripts/cli.mjs`

- Evidence: `build-iso.sh:4` — `exec node scripts/cli.mjs build "$@"`, но в репозитории есть только `scripts/cli.ts` (`ls scripts/cli.*`); `SPEC.md:14` заявляет, что `build-iso.sh` собирает локально из официального ISO, `PLAN.md:7` называет его «thin entry point». Запуск `node scripts/cli.mjs build` завершается `Cannot find module '.../scripts/cli.mjs'`. Тест `tests/unit.test.ts:80` — `80` проверяет `build-iso.sh` только через `bash -n` (строки 80–84), поэтому отсутствующий целевой файл не ловится.
- Impact: задокументированный в SPEC/PLAN путь сборки через `build-iso.sh` не стартует никогда; пришедший по раскладке репозитория получает мёртвый entrypoint. Основной путь `npm run build` (`package.json:26`, `node scripts/cli.ts build`) не затронут, тихого повреждения результата нет — отказ громкий и немедленный.
- Recommendation: заменить в `build-iso.sh:4` `cli.mjs` на `cli.ts` и расширить тест в `tests/unit.test.ts:80` проверкой существования файла, на который ссылается entrypoint. Без новых зависимостей и расширения scope.

## Non-blockers

### N1. `config.json` принимается кастом без runtime-валидации полей

- Evidence: `scripts/common.ts:41` — `JSON.parse(...) as Config` на верхнем уровне модуля; потребители доверяют типам: `scripts/vm.ts:48` (`String(config.vm.cpus)`), `scripts/vm.ts:52` (`xres=${config.vm.width}`), `scripts/vm.ts:100` (`${config.vm.diskGiB}G`), `scripts/iso.ts:22` (`at('original', config.iso.filename)` — `path.join` без проверки разделителей), `scripts/iso.ts:60`–`iso.ts:68` (baseUrl/sha256/fingerprint в URL и сверках).
- Note: файл — коммитнутый автора репозитория, а не внешний ввод; битые значения в основном заканчиваются громким отказом ниже по цепочке (curl/gpgv mismatch в `scripts/iso.ts:62`–`68`, отказ QEMU). Доказанного тихого вреда сейчас нет; минимальная проверка формы (непустые строки, sha256 hex-64, filename без разделителей пути, положительные целые vm.*) рядом с парсингом в `scripts/common.ts:41` закрыла бы класс целиком без зависимостей.

### N2. Формы локальных JSON-штампов/состояния не проверяются: `null`/битый JSON дают непрозрачный краш вместо пересборки или подсказки

- Evidence: `scripts/common.ts:44`–`46` — `readJson<T>` кастит результат без проверки формы. Конкретные краши: `scripts/iso.ts:77` — `(await readJson(stamp)).sha256` при `null` в `extracted.json` бросает TypeError вместо повторной распаковки; `scripts/iso.ts:159` + `scripts/iso.ts:169` — `md5Cache = JSON.parse('null')` проходит try/catch парсинга, но `md5Cache[current]` вне try бросает TypeError; `scripts/vm.ts:83`–`84` → `scripts/vm.ts:44` — `state.icoSha256` у `null`-state в запущенной ветке; тот же паттерн `scripts/autoinstall.ts:20`. Контраст внутри кодовой базы: `scripts/builder.ts:40` снабжён `.catch(() => null)`, `scripts/iso.ts:126`–`134` — try/catch с пересборкой при любом несоответствии штампа.
- Note: все случаи — громкие отказы до запуска QEMU/xorriso (тихого плохого артефакта не получается), состояние лежит в git-инорируемых `work/`/`vm/`, лекарство — вручную удалить файл, но текст ошибки об этом не говорит. Non-blocker: переиспользовать catch-паттерн из `scripts/builder.ts:40` или добавить object-guard в `readJson`.

### N3. Поверхность CLI/env не allowlist’ится: неизвестные `--опции`, позиционные аргументы и пустой сегмент PATH молча игнорируются

- Evidence: `scripts/common.ts:86`–`99` — `parseArgs` без списка разрешённых ключей: `--fresh=true` ляжет под литеральный ключ `fresh=true` и просто не сработает; позиционные `_` собираются, но ни одна команда их не проверяет (`scripts/cli.ts:51`–`52`), при этом `vm:stop`/`vm:console` без `--profile` берут дефолт `desktop` (`scripts/cli.ts:86`–`88`) — позиционный профиль молча подменяется; `--extraArgs x` с CLI распарсится в строку и разложится посимвольно в `scripts/vm.ts:108` (`args.push(...extraArgs)` при типе `string[]` в `scripts/vm.ts:18`); пустой `PATH` даёт относительный поиск бинарника: `''.split(path.delimiter) → ['']` в `scripts/cli.ts:21`, `scripts/cli.ts:39`, `scripts/check.ts:25`.
- Note: оператор CLI — сам владелец машины (доверенная сторона); consequential-значения дополнительно валидируются (`scripts/vm.ts:23` regex профиля, `scripts/cli.ts:68` обязательный `--root` + проверки внутри `scripts/builder.ts:78` и `install.sh`), а `--extraArgs`-случай заканчивается громкой ошибкой QEMU. Доказанного вреда продукту нет. Улучшение: бросать на неизвестных `--*` и непустых `_` для команд без позиционных, `Array.isArray`-guard на `extraArgs` в `launch()` (`scripts/vm.ts:66`); кейсы — рядом с тестами `tests/unit.test.ts:8`–`18`. Также для `PATH`-пробы достаточно отфильтровать пустые сегменты.

### N4. `media.py finish` предполагает формы, которые `prepare` не проверял; `sys.argv[1]` без проверки длины

- Evidence: `scripts/media.py:22` и `scripts/media.py:56` — `sys.argv[1]` напрямую (без аргумента — IndexError-трейсбек вместо usage); `prepare` валидирует только `type`/`path` regex (`scripts/media.py:23`–`31`), а `finish` дополнительно читает `entry['path']`, итерирует `entry.get('preinstalled_langs', [])` как список строк (`scripts/media.py:73`–`74`) и `entry.get('variations', {}).values()` с `variation['path']` (`scripts/media.py:110`–`111`).
- Note: вход — распаковатое дерево ISO, уже принятое по цепочке доверия (`scripts/iso.ts:62`–`68`: gpgv + pinned fingerprint + pinned SHA-256 из подписанного манифеста), образ запинен на 26.04.1; несовпадение формы при будущем бампе базы упадёт трейсбеком внутри builder-контейнера до записи результата, а не тихим плохим ISO (ниже стоят verify-гейты `scripts/rootfs.sh:39`–`80` и `scripts/verify.ts:40`…). Non-blocker: точечные `.get`-guards с `RuntimeError` понятнее трейсбека; обязательного сейчас нет.

### N5. `Qmp.screenshot()` читает размеры PNG без проверки длины буфера

- Evidence: `scripts/qmp.ts:72`–`76` — `bytes.readUInt32BE(16)`/`(20)` без проверки; существующий guard есть рядом: `pngDims` в `scripts/common.ts:53`–`56` (`buffer.length < 24 → null`). Вызов в `scripts/autoinstall.ts:75` стоит после успешной установки: обрезанный screendump превратит успех в RangeError (повторная попытка в catch-блоке `scripts/autoinstall.ts:78`–`85` уже глотается — первичная ошибка останется misleading).
- Note: пишущий файл — собственный QEMU по локальному сокету (`scripts/vm.ts:59`), недоверенной стороны нет; вред ограничен ложным сигналом сбоя в dev-инструментарии VM. Non-blocker: переиспользовать `pngDims` и бросать явный «bad screendump PNG».

### N6. `boss-alias-notice` при отсутствующем `XDG_RUNTIME_DIR` пишет в общий `/tmp` без приватного режима

- Evidence: `overlay/usr/local/bin/boss-alias-notice:3` — `d=${XDG_RUNTIME_DIR:-/tmp}/boss-alias-notices; /bin/mkdir -p "$d"` (без `-m 700` и проверки владельца), `overlay/usr/local/bin/boss-alias-notice:4` — `: > "$f"` следует за симлинками.
- Note: предпосылки узкие — нормальная systemd-сессия всегда выставляет `XDG_RUNTIME_DIR`, обёртки вызывают notice с литеральным `$1` (не пользовательским вводом); нужен другой локальный пользователь, заранее посадивший симлинк при unset env. Сейчас это shipped-runtime в overlay, поэтому фікс дёшев: при пустом env делать no-op (notice необязателен) вместо fallback в общий `/tmp`. Доказанного вреда при обычном окружении нет — non-blocker.

### N7. `boss-run-dialog`: битая UTF-8 в истории команд роняет диалог при старте

- Evidence: `overlay/usr/libexec/boss-run-dialog:33`–`38` — `load_history()` ловит только `OSError`; невалидный UTF-8 в файле истории даёт `UnicodeDecodeError` (не подкласс `OSError`) и необработанный краш до создания окна. Пишет файл сама программа в UTF-8 (`overlay/usr/libexec/boss-run-dialog:41`–`48`), читает — путь из env `XDG_DATA_HOME` с fallback (`overlay/usr/libexec/boss-run-dialog:28`–`30`).
- Note: порча возможна только ручной правкой/битым диском, следствие — Run-диалог мёртв до ручного удаления файла; это shipped user-facing runtime. Non-blocker: расширить except до `(OSError, UnicodeDecodeError)` — одна строка.

### N8. `vm-scenes.ts`: неизвестный режим молча запускает тяжёлую ветку installed

- Evidence: `scripts/vm-scenes.ts:19` — `mode = process.argv[2] ?? 'installed'`; `scripts/vm-scenes.ts:156`–`158` — `if (mode === 'live') … else installedScenes()`, а та вызывает `desktopVm({ fresh: true })` (`scripts/vm-scenes.ts:107`), что архивирует старый каталог VM (`scripts/vm.ts:94`–`96` — rename в `.previous-*`, данные не удаляются).
- Note: dev-only инструмент по собственному комментарию (`scripts/vm-scenes.ts:8`–`10`, «never shipped in the ISO»); опечатка в режиме превратится в долгий переустановочный прогон вместо ошибки, диск при этом сохраняется. Non-blocker: явный `else throw` для неизвестного режима.

### N9. Внешние проверки в этом ревью недоступны: визуальная VM-приёмка и реальные EXE/MSI-прогоны не выполнялись, shellcheck/pyflakes отсутствуют на хосте

- Evidence: `npm run check` — шаг `shellcheck` и шаг python (`scripts/check.ts:62`–`72`) упали с «missing … Run npm run setup» (см. Tool findings); VM/EXE-прогоны запрещены read-only условиями ревью.
- Note: не хватает установленных shellcheck/pyflakes на этом хосте и внешней VM-сессии; по `review/context.md` визуальная приёмка — отложенный pre-release долг, отсутствие проверки — non-blocker.

## Checked

- Git-состояние: `HEAD` равен baseline `b2e51fe…` (полный хеш совпал), `git status --porcelain` — только `?? review/` (вне review/ дерево чисто), поэтому вердикт выносится.
- Нормативная база: `ADR.md` (ADR-001–015, ADR-041, ADR-052, ADR-060, ADR-067, ADR-070/071 — границы, минимум тестов, TS-CLI), `SPEC.md` (§3 раскладка и `build-iso.sh`, §7 Wine, §10–§14 сборка/критерии/приоритеты), `review/phases.yaml` (формулировка угла), `review/context.md` (карта и исключения).
- Host CLI (TS): `scripts/cli.ts`, `scripts/common.ts`, `scripts/iso.ts`, `scripts/builder.ts`, `scripts/vm.ts`, `scripts/qmp.ts`, `scripts/autoinstall.ts`, `scripts/verify.ts`, `scripts/check.ts`, `scripts/vm-scenes.ts`, `scripts/boss-watch.ts` полностью.
- Build-утилиты: `scripts/media.py`, `scripts/delta.py` полностью; bash: `install.sh`, `install-online.sh`, `build-iso.sh`, `scripts/rootfs.sh`, `scripts/ui.sh`, `scripts/components.sh`, `scripts/package-source.sh` полностью.
- Shipped runtime: `overlay/usr/libexec/boss-run-dialog` полностью, все обёртки `overlay/usr/local/bin/*` (просмотрены, включая `boss-alias-notice`), расширение `extensions/boss@bogdanov-os/extension.js` и `lock-panel.js`, dev-loader `scripts/boss-dev-loader.js`.
- Конфиги/CI: `config.json`, `package.json`, `.github/workflows/release.yml` (tag-trigger, version-match `release.yml:67`–`75`, pinned-checksum guard `release.yml:101`–`115`, choice-input runner `release.yml:22`–`38`).
- Позитивные контракты на границах (проверены, замечаний нет): цепочка доверия ISO `scripts/iso.ts:62`–`68` (gpgv + pinned fingerprint + pinned SHA-256 из подписанного манифеста) и `download()` с lock/resume/SHA-гейтом `scripts/iso.ts:25`–`52`; `install-online.sh` отказывает при пустом пине (`install-online.sh:35`–`38`) и сверяет SHA-256 до распаковки (`install-online.sh:49`–`52`); `fetch()` с ретраями, timeout и рехэшем кэша (`scripts/ui.sh:36`–`82`), проверки traversal в `unpack_zip`/`unpack_tar` (`scripts/ui.sh:84`–`101`, `scripts/ui.sh:150`–`163`); гейты корня/ОС в `install.sh:20`–`63` (root, amd64, Ubuntu 26.04, Yaru, realpath-prefix); regex профиля `scripts/vm.ts:22`–`25` с тестом `tests/unit.test.ts:29`–`34`; защита от pid-reuse в `running()` (`scripts/vm.ts:27`–`34`); экранирование запятых QEMU-путей `scripts/vm.ts:46`; spawn без shell `scripts/common.ts:70`–`85`; `checkedBuild()`-гейт манифеста `scripts/iso.ts:214`–`219`; явный отказ QMP на битый JSON `scripts/qmp.ts:34`; валидация revision-пути regex’ом в dev-loader `scripts/boss-dev-loader.js:67`–`76`; null-guards в расширении (`extension.js` `_connectDock`/`_addApps`); `delta.py` usage-guard `scripts/delta.py:241`–`244`; `keyFor` бросает на неподдерживаемых символах `scripts/qmp.ts:95`–`101`.

## Not applicable

- HTTP-запросы как серверная поверхность, очереди, вебхуки: серверного/очередного кода в репозитории нет; внешние вызовы только исходящие загрузки (ISO/EGO/тарболлы, гейтятся SHA-256 — см. Checked), а `workflow_dispatch`-input `runner` — choice-enum, валидируется самой платформой (`release.yml:22`–`38`).
- Данные БД и миграции: БД нет (`review/context.md`); персистентность — overlay/dconf-умолчания и локальные JSON-штампы рабочего дерева, они рассмотрены выше как файловые границы, а не как модель данных.
- Вывод модели/LLM-интеграции: клиент модели отсутствует (AI по ADR-044 отложен за MVP); нечему парсить.
- Серверные сессии/авторизация: только локальный десктопный пользователь; расширение потребляет локальные GNOME/D-Bus API с null-guards, удалённого ввода авторизации нет.

## Tool findings

- `git status --porcelain` → только `?? review/`; `git rev-parse HEAD` → `b2e51fe32985788bea142374830b8ded5f8a6610943b07fac6e61776eb65a68b` (совпадает с baseline); `git log --oneline -3` → `b2e51fe Record Live BOSS user and screenshot automation` сверху.
- `node scripts/cli.mjs build` → `Error: Cannot find module '.../scripts/cli.mjs'` (доказательство B1 без запуска сборки); `ls scripts/cli.*` → только `scripts/cli.ts`.
- `grep` по `process.env|JSON.parse|readJson|process.argv|os.environ` в `scripts/`, `tests/`, `extensions/`, `overlay/usr/libexec/` — инвентарь всех runtime-границ, разобранных выше; `shell:` в TS не найден (spawn без shell везде).
- `npm test` → exit 0, 24/24 pass (parseArgs/profile/pngDims/os-release/Wine-smoke/alais-пробы зелёные).
- `npm run typecheck` → exit 0 (`tsc --noEmit` чист).
- `npm run check` → exit 1 по окружению хоста: шаги typescript/biome/tests/release-version/desktop OK; `FAIL shellcheck: shellcheck missing. Run npm run setup.`, `FAIL python (pyflakes + compile): pyflakes missing` — фактов о дефекте кода отсюда нет, setup-подсказка присутствует (см. N9).

## Recommendations

- Батч B1 одной правкой: `build-iso.sh:4` `cli.mjs → cli.ts` + проверка существования целевого файла в тесте `tests/unit.test.ts:80`; это единственный блокер фазы.
- Опциональный hardening-батч без новых зависимостей, если коснутся соседних файлов: форма `config.json` в `scripts/common.ts:41` (N1), переиспользование catch/object-guard из `scripts/builder.ts:40` для штампов (N2), allowlist CLI-флагов и guard на `extraArgs` (N3).
- Микро-правки по касанию: `pngDims` в сессии скриншота `scripts/qmp.ts:72`–`76` (N5), `(OSError, UnicodeDecodeError)` в `boss-run-dialog:37` (N7), явный throw на неизвестный режим `scripts/vm-scenes.ts:158` (N8), no-op при unset `XDG_RUNTIME_DIR` в `boss-alias-notice:3` (N6).

## Decision

pending
