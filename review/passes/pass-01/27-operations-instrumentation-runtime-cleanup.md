# Phase Report

- Pass: pass-01
- Phase: 27/41 — Operations: Instrumentation & Runtime Cleanup
- Slug: operations-instrumentation-runtime-cleanup
- Wave: Wave 6: Operations
- Baseline commit: b2e51fe32985788bea142374830b8ded5f8a6610943b07fac6e61776eb65a68b
- Date: 2026-12-12
- Agent session: ses_d95e21e5dffeGgvX4mzv853da9
- Verdict: BLOCKED
- Files changed by reviewer: none (orchestrator verifies with `git status`)

## Blockers

### B1. Устаревший runtime-entrypoint `build-iso.sh` запускает несуществующий `scripts/cli.mjs`

- Evidence: `build-iso.sh:4` — `exec node scripts/cli.mjs build "$@"`; в треке есть только `scripts/cli.ts`, основной путь сборки идёт через него (`package.json:26`); при этом `SPEC.md:14` определяет `build-iso.sh` как локальную сборку из официального ISO, а `PLAN.md:7` называет его thin entry point. Исполнено на baseline: `bash build-iso.sh` → exit 1, `Error: Cannot find module '.../scripts/cli.mjs'` (`MODULE_NOT_FOUND`). Гейты этого не ловят: файл только в списке shellcheck (`scripts/check.ts:15`) и только проходит `bash -n` (`tests/unit.test.ts:80-84`).
- Impact: задокументированный и зафиксированный в SPEC/PLAN операционный вход сборки мёртв с момента TS-миграции host CLI (ADR-067, `ADR.md:71`); это ровно stale operational configuration из формулировки фазы. Основной путь `npm run build` не затронут, отказ громкий и немедленный, тихого повреждения результата нет.
- Recommendation: заменить в `build-iso.sh:4` `cli.mjs` на `cli.ts` (как во всех npm-входах `package.json:21-37`) и добавить в существующий тест проверку существования файла-цели entrypoint. Альтернатива — удалить wrapper с синхронной правкой `SPEC.md:14`/`PLAN.md:7`/ADR-011/012; без новых зависимостей.

## Non-blockers

### N1. Флаг `DEBUG` соблюдается только в главном CLI, а не в standalone-точках входа

- Evidence: `scripts/cli.ts:92` — при `DEBUG` печатается полный объект ошибки, иначе только message; `scripts/check.ts:98-100` и `scripts/verify.ts:170-171` всегда печатают только message; `scripts/vm-scenes.ts:156-158` и верхний уровень `scripts/boss-watch.ts:90-94` вообще без catch (полный стек Node). В пользовательской документации флаг не назван — troubleshooting-указатель `README.md:90` его не упоминает. Сюда же мелкая несогласованность префиксов: `scripts/builder.ts:55` пишет `[verify] roots stamp mismatch`, хотя `[verify]` — префикс пост-сборочной проверки (`scripts/verify.ts:175`, `scripts/rootfs.sh:79`).
- Note: ожидаемые падения покрыты actionable-сообщениями; стек нужен только при неожиданных внутренних ошибках. Доказанного вреда нет — паритетная правка в существующем стиле (уважать `DEBUG` в двух standalone-catch, переименовать префикс builder.ts) без нового логгера.

### N2. Дублированный публичный установщик `docs/install.sh` находится вне гейтов

- Evidence: `docs/install.sh` побайтно идентичен `install-online.sh` (проверено `diff`), но в список shellcheck не входит (`scripts/check.ts:15`), а шаг консистентности версий читает только `install-online.sh` и `release.txt` (`scripts/check.ts:74-81`); документ релиза описывает пин только для `install-online.sh` (`RELEASE.md:15-18`, `RELEASE.md:43-47`). При этом именно docs-копия — публичная точка входа: `docs/index.html:60` и `README.md:21` ведут на `curl …/boss/install.sh`.
- Note: сейчас копии идентичны, дрейфа нет. Риск — будущий bump версии/пина, сделанный по чеклисту только в `install-online.sh`, молча оставит публичный curl-путь с устаревшим `RELEASE_VERSION`/пином. Дешёвое закрытие: добавить `docs/install.sh` в список shellcheck и одну проверку идентичности в существующий version-consistency шаг (`scripts/check.ts:74-81`).

### N3. Повторные health-проверки: полный SHA-256 ISO считается дважды в одном VM-потоке; release-gate повторяет `check`

