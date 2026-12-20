# Phase Report

- Pass: pass-01
- Phase: 24/41 — Operations: Observability
- Slug: operations-observability
- Wave: Wave 6: Operations
- Baseline commit: b2e51fe32985788bea142374830b8ded5f8a6610943b07fac6e61776eb65a68b
- Date: 2026-12-12
- Agent session: ses_d95ea62e2ffe7NoxcjiPEnuvDA
- Verdict: PASS
- Files changed by reviewer: none (orchestrator verifies with `git status`)

## Blockers

Нет.

## Non-blockers

### N1. Локальная сборка не пишет постоянный лог-файл

- Evidence: `scripts/common.ts:73` — дочерние процессы при `capture=false` получают `stdio: 'inherit'`; по репозиторию нет `tee`/перенаправления в файл сборки (grep по `*.ts/*.sh/*.yml/*.md`), артефактный лог в релизном workflow — только стандартные логи шагов GitHub Actions (`/.github/workflows/release.yml:92-96`)
- Note: при долгом локальном билде диагностика ограничена терминалом пользователя (скроллбэк) и DEBUG-стеком; доказанного вреда для единственного мейнтейнера нет — вручную перенаправить вывод можно и так. Улучшение: одна строка в troubleshooting-доке про `npm run build 2>&1 | tee build.log`. Новых механизмов не требуется.

### N2. Несогласованность потоков ошибок и потеря стека без DEBUG

- Evidence: `scripts/cli.ts:92-93` — без `DEBUG` печатается только `ERROR: message` (стек и `cause` теряются; сам режим задокументирован в `PLAN.md:200`); `scripts/check.ts:39` печатает `[check] FAIL ...` в stdout (`console.log`), а финальная ошибка — в stderr (`scripts/check.ts:99`); `scripts/verify.ts:19` — PASS/FAIL тоже в stdout, код выхода выставляется корректно (`scripts/verify.ts:176`)
- Note: контекст ключевых сбоев не теряется — `run()` вкладывает команду, код/сигнал и хвост stderr в текст ошибки (`scripts/common.ts:82`), exit codes верны (`scripts/check.ts:100`). Риск только при раздельной записи потоков (`>out 2>err`). Минимальное выравнивание (FAIL → stderr) — по желанию, без новой инфраструктуры.

### N3. Шаблон баг-репорта не предупреждает о редактировании journal-выдержек

- Evidence: `.github/ISSUE_TEMPLATE/bug_report.md:16` и `CONTRIBUTING.md:11` просят выдержку `journalctl`, а `CONTRIBUTING.md:17-18` ограничивает только размер («quote the relevant excerpts»); явного указания убрать пароли/токены/имена пользователей нет
- Note: отправка логов публична, journal может содержать hostname/username/IP. Достаточно одной строки-подсказки в шаблоне; сейчас утечек нет — проектные логи секретов не содержат (см. Checked).

### N4. Тайм-аут запуска VM не указывает на `qemu.log`

- Evidence: `scripts/vm.ts:60-61` — QEMU пишет `serial.log` и `qemu.log` в каталог профиля, но ожидание готовности `scripts/vm.ts:118` имеет только `label: 'QEMU/KVM startup'` без подсказки пути; при этом autoinstall-подписи прямо указывают на `vm/desktop/serial.log` (`scripts/autoinstall.ts:59`, `scripts/autoinstall.ts:73`), а сбойный скриншот сохраняется в `failure.png` (`scripts/autoinstall.ts:82`)
- Note: диагностика находится в том же каталоге профиля, что и `serial.log`; одна строка в label (`inspect vm/<profile>/qemu.log`) снимает лишнее блуждание. Вреда сейчас не доказано.

### N5. Реальный прогон сборки/VM в рамках ревью не наблюдался

- Evidence: проверки `setup/build/vm:*` запрещены `review/context.md:40-42`; поведение логов установлено чтением кода и гейтами `npm test`/`typecheck`/`check`
- Note: не хватает фактического наблюдения потока логов полного билда и VM на хосте мейнтейнера; это внешнее условие ревью, не дефект кода.

## Checked

