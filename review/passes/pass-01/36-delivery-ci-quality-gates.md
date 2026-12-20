# Phase Report

- Pass: pass-01
- Phase: 36/41 — Delivery: CI Quality Gates
- Slug: delivery-ci-quality-gates
- Wave: Wave 9: Delivery
- Baseline commit: b2e51fe32985788bea142374830b8ded5f8a6610943b07fac6e61776eb65a68b
- Date: 2026-12-12
- Agent session: ses_d95c7aabaffeDfPnpetOXTFn5o
- Verdict: PASS
- Files changed by reviewer: none (orchestrator verifies with `git status`)

## Blockers

Нет.

## Non-blockers

### N1. Перед прямым push в `main` автоматики нет — гейт срабатывает только на теге/сборке

- Evidence: `.github/workflows/release.yml:18-21` — единственный workflow запускается по `push` тегов `v*` и `workflow_dispatch`; `.github/workflows/release.yml:7-9` — «nothing runs on pull requests»; `CONTRIBUTING.md:3-5` — PR не принимаются; `PLAN.md:225` — принятое решение «blocking preflight, no git hook»; `ADR.md:45` (ADR-041) и `ADR.md:74` (ADR-070, tag-only, «General CI/PR automation stays out»)
- Note: это принятая модель (maintainer-only, прямые коммиты), а не пропуск: перед релизом тот же `npm run check` запускается автоматически (`release.yml:89-90`), локальная сборка блокируется preflight (`scripts/cli.ts:25-28`, `scripts/cli.ts:66`), а `RELEASE.md:35-36` и `RELEASE.md:40` требуют зелёный check ручным шагом freeze перед тегом. Остаточный риск — красный `main` может остаться незамеченным до попытки тега/сборки; триггер пересмотра ADR-041 — появление внешних контрибьюторов/PR.

### N2. `npm audit` и secret-scan не автоматизированы перед релизом

- Evidence: `PLAN.md:191-192` — «Quarterly manual `npm audit` review; Dependabot PRs are declined»; в `scripts/check.ts:31-93` audit-шага нет; `package.json:39-43` — всего 3 dev-зависимости (typescript, @biomejs/biome, @types/node), runtime-зависимостей ноль; `RELEASE.md:68` — CodeQL/Dependabot alerts упомянуты только как «watch» (настройки вне репо)
- Note: ручной ежеквартальный audit — принятое решение; `npm ci` в CI (`release.yml:86-87`) всё равно сверяет lockfile. Риск низкий при нулевых runtime-зависимостях; сохранение quarterly-процедуры достаточно, автоматический audit-шаг — опция, не пробел.

### N3. Тест упаковки расширения молча пропускается без `gnome-extensions`

- Evidence: `tests/boss-extension.test.ts:28-30` — `skip: !hasGnomeExtensions`; hosted-подготовка (`release.yml:61-65`) ставит хост-тулзы сборки, но не `gnome-shell`/`gnome-extensions`
- Note: если на hosted-образе бинаря нет, этот один тест из 24 в CI тихо скипается, хотя локально выполняется (локально `skipped 0`); остальные проверки расширения (парсинг модуля, компиляция схем — `tests/boss-extension.test.ts:13-26`) безусловны, а сборка компилирует схемы в chroot (`scripts/ui.sh:136`). Условный риск неравномерного покрытия по раннерам; минимально лечится установкой пакета в hosted-подготовку либо падением на skip в CI.

### N4. `workflow_dispatch` с ветки умирает на version-шаге до запуска проверок

- Evidence: `release.yml:67-75` — шаг без условия сравнивает `v$version` из `package.json` с `$GITHUB_REF_NAME`; при dispatch с ветки (например `main`) это сравнение всегда ложно, и job падает до `npm ci`/`npm run check`
- Note: fail-closed с понятной ошибкой, основной tag-путь не затронут; dispatch фактически пригоден только с тега. Стоит одной строкой уточнить это в комментарии workflow (`release.yml:1-11`), чтобы dispatch не воспринимался как branch dry-run гейт.

