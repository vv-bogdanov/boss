# Phase Report

- Pass: pass-01
- Phase: 25/41 — Operations: Reliability & Operability
- Slug: operations-reliability-operability
- Wave: Wave 6: Operations
- Baseline commit: b2e51fe32985788bea142374830b8ded5f8a6610943b07fac6e61776eb65a68b
- Date: 2026-12-12
- Agent session: ses_d95e83d2cffelSxTr1NAvw22gq
- Verdict: BLOCKED
- Files changed by reviewer: none (orchestrator verifies with `git status`)

## Blockers

### B1. Документированный стартап входа сборки `build-iso.sh` никогда не стартует

- Evidence: `build-iso.sh:4` — `exec node scripts/cli.mjs build "$@"`; файла `scripts/cli.mjs` в репозитории нет (есть только `scripts/cli.ts`, `git ls-files scripts/`), тогда как `SPEC.md:14` определяет `build-iso.sh` как локальную сборку из официального ISO, `PLAN.md:7` называет его «thin entry point», ADR-011/012 фиксируют его в раскладке (`ADR.md:15-16`). Исполнено ревьюером: `bash build-iso.sh` → exit 1, `Error: Cannot find module '.../scripts/cli.mjs'`. Основной путь `package.json:26` (`node scripts/cli.ts build`) не затронут, отказ громкий и немедленный, тихого повреждения результата нет. Гейт дефект не ловит: `tests/unit.test.ts:80-84` и `scripts/check.ts:15` проверяют только `bash -n`/shellcheck.
- Impact: путь запуска, прямо зафиксированный в SPEC/PLAN/ADR как вход локальной сборки, недоступен на 100%; пользователь, следующий SPEC, не может стартовать сборку этим входом и вынужден самостоятельно находить npm-путь. Для угла startup это материальный пробел именно в жизненном цикле.
- Recommendation: заменить `cli.mjs` на `cli.ts` в `build-iso.sh:4` (как во всех npm-входах `package.json:21-35`) и добавить в существующий тест проверку существования цели entrypoint (или один smoke-запуск с неизвестной командой, дающей `Unknown command` до Docker/KVM). Без новых зависимостей (KISS, ADR-041/067).

## Non-blockers

### N1. Stale TS-локи после SIGINT/SIGTERM/SIGKILL блокируют повторный запуск до ручного удаления

- Evidence: четыре lock-сайта создают пустой файл `open(..., 'wx')` и удаляют только в `finally`: `scripts/iso.ts:27-51` (download), `scripts/iso.ts:90-95` (build), `scripts/vm.ts:69-74` (VM launch), `scripts/autoinstall.ts:13-16,86` (desktop install). Обработчиков SIGINT/SIGTERM в TS-коде нет (grep по `scripts/*.ts` — совпадений нет), в отличие от shell-контрарогов с `trap ... INT/TERM` (`scripts/components.sh:22-24`, `scripts/rootfs.sh:6-9`). Реплика этого же паттерна вне репозитория: SIGINT только Node-PID → exit 130, `finally` не выполнился, lock-файл остался (см. Tool findings). Сообщения download/VM подсказывают про stale lock (`scripts/iso.ts:31`, `scripts/vm.ts:72`), а build/autoinstall — нет (`scripts/iso.ts:93`, `scripts/autoinstall.ts:16`).
- Note: вреда данным нет (конкурентная защита для живого держателя работает, файл назван в сообщении), но восстановление после Ctrl+C посреди многочасовой сборки требует недокументированного для build/autoinstall ручного `rm`. Минимальное усиление без новых зависимостей: писать PID в lock и на EEXIST проверять живость (паттерн уже есть в `running()` — `scripts/vm.ts:29-32`), либо как минимум дополнить сообщения build/autoinstall подсказкой про stale lock по образцу download/VM.

### N2. Устойчивость сетевых загрузок неравномерна: online-установщик без таймаута/retries, ISO-curl без connect/max-time