- Evidence: `checkedBuild()` каждый раз хэширует весь собранный ISO (`scripts/iso.ts:214-218`); `desktopVm` вызывает его на входе (`scripts/autoinstall.ts:18`), а затем `launch()` внутри того же потока вызывает снова (`scripts/autoinstall.ts:23,49,67` → `scripts/vm.ts:78`) — минимум два полных прохода по ~11 ГБ на один `vm:desktop`. В release-пайплайне `npm run check` запускается явно (`release.yml:90`), а следом `npm run build` (`release.yml:93`) ещё раз выполняет `runChecks()` в preflight (`scripts/cli.ts:27,66`).
- Note: обе проверки защитные (свежий ISO для VM; гейт перед дорогой сборкой для прямого `npm run build`), вред — только время. Улучшение без изменения поведения: пробрасывать уже вычисленный образ из `desktopVm` в `launch`, а не пересчитывать; двойной `check` в CI можно оставить.

### N4. Dev-инструмент `vm-scenes` принимает любой режим и дефолтится в свежую переустановку

- Evidence: режим берётся из `process.argv[2]` без валидации (`scripts/vm-scenes.ts:19`), всё, что не `live`, трактуется как installed-сценарии (`scripts/vm-scenes.ts:157-158`), а те всегда вызывают `desktopVm({fresh:true})` (`scripts/vm-scenes.ts:107`); каталог снимков по умолчанию — машинно-специфичный `/tmp/opencode/scenes` (`scripts/vm-scenes.ts:18`); Live-режим ждёт фиксированные `sleep(140_000)` (`scripts/vm-scenes.ts:135`) вместо маркерной готовности, которую autoinstall-путь уже умеет по serial-маркерам (`scripts/autoinstall.ts:69-73`).
- Note: инструмент dev-only и в ISO не поставляется (`scripts/vm-scenes.ts:8-10`), `--fresh` архивирует старый каталог VM, а не удаляет (`scripts/vm.ts:94-96`), поэтому доказанного вреда нет. При касании достаточно валидировать режим как профиль (`scripts/vm.ts:23`).

### N5. Retry-политика загрузок несогласована: online-установщик без timeout/retry при образцовых соседях

- Evidence: `install-online.sh:49` — `urllib.request.urlretrieve` без `timeout` и без повторов; рядом в репозитории уже есть два однослойных паттерна: curl `--retry 3 --continue-at -` для ISO (`scripts/iso.ts:41`) и python-fetch с 3 попытками, `timeout=180` и backoff (`scripts/ui.sh:57-66`). Перекрывающихся (вложенных) retry на один и тот же путь не найдено — проблема именно в отсутствии, а не в дублировании.
- Note: сейчас путь дополнительно fail-closed (пустой пин отказывает до загрузки `install-online.sh:35-38`; временный каталог с trap `install-online.sh:43-44`; SHA-гейт до применения `install-online.sh:50`), поэтому stall не портит систему. При пининге релизного checksum стоит довести загрузку до уровня `ui.sh` тем же python3 stdlib, не забыв docs-копию из N2.

### N6. Неизвестные CLI-ключи молча игнорируются и подменяются дефолтами

- Evidence: `parseArgs` (`scripts/common.ts:92-95`) признаёт булевыми только `--fresh`/`--headless`, а любой другой `--ключ значение` просто складывает в опции; команды читают только знакомые ключи и берут дефолт при отсутствии (`scripts/cli.ts:72-73` — опечатка в ключе `--profile` тихо даст `manual`; `scripts/cli.ts:86-88` — дефолт `desktop`).
- Note: оператор CLI — владелец машины, а consequential-значения дополнительно валидируются (regex профиля `scripts/vm.ts:23`, обязательный `--root` `scripts/cli.ts:68`). Улучшение гигиены runtime-флагов: отклонять ключи вне известного множества рядом с существующими тестами `parseArgs`.

### N7. Shipped-инструментация lock-panel `GetStatus` не имеет потребителя в репозитории

- Evidence: расширение экспортирует локальный D-Bus-метод `GetStatus` (`extensions/boss@bogdanov-os/lock-panel.js:13`, реализация `lock-panel.js:63`) со статус-счётчиками и журналом событий (`lock-panel.js:208-228`, журнал ограничен 24 записями `lock-panel.js:201-205`, каждое событие также пишется в `console.log` `lock-panel.js:205`); поиск по треку не нашёл ни одного вызывающего кода или документированного ручного вызова.
- Note: поверхность только сессионная шина, данные локальны и ограничены; вреда нет. Кандидат в cleanup-батч: задокументировать ручной диагностический вызов одной строкой либо убрать метод после подтверждения, что на dev-хосте его не дёргают внешние скрипты вне репозитория.

### N8. Внешние условия в этом проходе не проверялись

