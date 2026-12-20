# Phase Report

- Pass: pass-01
- Phase: 11/41 — Correctness: Error Handling
- Slug: correctness-error-handling
- Wave: Wave 3: Correctness
- Baseline commit: b2e51fe32985788bea142374830b8ded5f8a6610943b07fac6e61776eb65a68b
- Date: 2026-12-12
- Agent session: ses_d96199ad0ffecGXkx4KY0tIrC8
- Verdict: BLOCKED
- Files changed by reviewer: none (orchestrator verifies with `git status`)

## Blockers

### B1. `build-iso.sh` — мёртвая точка входа: ссылается на несуществующий `scripts/cli.mjs`

- Evidence: `build-iso.sh:4` — `exec node scripts/cli.mjs build "$@"`; файла `scripts/cli.mjs` в репозитории нет (только `scripts/cli.ts`; коммит `12b0e38` переименовал `cli.mjs → cli.ts` и этот файл не обновил). Исполнено ревьюером: `bash build-iso.sh` → exit 1, `Cannot find module '.../scripts/cli.mjs'`. `SPEC.md:14` при этом определяет `build-iso.sh` как вход локальной сборки («builds locally from the official ISO»), его же называют ADR-011/ADR-012 и PLAN. Ни один гейт дефект не ловит: `scripts/check.ts:15` и `tests/unit.test.ts:81` проверяют только `bash -n`-синтаксис и shellcheck.
- Impact: именованный в SPEC путь сборки обречён падать до любой логики — 100% частота отказа на этом пути. Основная документация ведёт через `npm run build` (README, работает), поэтому ветка жива, но SPEC-контракт входа не выполнен; проброс ошибки при этом корректен (`exec` → exit 1, сообщение Node), дефект — именно мёртвый путь, а не обработка.
- Recommendation: в `build-iso.sh:4` заменить `cli.mjs` на `cli.ts` (так уже запускают все npm-скрипты в `package.json`); без расширения scope.

## Non-blockers

### N1. `install-online.sh` скачивает tarball одной попыткой без таймаута

- Evidence: `install-online.sh:49` — `urllib.request.urlretrieve` без retry и без timeout; там же `:50` SHA-256-гейт.
- Note: транзиентный сетевой сбой даёт голый traceback и exit 1 (сообщение не user-safe). При этом откат чистый (trap `:44` удаляет tmp, rerun идемпотентен), а в проекте уже есть одобренный паттерн: `scripts/ui.sh:57-66` (3 попытки, backoff, timeout=180) и `scripts/iso.ts:41` (curl `--retry 3`). Доказанного вреда нет (tarball малый, ручной повтор безопасен) — улучшение консистентности пользовательского установщика.

### N2. `install.sh:40` — проверка Ubuntu 26.04 в chroot падает молча

- Evidence: `install.sh:40` — `chroot "$target" /bin/sh -ec '. /usr/lib/os-release; test ...'` под `set -e` без сообщения; соседняя проверка Yaru (`install.sh:44-47`) и та же проверка в `install-online.sh:27-29` печатают понятный отказ.
- Note: ожидаемая валидационная ошибка выглядит как необъяснённый exit 1. Exit-код корректен, не хватает только user-safe сообщения.

### N3. `iso.ts extract()` не терпит битый stamp, в отличие от `builder.ts`

- Evidence: `scripts/iso.ts:77` — `(await readJson(stamp)).sha256` без catch: битый JSON в `extracted.json` даёт сырой SyntaxError без имени файла; `scripts/builder.ts:40` для своего stamp делает `.catch(() => null)` и пересобирает. Запись stamp атомарна (`scripts/common.ts:47-52`), поэтому порча маловероятна.
- Note: редкий путь; при срабатывании extract «закисает» до ручного удаления stamp. Единообразный catch с пересозданием снял бы шероховатость.

### N4. `cli.ts setup` смешивает успех установки пакетов с наличием KVM

- Evidence: `scripts/cli.ts:60-62` — после apt-get вызывается `doctor()`; `cli.ts:45-48` — doctor падает без `/dev/kvm`/SPICE.
- Note: на хосте без виртуализации `npm run setup` завершается exit 1, хотя пакеты установлены. Семантика exit-кода двоится (установка успешна, машина непригодна). Сообщение при этом actionable («enable hardware virtualization…»).

### N5. `verify.ts`: первая жёсткая ошибка обрывает оставшиеся проверки