### N5. Настройки GitHub вне репозитория локально не верифицируются

- Evidence: `RELEASE.md:13-14` и `RELEASE.md:78-81` утверждают tag-ruleset, `RELEASE.md:68` — CodeQL/Dependabot alerts, `release.yml:38` — self-hosted runner с системными лейблами; ничего из этого не лежит в репозитории
- Note: не хватает подтверждения настроек репо/раннеров (ruleset на теги, branch protection, включённые CodeQL/Dependabot, регистрация runner'а `bogdanov`). При их отсутствии остаётся только то, что enforce'ит сам workflow (version- и disk-гарды, `release.yml:67-84`).

## Checked

- Единственный CI-воркфлоу репозитория: `.github/workflows/release.yml` (триггер tag-only + dispatch, осознанное отсутствие PR-триггеров — ADR-070); иных workflow, хуков (pre-commit/husky/lefthook) в трекируемых файлах нет.
- Порядок релизного гейта: checkout → setup-node по `.nvmrc` с npm-кэшем (`release.yml:41-46`) → hosted-prep: очистка диска и apt-тулзы (`release.yml:54-65`) → version-гард (`release.yml:67-75`) → disk-гард ≥80 GB (`release.yml:77-84`) → `npm ci` (`release.yml:86-87`) → `npm run check` (`release.yml:89-90`) → `npm run build` (`release.yml:92-93`) → `verify` (`release.yml:95-96`) → `package:source` и сверка pinned SHA-256 (`release.yml:98-115`) → draft-релиз только после всего (`release.yml:143-154`). Падение любого шага останавливает job до публикации; `concurrency.cancel-in-progress: false` (`release.yml:32-34`) корректно запрещает отмену длинной релизной сборки.
- Состав стабильных проверок `scripts/check.ts:31-93`: `tsc --strict` (`tsconfig.json:7-8`), Biome lint по явным путям `scripts tests` (`scripts/check.ts:49-55`, конфиг `biome.json:6-11` — только recommended preset), тесты node --test (`scripts/check.ts:57-60`), ShellCheck по всем shell-скриптам, pyflakes+compile python-хелперов, release-version consistency (`package.json` ↔ `install-online.sh` ↔ overlay `release.txt`), `desktop-file-validate` по overlay-entries. Все шаги выполняются даже при падении одного (агрегация `scripts/check.ts:33-41`, итоговый throw `:91`), отсутствующие инструменты — жёсткая ошибка с подсказкой `npm run setup`, а не молчаливый пропуск (`scripts/check.ts:45`, `:51`, `:63`, `:69`, `:84`).
- Двойной запуск check в релизе (явный шаг `release.yml:90` + preflight внутри `build`, `scripts/cli.ts:27`) — осознанная защита прямого пути `npm run build`; при локально измеренных ~4 c дубль пренебрежим на фоне ISO-сборки.
- Инсталляционная согласованность: Node из `.nvmrc` (24.21.0) удовлетворяет `engines` (`package.json:16-18`), `npm ci` в CI работает с трекинутым `package-lock.json`, кэш npm включён (`release.yml:46`); hosted apt-список (`release.yml:65`) покрывает бинари, нужные check (shellcheck, pyflakes3, desktop-file-utils), а список `npm run setup` (`scripts/cli.ts:11`) — их локальный источник. Self-hosted путь пропускает установки (`release.yml:52-53`), но отсутствующий инструмент валит check fail-closed, а не пропускается.
- Скорость и минимальность: весь check локально ~4 c (тесты 24/24 за ~2.7 c, typecheck ~0.9 c, Biome — 17 файлов) против минутной/часовой ISO-сборки; конфигурация — один workflow, `scripts/check.ts`, `biome.json` (18 строк), `tsconfig.json` (16 строк), `.editorconfig` — без матриц, сервисов и кастомных фреймворков, как требуют ADR-041/ADR-050.
- Соответствие документации процессу: `RELEASE.md:50-55` описывает ту же последовательность, что в workflow; `PLAN.md:17` и `PLAN.md:225` совпадают с фактическим составом check.

## Not applicable

- PR-гейты, required status checks и merge queue — неприменимы: PR не принимаются (`CONTRIBUTING.md:3-5`), а tag-only автоматика прямо зафиксирована ADR-070/071 (`ADR.md:74-75`) при сохраняющемся ADR-041 как базовом правиле; роль «гейта перед слиянием» здесь выполняют freeze-check (`RELEASE.md:40`), build-preflight и tag-гейт.
- Автоматическое форматирование — не является проверяемой константой проекта: `biome.json:12-14` явно отключает formatter и assist, check запускает только lint (`scripts/check.ts:54`); стиль держится на `.editorconfig:3-13` (LF, финальный newline, отступы) и lint-правилах. Включение форматтера не требуется для гейта и грозило бы churn'ом.
- Визуальная VM-приёмка и реальные EXE/MSI-прогоны как CI-шаги — по дизайну ручные pre-tag пункты (`RELEASE.md:22-36`), SPEC §10 требует их в VM, а не в CI (`SPEC.md:103-107`); workflow автоматически гоняет только статический check, сборку ISO и post-build verify, что соответствует принятому разделению.
- Мульти-ОС/мультиматричная CI — неприменима: единственная целевая платформа Ubuntu 26.04 amd64 (SPEC §1–2), workflow жёстко нацелен на `ubuntu-26.04` (`release.yml:38`).

## Tool findings

- `git status --porcelain` — только `?? review/` (исключён из ревью); трекируемый diff пуст. `git rev-parse HEAD` = `b2e51fe32985788bea142374830b8ded5f8a6610943b07fac6e61776eb65a68b` — совпадает с baseline, дерево вне `review/` чисто, вердикт вынесен.
- `git ls-files` по `.github/` — только `workflows/release.yml` и два issue-template; трекируемых хуков/линтер-конфигов сверх `biome.json`, `tsconfig.json`, `.editorconfig` нет.
- `npm test` — 24 теста, 24 pass, 0 fail, 0 skipped, ~2.8 c (все 6 файлов `tests/*.test.ts`).
- `npm run typecheck` — exit 0, ~0.9 c.
- `npm run check` — ~3.7 c; шаги typescript, biome lint, tests, release-version consistency, desktop entries — ok; `FAIL shellcheck: shellcheck missing` и `FAIL python (pyflakes + compile): pyflakes missing` — бинарей нет на этом хосте (setup не запускался, запрещён условиями ревью), шаги корректно fail-closed с подсказкой `npm run setup` и агрегированным exit 1. В hosted CI оба пакета ставятся (`release.yml:65`), локально их ставит `npm run setup` (`scripts/cli.ts:11`); зелёность именно этих двух шагов на baseline в данном окружении не подтверждена и не опровергнута.
- `grep` подтверждений: `biome format` нигде не вызывается; `npm audit` встречается только в `PLAN.md:191` как ручная квартальная процедура; триггер `pull_request` в workflow отсутствует.

## Recommendations

- При появлении внешних контрибьюторов или принятии PR — пересмотреть ADR-041 узким изменением по образцу ADR-070: один job `npm ci && npm run check` на PR (без сборки ISO), что сохранит быстрый фидбэк; до этого триггера менять модель не требуется.
- Закрыть N3 минимально: добавить пакет с `gnome-extensions` в hosted apt-список (`release.yml:65`) либо падать на skip этого теста в CI-окружении.
- Одной строкой в шапке `release.yml` зафиксировать, что `workflow_dispatch` запускается с тега (см. N4), если branch dry-run не планируется.
- Оставить quarterly `npm audit` как есть (N2) либо, при желании нулевого трения, добавить `npm audit` одним шагом перед check в release workflow — текущего доказанного вреда отсутствие шага не наносит.
- Подтвердить вне репозитория настройки из N5 (tag-ruleset, CodeQL/Dependabot, регистрация self-hosted runner) и при необходимости отразить их статус в `RELEASE.md`.

## Decision

pending