- Evidence: `install-online.sh:49` — `urllib.request.urlretrieve` без `timeout` и без повторов; `scripts/iso.ts:41` — curl с `--retry 3 --continue-at -`, но без `--connect-timeout`/`--max-time`. Образцовый контраст в самом репозитории: `scripts/ui.sh:57-66` — 3 попытки, `urlopen(timeout=180)`, backoff `5*(attempt+1)` секунд, затем SHA-256. Сейчас online-путь дополнительно fail-closed: при пустом пине `install-online.sh:35-38` отказывает до загрузки, а загрузка идёт во временный каталог с trap (`install-online.sh:43-44`) и проверкой хеша до применения (`install-online.sh:50`), поэтому stall не портит систему — только висит до Ctrl+C с безопасным rerun.
- Note: доводить online-загрузку до уровня `ui.sh` fetch (тот же python3 stdlib, без новых зависимостей) стоит при пининге релизного `TARBALL_SHA256`; при этом не забыть `docs/install.sh` (сейчас побайтно идентичен `install-online.sh`, проверено `diff`). Для ISO-curl достаточно опциональных `--connect-timeout`/`--speed-time`; resume через `.part` уже есть (`scripts/iso.ts:39-46`).

### N3. Готовность Docker-демона проверяется поздно — после preload/extract сборки

- Evidence: `doctor`/`preflight` проверяют только наличие бинарей, keyring и место (`scripts/cli.ts:16-49`), демон проверяется лишь в `prepareBuilder` (`scripts/builder.ts:10-11`), а сборка идёт в порядке extract → customize (`scripts/iso.ts:105-107`), т.е. после загрузки и распаковки ISO (~13 ГБ по оценке релиза). `setup` завершается тем же `doctor` (`scripts/cli.ts:57-62`), поэтому успех setup не гарантирует доступность демона.
- Note: ошибка actionable, а скачанное/распакованное кэшируется и переиспользуется после исправления (`scripts/iso.ts:35-37,77`), поэтому это потеря времени на первом запуске, а не повреждение. Дёшево чинится существующей пробой `docker info` в `preflight`/`doctor` (отдельная короткая проба без сборки образа `scripts/builder.ts:12`).

### N4. Dev-watch накапливает ревизии и бэкапы без обрезки

- Evidence: `scripts/boss-watch.ts:79-87` публикует каждую ревизию в новый каталог `boss-revisions/<uuid>` и нигде не удаляет старые; `scripts/boss-watch.ts:65-71` так же копит бэкапы предыдущего расширения в state-каталоге. Loader при этом нужны только указатели `current` и `good` (`scripts/boss-dev-loader.js:89-92,121-124`). Публикации дедуплицируются по fingerprint (`scripts/boss-watch.ts:113-118`), поэтому рост — только от реальных правок в долгой dev-сессии.
- Note: dev-only инструмент (`boss:watch`), объём одной ревизии мал; риск — медленный рост `~/.local/share`/`~/.local/state` при длительной работе. Минимальное исправление: при публикации удалять все ревизии, кроме `current`/`good`.

### N5. Live-проверка в `vm-scenes` опирается на фиксированный sleep вместо маркерной готовности

- Evidence: `scripts/vm-scenes.ts:135` — `sleep(140_000)` перед захватом (комментарий `scripts/vm-scenes.ts:131-134` объясняет, почему не сработали 75 с), тогда как autoinstall-путь уже умеет маркерную готовность по serial (`scripts/autoinstall.ts:69-73`). Проверка `whoami` при этом только фотографируется (`scripts/vm-scenes.ts:146-148`), программной верификации нет.
- Note: dev-only скриншот-драйвер, не продуктовый путь; на медленном хосте кадры могут оказаться mid-boot. Не blocker; при желании — переиспользовать serial-маркерный паттерн autoinstall.

### N6. Полный build/VM жизненный цикл в этом ревью не исполнялся

- Evidence: правила ревью запрещают `npm run build`/`vm:*` (`review/context.md:40-42`), а на хосте ревьюера отсутствуют `shellcheck`/`pyflakes3`, поэтому `npm run check` завершается на этих шагах с подсказкой про setup (см. Tool findings).
- Note: не хватает прогона на оборудованной машине: `npm run build` → `npm run verify` → `vm:desktop` → `vm:stop` (SPEC §10, `SPEC.md:103-105`, ADR-040 `ADR.md:44`). Это внешнее условие приёмки, а не дефект baseline.

## Checked

