# Phase Report

- Pass: pass-01
- Phase: 9/41 — Correctness: Type Safety
- Slug: correctness-type-safety
- Wave: Wave 3: Correctness
- Baseline commit: b2e51fe32985788bea142374830b8ded5f8a6610943b07fac6e61776eb65a68b
- Date: 2026-12-12
- Agent session: ses_d96215e60ffeF35bJkdtwupkxJ
- Verdict: PASS
- Files changed by reviewer: none (orchestrator verifies with `git status`)

## Blockers

Нет.

## Non-blockers

### N1. `VmState.stage` — строковое доменное состояние вместо union

- Evidence: `scripts/vm.ts:10` — `stage?: string`; литералы разбросаны по `scripts/vm.ts:101` (`created`), `scripts/autoinstall.ts:54` (`installing`), `scripts/autoinstall.ts:63` (`installed`), `scripts/autoinstall.ts:76` (`ready`); потребители — `scripts/autoinstall.ts:23`, `scripts/autoinstall.ts:57`, `scripts/autoinstall.ts:66`, `scripts/vm.ts:89`
- Note: текущие литералы согласованы (проверено grep по всем вхождениям `stage`), а опечатка в будущем даст fail-safe отказ (`scripts/vm.ts:89` не даст загрузить VM, `scripts/autoinstall.ts:66` бросит incomplete), а не тихую неверную загрузку — доказанного вреда сейчас нет. Дешёвый кандидат на усиление: `stage?: 'created' | 'installing' | 'installed' | 'ready'` плюс явные `installedAt`/`verifiedAt`, которые сейчас легализованы только index signature `scripts/vm.ts:12`.

### N2. Неявный `any` из `JSON.parse` в трёх местах

- Evidence: `scripts/iso.ts:127` (`isoStamp` без аннотации, далее только сравнения на `scripts/iso.ts:129`), `scripts/verify.ts:136` (`meta.version` на `scripts/verify.ts:137`), `scripts/verify.ts:139` (`bossMeta.uuid` на `scripts/verify.ts:140`); для сравнения правильный паттерн уже есть в `scripts/check.ts:75` (`as { version?: string }`)
- Note: `JSON.parse` возвращает `any`, поэтому `strict`/`noImplicitAny` эти места не видит. Влияние ограничено fail-safe путями: несовпадение штампа на `scripts/iso.ts:129` просто ведёт к пересборке, отсутствующие `version`/`uuid` дают `false` в проверках verify. Кандидат на три однострочные аннотации в стиле `scripts/check.ts:75`.

### N3. Index signatures на границе CliOptions → LaunchOptions пропускают строковые значения туда, где нужны `boolean`/`string[]`

- Evidence: `scripts/common.ts:31` (`[key: string]: string | boolean | string[] | undefined`), `scripts/vm.ts:19` (`[key: string]: unknown` в `LaunchOptions`), `scripts/cli.ts:83` (весь `options` передаётся в `launch()`), `scripts/vm.ts:66` и `scripts/vm.ts:108` (`args.push(...extraArgs)`)
- Note: пользовательский `--extraArgs x` с CLI распарсится в строку (список boolean-флагов на `scripts/common.ts:92` его не покрывает), и `...extraArgs` разложит строку в отдельные символы аргументов QEMU; `--withIso false` даст строку `'false'` (истинную). Оба случая заканчиваются громкой ошибкой QEMU через `run()` на `scripts/vm.ts:117`, а не тихим повреждением: spawn идёт без shell (`scripts/common.ts:73`), путь VM ограничен валидатором профиля. Внутренние вызывающие передают корректные типы (`scripts/autoinstall.ts:49`). Усиление — явный pick полей на границе `scripts/cli.ts:83` вместо проброса всего `options`; сейчас это dev-only VM-инструментарий, доказанного вреда продукту нет.

### N4. `vm-scenes`: любой не-`live` аргумент молча запускает installed-сценарий

