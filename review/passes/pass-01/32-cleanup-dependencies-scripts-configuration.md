# Phase Report

- Pass: pass-01
- Phase: 32/41 — Cleanup: Dependencies, Scripts & Configuration
- Slug: cleanup-dependencies-scripts-configuration
- Wave: Wave 8: Cleanup
- Baseline commit: b2e51fe32985788bea142374830b8ded5f8a6610943b07fac6e61776eb65a68b
- Date: 2026-12-12
- Agent session: ses_d95d3ed47ffekNosgEv26jYOEr
- Verdict: BLOCKED
- Files changed by reviewer: none (orchestrator verifies with `git status`)

## Blockers

### B1. Документированная точка входа сборки `build-iso.sh` ссылается на несуществующий модуль

- Evidence: `build-iso.sh:4` — `exec node scripts/cli.mjs build "$@"`; трекается только `scripts/cli.ts`, канонический путь — `package.json:26` (`node scripts/cli.ts build`), по ADR-067 хост-CLI полностью TypeScript (`ADR.md:71`). При этом `SPEC.md:14` определяет `build-iso.sh` как локальную сборку из официального ISO, а `PLAN.md:7` называет его thin entry point. Исполнено на baseline: `bash build-iso.sh` → exit 1, `Cannot find module '.../scripts/cli.mjs'`. Гейты это не ловят: `tests/unit.test.ts:80-84` проверяет только `bash -n`, `scripts/check.ts:15,62-65` — только shellcheck по списку файлов.
- Impact: любой запуск документированного в SPEC/PLAN локального пути сборки завершается до начала сборки; манифест скриптов и документация расходятся с фактическим деревом. Основной путь `npm run build` не затронут, отказ громкий и немедленный.
- Recommendation: заменить `cli.mjs` на `cli.ts` в `build-iso.sh:4` (как во всех npm-входах `package.json:20-37`) и добавить в существующий тест проверку существования файла-цели; без новых зависимостей.

## Non-blockers

### N1. Дубликат онлайн-установщика `docs/install.sh` не защищён от рассинхрона

- Evidence: `docs/install.sh` и `install-online.sh` сейчас побайтово идентичны (`diff` пуст), первый публикуется для Pages-установки (`docs/index.html:60`); ни `scripts/check.ts`, ни тесты их идентичность не проверяют.
- Note: вреда сейчас нет; риск тихого рассинхрона копий при следующей правке установщика. Дешёвое усиление — одно утверждение идентичности в существующий гейт `scripts/check.ts`.

### N2. Литералы версии/меток в `iso.ts` вне version-consistency гейта

- Evidence: `scripts/check.ts:74-81` сверяет только `package.json` ↔ `install-online.sh:13` ↔ `overlay/usr/share/bogdanov-os/release.txt:1`; при этом `scripts/iso.ts:138` (имя маркера `26.04.1-boss.1`), `scripts/iso.ts:188` (volid `BOGDANOV_OS_26_04_BOSS_1`, зеркалится в `scripts/verify.ts:58`) и `scripts/iso.ts:206` (scope в build.json) несут ту же версию литералами.
- Note: сейчас всё согласовано; при бампе версии до `boss.2` гейт останется зелёным, а маркер/volid молча устареют. Расширить существующую проверку или выводить из одного источника.

### N3. Dev-инструмент `vm-scenes.ts` не выведен в npm-скрипты, дефолт пути привязан к окружению

- Evidence: `scripts/vm-scenes.ts:3-4,8` — запуск только прямым `node scripts/vm-scenes.ts`, в `package.json:19-38` записи нет; `scripts/vm-scenes.ts:18` — дефолт `VM_SHOTS_DIR` равен `/tmp/opencode/scenes`.
- Note: инструмент dev-only, документирован в заголовке файла и `PLAN.md:218`, путь переопределяется env; вреда не доказано.

### N4. CI-действия закреплены за плавающими мажорными тегами

- Evidence: `.github/workflows/release.yml:41,43,136,144` — `actions/checkout@v4`, `actions/setup-node@v4`, `actions/upload-artifact@v4`, `softprops/action-gh-release@v2` без SHA-пинов.
- Note: триггер только тег/`workflow_dispatch` (`release.yml:18-27`), PR-автоматики нет по ADR-041/070/071; пин по SHA — hardening на усмотрение Delivery-фазы, доказанного вреда нет.

### N5. Расхождение списков хостовых пакетов setup и release-workflow

- Evidence: `scripts/cli.ts:11` (setup: полный набор с QEMU/docker/gh) vs `.github/workflows/release.yml:65` (только build-подмножество плюс `initramfs-tools`, которого нет в setup, хотя `scripts/verify.ts:99` дёргает хостовый `unmkinitramfs`).
- Note: на проверенном хосте `unmkinitramfs` присутствует, рабочую поломку доказать не удалось; расхождение стоит зафиксировать комментарием либо выровнять списки.

### N6. Внешнее условие: на этом хосте отсутствуют shellcheck/pyflakes

