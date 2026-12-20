# Phase Report

- Pass: pass-01
- Phase: 19/41 — Verification: Integration
- Slug: verification-integration
- Wave: Wave 5: Verification
- Baseline commit: b2e51fe32985788bea142374830b8ded5f8a6610943b07fac6e61776eb65a68b
- Date: 2026-12-12
- Agent session: ses_d95fc1403ffeITlGMgnA7jUTg1
- Verdict: BLOCKED
- Files changed by reviewer: none (orchestrator verifies with `git status`)

## Blockers

### B1. Граница process execution у `build-iso.sh` мертва, а покрытие — только синтаксис

- Evidence: `build-iso.sh:4` — `exec node scripts/cli.mjs build "$@"`, но в репозитории есть только `scripts/cli.ts` (проверено `ls scripts/cli.*` и фактическим запуском, см. Tool findings: `Cannot find module '.../scripts/cli.mjs'`, exit 1). При этом `SPEC.md:14` определяет `build-iso.sh` как путь локальной сборки из официального ISO, а `ADR.md:15-16` (ADR-011/012) фиксируют его в раскладке. Покрытие этой границы — только синтаксис: `tests/unit.test.ts:80-84` выполняет `bash -n` по списку скриптов, `scripts/check.ts:15,62-65` — shellcheck; ни одна проверка не запускает entrypoint и не разрешает ссылку на целевой файл. Основной путь `npm run build` (`package.json:26`, `node scripts/cli.ts build`) не затронут.
- Impact: задокументированный в SPEC способ сборки не стартует никогда, при этом гейт зелёный (`npm test` 24/24) — ложная уверенность именно на реальной границе запуска процесса, которую этот угол и ревьюирует. Отказ громкий, тихого повреждения результата нет, поэтому блокер один и узкий.
- Recommendation: заменить `cli.mjs` на `cli.ts` в `build-iso.sh:4` (как во всех npm-скриптах в `package.json:21-37`) и добавить в существующий тест одно исполнение-дым: `spawnSync('bash', [at('build-iso.sh'), 'definitely-unknown-smoke-cmd'])` → exit 1 и `/Unknown command/` (диспетч `scripts/cli.ts:89` срабатывает до doctor/Docker/KVM, проверено исполнением — см. Tool findings). Альтернатива — удалить wrapper с синхронной правкой SPEC/PLAN/ADR; без новых зависимостей.

## Non-blockers

### N1. `media.py prepare/finish` — ноль быстрых тестов, только Docker-сборка

- Evidence: `scripts/media.py:17-18` (жёсткие `/source`, `/work`), вызовы только из `scripts/rootfs.sh:20,153`; в `tests/` упоминаний `media.py` — 0 (grep). Исходы частично страхуются постфактум: `verify_root` в `scripts/rootfs.sh:39-80` при сборке и `scripts/verify.ts:75-112` на готовом ISO в релизном workflow (`release.yml:95-96`).
- Note: ошибки `RuntimeError` (`media.py:24,28,37,49`) громкие внутри сборки; доказанного дефекта сейчас нет. Фикстурный тест prepare/finish потребует шва для путей — отложить до post-MVP (ADR-040/041/050), не делать сейчас ради теста.

### N2. Граница download/preload в `iso.ts` не покрыта быстрыми тестами

- Evidence: `scripts/iso.ts:25-52` (lock `.lock`, кеш по SHA-256, `.part`+rename), `scripts/iso.ts:36-45` (несоответствие кеша/загрузки), `scripts/iso.ts:62-67` (`gpgv` VALIDSIG пина + проверка пина в манифесте); в `tests/` упоминаний `download/preload/gpgv/curl` — 0, `iso.ts` тестами не импортируется. Реальный путь исполняется при preload/build и в релизе (`release.yml:92-96`).
- Note: приём с fake-бинарём на `PATH` уже доказан в проекте (`tests/windows-smoke.test.ts:21-29` — fake `wine`), поэтому такой тест дёшев, но доказанного вреда сейчас нет — кандидат post-MVP, не блокер pre-MVP (ADR-052, SPEC §10).

### N3. Протокол QMP (Unix-socket) покрыт только чистой функцией `keyFor`

- Evidence: `scripts/qmp.ts:25-69` (JSON-строки, greeting, pending по `id`, reject при ошибке/дисконнекте, timeout 15с) против `tests/unit.test.ts:20-27` (только `keyFor`). Класс `Qmp` тестами не импортируется; потребители — `scripts/vm.ts:131-138` (powerdown), `scripts/autoinstall.ts:74-85` (скриншоты, ошибки там намеренно глотаются).
- Note: это dev-инструментарий VM, не продукт ISO; сбои громкие (timeout/disconnect `qmp.ts:23,55,63-66`). Fake QMP-сервер на временном сокете возможен без QEMU — post-MVP кандидат.