- **Startup / preflight / doctor:** Node 24 guard, наличие бинарей, keyring, ≥50 ГБ места, `/dev/kvm`, SPICE (`scripts/cli.ts:13-49`); статические проверки гейтят сборку до кастомизации (`scripts/cli.ts:25-28`, `scripts/check.ts:31-93` — все шаги выполняются даже при падении, агрегированный отказ `:91`); диспетч команд и exit 1 при ошибке (`scripts/cli.ts:51-95`).
- **VM lifecycle:** lock запуска на профиль (`scripts/vm.ts:69-74`), защита от PID-reuse проверкой cmdline (`scripts/vm.ts:27-34`), отказ переиспользовать диск без метаданных и при несовпадении ISO/конфига (`scripts/vm.ts:92,99`), `--fresh` архивирует старый каталог вместо удаления (`scripts/vm.ts:94-96`), готовность запуска — `waitFor(running, 15s)` (`scripts/vm.ts:118`), переподключение консоли не трогает диск (`scripts/vm.ts:122-127`), graceful `system_powerdown` с ожиданием 90 с и явным отказом от форса (`scripts/vm.ts:128-139`); ресурсы VM фиксированы конфигом (`config.json:9-15`, `scripts/vm.ts:48,100`).
- **QMP:** greeting-таймаут 5 с поллингом 25 мс, команда 15 с, очистка pending и отмена таймеров при дисконнекте (`scripts/qmp.ts:45-70`).
- **Autoinstall / recovery:** стадийная машина `created → installing → installed → ready` с serial-маркерами и проверкой хеша в маркере (`scripts/autoinstall.ts:24,54-76`), таймауты установки 45 мин / готовности десктопа 8 мин / внутреннего ожидания GNOME 240 с (`scripts/autoinstall.ts:41,59,73`), снимок отказа с сохранением исходной ошибки (`scripts/autoinstall.ts:78-85`), неполная стадия ведёт на `--fresh` с сохранением старого диска (`scripts/autoinstall.ts:66`).
- **Timeouts / polling:** единый `waitFor` с deadline и label (`scripts/common.ts:100-108`); все вызовы ограничены (QMP 5 с/15 с, VM start 15 с, stop 90 с, autoinstall 45 мин/8 мин). Долгие локальные инструменты (docker build, xorriso, apt) сознательно без произвольного таймаута — `run()` пропускает spawn-опции (`scripts/common.ts:70-84`), ни один caller таймаут не передаёт; capture-режим собирает только короткие пробы/отчёты, длинные команды идут в inherit.
- **Retries / dependency outages:** ISO — подписанный манифест с пиновым ключом и хешем, curl retry+resume, `.part`+rename, кэш с неверным хешем не «чинится» молча (`scripts/iso.ts:25-71`); UI fetch — 3 попытки, timeout 180 с, backoff 5/10 с, SHA-гейт, кэш с fallback в свежую загрузку (`scripts/ui.sh:36-82`); Docker-демон — actionable ошибка (`scripts/builder.ts:10-11`); apt-шаги под `set -euo pipefail` с безопасным rerun и общим apt-кэшем между корнями (`scripts/rootfs.sh:91-93`).
- **Idempotency / safe rerun (ADR-013):** штампы extract/customize/ISO/md5 по содержимому входов и размеру+mtime (`scripts/iso.ts:73-86,114-134,159-182`, `scripts/builder.ts:35-74`), атомарные `tmp+rename` для JSON (`scripts/common.ts:47-52`) и ISO (`.part`+rename, `scripts/iso.ts:139-191`), `checkedBuild` сверяет ISO с манифестом (`scripts/iso.ts:214-219`); `install.sh` перезаписывает только managed-пути, остальное и пользовательские файлы сохраняет (`install.sh:51-71`), диверсии идемпотентны в обе стороны (`install.sh:81-90`, `scripts/ui.sh:332-342`); cleanup-трапы с восстановлением resolv.conf/policy-rc.d/cdrom.sources и размонтированием (`scripts/components.sh:7-24`, `scripts/rootfs.sh:6-11`), verify-gate корня до упаковки (`scripts/rootfs.sh:39-80`), детерминированный rerun тарбола (`scripts/package-source.sh:19-36`).
- **Concurrency / resource limits:** по одному lock на сборку, загрузку, запуск VM-профиля и autoinstall; release-workflow: `concurrency` без cancel-in-progress, `timeout-minutes: 180`, disk-guard ≥80 ГБ против пика ~55 ГБ (`.github/workflows/release.yml:32-39,77-84`).
- **Extension lifecycle (продуктовый рантайм):** enable переподключается по событиям shell/dock/session (`extensions/boss@bogdanov-os/extension.js:62-107`), сбой импорта dock деградирует только Start-кнопку без падения shell (`extensions/boss@bogdanov-os/extension.js:176-208`), disable полностью снимает сигналы, кейбиндинги, процесс диалога и lock-panel (`extensions/boss@bogdanov-os/extension.js:109-136`); lock-panel ограничивает журнал событий 24 и защищена от реентерабельности (`extensions/boss@bogdanov-os/lock-panel.js:120-157,201-206`); dev-loader готовит новую ревизию до остановки старой и откатывается на предыдущую/`good` (`scripts/boss-dev-loader.js:85-126`); публикация ревизий атомарна (`scripts/boss-watch.ts:79-88`); run-dialog живёт отдельным процессом со стражем от двойного запуска и капом истории (`overlay/usr/libexec/boss-run-dialog:25,278-294`, `extensions/boss@bogdanov-os/extension.js:387-412`).