- Evidence: `npm run check` → `[check] FAIL shellcheck`, `[check] FAIL python (pyflakes + compile)` с подсказкой `Run npm run setup` (`scripts/check.ts:62-72`).
- Note: чего не хватает — хостового провижининга (`npm run setup` ставит пакеты из `scripts/cli.ts:11`); к репозиторию дефект не относится.

## Checked

- Манифесты: `package.json` (все 18 скриптов отображаются на существующие цели; рантайм-зависимостей нет — только dev `typescript`, `@types/node`, `@biomejs/biome`, все реально используются в `scripts/check.ts:43-55`), `package-lock.json` (версии и devDependencies совпадают с `package.json`, все пакеты `dev:true`, lockfileVersion 3), `.nvmrc` vs `engines` (`package.json:17`) vs проверка мажора в `scripts/cli.ts:13-15` — согласованы.
- Команды CLI: все `case` в `scripts/cli.ts:54-90` покрыты npm-скриптами, плюс прямые entrypoint'ы `scripts/check.ts`, `scripts/verify.ts` (используется в `release.yml:95-96`) и `scripts/vm-scenes.ts`.
- Конфигурация: `config.json` — все ключи `iso.*`/`vm.*` имеют потребителей (`scripts/common.ts:41`, `iso.ts`, `vm.ts:44-101`); `tsconfig.json` strict/noEmit по `scripts/**`, `tests/**`; `biome.json` lint-only (formatter отключён осознанно, `biome.json:12-17`); `.gitignore`/`.editorconfig`/`.gitattributes` без мёртвых правил, локальная `.idea/` не трекается.
- Python-зависимости: stdlib везде, кроме `yaml` в `scripts/media.py:15`, который работает только внутри builder-контейнера (`scripts/rootfs.sh:20,153`) с `python3-yaml` из `scripts/Builder.Dockerfile:3`; хостовый гейт лишь компилирует файл (`scripts/check.ts:71`).
- Env/флаги: `process.env` — только `PATH`, `DEBUG` (`scripts/cli.ts:92`), `XDG_*` в boss-watch, `VM_SHOTS_DIR`; shell-окружение — `BOGDANOV_TARBALL_URL/SHA256` задокументированы (`install-online.sh:9,15,19`), `SOURCE_DATE_EPOCH` (`scripts/package-source.sh:27`); CLI-флаги `--fresh/--headless/--profile/--root` единообразно парсятся (`scripts/common.ts:86-99`) и валидируются (`scripts/vm.ts:22-24`, `scripts/cli.ts:72-73`), мёртвых флагов не найдено.
- CI: единственный workflow `release.yml` соответствует ADR-070/071 (тег-только, hosted по умолчанию, `node-version-file: .nvmrc`, `npm ci`, гейт `npm run check`, проверка пина тарбола); PR-CI отсутствует по ADR-041, что блокером не трактуется.
- Документация команд: таблицы в `README.md:75-94`, `RELEASE.md`, `PLAN.md` обновлены по составу скриптов (кроме B1), версии в `package.json`/`install-online.sh`/`release.txt`/`CHANGELOG.md` едины.

## Not applicable

- Сервисные feature-flag системы, `.env`-файлы и секреты деплоя: проекта-сервиса нет, всё локально (хост-CLI + сборка ISO); env-поверхность ограничена документированными переменными выше.
- Стейджинг/продакшн-окружения и их конфиги: отсутствуют по ADR-053 и скопу MVP; релиз настроен только как тег-воркфлоу.
- Рантайм-зависимости продукта: отсутствуют по ADR-067 (host CLI с нулевыми runtime-зависимостями, ISO test-зависимостей не несёт — SPEC §3, §10 соблюдены).

## Tool findings

- `git status --porcelain` → только `?? review/`; `git rev-parse HEAD` → baseline `b2e51fe…`. Дерево вне `review/` чисто, вердикт выносится.
- `bash build-iso.sh` → exit 1, `Error: Cannot find module '.../scripts/cli.mjs'` (доказательство B1 исполнением); `git ls-files` показывает только `scripts/cli.ts`.
- Аудит скриптов python'ом: все цели `node scripts/...` из `package.json` существуют; все `case` `cli.ts` имеют npm-обёртки.
- `diff docs/install.sh install-online.sh` → идентичны (основание N1).
- `npm test` → 24/24 pass; `npm run typecheck` → exit 0; `npm run check` → fail только по отсутствующим на хосте shellcheck/pyflakes, version-consistency и desktop-entries зелёны (основание N6).

## Recommendations

- Батч из B1: `cli.mjs → cli.ts` в `build-iso.sh:4` + проверка существования exec-цели в существующем тесте — одна правка, без новых зависимостей.
- В тот же батч дёшево: утверждение идентичности `docs/install.sh` в `scripts/check.ts`; включение литералов `iso.ts` в version-consistency проверку (см. N1, N2).
- По усмотрению Delivery: SHA-пины actions в `release.yml` (N4), выровнять списки хостовых пакетов setup/release (N5).

## Decision

pending