- Evidence: hosted release-прогон и публикация в R2 (`RELEASE.md:50-62`, `.github/workflows/release.yml:38-39`), визуальная Live/installed приёмка в VM отложена pre-release (`PLAN.md:3`), на хосте ревью отсутствуют `shellcheck`/`pyflakes3` (см. Tool findings).
- Note: недоступность внешней среды — non-blocker по правилам прохода; чего не хватает — GitHub-runner/тег и R2-доступ для релиза, VM-стенд глазами человека, установленные host-инструменты из `npm run setup`.

## Checked

- Телеметрия и зависимости: `package.json` (devDeps только biome/typescript/`@types/node`, `package.json:39-43`), ADR-043 «project adds no telemetry» (`ADR.md:47`), `SPEC.md:111`; grep по telemetry/analytics/sentry/otel-подобным именам вне `review/` дал только заявления об отсутствии телеметрии в доках — удалённой телеметрии и vendor SDK нет.
- Host CLI целиком: `scripts/cli.ts`, `common.ts`, `check.ts`, `verify.ts`, `iso.ts`, `builder.ts`, `vm.ts`, `qmp.ts`, `autoinstall.ts`, `vm-scenes.ts`, `boss-watch.ts`, `boss-dev-loader.js` — все места `console.*`/`[timing]`/`[check]`/`[verify]`/`[preflight]`, `DEBUG`, `waitFor`-использования (`common.ts:100-108`; `qmp.ts:54-57`; `vm.ts:118,134-137`; `autoinstall.ts:59,69-73`), флаги `--fresh/--headless/--profile/--root/--once` и их потребители.
- Retry-инвентаризация: ISO — curl retry+resume под lock (`.part`+rename) `iso.ts:25-52`; UI-fetch — 3 попытки/backoff/timeout с SHA-гейтом и кэш-fallback `ui.sh:36-82`; online — без повторов `install-online.sh:49` (N5); вложенных retry-циклов на одну мутацию не найдено, `waitFor` везде с таймаутом и label, мутации не ретраятся.
- Health/gates: `preflight` (`cli.ts:16-34`) и `doctor` (`cli.ts:35-50`) — пересекающиеся дешёвые пробы PATH/ключей для разных команд, не дублирование одного вызова; `check` как гейт сборки (`check.ts:31-93`), `verify` как независимая пост-сборочная проверка ISO (`verify.ts:40-176`), `checkedBuild` (`iso.ts:214-218`), `running()` с проверкой cmdline (`vm.ts:27-34`), graceful powerdown без форс-килла (`vm.ts:128-139`).
- Shell полностью: `install.sh`, `install-online.sh`, `build-iso.sh`, `scripts/rootfs.sh`, `scripts/components.sh`, `scripts/ui.sh`, `scripts/rootfs.sh`, `scripts/package-source.sh`; grep по `set -x`/`PS4` — пусто, `TODO/FIXME` в скриптах — пусто; `docs/install.sh` vs `install-online.sh` — `diff` идентичен; python-хелперы проверены точечным grep по `print` (`delta.py` — warning в stderr и итоговая строка, `media.py` — тихий).
- Конфигурация: `config.json` (все ключи `iso.*`/`vm.*` имеют потребителей в `iso.ts`/`vm.ts`), `biome.json` (lint-only, без formatter), `tsconfig.json` (`noEmit`, `strict`), `.nvmrc` vs `engines` `package.json:17, .nvmrc:1`, все npm-скрипты `package.json:20-37` отображаются на существующие команды `cli.ts:54-90` — единственное битое отображение: `build-iso.sh` (B1); drop-in unattended-upgrades — единственный shipped периодический механизм, стоковый файл не тронут (`overlay/etc/apt/apt.conf.d/90-bogdanov-unattended-upgrades:1-7`, проверяется `verify.ts:117-119`).
- Рантайм гостя: `console.error`-сайты расширения (`extension.js:206,376,410` — в journal, локально), инструментация lock-panel (N7), dev-loader — host-only и в ISO не поставляется (`ui.sh:130-136`), его логи ограничены префиксами ревизий (`boss-dev-loader.js:117,124`).
- Env-инвентаризация: `DEBUG` (`cli.ts:92`), `BOGDANOV_TARBALL_URL/SHA256` (`install-online.sh:15,19`, задокументированы на месте `install-online.sh:9-10`), `VM_SHOTS_DIR` (`vm-scenes.ts:18`), `SOURCE_DATE_EPOCH` (`package-source.sh:27`), `XDG_DATA_HOME/XDG_STATE_HOME` (`boss-watch.ts:12,66`) — все имеют потребителей; «мёртвых» env-переменных не найдено.