### N4. Центральные хелперы `common.ts` (`run/json/sha256/waitFor`) без прямых граничных тестов

- Evidence: `scripts/common.ts:47-52` (атомарный `json` через tmp+rename), `scripts/common.ts:65-84` (`run`: capture, `okCodes`, reject по коду/сигналу), `scripts/common.ts:100-108` (`waitFor`); прямые тесты только для `parseArgs/pngDims/parseKeyValues` (`tests/unit.test.ts:8-18,52-66`).
- Note: хелперы косвенно исполняются каждым реальным запуском CLI/check на хосте; доказанного дефекта нет. Временные ФС-тесты `json/sha256/run(неверный код)` дёшевы — post-MVP.

### N5. Failure-сторона у существующих интеграционных тестов тонкая

- Evidence: `tests/windows-smoke.test.ts:13-30` — только успех (fake wine exit 0, argv `['start','/unix',file]`, имя с пробелом и кириллицей `:17` — репрезентативно); `tests/delta.test.ts:10-45` — один сценарий успеха (changed/added/deleted+whiteout fallback `:38-44`), без неверного argc (`scripts/delta.py:242-243`) и без mode/xattr/hardlink/FIFO веток (`delta.py:112-122,147-156,199-201`); `tests/run-dialog.test.ts:15,76,109` — успех через `--self-test`, fake-`PATH` и `script`-pty, без падения helper'а.
- Note: каждый тест при поломке границы падает громко (assert статуса/argv, `execFileSync` бросает), а ADR-052 прямо ограничивает pre-MVP покрытие backend-инвокацией EXE/MSI. Расширение failure-кейсов — post-MVP, не блокер.

### N6. `gnome-extensions pack` молча пропускается без бинаря, вразрез с философией гейта

- Evidence: `tests/boss-extension.test.ts:28-30` — `{ skip: !hasGnomeExtensions }`; напротив, `scripts/check.ts:6-7,63,69,84` для shellcheck/pyflakes/desktop-file-validate падает с подсказкой, а не пропускает. На hosted-runner список инструментов в `release.yml:65` gnome-shell не включает — там pack-тест, вероятно, skip'нется при зелёном check.
- Note: на этой машине тест реально отрабатывает; продукт собирается копированием исходника расширения (`scripts/ui.sh:132-136`) с последующей проверкой в `rootfs.sh:61,66-68`, поэтому доказанного вреда нет. Либо ставить инструмент в prep, либо оставлять skip видимым в выводе.

### N7. `delta.test.ts` не убирает временное дерево

- Evidence: `tests/delta.test.ts:11` — `mkdtempSync` без последующего `rmSync`; у соседних тестов уборка есть (`tests/windows-smoke.test.ts:16`, `tests/boss-extension.test.ts:20,38`, `tests/run-dialog.test.ts:50,86`).
- Note: только гигиена `/tmp` на каждый прогон; на гейт не влияет.

### N8. На этой машине для `npm run check` нет shellcheck/pyflakes

