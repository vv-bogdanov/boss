# Phase Report

- Pass: pass-01
- Phase: 18/41 — Verification: Core Unit & Invariants
- Slug: verification-core-unit-invariants
- Wave: Wave 5: Verification
- Baseline commit: b2e51fe32985788bea142374830b8ded5f8a6610943b07fac6e61776eb65a68b
- Date: 2026-12-12
- Agent session: ses_d95ff349affe7hd0GKfgr3H7j0
- Verdict: PASS
- Files changed by reviewer: none (orchestrator verifies with `git status`)

## Blockers

Нет.

## Non-blockers

### N1. `sameImage` не проверена ветка несовпадения машинной конфигурации

- Evidence: `scripts/vm.ts:43` — инвариант требует совпадения и SHA, и `config.vm`; `tests/unit.test.ts:36` проверяет только совпадение/несовпадение SHA при идентичном `config.vm`.
- Note: Сейчас код читается как корректный, доказанного текущего вреда нет; одна строка-напоминание про регрессию guards `scripts/vm.ts:84`, `scripts/vm.ts:92`, `scripts/autoinstall.ts:22` была бы дешёвой пост-MVP добавкой.

### N2. Состояние QMP и масштабирование клика не покрыты детерминированными тестами

- Evidence: `scripts/qmp.ts:25` — `receive`/`fail`, `scripts/qmp.ts:62` — `command`/timeout/disconnect, `scripts/qmp.ts:77` — расчёт `Math.round(x * 32767 / width)`; тесты импортируют только `keyFor` (`tests/unit.test.ts:5`, `tests/unit.test.ts:20`).
- Note: Фейковый сокет без сети позволил бы проверить greeting, ответ по `id`, ошибку, битый JSON, частичную строку и disconnect; сейчас эти пути фактически покрываются только прогонами VM, отложенными до pre-release.

### N3. Защита `installComponents` от корня ФС и репозитория не имеет теста

- Evidence: `scripts/builder.ts:77` запрещает `/` и корень репозитория до Docker (`scripts/builder.ts:79`); ни один тест не импортирует `builder.ts`, а требование `--root` в `scripts/cli.ts:67` также не тестируется (диспетчер выполняется при импорте, `scripts/cli.ts:51`).
- Note: Отклонение `/` можно проверять без Docker одной дешёвой пробой; текущего дефекта в самой проверке не видно.

### N4. Преобразования `media.py` не имеют исполнимых unit/integration-тестов

- Evidence: `scripts/media.py:22` — валидация/порядок слоёв, `scripts/media.py:76` — `dead_layer`, `scripts/media.py:117` — переписывание GRUB; в гейте только pyflakes/compile (`scripts/check.ts:67`), а жёсткие пути `/source`/`/work` (`scripts/media.py:17`) мешают фикстурам без рефакторинга.
- Note: Результат проверяется пост-билдовым `scripts/verify.ts:77`–`scripts/verify.ts:86` на настоящем ISO; рефакторинг ради тестов до MVP не требуется (ADR-050/052), отложение зафиксировано как принятое ADR-040/041/050/052 расширение после MVP.

### N5. Инварианты загрузки и `checkedBuild` не проверены на временных файлах

- Evidence: `scripts/iso.ts:35` — кэш/контрольная сумма скачивания, `scripts/iso.ts:62` — проверка `VALIDSIG` пин-отпечатком и строки манифеста, `scripts/iso.ts:214` — отказ при несовпадении источника/хеша собранного ISO; тесты `iso.ts` не импортируют.
- Note: Сеть и настоящие ISO-артефакты недоступны в этом ревью и отложены pre-release; хардкод `builtIso` (`scripts/iso.ts:23`) усложняет фикстуру — пост-MVP, без новой инфраструктуры тестов.

### N6. Мелкие границы pure-core проверены выборочно

