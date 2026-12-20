# Phase Report

- Pass: pass-01
- Phase: 23/41 — Verification: Static Analysis & Formatting
- Slug: verification-static-analysis-formatting
- Wave: Wave 5: Verification
- Baseline commit: b2e51fe32985788bea142374830b8ded5f8a6610943b07fac6e61776eb65a68b
- Date: 2026-12-12
- Agent session: ses_d95ec6e18ffedJlMvGj4Vur4kG
- Verdict: PASS
- Files changed by reviewer: none (orchestrator verifies with `git status`)

## Blockers

Нет.

## Non-blockers

### N1. `lock-panel.js` и dev-loader вне всех статических проверок

- Evidence: `tests/boss-extension.test.ts:13-22` — parse-проверка (`node --check`) есть только для `extension.js`; `extensions/boss@bogdanov-os/extension.js:16` импортирует `./lock-panel.js`, но этот файл (247 строк) не парсится ни одним тестом, а `biome.json:4` и `tsconfig.json:14` покрывают только `scripts/**/*.ts` и `tests/**/*.ts`. `scripts/boss-dev-loader.js` (174 строки, dev-only) — аналогично вне проверок.
- Note: дефекта сейчас нет — все три JS-файла проходят `node --check` (см. Tool findings); это латентный риск пропуска синтаксической ошибки до живого GNOME Shell, а не доказанный вред. Дешёвое исправление в существующем паттерне — расширить parse-тест на `lock-panel.js` (и dev-loader), без новых инструментов: Biome/tsc для GJS (`gi://`-импорты, глобалы шелла) дрались бы с фреймворком, что угол прямо запрещает.

### N2. Formatter и organize-imports намеренно выключены; стиль держится вручную

- Evidence: `biome.json:12-17` — `"formatter": {"enabled": false}`, `"assist": {"enabled": false}`; в `package.json:19-38` нет отдельных `lint`/`format`-скриптов — только агрегатный `check`/`typecheck`/`test`. Стиль вместо этого задаёт `.editorconfig:1-14` (2 пробела, LF, final newline; Python — 4).
- Note: текущая кодовая база этому ручному стилю соответствует — в TS/PY/JS нет табов, trailing whitespace и пропущенных финальных переводов строки (см. Tool findings); `node:`-импорты отсортированы, а локальные в `scripts/cli.ts:1-9` идут семантическим порядком. Включение Biome formatter/assist «по умолчанию» (tab, lineWidth 80, двойные кавычки) означало бы массовый churn: фактический диалект — одинарные кавычки, 2 пробела и длинные строки (напр. `scripts/check.ts:15`, десятки строк >100 символов в `scripts/verify.ts`). Это осознанный trade-off в духе «без style churn», а не пробел гейта: lint-пресет recommended + строгий tsc работают. Рекомендация — зафиксировать deferral в PLAN (или позже настроить formatter под существующий диалект); блокером не является. Микро-иллюстрация того же: сам `biome.json` отформатирован табами вопреки `.editorconfig`.

### N3. ShellCheck и pyflakes отсутствуют в окружении ревью

- Evidence: `scripts/check.ts:62-72` — шаги `shellcheck` и `python (pyflakes + compile)` падают с подсказкой `Run npm run setup` при отсутствии бинарей (fail-closed, не skip — `scripts/check.ts:6-7`).
- Note: внешнее условие, одна строка: на ревью-хосте нет `shellcheck`/`pyflakes3`, поэтому полный `npm run check` не зелёный (см. Tool findings); эквиваленты `bash -n` (все скрипты) и Python compile-read проходят. Нужен хост после `npm run setup` (PLAN.md:225).

## Checked

