# Phase Report

- Pass: pass-01
- Phase: 8/41 — Architecture: Simplification & Deduplication
- Slug: architecture-simplification-deduplication
- Wave: Wave 2: Architecture
- Baseline commit: b2e51fe32985788bea142374830b8ded5f8a6610943b07fac6e61776eb65a68b
- Date: 2026-12-12
- Agent session: ses_d9623d977ffengA3qzvfAfSGwe
- Verdict: PASS
- Files changed by reviewer: none (orchestrator verifies with `git status`)

## Blockers

Нет.

## Non-blockers

### N1. Версия релиза продублирована литералами вне гейта консистенции

- Evidence: `package.json:3` — версия-источник для workflow (`RELEASE.md:15-18` называет три места: `package.json`, `overlay/usr/share/bogdanov-os/release.txt`, `RELEASE_VERSION` в `install-online.sh`, и обещает enforcement в `npm run check`); гейт в `scripts/check.ts:74-80` сверяет только последние два. При этом имя ISO, volume id, имя маркера и scope зашиты отдельно: `scripts/iso.ts:23`, `scripts/iso.ts:138`, `scripts/iso.ts:188`, `scripts/iso.ts:206`, ожидаемый volid — `scripts/verify.ts:58`. Релизный workflow версию выводит из `package.json` и по ней же собирает пути артефактов: `.github/workflows/release.yml:70-75`, `.github/workflows/release.yml:129`, `.github/workflows/release.yml:139`, `.github/workflows/release.yml:153`.
- Note: на текущем коммите все литералы совпадают (`npm run check` проходит шаг version consistency), поэтому сборка не сломана. Но следующий бамп по процедуре `RELEASE.md:43-49` (пин + чейнджлог + тег, без правки `iso.ts`) даст ISO со старым именем при новом теге: workflow упадёт на путях артефактов уже после дорогой сборки. Это повтор доменного правила «версия» в параллельных местах без единого источника — кандидат в батч, не текущий дефект.

### N2. `docs/install.sh` — побайтовая копия онлайн-установщика вне всех гейтов

- Evidence: `diff install-online.sh docs/install.sh` пуст, SHA-256 обоих — `30574fa6…` (см. Tool findings); копия обслуживает публичный URL (`README.md:21`, `README.md:49`, `docs/index.html:60`). Она отсутствует в списке ShellCheck `scripts/check.ts:15`, в проверке версии `scripts/check.ts:77-78` (только `install-online.sh`) и в `bash -n` списке `tests/unit.test.ts:81`.
- Note: сейчас расхождения нет. Риск тот же класс, что N1: пин `TARBALL_SHA256` (`install-online.sh:19`) и `RELEASE_VERSION` (`install-online.sh:13`) по `RELEASE.md:43-45` правятся только в каноническом файле — Pages-копия молча останется на старой версии/пустом пине, и ни один гейт этого не заметит.

### N3. `build-iso.sh` — мёртвый параллельный вход сборки на несуществующий `cli.mjs`

- Evidence: `build-iso.sh:4` — `exec node scripts/cli.mjs build "$@"`, но файла `scripts/cli.mjs` в репозитории нет (`git ls-files scripts/cli.mjs` пуст); все npm-команды идут в `scripts/cli.ts` (`package.json:21-37`, сборка — `:26`). Гейты файл только линтят/парсят (`scripts/check.ts:15`, `tests/unit.test.ts:81`), не исполняют. `SPEC.md:14` при этом по-прежнему описывает `build-iso.sh` как строящий ISO, тогда как README ведёт через `npm run build` (`README.md:75-76`).
- Note: основной документированный путь (`npm run build`) работает; вторичный вход из SPEC §3 при запуске сразу получит MODULE_NOT_FOUND. По углу фазы — лишняя параллельная точка входа, оставшаяся от миграции CLI на TypeScript; дешевле удалить (один вход) или починить одной правкой, чем поддерживать обе.

### N4. Мелкие повторы инфраструктурных примитивов (не стоят отдельного рефакторинга)