- Evidence: `scripts/vm-scenes.ts:19` (`mode = argv[2] ?? 'installed'`), `scripts/vm-scenes.ts:157`–`158` (`live` → `liveCheck()`, иначе → `installedScenes()`), `scripts/vm-scenes.ts:107` (`desktopVm({ fresh: true })`), `scripts/vm-scenes.ts:2`–`4` (задокументированы только два режима)
- Note: опечатка в режиме (`liv`) вместо ошибки запускает полную свежую автопереустановку VM ради скриншотов. Смягчение:dev-only инструмент, не поставляемый в ISO (комментарий `scripts/vm-scenes.ts:8`–`10`), а `--fresh` архивирует старый диск в `.previous-<ts>` (`scripts/vm.ts:94`–`95`), ничего не теряется. Кандидат: валидация `mode ∈ {installed, live}` с ошибкой, как уже сделано для профиля на `scripts/vm.ts:23`.

### N5. Сверх `strict: true` не включены дополнительные проверки; кортежи пар выводятся как `string[][]`

- Evidence: `tsconfig.json:7` (только `strict`, без `noUncheckedIndexedAccess`/`exactOptionalPropertyTypes`/`noImplicitReturns`/`noFallthroughCasesInSwitch`); пары как массивы — `scripts/iso.ts:59`, `scripts/iso.ts:141`, `scripts/verify.ts:52`
- Note: пробный прогон (см. Tool findings): `noUncheckedIndexedAccess` — 18 ошибок, почти все каскадом от `string[][]` на `scripts/iso.ts:141`–`188`; `exactOptionalPropertyTypes` — 1 (`scripts/autoinstall.ts:49`, передача `fresh: boolean | undefined`); `noImplicitReturns` — 1 (`scripts/autoinstall.ts:10`, вызывающие результат не используют); `noFallthroughCasesInSwitch` — 0. Все индексированные доступы в текущем коде защищены runtime-гардами (split всегда даёт ≥1 элемент на `scripts/vm.ts:32`, `cached &&` на `scripts/iso.ts:171`, guard на `scripts/qmp.ts:99`). Включать флаги оптом сейчас — churn на 1396 строк ради гипотетических дефектов; дешёвая часть — типизация `mappings` как `Array<[string, string]>` на `scripts/iso.ts:141` и опциональный `noFallthroughCasesInSwitch` (0 ошибок в пробе).

### N6. Остаточные касты `(error as Error).message` и неиспользуемый generic `Qmp.command<T>`

- Evidence: `(error as Error).message` — `scripts/cli.ts:93`, `scripts/check.ts:39`, `scripts/check.ts:99`, `scripts/verify.ts:171`, `scripts/boss-watch.ts:120`; `scripts/qmp.ts:62` (`command<T = unknown>`) и каст resolve на `scripts/qmp.ts:67`; ни один вызывающий не передаёт `<T>` (все вызовы `command(...)` без параметра типа: `scripts/qmp.ts:58`, `scripts/vm.ts:133`, `scripts/vm-scenes.ts:22` и др.)
- Note: в кодовой базе все `throw` — это `throw new Error(...)` либо rethrow исходной ошибки (grep по `throw` dışında rethrow даёт только конструируемые `Error` на `scripts/verify.ts:36`), поэтому доступ к `.message` безопасен; каст на `scripts/qmp.ts:67` — стандартный мост контравариантности внутри класса. При следующем касании: `instanceof Error`-guard и удаление `<T>` у `command` (результаты всеми вызывающими отбрасываются) — ноль цены, но и доказанного вреда сейчас нет.

### N7. Python- и GJS-JS-зоны вне compile-time проверок