## Not applicable

- Веб-серверные health/readiness-эндпоинты, graceful HTTP shutdown, request-retry/backoff, очереди и rate-limiting: сетевого сервиса или долгоживущего демона проекта нет — CLI это короткие операторские команды (`scripts/cli.ts:54-90`), продукт — стоковые Ubuntu/GNOME и их сервисы (ADR-005/008, `ADR.md:9,12`), проектный рантайм — только расширение внутри GNOME Shell и helper диалога. Аналоги жизненного цикла (extension disable, VM powerdown, shell-трапы) проверены выше; веб-формы неприменимы.
- БД, миграции, backup/restore сервиса, multi-instance и tenancy: персистентного сервиса и БД нет; состояние — файлы `work/`/`output/`/`vm/` со штампами и локами (проверено выше). Backup как продуктовый контур отложен после MVP (ADR-044, `ADR.md:48`).
- Масштабирование/автоскейлинг: одна локальная машина и один оператор, сборки последовательны по дизайну (ADR-039, `ADR.md:43`); механизмы выше ограничены локами и disk-guard — больше не требуется.
- Телеметрия/алертинг как механизм recovery: проект телеметрию не добавляет (ADR-043, `ADR.md:47`); операторская диагностика — локальные логи (serial/qemu/build), что для локального инструмента достаточно.

## Tool findings

- `git status --porcelain` → только `?? review/`; `git rev-parse HEAD` → `b2e51fe32985788bea142374830b8ded5f8a6610943b07fac6e61776eb65a68b` (совпадает с baseline, дерево вне `review/` чисто — вердикт выносится).
- `bash build-iso.sh` → exit 1, `Error: Cannot find module '.../scripts/cli.mjs'` (факт для B1); `files scripts/cli.mjs` отсутствует, `scripts/cli.ts` на месте; `grep -n '"build"' package.json` → `package.json:26` ведёт в `cli.ts`.
- `node scripts/cli.ts definitely-unknown-reliability-probe` → `ERROR: Unknown command: definitely-unknown-reliability-probe`, exit 1 (главный TS-диспетчер стартует исправно — контраст к B1).
- `npm test` → 24 pass, 0 fail (exit 0).
- `npm run typecheck` → exit 0, замечаний нет.
- `npm run check` → exit 1 только из-за отсутствующих на хосте ревьюера `shellcheck` и `pyflakes3` (`[check] FAIL shellcheck: shellcheck missing...`); typescript, biome, tests, release-version-consistency, desktop-entries — ok. Оба инструмента ставятся через `npm run setup` (`scripts/cli.ts:11`); дефектом baseline не является (см. N6).
- Инвентарные grep: локи — 4 сайта (`scripts/iso.ts:27,90`, `scripts/vm.ts:69`, `scripts/autoinstall.ts:13`); сигналов в TS нет (совпадений `SIGINT|SIGTERM|process.on` по `scripts/*.ts` — 0); timeout/waitFor сайты — как в Checked; `diff install-online.sh docs/install.sh` → идентичны.
- Stale-lock проба (реплика паттерна `open(lock,'wx')` + `finally rm` на временном скрипте вне репозитория, каталог после пробы удалён): SIGINT на Node-PID → exit 130, маркер finally не напечатан, lock-файл остался на месте — подтверждение механики N1; `git status` после пробы неизменен (`?? review/`).

## Recommendations

- Батч из B1 (единственный блокирующий): `build-iso.sh:4` `cli.mjs → cli.ts` + существование цели в существующем тесте `tests/unit.test.ts:80-84` (или smoke неизвестной команды). Одна правка, без новых зависимостей.
- Recovery-полировка (по желанию, одним батчем): PID-aware stale-lock проверка для четырёх lock-сайтов (N1) с переиспользованием паттерна живости из `running()`; проба Docker-демона в `preflight`/`doctor` (N3); timeout/retry online-загрузки при пининге релиза с синхронной правкой `docs/install.sh` (N2).
- Housekeeping dev-инструментов: обрезка ревизий/бэкапов boss-watch до `current`/`good` (N4); при случае — serial-маркер вместо `sleep(140s)` в `vm-scenes` live-режиме (N5).

## Decision

pending
