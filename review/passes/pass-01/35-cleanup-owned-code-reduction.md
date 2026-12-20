# Phase Report

- Pass: pass-01
- Phase: 35/41 — Cleanup: Owned Code Reduction
- Slug: cleanup-owned-code-reduction
- Wave: Wave 8: Cleanup
- Baseline commit: b2e51fe32985788bea142374830b8ded5f8a6610943b07fac6e61776eb65a68b
- Date: 2026-12-12
- Agent session: ses_d95ca9e3dffedo849lsHPOdr38
- Verdict: BLOCKED
- Files changed by reviewer: none (orchestrator verifies with `git status`)

## Blockers

### B1. `build-iso.sh` — мёртвый вход, названный в SPEC, указывает на несуществующий модуль

- Evidence: `build-iso.sh:4` — `exec node scripts/cli.mjs build "$@"`; файла `scripts/cli.mjs` в дереве нет (есть `scripts/cli.ts`), модуль удалён миграцией на TypeScript (коммит `12b0e38`). При этом `SPEC.md:14` определяет: «`build-iso.sh` builds locally from the official ISO». Канонический путь при этом уже существует и работает: скрипт `build` в `package.json` вызывает `node scripts/cli.ts build` (README.md:76 документирует именно `npm run build`).
- Impact: вход, прямо названный в SPEC §3, при запуске немедленно падает с ошибкой отсутствия модуля; при этом `scripts/check.ts:15` и `tests/unit.test.ts:81` продолжают гонять по нему shellcheck/`bash -n`, что создаёт ложное ощущение живого пути. Для угла «owned code reduction» это ровно тот случай: 4 строки собственного кода не дают ничего сверх уже используемого `npm run build`, но безопасно удалить их нельзя без решения по SPEC/ADR (ADR-011, ADR-012 упоминают файл), а оставить как есть — значит оставить сломанный именованный вход.
- Recommendation: одно из двух, минимально: (а) заменить `cli.mjs` → `cli.ts` в `build-iso.sh:4` (сохраняет именованный в SPEC вход, 1 слово), либо (б) удалить `build-iso.sh` как дублирующий `npm run build` и заодно убрать его из `scripts/check.ts:15`, `tests/unit.test.ts:81` и формулировок SPEC §3/PLAN про этот вход (правка SPEC — по процессу AGENTS.md, с записью в PLAN history при смене ADR-011/012). До решения по (а)/(б) чистка не завершена.

## Non-blockers

### N1. `docs/install.sh` — байт-в-байт копия `install-online.sh` без проверки паритета

- Evidence: `diff -q docs/install.sh install-online.sh` → IDENTICAL (оба по 54 строки); `docs/index.html:60` и `README.md:21` ведут пользователя на Pages-копию `vv-bogdanov.github.io/boss/install.sh`; проверка `scripts/check.ts:77-80` сверяет версию только в корневом `install-online.sh`, копию в `docs/` не сравнивает.
- Note: вреда сейчас нет (файлы идентичны), но механизм рассинхрона доказуем: бамп `RELEASE_VERSION`/`TARBALL_SHA256` в одном файле без второго оставит сайтовый `curl | sudo bash` на старой версии — вплоть до тихого отката установленного релиза при перезапуске. Лечится либо шагом паритета в `check.ts`, либо генерацией `docs/install.sh` из корневого при релизе; оба варианта — в кластер правок, не блокер.

### N2. Несколько мелких хелперов заново реализуют уже существующие примитивы проекта

- Evidence: поиск бинарей в PATH написан трижды — `scripts/check.ts:24-29` (последовательно) и `scripts/cli.ts:20-23`, `scripts/cli.ts:38-41` (параллельно, дословно); `scripts/check.ts:18-22` локальный `run()` дублирует `run()` из `scripts/common.ts:70-85`; `scripts/verify.ts:21-25` `hashStream` повторяет общий `scripts/common.ts:65-69`, а инлайн-md5 в `scripts/iso.ts:174-176` — третья копия; `scripts/qmp.ts:74-75` читает PNG-размеры сырыми сдвигами вместо валидирующего `pngDims` из `scripts/common.ts:53-56`; `rightClick` в `scripts/vm-scenes.ts:21-29` повторяет последовательность кнопок `click` из `scripts/qmp.ts:77-85` с другой кнопкой; блок определения Live-листа продублирован внутри `scripts/media.py:32-38` и `scripts/media.py:57-63`.
- Note: суммарно это ~15–20 строк и уже видимое расхождение стилей (последовательный vs параллельный поиск), но поведение совпадает и вреда нет — кандидат в одну консолидацию через уже существующие `common.ts`/`Qmp`, без новых зависимостей.

### N3. Бойлерплейт файлового лока повторён четыре раза вместо одного примитива в `common.ts`