- Evidence: `tsconfig.json:14` (include только `scripts/**/*.ts` и `tests/**/*.ts`), `biome.json:4` (тот же include); в `scripts/delta.py` 18 определений функций и 0 аннотаций, в `scripts/media.py` аннотаций нет; шаг python в гейте — только pyflakes + compile (`scripts/check.ts:67`–`71`), в builder-образе только `python3 python3-yaml` без mypy/pyright (`scripts/Builder.Dockerfile:3`); для расширения — только parse-проверка `node --check` с честным комментарием, что GJS API проверяются лишь в живом шелле (`tests/boss-extension.test.ts:9`–`18`), иллюстрация отсутствия unused-check в JS-зоне — мёртвая `TERMINAL_COMMANDS` (`extensions/boss@bogdanov-os/extension.js:48`, других вхождений нет)
- Note: это раздельно оцениваемые нетипизированные зоны по `review/context.md:55` и ADR-067 (bash в builder/chroot остаётся bash); добавляемые mypy или GJS-stubs — новые зависимости и поверхность поддержки против ADR-049/ADR-007, доказанного дефекта из-за отсутствия типов не найдено (у `media.py` вход — пиннутый стоковый ISO и явные `RuntimeError` на несоответствия формата, `scripts/media.py:24`–`37`; у `delta.py` есть тест `tests/delta.test.ts:10`). Внешнее условие: на этом хосте отсутствуют бинарники shellcheck/pyflakes — для полного `npm run check` нужен `npm run setup`.

## Checked

- Прочитаны целиком: `review/context.md`, `review/templates/phase-report.md`, `review/phases.yaml`, `ADR.md`, `SPEC.md`, релевантные строки `PLAN.md` (7, 16–17, 201, 225 — про `npm run check`, tsc strict и typed `readJson`), `tsconfig.json`, `package.json`, `biome.json`, `config.json`, все `scripts/*.ts`, все `tests/*.ts`, `extensions/boss@bogdanov-os/extension.js`, `extensions/boss@bogdanov-os/lock-panel.js`, `scripts/boss-dev-loader.js`, `scripts/media.py`, `scripts/delta.py`, `scripts/Builder.Dockerfile`; bash-скрипты инвентаризированы (`git ls-files`) и проверены по точкам вызова python (`scripts/rootfs.sh:20`, `scripts/rootfs.sh:153`), без построчного ревью.
- Строгость: `strict: true` (`tsconfig.json:7`), `npm run typecheck` проходит; явных `any`, `@ts-ignore`/`@ts-nocheck` и non-null assertions `!` в TS-коде grep не нашёл (единственный biome-ignore — про литеральный `${...}` на `scripts/verify.ts:118`, к типам не относится).
- Все касты `as` инвентаризированы и сверены с runtime-защитой: error-code касты (`scripts/iso.ts:31`, `scripts/vm.ts:72`, `scripts/autoinstall.ts:16` — `?.`-доступ через опциональное поле), match-группы после `if (match)` (`scripts/common.ts:61`, `scripts/verify.ts:82`, `scripts/verify.ts:131`), `keys[char] as string` после guard на `scripts/qmp.ts:99`, `result.stdout as Buffer` на `scripts/verify.ts:35`.
- Границы JSON: `config` (`scripts/common.ts:41`) и `readJson<T>` (`scripts/common.ts:44`–`45`, дефолт `unknown`) — вызывающие сверяют хеши/ключи до доверия полям: `scripts/iso.ts:216`–`217` (`checkedBuild`), `scripts/builder.ts:40`–`47`, `scripts/iso.ts:77`, `scripts/vm.ts:43`–`44` (`sameImage` — минимальный структурный параметр, хороший паттерн); `RootsStamp.roots` с `?? {}` на `scripts/iso.ts:206`.
- Nullability: `getuid/getgid` с гардом (`scripts/builder.ts:61`–`63`), `child.stdout` с гардом (`scripts/common.ts:75`), необязательные `roots`/`stage` обрабатываются до использования; `Required<LaunchOptions>` на `scripts/vm.ts:76` — внутренняя функция, вызываемая только с собранным объектом на `scripts/vm.ts:73`.
- Доменные состояния и исчерпываемость: switch команд с `default: throw` (`scripts/cli.ts:54`, `scripts/cli.ts:89`); профиль валидируется regex на `scripts/vm.ts:23` (runtime-валидатор правильнее union для CLI-ввода и паттерна `tests/*`, покрыт тестами `tests/unit.test.ts:29`–`34`); `Theme = 'light' | 'dark'` на `scripts/vm-scenes.ts:65`; `media.py` — `else: raise` на `scripts/media.py:138`, `delta.py` проверяет длину argv на `scripts/delta.py:242`; ответы об ошибках QMP превращаются в reject (`scripts/qmp.ts:40`), опечатки в именах команд ловит сам QEMU.