- Evidence: `scripts/common.ts:90` (`--`), `scripts/common.ts:100` (`waitFor` timeout), `scripts/common.ts:53` (битая сигнатура PNG против короткого буфера в `tests/unit.test.ts:52`) и `scripts/vm.ts:46` (удвоение запятых в аргументах QEMU, ветка theme `hostfwd` в `scripts/vm.ts:53`) не покрыты; `tests/unit.test.ts:42` использует пути без запятых.
- Note: Улучшения устойчивости к регрессиям без доказанного текущего вреда; таблица `keyFor` (`scripts/qmp.ts:95`) проверена на подмножестве символов.

### N7. Вторичные ветки `delta.py` вне единственной фикстуры

- Evidence: `scripts/delta.py:112` — hardlink, `scripts/delta.py:138` — специальные узлы, `scripts/delta.py:183` — `EXCLUDE_TOP`, `scripts/delta.py:204` — одно whiteout на удалённый каталог, `scripts/delta.py:241` — usage; `tests/delta.test.ts:10` покрывает same/changed/added/deleted/file и неизменный symlink.
- Note: Ядро инварианта «DELTA поверх PARENT воспроизводит CHILD» для базовых случаев доказано тестом; остальное — пост-MVP расширение той же фикстуры.

### N8. Вторичные ветки Run dialog вне `--self-test` покрытия

- Evidence: `overlay/usr/libexec/boss-run-dialog:61` — пустой ввод/ошибка shlex, `overlay/usr/libexec/boss-run-dialog:79` — совпадение приложений и Exec-шаблон, `overlay/usr/libexec/boss-run-dialog:28` — история с лимитом, `overlay/usr/libexec/boss-run-dialog:240` — навигация по истории; `tests/run-dialog.test.ts:19` покрывает terminal-fallback, gui-alias, существующий путь.
- Note: GUI-ветки требуют Gtk/Gio (`overlay/usr/libexec/boss-run-dialog:18`) и живой сессии; pyflakes/compile и `--self-test` — разумный минимум до MVP.

### N9. Зависимость тестов от хостовых инструментов снижает переносимость

- Evidence: `tests/boss-extension.test.ts:24` без skip вызывает `glib-compile-schemas`, `tests/boss-extension.test.ts:28` пропускает pack при отсутствии `gnome-extensions`, `tests/run-dialog.test.ts:76` и `tests/run-dialog.test.ts:109` используют `script`, проверки прав в `tests/unit.test.ts:68` пропускаются под root.
- Note: На поддерживаемом Ubuntu dev-host всё прошло; на другом окружении падения/skip будут средовыми, а не логическими. Не блокирует при целевом host из `npm run setup`.

### N10. Внешние условия, недоступные этому ревью

- Evidence: `scripts/check.ts:62` — локально отсутствуют `shellcheck`/`pyflakes`, поэтому полный гейт не подтверждён; переходы VM (`scripts/vm.ts:76`, `scripts/autoinstall.ts:57`) требуют KVM/ISO/гостя и визуальной приёмки pre-release по SPEC §10.
- Note: Не хватает: `shellcheck`, `pyflakes3` на хосте ревьюера и VM-прогона EXE/MSI; всё это — внешние условия одной строкой, не дефекты репозитория.

## Checked

- `ADR.md:44` (ADR-040), `ADR.md:45` (ADR-041), `ADR.md:54` (ADR-050), `ADR.md:56` (ADR-052), `ADR.md:67` (ADR-067) и `SPEC.md:17`, `SPEC.md:105` — обязательный минимум до MVP: backend invocation EXE/MSI пробиваемым тестом, без кастомного фреймворка и CI.
- Все 6 тестовых файлов: `tests/unit.test.ts` (parseArgs, keyFor, profileDirectory с traversal-отказом `../outside`, sameImage, qemuArguments, pngDims, parseKeyValues, отказ непривилегированного запуска, `bash -n`), `tests/windows-smoke.test.ts` (пробел и кириллица в пути, точный argv `wine start /unix <path>`), `tests/delta.test.ts`, `tests/run-dialog.test.ts`, `tests/boss-extension.test.ts`, `tests/ui-icons.test.ts`.
- Экспорты pure-core в `scripts/common.ts`, `scripts/qmp.ts`, `scripts/vm.ts`, `scripts/iso.ts`, `scripts/builder.ts`, `scripts/cli.ts`, `scripts/check.ts`, `scripts/verify.ts`, `scripts/autoinstall.ts`, `scripts/boss-watch.ts`, `scripts/vm-scenes.ts` — сверены с фактическими импортами тестов.
- `scripts/media.py` и `scripts/delta.py` прочитаны целиком; `overlay/usr/libexec/boss-run-dialog` — `resolve`/`execute`/история прочитаны; `extensions/boss@bogdanov-os/extension.js` — структура и gi-импорты прочитаны.
- `package.json:34` — `npm test` = `node --test tests/*.test.ts`, отдельного coverage-тулинга нет, что согласуется с ADR-041.

