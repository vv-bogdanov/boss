# Phase Report

- Pass: pass-01
- Phase: 2/41 — Foundation: Reproducible Local Run
- Slug: foundation-reproducible-local-run
- Wave: Wave 1: Foundation
- Baseline commit: b2e51fe32985788bea142374830b8ded5f8a6610943b07fac6e61776eb65a68b
- Date: 2026-12-12
- Agent session: ses_d96364f3affepUoMqUY7MFegpm
- Verdict: BLOCKED
- Files changed by reviewer: none (orchestrator verifies with `git status`)

## Blockers

### B1. `build-iso.sh` ссылается на несуществующий `scripts/cli.mjs` и не может запустить сборку

- Evidence: `build-iso.sh:4` — `exec node scripts/cli.mjs build "$@"`; файла `scripts/cli.mjs` в репозитории нет (есть только `scripts/cli.ts`), тогда как основной путь в `package.json:26` запускает `node scripts/cli.ts build`. При этом `SPEC.md:14` заявляет, что `build-iso.sh` собирает локально из официального ISO, `PLAN.md:7` называет его «thin entry point», а `ADR.md:71` (ADR-067) фиксирует host CLI как полностью TypeScript после миграции с `.mjs`. Существующий тест `tests/unit.test.ts:80-84` проверяет только `bash -n`, поэтому отсутствие целевого файла не ловится.
- Impact: документированная в SPEC/PLAN точка входа детерминированно падает на чистом чекауте до любой работы сборки; пользователь, идущий по SPEC/PLAN, а не по таблице команд README, получает мёртвый старт без подсказки альтернативы.
- Recommendation: заменить в `build-iso.sh:4` `scripts/cli.mjs` на `scripts/cli.ts` (как в `package.json:26`); желательно расширить `tests/unit.test.ts:80-84` проверкой существования файла, на который ссылается entry-point.

## Non-blockers

### N1. `doctor` после `setup` не проверяет доступность Docker-демона

- Evidence: `scripts/cli.ts:12` и `scripts/cli.ts:38-42` проверяют только наличие бинаря `docker`, а доступность демона проверяется лишь при сборке в `scripts/builder.ts:10-11`; `README.md:81` и `PLAN.md:25` прямо требуют настроить доступ к демону вручную.
- Note: после `setup` (`scripts/cli.ts:57-62`, завершается тем же `doctor`) конфигурация может выглядеть готовой, а сборка упадёт позже — но с actionable-ошибкой и документированным ручным шагом; доказанного вреда на документированном хосте нет.

### N2. Пороги свободного места различаются между README, preflight и release-workflow

- Evidence: `README.md:69` советует около 100 ГБ, preflight пропускает от 50 ГБ (`scripts/cli.ts:32`), release-workflow требует ≥80 ГБ (`.github/workflows/release.yml:77-84`).
- Note: хост с 50–80 ГБ проходит локальный preflight и может упереться в диск посреди сборки; на рекомендованном README-хосте проблема не проявляется.

### N3. Версия npm не запиннена, `engine-strict` не включён

- Evidence: `package.json:16-18` задаёт только `engines.node >=24 <25`; поля `packageManager` нет, `.npmrc` в репозитории отсутствует. Компенсируют: `.nvmrc:1` (24.21.0), runtime-проверка мажорной версии в `scripts/cli.ts:13-14` и `node-version-file` в `.github/workflows/release.yml:43-46`.
- Note: `npm ci` на чужой версии Node выдаст лишь предупреждение, но `setup`/`doctor`/`build` всё равно откажутся работать с понятной подсказкой про `nvm use`.

### N4. Зависимая от машины дефолтная папка скриншотов VM

- Evidence: `scripts/vm-scenes.ts:18` — `process.env.VM_SHOTS_DIR ?? '/tmp/opencode/scenes'`.
- Note: это dev-only инструмент (`scripts/vm-scenes.ts:8-10`), в `package.json` не выведен; каталог создаётся через `mkdir` (`scripts/vm-scenes.ts:156`), а путь переопределяется через `VM_SHOTS_DIR`, вреда для документированного запуска нет.

### N5. Онлайн-установщик по `curl` сейчас всегда отказывает — fail-closed и задокументировано

- Evidence: `install-online.sh:19` — `TARBALL_SHA256="${BOGDANOV_TARBALL_SHA256:-}"` пуст, отказ при пустом пине в `install-online.sh:35-38`; `README.md:33` и `README.md:57-59` говорят, что публичных релизов и пина ещё нет.
- Note: внешней публикации тарбола нет — это недоступное внешнее условие, а не дефект локального запуска; поведение безопасное (отказ вместо установки непроверенного кода).

### N6. Фактический clean-machine прогон сборки и VM в рамках ревью недоступен