## Not applicable

- Compile-time типы для bash: компилятора/типовой системы у bash нет; по ADR-067 builder- и chroot-скрипты остаются bash (нет Node), гейт для них — ShellCheck и `bash -n` (`tests/unit.test.ts:80`–`84`).
- Типы публичной библиотеки: пакет `private: true`, полей `main`/`exports`/`types` нет (`package.json:5`), модули — внутренний NodeNext CLI с импортами `.ts`; внешних потребителей API нет.
- Стаб-типы для GJS (`gi://`, `resource:///`): определений в зависимостях нет (`package.json:40`–`42` — только biome, typescript, @types/node), импорты на `extensions/boss@bogdanov-os/extension.js:1`–`7` tsc разрешить не может; приватные upstream-API защищены рантайм-проверками (`extensions/boss@bogdanov-os/extension.js:225`, `extensions/boss@bogdanov-os/lock-panel.js:103`).

## Tool findings

- `git status --porcelain` — только `?? review/` (вне `review/` дерево чисто); `git rev-parse HEAD` = baseline `b2e51fe32985788bea142374830b8ded5f8a6610943b07fac6e61776eb65a68b`.
- `npm run typecheck` — exit 0, ошибок нет.
- `npm test` — 24/24 pass, 0 fail.
- `npm run check` — шаги `typescript (tsc --strict) ok`, `biome lint ok` (17 файлов), `tests ok`, `release version consistency ok`, `desktop entries ok`; FAIL только `shellcheck: shellcheck missing` и `python (pyflakes + compile): pyflakes missing` (хост без этих бинарников, нужен `npm run setup`); общий exit 1.
- Проба дополнительных strict-флагов (`./node_modules/.bin/tsc --noEmit <flag>`, read-only): `--noUncheckedIndexedAccess` — 18 ошибок (ядро — `scripts/iso.ts:141` `string[][]`), `--exactOptionalPropertyTypes` — 1 (`scripts/autoinstall.ts:49`), `--noImplicitReturns` — 1 (`scripts/autoinstall.ts:10`), `--noFallthroughCasesInSwitch` — 0, `--noPropertyAccessFromIndexSignature` — 23 (стилевой churn по `process.env.*`, не рекомендуется).
- Проба `biome lint` по JS-файлам расширения с явными путями — `Checked 0 files`, пути игнорируются конфигурацией `biome.json:4` (exit 1); сам факт исключения JS из линта зафиксирован в N7.
- Grep-инвентаризация: явных `any`/`@ts-ignore`/non-null assertions в `scripts/*.ts` и `tests/*.ts` — 0; все вхождения `as` перечислены в Checked; все `throw` — `Error` или rethrow.

## Recommendations

- Батч дешёвого ужесточения типов без новых зависимостей: union для `VmState.stage` (N1), аннотации трёх `JSON.parse` (N2), `Array<[string, string]>` для `mappings` (N5), валидация режима в `vm-scenes` (N4); отдельно — явный pick опций на границе `scripts/cli.ts:83` (N3).
- При следующем касании соответствующих мест: `noFallthroughCasesInSwitch` в `tsconfig.json` (проба — 0 ошибок); оптом `noUncheckedIndexedAccess`/`exactOptionalPropertyTypes`/`noImplicitReturns` не включать (18/1/1 ошибок churn без доказанного дефекта).
- При касании: убрать неиспользуемый `<T>` у `Qmp.command` и заменить `(error as Error).message` на `instanceof`-guard (N6); mypy/GJS-stubs не добавлять (N7, YAGNI/ADR-049), JS-lint по расширению пробовать только отдельным измерением числа находок.
- Внешнее: на хосте выполнить `npm run setup` (ставит shellcheck/pyflakes3) и повторить `npm run check` до полностью зелёного гейта.

## Decision

pending