- Evidence: `scripts/verify.ts:170-171` — единый outer catch превращает любое исключение в одну FAIL-запись; проверки после точки падения не выполняются. Exit-код при этом корректен (`verify.ts:176` failures ? 1 : 0).
- Note: вопрос полноты диагностики (территория следующей фазы), а не корректности статуса: verify никогда не выдаёт 0 при ошибке.

### N6. BOSS extension: отказы Run-диалога и attach к Dock видны только в журнале

- Evidence: `extensions/boss@bogdanov-os/extension.js:408-411` (`_toggleRunDialog` catch → только `console.error`), `:202-207` (non-strict `_connectDock` → только журнал); контраст — `:374-377` `_openStart` показывает `Main.notifyError`.
- Note: пользователь жмёт Super+R или не находит Start — тихий no-op без уведомления. Хелперaxon поставляется тем же overlay, поэтому отказ редок; это полировка UX, не корректность проброса (dev-loader strict-путь пробрасывает).

### N7. Тихие `exit 2`/глотания в инвариантах внутренней сборки

- Evidence: `scripts/components.sh:5` — `[[ … ]] || exit 2` без сообщения; `scripts/delta.py:35-39` и `:99-104` — `xattrs()`/setxattr/chown при OSError молча пропускаются (частично оправдано непривилегированными тестами, в builder-контейнере идёт root).
- Note: вход components.sh предвалидируется (`scripts/builder.ts:78`, `install.sh`), поэтому молчаливый путь недостижим в норме; молчаливая потеря xattr в delta теоретически возможна, но в root-контексте setxattr отказывает редко. Без изменений сейчас — только зафиксировать.

### N8. Нет stall-границы у загрузок хостового CLI

- Evidence: `scripts/common.ts:70-84` — `run()` без опции timeout; `scripts/iso.ts:41` — curl без `--max-time`/speed-limit (есть только `--retry 3` и resume).
- Note: зависший трансфер вешает сборку до Ctrl+C; `.part` при этом резюмабелен, повтор безопасен. Локальный dev-CLI, пользователь присутствует — приемлемо, но `--speed-time` закрыл бы класс зависаний одной опцией.

### N9. Внешнее условие среды ревью

- Evidence: `scripts/check.ts:63,69` — shellcheck/pyflakes3 отсутствуют в окружении ревьюера (ставится `npm run setup`, запрещённым для этой фазы).
- Note: `npm run check` корректно упал с подсказкой «Run npm run setup» и агрегировал все шаги — это само по себе подтверждение error handling; не хватает только самих инструментов для полного прогона.

## Checked

- Полностью прочитаны: `scripts/cli.ts`, `common.ts`, `builder.ts`, `iso.ts`, `check.ts`, `verify.ts`, `vm.ts`, `qmp.ts`, `autoinstall.ts`, `vm-scenes.ts`, `boss-watch.ts`, `boss-dev-loader.js`, `install.sh`, `install-online.sh`, `build-iso.sh`, `scripts/rootfs.sh`, `components.sh`, `package-source.sh`, `ui.sh`, `media.py`, `delta.py`, `overlay/usr/libexec/boss-run-dialog`, все `overlay/usr/local/bin/*`, `extensions/boss@bogdanov-os/extension.js`, `lock-panel.js`, `tests/*.test.ts`.
- Проброс и коды: TS CLI — единый top-level catch `cli.ts:91-95` (DEBUG → полный стек, иначе message, exitCode=1); `check.ts` агрегирует шаги и падает списком (`check.ts:31-41,91`); `verify.ts` failures→1 (`verify.ts:176`); bash — везде `set -euo pipefail`, валидация exit 2, INT/TERM в `components.sh:23-24`/`rootfs.sh:8-9` корректно 130/143; python — RuntimeError/SystemExit с exit 1.
- `run()` (`common.ts:70-84`): reject на spawn error и на неверном коде/сигнале, stderr-хвост 5000 символов; `okCodes` там, где код инструмента не 0 (`cli.ts:47` QEMU spice help).
- Частичные операции: атомарная запись `json()` tmp+rename (`common.ts:47-52`) для всех stamp/state/manifest; `download()` lock + `.part` + rename + checksum в `iso.ts:25-52`; build lock + `.part` + stamp последним шагом `iso.ts:90-96,188-209` (падение после rename ловится `checkedBuild` `iso.ts:217`); `customize()` сбрасывает stamp до сборки `builder.ts:57` (битая пересборка не оставит годный stamp); VM `--fresh` архивирует старый каталог `vm.ts:94-96`; `extract()` tmp+rename `iso.ts:78-84`; diversion os-release сначала бэкап `install.sh:84-86`; `components.sh` cleanup-trap восстанавливает resolv.conf/policy-rc.d/cdrom.sources и анмонтирует (`components.sh:7-21`); `ui.sh` fetch кэширует только после SHA-совпадения (`ui.sh:67-78`), unsafe zip/tar member отклоняется до записи (`ui.sh:93-94,158-161`).
- Ожидаемые vs неожиданные: lock-конфликты, checksum mismatch, неподписанный manifest, невалидные профили/пути — все expected-пути кидают явные Error с actionable текстом (`iso.ts:31,37,44,64,67`, `vm.ts:23,82-99`); `running()`/`exists()`-пробы глотают только факт отсутствия (`vm.ts:27-34`, `common.ts:43`) — корректно для проб.
- Retries/fallbacks (все обоснованны и ограничены): curl retry+resume `iso.ts:41`; `ui.sh` fetch 3×backoff `:57-66` + cache-fallback; `waitFor` везде с таймаутом (`common.ts:100-108`, вызовы с label-подсказками в `vm.ts:118,134-137`, `autoinstall.ts:59,73`); QMP connect 5s/command 15s с reject всех pending (`qmp.ts:45-49,62-70`); boss-watch defer-and-retry в цикле с логом (`boss-watch.ts:119-121`); dev-loader откат на previous/good ревизию (`boss-dev-loader.js:103-118`); `stopVm` без force-kill осознанно (`vm.ts:128-139`). Неограниченных retry-циклов не найдено; мутации (install/launch) не ретраятся.
- User-safe сообщения: run-dialog показывает инлайн-ошибку и не падает (`boss-run-dialog:99-122,253-255,288-291`); ошибки истории глотаются как некритичные (`:33-48`); extension `_openStart` notifyError (`extension.js:374-377`); CLI печатает только message без stackTrace при отсутствие DEBUG (`cli.ts:92-93`); секретов в сообщениях нет (локальный CLI, stderr инструментов локальны).
- Grep-инвентарь catch/throw/SystemExit по всем скриптам; `|| true` — только best-effort umount в cleanup (`components.sh:17-19`, `rootfs.sh:6`).