## Not applicable

- HTTP health/readiness-эндпоинты, graceful HTTP shutdown, request-retry/backoff, rate-limiting, SLO/дашборды/алертинг: сетевого сервиса и долгоживущего демона проекта нет — это короткие операторские CLI-команды (`scripts/cli.ts:54-90`), а продукт — стоковые Ubuntu/GNOME и их сервисы (ADR-005/008, `ADR.md:9,12`). Ближайшие аналоги жизненного цикла проверены и уместны: `doctor/preflight` до работы, `waitFor` с таймаутами, powerdown без форс-килла, ловушки INT/TERM в shell (`scripts/components.sh:23-24`, `scripts/rootfs.sh:8-9`).
- Удалённая телеметрия/APM/tracing и vendor lock-in: прямо запрещены ADR-043 (`ADR.md:47`) и `SPEC.md:111`; наблюдаемость — локальный stdout/journal/serial-логи VM, переносимый вывод без SDK-привязки.
- Распределённая корреляция между сервисами: архитектуры из нескольких сервисов нет; корреляция локальна — хэш образа в serial-маркерах autoinstall (`scripts/autoinstall.ts:24,29,59-73`) и UUID ревизий watcher/dev-loader (`scripts/boss-watch.ts:80-87`).
- Проектные systemd-юниты/таймеры/cron для прод-эксплуатации: в треке отсутствуют (инвентарь `overlay/etc` — только apt/dconf/grub); единственный периодический механизм в образе — стоковые unattended-upgrades с проектным drop-in (`overlay/etc/apt/apt.conf.d/90-bogdanov-unattended-upgrades:1-7`), что соответствует ADR-005/006.

## Tool findings

- `git status --porcelain` → только `?? review/` (дерево вне review/ чисто); `git rev-parse HEAD` → `b2e51fe32985788bea142374830b8ded5f8a6610943b07fac6e61776eb65a68b` совпадает с baseline. После всех проверок статус не изменился.
- `git ls-files scripts/` → только `scripts/cli.ts`; `test -e scripts/cli.mjs` → отсутствует; `bash build-iso.sh` → exit 1, `Error: Cannot find module '.../scripts/cli.mjs'` (факт для B1, доказательство исполнением).
- `diff install-online.sh docs/install.sh` → идентичны (факт для N2).
- grep telemetry/analytics/vendor-SDK по треку вне `review/`, `node_modules`, `boss-cursor/` → только утверждения «no telemetry» в `ADR.md:47`, `SPEC.md:111`, `README.md:29`, `SECURITY.md:19`; SDK не найдено. grep `set -x|PS4` → пусто; grep `DEBUG` → только `scripts/cli.ts:92`; grep `TODO|FIXME|XXX|HACK` по скриптам → пусто.
- `npm test` → exit 0, 24/24 pass (duration ~2.7 s).
- `npm run typecheck` → exit 0 (`tsc --noEmit` без ошибок).
- `npm run check` → exit 1 только из-за отсутствующих на хосте ревью инструментов: `[check] FAIL shellcheck: shellcheck missing` и `[check] FAIL python (pyflakes + compile): pyflakes missing`; остальные шаги (typescript, biome, tests, release version consistency, desktop entries) прошли — финальная строка гейта: `code checks failed: shellcheck, python (pyflakes + compile)`. Это условие среды (N8), а не дефект baseline.

## Recommendations

- R1 (из B1, единственный блокер): `build-iso.sh:4` `cli.mjs → cli.ts` + проверка существования цели в существующем bash-тесте (`tests/unit.test.ts:80-84`) — одна правка, без новых зависимостей.
- R2 (из N2/N5): в существующий version-consistency шаг `scripts/check.ts:74-81` добавить проверку идентичности `docs/install.sh` и `install-online.sh`, docs-копию включить в shellcheck-список `scripts/check.ts:15`; при пининге релиза довести загрузку `install-online.sh:49` до паттерна `ui.sh` fetch (timeout + повторы) синхронно в обеих копиях.
- R3 (из N1/N6): паритет `DEBUG` в standalone-catch `check.ts`/`verify.ts`, переименование префикса в `builder.ts:55`, отклонение неизвестных `--ключей` в `parseArgs`; без нового логгера и без изменения форматов успешных сообщений (их grep'ают люди и, возможно, скрипты).
- R4 (из N3/N4/N7, по желанию одним cleanup-батчем при касании): пробрасывать результат `checkedBuild` в `launch` вместо повторного хэширования, валидировать режим `vm-scenes`, задокументировать или убрать `GetStatus` lock-panel.

## Decision

pending