- Evidence: `review/context.md:40-42` запрещает `npm run setup/build/vm:*` и любые команды записи; визуальная приёмка в VM отложена до pre-release (`README.md:5`, `SPEC.md:103-107`).
- Note: чего не хватает — чистой Ubuntu 26.04 машины с Docker-демоном, `/dev/kvm` и ~100 ГБ диска для полного прогона `npm run setup && npm run build && npm run vm:*`; по правилам фазы это non-blocker.

## Checked

- Чистота дерева и baseline: `git status --porcelain` (только `?? review/`), `git rev-parse HEAD` равен baseline, `git diff` baseline..HEAD пуст.
- Runtime/package-manager: `package.json` (engines, scripts, dev-only зависимости, отсутствие runtime-зависимостей и `packageManager`), `package-lock.json` (lockfileVersion 3, синхронность версий/engines/devDeps с `package.json`, integrity у resolved-записей, других lockfile-ов yarn/pnpm/bun нет), `.nvmrc`, `tsconfig.json`, `biome.json`.
- Документированный путь чистого запуска: `README.md:67-94` (Ubuntu 26.04 amd64, Node 24, `nvm install/use`, `npm ci`, `npm run setup`, `npm run build`, `vm:*`), `PLAN.md:7-25` (workflow и таблица команд), `SPEC.md:13-19`, ADR-011/039/060/067 в `ADR.md`.
- Конфигурация окружения: `config.json` (запиненный SHA-256 ISO, fingerprint, keyring, параметры VM), `scripts/common.ts:40-41` (root выводится из расположения скрипта, конфиг читается из репозитория); `.env` не требуется — секретов нет, опциональные переменные (`DEBUG`, `BOGDANOV_TARBALL_URL/SHA256`, `VM_SHOTS_DIR`, `SOURCE_DATE_EPOCH`) задокументированы в месте использования.
- Setup/doctor/preflight: `scripts/cli.ts`, `scripts/check.ts`, `scripts/builder.ts`, `scripts/iso.ts` (создание `original/`/`work/`/`output/` на чистом чекауте — `scripts/iso.ts:55,89,135`), `.gitignore`, `.gitattributes` (LF для shell/Python), `scripts/Builder.Dockerfile` (digest-пин образа).
- Entry-points: все `node scripts/...` из `package.json` и `build-iso.sh`, `install.sh`, `install-online.sh`, `scripts/package-source.sh`, `.github/workflows/release.yml` (setup-node по `.nvmrc`, `npm ci`).
- Машинно-специфичные предположения: grep по `process.env`, абсолютным путям и домашним каталогам в трекаемых файлах (кроме исключённых по context.md).

## Not applicable

- Production packaging и деплой на хостинг: фаза прямо запрещает их требовать; релиз по ADR-070/071 — tag-only draft на GitHub, что вне локального запуска.
- `.env.example` с секретами и миграции: секретов и базы данных в проекте нет, конфигурация — трекаемый `config.json`; БД/миграции отсутствуют по построению сборки ОС (context.md: «БД нет»).
- Поддержка хостов вне Ubuntu 26.04 amd64 (Windows/macOS/ARM): документированный хост — только Ubuntu 26.04 amd64 (`README.md:69`, ADR-060), это scope решения, а не пробел воспроизводимости.

## Tool findings

- `git status --porcelain` — только `?? review/` (вне review/ дерево чисто); HEAD = `b2e51fe32985788bea142374830b8ded5f8a6610943b07fac6e61776eb65a68b`.
- `npm test` — 24/24 pass, exit 0 (включая `bash -n` для всех shell-скриптов, `tests/unit.test.ts:80-84`).
- `npm run typecheck` — exit 0.
- `npm run check` — exit 1 на хосте ревьюера: typescript, biome, tests, release-version-consistency и desktop-entries — ok; FAIL только из-за отсутствующих на этой машине `shellcheck` и `pyflakes3` (`scripts/check.ts:63,69` подсказывают `npm run setup`; установка этих пакетов есть в `scripts/cli.ts:11`). Это состояние хоста ревьюера, а не дефект baseline.
- `ls scripts/cli.*` — только `scripts/cli.ts`; `scripts/cli.mjs` отсутствует. `git grep cli.mjs` — единственное совпадение `build-iso.sh:4`.
- Сверка lockfile (python3, read-only): версии `package.json`/`package-lock.json` совпадают (26.04.1-boss.1), devDependencies и engines синхронны, runtime-зависимостей нет.
- Версии на хосте ревьюера: Node v24.21.0, npm 11.19.0 — соответствуют `.nvmrc:1` и `package.json:16-18`.
- После прогонов тестов `git status --porcelain` неизменен (`?? review/`).

## Recommendations

- Исправить `build-iso.sh:4` (`cli.mjs` → `cli.ts`) и добавить в существующий bash-тест проверку существования целевого файла запуска.
- Опционально, одним батчем: включить `docker info` в `doctor` (N1), выровнять порог диска preflight с README/workflow (N2), добавить `.npmrc` с `engine-strict=true` (N3) — каждое изменение минимально и в scope, но не обязательно для PASS после фикса B1.

## Decision

pending