- Evidence: скан PATH по бинарям написан трижды: `scripts/cli.ts:21` и дословно `scripts/cli.ts:39` (preflight/doctor), плюс последовательный вариант `scripts/check.ts:24-29`; размер PNG в скриншоте QMP считается в обход существующего хелпера — `scripts/qmp.ts:75` против `scripts/common.ts:53-56` (`pngDims`, используется в `scripts/verify.ts:162`); поиск единственного Live-слоя продублирован в `scripts/media.py:32-40` (prepare) и `scripts/media.py:57-63` (finish); щелчок правой кнопкой в `scripts/vm-scenes.ts:21-29` повторяет координатную математику `scripts/qmp.ts:77-85`.
- Note: каждый повтор — 1–9 строк в dev/build-коде; вреда сейчас нет (тесты зелёные). Подчищать только заодно при правках этих файлов (вынести `findBinary` в `common.ts`, переиспользовать `pngDims`, параметризовать `Qmp.click` кнопкой), отдельный батч не оправдан по KISS (ADR-007).

### N5. Внешние проверки гейта недоступны ревьюеру

- Evidence: `npm run check` падает только на отсутствующих `shellcheck`/`pyflakes` (устанавливаются через `npm run setup`, запрещённый ревьюеру по context).
- Note: не хватает хост-инструментов из setup; статические выводы N1–N3 сделаны чтением кода и `diff`/`grep`, прогон следующего релиза по тегу не выполнялся.

## Checked

- Карта и процесс: `review/context.md`, `review/phases.yaml`, `ADR.md` (ADR-007/012/049/056/067 — KISS/DRY и границы bash/Node), `SPEC.md` §3/§14, `RELEASE.md` целиком.
- Весь собственный код по `git ls-files` (без исключений из context): `scripts/cli.ts`, `common.ts`, `builder.ts`, `iso.ts`, `verify.ts`, `check.ts`, `vm.ts`, `qmp.ts`, `autoinstall.ts`, `vm-scenes.ts`, `boss-watch.ts`, `boss-dev-loader.js`, `scripts/ui.sh` (438 строк), `scripts/rootfs.sh`, `scripts/components.sh`, `scripts/package-source.sh`, `scripts/media.py`, `scripts/delta.py`, `scripts/Builder.Dockerfile`.
- Входы и установщики: `install.sh`, `install-online.sh`, `docs/install.sh`, `build-iso.sh`, `package.json`, `config.json`, все 29 файлов `overlay/usr/local/bin/*`, `overlay/usr/libexec/boss-run-dialog`.
- Расширение: `extensions/boss@bogdanov-os/extension.js`, `lock-panel.js`, три CSS (`stylesheet.css`, `-light`, `-dark`).
- Тесты и гейты: все `tests/*.test.ts`, `.github/workflows/release.yml`, выборочно курсорные темы (`boss-cursor/themes/*/source-cursors.svg` — размеры и md5, бинари не перечислялись).
- Дубликаты, признанные оправданными (не упрощать): списки врапперов в `scripts/rootfs.sh:63` и `scripts/verify.ts:142` — независимые гейты в разных средах (bash-контейнер vs хост после сборки), слияние в общую константу ослабило бы проверки; брендинг os-release (`install.sh:98` производитель, `scripts/rootfs.sh:42-47` и `scripts/verify.ts:111-112` верификаторы) — та же причина; пины расширений (`scripts/ui.sh:121-123` → манифест `ui.txt:426-428` → потребители в rootfs/verify); отдельные файлы врапперов в overlay — нужны имена в PATH, а копирование идёт `find -type f` (`install.sh:72`), диспетчер по argv[0] через симлинки не пройдёт; `install-online.sh` не может импортировать `fetch` из `scripts/ui.sh` (сам скачивается первым, chicken-and-egg) — отдельная python3-загрузка там обоснована; паттерн lock-файла в 4 местах TS (`scripts/iso.ts:27-51`, `scripts/iso.ts:88-96`, `scripts/vm.ts:69-75`, `scripts/autoinstall.ts:13-16`) — сообщения и жизненный цикл разные, вынос хелпера сэкономит единицы строк ценой риска stale-lock.
- Oversized flows: `scripts/ui.sh` уже разбит на функции (`fetch:36`, `unpack_zip:84`, `unpack_tar:150`, `install_extension:106`, `apply_icon_fixups:194`, `divert_pixmap:332`), остаток — линейный пайплайн для одного таргета; `scripts/iso.ts:98-212` (`buildLocked`) — линейная сборка с фазовым таймингом; `_attachStart` (`extension.js:218-354`) связан замыканиями вокруг menu/button/ArcMenu, вынос в отдельный модуль потребует проброса состояния — упрощения без изменения поведения не видно. Ненужных абстракций не найдено: `common.ts` хелперы используются из многих модулей, `Qmp` (`scripts/qmp.ts`) — один класс состояния протокола для трёх потребителей, `boss-watch`+dev-loader — хост-only пара, в ISO не попадают (`scripts/ui.sh:130-136`).