## Not applicable

- Процент покрытия как порог: не применим — ADR-041/052 требуют минимальный smoke до MVP и расширение после MVP; покрытие меряется только наличием детерминированных проб на критичных ветках (см. N1–N8).
- GJS-логика расширения как pure-core unit-тесты: не применима — `extensions/boss@bogdanov-os/extension.js:1` импортирует gi-модули живого GNOME Shell; детерминированно проверяемы только parse/schema/pack (`tests/boss-extension.test.ts:9`).
- Веб/БД/серверные permission-модели и нагрузочные тесты: в проекте нет сервера и БД (сборщик ОС на локальном CLI); применимы только локальные файловые границы, что и проверено.
- USB-target валидация и реальная совместимость приложений Wine: USB — после MVP-приёмки (SPEC §13), матрица приложений прямо отложена ADR-052; обязателен только backend invocation, который покрыт.
- CASPER/`verify.ts` послойная свёртка как unit-тест: требует собранного ISO и `unsquashfs` (внешнее условие N10), до MVP заменена пост-билдовой проверкой.

## Tool findings

- `git status --porcelain` → только `?? review/`; `git rev-parse HEAD` → `b2e51fe32985788bea142374830b8ded5f8a6610943b07fac6e61776eb65a68b` (совпадает с baseline) — дерево вне `review/` чисто, вердикт допустим.
- `npm test` → 24 pass, 0 fail, 0 skipped, 0 todo (~2.8 с); включая кириллический путь с пробелом в EXE/MSI smoke и обе ветки whiteout в delta.
- `npm run typecheck` → exit 0, без вывода.
- `npm run check` → exit 1 только из-за отсутствующих на хосте `shellcheck` и `pyflakes` (шаги typescript, biome, tests, release-version, desktop-entries — ok); попутно доказан накопительный характер гейта `scripts/check.ts:91` — обе ошибки сообщены за один проход. Установка инструментов запрещена правилами ревью.
- `grep` импортов в `tests/` → импортируются только `common.ts`, `keyFor` из `qmp.ts`, `profileDirectory`/`qemuArguments`/`sameImage` из `vm.ts`; `iso.ts`, `builder.ts`, `autoinstall.ts`, `check.ts`, `verify.ts`, `media.py`, `boss-watch.ts` тестами не импортируются.
- Синтаксический разбор `scripts/media.py` через `ast.parse` — ok (исполнение невозможно без `/source`, что и отмечено в N4).

## Recommendations

- Один дешёвый пост-MVP батч в существующий `tests/unit.test.ts` без новых зависимостей: несовпадение `config.vm` в `sameImage`, отказ `installComponents('/')`, запятая в пути для `qemuArguments`, фейк-сокет для `Qmp.receive` — все детерминированы и локальны.
- После MVP-приёмки (ADR-040/052): расширить фикстуру `tests/delta.test.ts` случаями из N7 и добавить фикстуру для `media.py` только если появится дешёвый способ без рефакторинга путей.
- Coverage-тулинг, CI и матрицы приложений не вводить: противоречит ADR-041 до MVP; пересмотр — отдельным ADR.

## Decision

pending