## Not applicable

- Полная обсерватория (логи/метрики/трейсы) — явно выведена из угла («Do not build full observability here», `review/phases.yaml:62-66`); телеметрии нет по ADR-043.
- HTTP статусы/форматы API-ошибок — сервера и API нет: хостовый CLI + build-скрипты + GNOME extension (карта в `review/context.md:17-27`).
- Ретраи деструктивных/неидемпотентных операций — таких повторов в коде нет; все повторы — чтения/загрузки/поллинги (см. Checked).
- Визуальная приёмка error-состояний в VM — отложена до pre-release (`review/context.md:56,66-68`); проверено только по коду, что для этого угла достаточно.

## Tool findings

- `git status --porcelain` → только `?? review/` (дерево чисто вне review/); HEAD = `b2e51fe32985788bea142374830b8ded5f8a6610943b07fac6e61776eb65a68b` = baseline.
- `bash build-iso.sh` → exit 1, `Error: Cannot find module '/run/media/dev/Data/Slava/Home/BogdanovOS/scripts/cli.mjs'` (фактическое исполнение, не вывод по коду).
- `git log` по `scripts/cli.ts`: коммит `12b0e38` «Migrate Node CLI to TypeScript» переименовал `cli.mjs → cli.ts`; `build-iso.sh` не обновлён.
- `npm test` → 24 pass / 0 fail, exit 0.
- `npm run typecheck` → exit 0.
- `npm run check` → exit 1: шаги shellcheck и python FAILED с «missing. Run npm run setup» (`check.ts:63,69`), остальные (typescript, biome, tests, release consistency, desktop entries) ok — агрегация и подсказки отработали как задумано; инструментов в среде нет, setup этой фазе запрещён.

## Recommendations

- B1 пофиксить одной заменой расширения в `build-iso.sh:4`; кандидат в батч сводки — smoke-проверка «каждый entrypoint из package.json/SPEC существует» (закрывает класс таких регрессов без нового фреймворка).
- Переиспользовать паттерн `ui.sh fetch` (timeout+retry) в `install-online.sh:49`.
- Добавить сообщение в `install.sh:40` по образцу `install-online.sh:27-29`.
- catch на stamp в `iso.ts:77` по образцу `builder.ts:40`.
- Post-MVP hardening (не сейчас): `String(error)` вместо каста в `cli.ts:93`; per-check catch в `verify.ts`; `--max-time/--speed-time` в curl `iso.ts:41`.

## Decision

pending