- Evidence: `scripts/iso.ts:27-51` (download), `scripts/iso.ts:90-95` (build), `scripts/vm.ts:69-74` (launch), `scripts/autoinstall.ts:13-16` + `scripts/autoinstall.ts:86` — везде `open(lockFile, 'wx')` + `EEXIST`-сообщение + `finally { close; rm }`. При этом `build`/`launch` уже выделены во вложенные `buildLocked`/`launchLocked`, т.е. форма под `withLock(file, message, fn)` ложится без переписывания логики.
- Note: экономия порядка 20 строк и единая семантика stale-lock сообщений; риск только в аккуратности переноса тел функций, доказанного вреда сейчас нет.

### N4. Dev-loader расширения — крупнейшая необязательная поверхность, но не доказанно вредная

- Evidence: `scripts/boss-dev-loader.js` (174 строки) + polling-цикл `scripts/boss-watch.ts:102-122`, который каждые 350 мс перечитывает и хэширует все файлы расширения; воркфлоу задокументирован в `COOKBOOK.md:24`. В ISO не попадает (`scripts/ui.sh:130-131` — host-only, релизный вход обычный).
- Note: удаление (остаться на `boss:watch --once` + перелогин на каждой итерации, как уже требуется при смене startup-файлов) сэкономит ~200 строк, но урезает скорость разработки; замены на уже используемый примитив с тем же эффектом нет (`fs.watch` всё равно потребует тот же debounce/fingerprint). Решение о готовности платить перелогинами — за оркестратором/владельцем, блокером не является.

### N5. На хосте ревью отсутствуют `shellcheck` и `pyflakes3`

- Evidence: `npm run check` на этой машине: шаги shellcheck и python(compile+pyflakes) упали с «missing. Run npm run setup», остальные шаги прошли (см. Tool findings).
- Note: внешнее условие среды ревью, не дефект кода на baseline; read-only правила запрещают `npm run setup`.

## Checked

- Инвентарь собственного кода: `scripts/*.ts` (cli, common, builder, iso, verify, check, vm, qmp, autoinstall, vm-scenes, boss-watch), `scripts/media.py`, `scripts/delta.py`, `scripts/boss-dev-loader.js`, bash (`install.sh`, `install-online.sh`, `build-iso.sh`, `scripts/ui.sh`, `rootfs.sh`, `components.sh`, `package-source.sh`), расширение `extensions/boss@bogdanov-os/{extension.js,lock-panel.js}`, `overlay/usr/libexec/boss-run-dialog`, 31 wrapper в `overlay/usr/local/bin/`, `docs/index.html`, `docs/install.sh`, тесты. Суммарно по `wc -l` для TS/Py/sh/JS вне исключений — 3931 строка.
- Соответствие мандату проекта: ADR-007/008/015/049 (`ADR.md:11-19,53`), ADR-065 (`ADR.md:69`), ADR-067 (`ADR.md:71` — TS, ноль runtime-зависимостей); SPEC §14 (`SPEC.md:123-125`) — приоритет «меньше своего кода» после надёжности/UX/совместимости апстрима. В `package.json` только devDeps (`typescript`, `@types/node`, `@biomejs/biome`); импорты в `scripts/*.ts` — только `node:*` и локальные.
- `scripts/delta.py` (248 строк): сопоставлен с overlayfs-upperdir — НЕ эквивалент. `scripts/rootfs.sh:90` монтирует overlay с `upperdir=/work/upper` относительно стоковой цепочки слоёв, а дельта нужна между последовательными кастомными merged-корнями (снапшот `prev-root` в `scripts/rootfs.sh:141-147`); `rsync` (уже используется там же) whiteout char-device 0,0 и changed-only множество не эмитит. Контракт честно описан в заголовке `scripts/delta.py:1-18`, есть тест `tests/delta.test.ts`. Замена потребовала бы переархитектуры сборки — вне мандата, не предлагается.
- Python-heredoc в `scripts/ui.sh:36-82` (`fetch`): осознанная замена curl — curl отсутствует и в builder-образе (`scripts/Builder.Dockerfile:3`), и на стоковом Ubuntu Desktop (`install-online.sh` — единственный путь загрузки python3 stdlib). Добавление curl ради ~20 строк дало бы ветвление «curl если есть», т.е. больше кода. Оставлено как есть верно.
- `unpack_tar` в `scripts/ui.sh:150-163`: предпроверка на traversal (`:157-160`) частично дублирует защиту `tarfile` `filter='data'` (`:161`), но это 4 строки defense-in-depth на sha-пиненном архиве; в кластер N2 не вошло как отдельная правка — упомянуто здесь.
- Расширение: ADR-065-обязанные части (dock Start, system-tools menu, clock, lock-panel) на платформенных API — `PopupMenu` (`extension.js:14`), `SystemActions` (`extension.js:11`), `GioUnix.DesktopAppInfo` (`extension.js:462`), `InjectionManager` (`lock-panel.js:4`). Стоковый ArcMenu один dock-кнопку и lock-panel не даёт — замена стоком не покрывает требований.
- Run-диалог: `overlay/usr/libexec/boss-run-dialog` целиком на Gtk4/Adw/Gio (`FileChooserNative`, `AppInfo`, `shlex`); стоковый Alt+F2 prompt не даёт Browse/history/app-name/terminal-fallback из `resolve()` (`boss-run-dialog:61-96`) и моделируемого `--self-test`. Оправдан.
- 31 wrapper в `overlay/usr/local/bin/`: альтернатива «один диспетчер + симлинк-ферма» не ложится на текущую механику — `install.sh` копирует overlay через `find -type f` (симлинки пропускаются, см. комментарий `scripts/ui.sh:141-142`), маркер `# boss-gui-alias` парсится в `boss-run-dialog:51-58`, а `cmd`/`boss-alias-notice` особые. Генерация из таблицы в `install.sh` не уменьшит суммарный код заметно и усложнит managed-overwrite; не предлагается.
- `parseArgs` (`scripts/common.ts:86-99`) vs `node:util.parseArgs`: замена сэкономит ~6 строк ценой смены семантики ошибок («Missing value», тесты `tests/unit.test.ts:8-17`) и поддержки произвольных `--key` — отнесено к churn без доказанной выгоды.
- `boss-watch.ts` polling vs `fs.watch`: двуххэшный debounce (`boss-watch.ts:107-118`) всё равно нужен и при `fs.watch`; безопасная замена не доказана, в Checked, не в находки.
- `scripts/vm-scenes.ts` и `scripts/qmp.ts`: QMP-клиент — единственный путь к `input-send-event`/screendump, разделяется `vm.ts`/`autoinstall.ts`/`vm-scenes.ts`; платформенного уже используемого эквивалента нет.