- Граница блокировки ревью: `git rev-parse HEAD` = baseline `b2e51fe…`; `git status --porcelain` — только `?? review/`, дерево вне `review/` чисто.
- Host CLI: `scripts/cli.ts` (preflight/doctor, DEBUG-режим `cli.ts:92`), `scripts/common.ts` (inherit/capture, обрезка хвоста stderr до 5000 символов `common.ts:82`, `waitFor` с label `common.ts:100-108`), `scripts/check.ts` (все шаги выполняются и отчитываются при падении `check.ts:6-7,33-41`), `scripts/verify.ts` (PASS/FAIL по каждой проверке + итог `verify.ts:175`), `scripts/iso.ts` (фазы `[timing]` `iso.ts:100-104`, манифест `build.json` с sha/датой/gitCommit/gitDirty/rootsSha256 `iso.ts:206`, `boot-layout.txt` `iso.ts:198-199`), `scripts/builder.ts` (тайминг образа `builder.ts:60`), `scripts/qmp.ts` (id-последовательность `qmp.ts:64`, ошибки с классом QMP `qmp.ts:40`, тайм-аут с именем команды `qmp.ts:66`).
- VM-наблюдаемость: `scripts/vm.ts:60-61` (`serial.log`, `qemu.log`), `state.json` с `isoSha256` (`vm.ts:101`), снимок аргументов запуска `launch.json` (`vm.ts:116`); `scripts/autoinstall.ts` — корреляционные маркеры с SHA-256 ISO (`autoinstall.ts:24,29`), сохранение `install-serial.log` (`autoinstall.ts:62`), `failure.png` при ошибке (`autoinstall.ts:79-84`); `scripts/vm-scenes.ts` — dev-драйвер скриншотов.
- Установленная ОС: ошибки расширения уходят в journal через `console.error` (`extensions/boss@bogdanov-os/extension.js:206,376,410`), приложение Logs доступно из системных инструментов (`extension.js:30`); lock-panel ведёт ограниченный журнал событий (≤24, `extensions/boss@bogdanov-os/lock-panel.js:201-205`) и статус-счётчики по локальному D-Bus (`lock-panel.js:208-228`); dev-loader логирует только 8-символьные префиксы ревизий (`scripts/boss-dev-loader.js:117,124`), путь проверки — `journalctl --user -b -g 'BOSS dev:'` (`COOKBOOK.md:22`); Run-dialog показывает ошибку в UI, а не пишет команду в лог (`overlay/usr/libexec/boss-run-dialog:253-255,288-291`; локальная история команд — осознанная фича `boss-run-dialog:41-48,293`, наружу не передаётся).
- Сборка в bash/python: `[timing]`-фазы (`scripts/rootfs.sh:27,34,96,149`, `scripts/ui.sh:128,315,383`, `install.sh:75,79,118`), `[verify] FAIL root …` с именем проверки (`scripts/rootfs.sh:41-79`), предупреждения в stderr (`scripts/delta.py:174,238`), `RuntimeError` с контекстом (`scripts/media.py:24-62,100`); все скрипты — `set -euo pipefail`.
- Релиз: workflow печатает `::error::`-аннотации и свободное место (`release.yml:72,80-82,108-115`), прикладывает `output/build.json` (`release.yml:155`).
- Чувствительные данные: в логах нет проектных секретов — захваченные команды без секретов в аргументах, stderr обрезается (`common.ts:82`); печатаемые `bogdanov / bogdanov` (`scripts/autoinstall.ts:58,77`) — публичные dev-креды VM, задокументированы (`PLAN.md:42,219`), seed остаётся в git-игнорируемом `vm/` (ADR-059, `ADR.md:63`).
- Отсутствие телеметрии осознанно: ADR-043 (`ADR.md:47`), `SPEC.md:111`, `SECURITY.md:19-20`; overlay не трогает journald/apport (grep по `overlay/` пуст), апстрим сохранён (ADR-004/005, `ADR.md:8-9`); зависимостей наблюдаемости нет — только dev-инструменты (`package.json:39-43`).

## Not applicable

- Распределённые трейсы/span-correlation: распределённой системы нет — локальный CLI, стоковые сервисы Ubuntu и локальные D-Bus/QMP; корреляция обеспечивается SHA-256 ISO (build.json → VM state → serial-маркеры), а не trace-id.
- Метрики, SLO-дашборды, алертинг, бизнес-события/аналитика: прямо запрещены ADR-043 «project adds no telemetry» (`ADR.md:47`) и `SPEC.md:111`; для установленного ОС наблюдаемость — стоковый journald/GNOME Logs.
- Request-latency/APM/vendor lock-in: HTTP-запросов нет; «латентность» сборки покрыта фазовыми `[timing]`; вендорных SDK (Sentry/OTel/Datadog и т.п.) нет, вывод — обычный текст stdout/journal, переносим без привязки.
- Аудит/логи мультитенантности: однопользовательская локальная ОС и локальный билдер, тенантов нет.

## Tool findings

- `git status --porcelain` → `?? review/` (вне review/ изменений нет); `git rev-parse HEAD` → `b2e51fe32985788bea142374830b8ded5f8a6610943b07fac6e61776eb65a68b`.
- `grep -rn "\[timing\]" scripts/ install.sh` → 14 совпадений (TS 0.1с в `iso.ts`/`builder.ts`, целосекундные в bash).
- `npm test` → 24/24 pass, exit 0.
- `npm run typecheck` → exit 0.
- `npm run check` → exit 1 только из-за отсутствующих в среде ревью `shellcheck` и `pyflakes3` (`[check] FAIL shellcheck: shellcheck missing…`), что является fail-closed поведением с подсказкой (`scripts/check.ts:63,69`); оба инструмента входят в установочный список (`scripts/cli.ts:11`). Дефектом baseline не является.

## Recommendations

- Задокументировать сохранение лога долгого билда (`tee`) в troubleshooting — кандидат в общий батч правок (N1).
- Добавить в шаблон баг-репорта одну строку про редактирование секретов перед публикацией (N3).
- Указать `qemu.log` в label тайм-аута запуска VM (N4); при желании — FAIL-строки в stderr (N2).
- Никаких новых зависимостей и телеметрии не вводить: текущая модель «текстовые фазы + journal + sha-корреляция» соответствует ADR-043 и KISS/YAGNI.

## Decision

pending