## Not applicable

- Дублирование схемы данных/адаптеров/API: бэкенда и БД у проекта нет (context.md), единственная конфигурация `config.json` читается в одном месте (`scripts/common.ts:41`).
- Фронтенд-компоненты: UI — GNOME-оболочка и одна страница `docs/index.html`; CSS-файлы — варианты светлой/тёмной темы, а не копии (shared-правила вынесены в `stylesheet.css:1-37`, вариантные селекторы различаются).
- Upstream-вендор курсоров `boss-cursor/vendor/` исключён по context; три темы в `boss-cursor/themes/` — цветовые варианты (md5 source-SVG различаются), не копии.
- Готовый duplicate-detector (jscpd и т.п.): в зависимостях отсутствует, добавление — новый dev-тулинг против ADR-007/ADR-067; использован самописный скан (см. Tool findings).

## Tool findings

- `git status --porcelain` → только `?? review/`; `git rev-parse HEAD` → `b2e51fe32985788bea142374830b8ded5f8a6610943b07fac6e61776eb65a68b` — совпадает с baseline, дерево вне `review/` чистое, вердикт вынесен.
- `wc -l` по tracked `*.ts/*.js/*.sh/*.py`: суммарно 3931 строк; крупнейшие — `extension.js` 473, `scripts/ui.sh` 438, `scripts/delta.py` 248, `lock-panel.js` 247, `scripts/iso.ts` 219.
- Самописный детектор дублей (python, окна по 5 строк, нормализация по strip, без vendor/review): кросс-файловых блоков ≥80 символов — 13 окон, все принадлежат паре `install-online.sh`/`docs/install.sh`; построчный скан (строки ≥30 символов) нашёл 54 кросс-файловых совпадения, основная масса — та же пара плюс импорты. Других материальных блочных дублей не выявлено.
- `diff install-online.sh docs/install.sh` → пуст; `sha256sum` обоих → `30574fa67ae02ffb607b6956732ce5b203b5c02bba6bcd756f379791aa36e6ad`.
- `grep` по литералам версии (`26.04.1-boss.1`, `BOGDANOV_OS_26_04_BOSS_1`) вне исключений: `package.json:3`, `install-online.sh:13`, `docs/install.sh:13`, `overlay/usr/share/bogdanov-os/release.txt:1`, `scripts/iso.ts:23,138,188,206`, `scripts/verify.ts:58`; производные пути в `.github/workflows/release.yml:104,129,139,153`.
- `npm test` → 24/24 pass, exit 0. `npm run typecheck` → exit 0.
- `npm run check` → typescript/biome/tests/release-version/desktop-entries ok; FAIL только `shellcheck: shellcheck missing` и `python (pyflakes + compile): pyflakes missing` (exit 1) — инструменты из `npm run setup`, запрещённого ревьюеру.
- После проверок `git status --porcelain` без изменений (`?? review/`).

## Recommendations

- Батч «версия — один источник» (N1+N2): выводить имя ISO и volid из версии `package.json` в `scripts/iso.ts` (экспортировать volid для `scripts/verify.ts`), а в `scripts/check.ts:74-80` добавить равенство `docs/install.sh` ↔ `install-online.sh` и включить копию в `shellScripts` (`scripts/check.ts:15`) и `bash -n` список (`tests/unit.test.ts:81`). Без новых зависимостей, поведение для текущей версии не меняется.
- Батч «один вход сборки» (N3): удалить `build-iso.sh` и поправить `SPEC.md:14` на `npm run build`, либо точечно заменить `cli.mjs` на `cli.ts` (`build-iso.sh:4`) — по KISS предпочесть удаление, README уже ведёт через npm.
- N4 не выделять в батч: подчищать повторы (`findBinary`→`common.ts`, `pngDims` в QMP, live-leaf в `media.py`, кнопка в `Qmp.click`) только при касании соответствующих файлов.
- Сознательно не трогать оправданные параллельные верификаторы (списки врапперов, os-release, пины расширений) и файловую модель врапперов overlay — их «дублирование» является независимой проверкой в разных средах.

## Decision

pending