- Evidence: `scripts/check.ts:63,69` — шаги падают с подсказкой `Run npm run setup`; установка предусмотрена `scripts/cli.ts:11,60-62`.
- Note: внешнее условие среды ревью (тулы ставятся setup'ом), не дефект кода; `npm test` и остальные шаги check при этом зелёные (см. Tool findings).

### N9. Полные интеграционные пути (root/chroot/apt/Docker/XISO/QEMU) быстрым сьютом не исполняются — по решению ADR

- Evidence: `install.sh` в тестах представлен только отказом без root (`tests/unit.test.ts:68-72`, skip при uid 0 `:68`), `install-online.sh` аналогично (`:74-78`); успех требует root+chroot+apt (`install.sh:74-78,91-120`), Docker и squashfs/xorriso (`builder.ts:9-13,64-66`, `rootfs.sh:31,139-146`), QEMU/KVM (`vm.ts:100-118`), визуальной приёмки (SPEC §10, §12).
- Note: это прямое следствие ADR-040/041/050/052 и SPEC §10 («broader coverage … comes after MVP»); реальные сборки, `verify_root`, `verify.ts` и релизный workflow (`release.yml:90-96`) эти границы исполняют дорого и громко. VMune/железо/сеть в этом ревью недоступны и запрещены контекстными правилами — non-blocker.

## Checked

- `review/context.md`, `review/templates/phase-report.md`, релевантные части `ADR.md` (ADR-011/012, ADR-014, ADR-040, ADR-041, ADR-050, ADR-052, ADR-062, ADR-070/071) и `SPEC.md` (§3, §10, §12); состояние дерева на baseline (см. Tool findings).
- Все тесты целиком: `tests/windows-smoke.test.ts` (реальное исполнение процесса через fake `wine` на `PATH`, временная ФС, успех EXE+MSI), `tests/delta.test.ts` (реальный `python3 delta.py` по временным деревьям), `tests/run-dialog.test.ts` (реальный `python3` helper `--self-test`, fake-`PATH`, pty через `script`, состояние `XDG_RUNTIME_DIR`), `tests/boss-extension.test.ts` (`node --check`, `glib-compile-schemas --dry-run`, `gnome-extensions pack`), `tests/unit.test.ts` (чистые функции + отказы `install.sh`/`install-online.sh` процессом + `bash -n`), `tests/ui-icons.test.ts` (строковое совпадение, не исполнение).
- Производственные границы: `scripts/common.ts`, `iso.ts`, `builder.ts`, `vm.ts`, `qmp.ts`, `autoinstall.ts`, `cli.ts`, `check.ts`, `verify.ts`, `media.py`, `delta.py`, `rootfs.sh`, `ui.sh` (fetch/unpack/install_extension — `ui.sh:36-118`), `components.sh`, `install.sh`, `install-online.sh`, `build-iso.sh`, `.github/workflows/release.yml`; инвентаризация grep'ом, какие модули/механизмы тестами вообще не упоминаются (см. Tool findings).
- Классификация покрытия по углу: process execution — покрыто (wine/run-dialog/install-отказы/extension-тулы), filesystem — покрыто частично (delta, tmp-состояния run-dialog; не покрыты download/stamp/json-границы), external adapters — косвенно через настоящую сборку/verify, быстрых тестов нет.

## Not applicable

- Базы данных и миграции БД — в репозитории нет БД, SQL, миграций и сетевых сервисов (в `package.json:39-43` только dev-тулы; постоянство — overlay-файлы и git-игнорируемые JSON-штампы в `work/`, `output/`, `vm/`, исключённые из ревью по `review/context.md:31-36`).
- Очереди и кэши как сервисы — отсутствуют; применимые файловые кэши (`.part`/lock загрузки, md5-кеш сборки, layers-stamp, ui-cache) разобраны в N1/N2 как ФС-границы, а не как отдельные сервисы.
- Auth middleware — HTTP/аутентификации нет; есть только root-отказы установщиков (`install.sh:21-24`, `install-online.sh:21-24`), покрытые тестами отказа, и dev-пароль autoinstall вне ISO (`scripts/autoinstall.ts:8`), что является не веб-границей, а VM-инструментарием (см. N9).

## Tool findings

- `git status --porcelain` + `git rev-parse HEAD` — HEAD равен baseline `b2e51fe…`, грязное только `review/` (неотслеживаемые файлы самого ревью); вне `review/` дерево чисто — вердикт выносим.
- `npm test` — 24 теста, 24 pass, 0 fail, 0 skipped, exit 0 (включая оба wine-smoke и delta).
- `npm run typecheck` — exit 0, вывод пуст.
- `npm run check` — exit 1 только из-за отсутствующих на хосте `shellcheck` и `pyflakes` (`[check] FAIL shellcheck/python`); typescript, biome, tests, release version consistency, desktop entries — ok.
- `bash build-iso.sh` — exit 1, `Error: Cannot find module '.../scripts/cli.mjs'` (факт для B1; записей не производит, падает при загрузке модуля).
- `node scripts/cli.ts definitely-unknown-smoke-cmd` — exit 1, `ERROR: Unknown command: definitely-unknown-smoke-cmd` (доказывает реализуемость предложенного в B1 дыма без Docker/KVM/сети).
- Инвентаризация (grep/python по `tests/`): импортов `builder/verify/autoinstall/vm-scenes/boss-watch` нет; упоминаний `media.py`, `download`, `preload`, `gpgv`, `curl`, `Qmp`, `verify` в тестах — 0; реальные процессные границы в тестах — `spawnSync/execFileSync` с fake-`PATH` (`windows-smoke.test.ts:25-26`, `run-dialog.test.ts:15,76,109`), `mkdtemp` в `os.tmpdir()`.

## Recommendations

- Батч из B1 (единственный блокирующий): `build-iso.sh:4` `cli.mjs → cli.ts` + один smoke-запуск entrypoint с неизвестной командой в существующем `tests/unit.test.ts`. Без новых зависимостей и фреймворков.
- Post-MVP (не сейчас, по ADR-040/041/050/052): fake-curl/gpgv тест `iso.ts download/preload`, fake-QMP-сервер, прямые тесты `common.ts run/json/sha256`, фикстура `media.py` после появления шва путей, failure-кейсы для delta (argc/отсутствующие деревья). Каждый — в стиле уже существующих fake-`PATH`/temp-FS тестов, без дублирования unit-проверок чистых функций.
- Решить судьбу skip'а `gnome-extensions pack` (N6): либо инструмент в setup/release prep, либо явная пометка skip в выводе гейта.

## Decision

pending