- `ADR.md` (ADR-040/041/050/067 — smoke-тесты, без CI/CD, dev-only TS), `SPEC.md` §10/§14, `PLAN.md:17,200-201,225` — заявленный набор гейта: tsc strict, Biome lint (recommended), тесты, ShellCheck, pyflakes+compile, desktop-entry validation; никакого git-hook по решению пользователя.
- `package.json:19-44` — скрипты и devDependencies (`@biomejs/biome`, `typescript`, `@types/node`; рантайм-зависимостей нет).
- `tsconfig.json:1-16` — `strict: true`, NodeNext, include только `scripts/**` и `tests/**`.
- `biome.json:1-18` — lint включён (preset recommended), formatter и assist выключены, includes только TS-зоны.
- `.editorconfig`, `.gitattributes`, `.gitignore` — базовые правила формата без конкуренции с инструментами.
- `scripts/check.ts` целиком — все шаги гейта, явные пути для Biome (мимо git-ignored `work/`), fail при отсутствии инструментов.
- Поиск конкурирующих конфигов по трекнутым файлам (`git ls-files`): нет prettier/eslint/ruff/flake8/shfmt/pyproject/.shellcheckrc — единственный линтер TS — Biome, единственный форматтер де-факто — EditorConfig; конфликтов инструментов нет.
- `tests/boss-extension.test.ts`, `scripts/boss-dev-loader.js`, импорты `extensions/boss@bogdanov-os/extension.js:1-16` — покрытие GJS-кода.
- Shell-скрипты: список в `scripts/check.ts:15` (7 файлов) против 8 трекнутых `.sh` — расхождение объяснено: `docs/install.sh` — симлинк (mode 120000) на `install-online.sh`, который в списке есть; дрейфа копий нет.
- Inline-исключения ShellCheck точечные и обоснованные: `install.sh:39` и `scripts/rootfs.sh:126` (SC2016), `install-online.sh:25` (SC1091).
- `.github/workflows/release.yml:87-90` — релизный прогон делает `npm ci` и `npm run check` (гейт достижим в релизном пути по ADR-070/071).
- Стиль: grep по табам/trailing whitespace/финальным переводам строки в TS/PY/JS; awk-подсчёт строк >100 символов в TS.

## Not applicable

- Конфликты веб-фреймворковых линтеров/форматтеров (ESLint/Prettier и плагины): веб-приложения нет, один Biome + tsc, сравнивать и мирить нечего.
- Импорт-плагины уровня `eslint-plugin-import`: TS ESM NodeNext и `gi://`-импорты GJS вне их модели; organize-imports осознанно выключен (N2).
- CSS/HTML-линтеры для веб-UI: стили расширения — GNOME Shell CSS (`extensions/boss@bogdanov-os/stylesheet*.css`), загружается через St Theme без build-пайплайна; новый инструмент противоречил бы KISS/ADR-067 без доказанной нужды.
- PR-CI форматирования и pre-commit hooks: ADR-041 (без CI/CD), ADR-070/071 (только tag-релиз), PLAN.md:225 (git hook отклонён пользователем) — гейт вместо этого в build preflight и релизном workflow.

## Tool findings

- `git status --porcelain` — только `?? review/`; `git rev-parse HEAD` = baseline `b2e51fe…`. Дерево вне `review/` чисто, вердикт вынесен.
- `npm run typecheck` — exit 0.
- `npm run check` — tsc ok; Biome lint ok («Checked 17 files. No fixes applied»); тесты 24/24 pass; desktop entries ok; release version consistency ok; FAIL `shellcheck` и FAIL `python (pyflakes + compile)` — бинари отсутствуют на хосте (подсказка `Run npm run setup`); общий exit 1.
- Read-only эквиваленты: `bash -n` — OK по всем 8 shell-скриптам (включая `docs/install.sh`); Python compile in-memory для `scripts/media.py`, `scripts/delta.py` — OK; `node --check` — OK для `extension.js`, `lock-panel.js`, `scripts/boss-dev-loader.js`.
- `./node_modules/.bin/biome lint scripts tests` — чисто, 17 файлов.
- Проба `biome format` — 0 файлов обработано (formatter disabled в конфиге); количественная оценка churn не делалась.
- Grep-проверки стиля: табов, trailing whitespace и отсутствующих финальных переводов строки в `scripts/*.ts`, `tests/*.ts`, `scripts/*.py`, extension JS не найдено; конкурирующих tracked-конфигов форматтеров/линтеров не найдено (только `.editorconfig` и `biome.json`).

## Recommendations

- Расширить parse-тест в `tests/boss-extension.test.ts:13-22` на `lock-panel.js` (и, при желании, `scripts/boss-dev-loader.js`) — тем же копированием в `.mjs` + `node --check`; новых зависимостей не требуется.
- Зафиксировать в PLAN явное deferral formatter/assist (N2) либо после MVP настроить Biome formatter под существующий диалект (single quotes, space/2, широкий lineWidth) одним осознанным churn-прогоном — не включать дефолты.
- Подтвердить, что в окружении релизного runner есть `shellcheck` и `pyflakes3`: `npm run check` падает закрыто при их отсутствии (`scripts/check.ts:62-72`), и релизный workflow их требует (`.github/workflows/release.yml:90`).
- Опционально при будущем включении formatter: добавить `lint`/`format:check` npm-скрипты-алиасы Biome для discoverability (сейчас единственный вход — `npm run check`, задокументирован в PLAN.md:17).

## Decision

pending