## Not applicable

- Замена собственного кода новыми зависимостями/фреймворками: неприменимо по постановке угла («already-used» примитивы) и по ADR-007/015/067 — ноль runtime-зависимостей; в репозитории нет веб-приложения, бандлера или второго фреймворка, чьи примитивы можно было бы переиспользовать без churn.
- Вендорная и бинарная поверхность (`boss-cursor/vendor/`, курсорные темы) исключены из ревью по `review/context.md`; сгенерированного кода (gschemas.compiled, PNG из SVG в `scripts/ui.sh:321-382`) в репозитории не трекается как исходный — удалять нечего.

## Tool findings

- `git status --porcelain` → только `?? review/` (вне review/ дерево чистое, вердикт выносим); `git rev-parse HEAD` → `b2e51fe32985788bea142374830b8ded5f8a6610943b07fac6e61776eb65a68b` — совпадает с baseline.
- `ls scripts/cli.mjs` → No such file or directory; `git ls-files scripts/cli.ts` → существует; `git log --oneline -3 -- scripts/cli.mjs` → последний коммит `12b0e38 Migrate Node CLI to TypeScript...` (подтверждает B1).
- `diff -q docs/install.sh install-online.sh` → IDENTICAL.
- `npm run typecheck` → exit 0.
- `npm test` → 24/24 pass, 0 fail.
- `npm run check` → tsc/biome/tests/release-version/desktop-entries ok; FAIL только из-за отсутствующих на хосте `shellcheck` и `pyflakes3` (см. N5) — финальная строка гейта: `code checks failed: shellcheck, python (pyflakes + compile)`.
- `wc -l` по трекаемым TS/Py/sh/JS вне исключений → 3931 строка; не-`node:`/нелокальных импортов в `scripts/*.ts` нет.

## Recommendations

- Сначала закрыть B1 одним решением: правка `build-iso.sh:4` на `cli.ts` (минимально) или удаление шима вместе с упоминаниями в SPEC §3, `scripts/check.ts:15`, `tests/unit.test.ts:81` (с записью в PLAN history, если трогается ADR-011/012).
- В тот же батч: паритет `docs/install.sh` ↔ `install-online.sh` в `scripts/check.ts` (N1) — самая дешёвая страховка от тихого устаревания сайта-инсталлятора.
- Одной консолидирующей правкой через `scripts/common.ts` и `scripts/qmp.ts`: вынести `findBinary`, мелкий `run()` из check, обобщить хэш (`hashFile(file, algo)`), переиспользовать `pngDims` в `Qmp.screenshot`, параметризовать кнопку в `Qmp.click` и убрать `rightClick` из `vm-scenes` (N2); отдельно — `withLock` (N3). Ноль новых зависимостей, стабильные пути не переписывать сверх переноса тел.
- Не трогать без отдельного решения владельца: `scripts/delta.py`, python-`fetch` в `scripts/ui.sh`, расширение и run-диалог (платформенные примитивы уже используются, эквивалентной уже используемой замены нет); dev-loader/watcher (N4) — только если владелец примет перелогин-цикл разработки.

## Decision

pending
