# Phase Report

- Pass: pass-01
- Phase: 3/41 — Foundation: Core Scope & Critical Journeys
- Slug: foundation-core-scope-critical-journeys
- Wave: Wave 1: Foundation
- Baseline commit: b2e51fe32985788bea142374830b8ded5f8a6610943b07fac6e61776eb65a68b
- Date: 2026-12-12
- Agent session: ses_d96345e16ffeRuv7aJwVT9FvBu
- Verdict: BLOCKED
- Files changed by reviewer: none (orchestrator verifies with `git status`)

## Blockers

### B1. Второй install-journey (online/script) рекламируется как основной, но не специфицирован в SPEC/ADR и не может выполниться на заявленном профиле

- Evidence: `README.md:18-22,45-59` и `docs/index.html:58-61` подают `curl … | sudo bash` как готовый путь установки поверх Ubuntu; при этом `install-online.sh:19` — пустой `TARBALL_SHA256`, `install-online.sh:35-38` отказывает без пина («no pinned tarball checksum»); сам скрипт обосновывает python3-загрузку тем, что «stock Ubuntu Desktop ships it, but not curl» (`install-online.sh:46-49`), то есть входная curl-команда на целевом профиле не стартует. В SPEC/ADR online-путь отсутствует: приёмка MVP определена только как installable ISO в VM (`SPEC.md:113-115`, `ADR.md:16` — install.sh для чистой Ubuntu), а `STEP.md:146-147` относит установку пина к «Remaining before first publication». Дополнительно рекламируемый URL раздаёт вторую копию скрипта `docs/install.sh` (идентична `install-online.sh`, проверено diff); runbook пинит только `install-online.sh` (`RELEASE.md:43-47`), а `scripts/check.ts:15,77-78` не включает `docs/install.sh` ни в ShellCheck-список, ни в проверку версии/пинов — гейт равенства копий отсутствует.
- Impact: критический first-run путь из TL;DR/сайта гарантированно завершается отказом (fail-closed, без частичного применения) либо вообще не запускается без curl; релизный процесс может запинить одну копию, оставив сайт-вариант нерабочим незамеченным. При этом post-MVP обновленческая архитектура уже опирается на этот путь: «Until then updates ride the idempotent online installer rerun» (`STEP.md:152-153`), то есть неопределённый/нерабочий journey искажает последующие решения по обновлениям и релизу.
- Recommendation: без расширения scope — либо понизить one-liner в README/на сайте до явно «not yet published» (как уже сказано в `README.md:33`) до публикации, либо завершить существующий процесс: генерировать/синхронизировать `docs/install.sh` из `install-online.sh` с гейтом равенства в `npm run check`, дать входную команду, работающую на заявленном curl-less профиле (или явно указать curl как предпосылку), и отразить статус пути в SPEC/ADR по процессу из AGENTS.md (сначала решение, потом SPEC).

## Non-blockers

### N1. SPEC не отражает принятое исключение по tag-only CI/релизной автоматизации

- Evidence: `SPEC.md:105` — «without a custom framework or CI/CD», `SPEC.md:121` ставит release infrastructure после MVP; против этого `ADR.md:74-75` (ADR-070/071) разрешает tag-triggered релиз, `.github/workflows/release.yml:18-20` реализован, а абзац опций в `PLAN.md:131` всё ещё описывает self-hosted как выбранный раннер и нерепро essential тарбол (хотя в том же абзаце ниже — «Reproducible source tarball implemented»).
- Note: исключение уже записано в ADR, workflow ему следует; риск только в том, что читающий SPEC позже сочтёт релизный пайплайн внескоупным экспериментом. Документационная синхронизация SPEC §10/§13 и PLAN-опций.

### N2. PLAN устаревший раздел про DOS-алиасы противоречит поставленному состоянию

- Evidence: `PLAN.md:101-103` — «Discuss … later … Aliases, wrappers, and DOS emulation are outside current work»; фактически `PLAN.md:210-212,215` фиксирует поставленные алиасы (`dir`, `del`, `cls`, `netstat` …) с verify-гейтами, `README.md:28` и `docs/index.html:74` их рекламируют, тесты их покрывают; при этом нормативный список `SPEC.md:84-93` / `ADR.md:38` уже, чем поставленный набор.
- Note: алиасы малы, shipped и загейчены, вреда архитектуре сейчас нет — нужен только выбор источника правды (обновить план/секцию и SPEC §8 либо рекламируемое сузить).

### N3. Формулировка про Proton в таблице SPEC шире принятой MVP-фактологии

- Evidence: `SPEC.md:69` — EXE «Double-click with Wine or Proton» при `SPEC.md:65` «Defer Proton/game integration» и `ADR.md:33,66` (ADR-029/062: WineHQ сейчас, Proton-тестирование отложено).
- Note: текстовый абзац проясняет отсрочку, таблица читается двусмысленно; правка одной строки таблицы («Wine» для MVP) снимает двусмысленность.

### N4. Отложенная pre-release приёмка — внешнее условие, не блокер

- Evidence: `STEP.md:202-208` — pending: manual GUI installer click-through, Live visual check, real EXE/MSI trials, physical shortcut recheck; `SPEC.md:105` допускает backend invocation до MVP.
- Note: визуальная VM-проверка и реальные EXE/MSI-прогоны в этом ревью недоступны и по решению отложены до pre-release (`PLAN.md:83-85`) — одной строкой: не хватает VM/visual и реальных Windows-приложений; блокером не является.

### N5. Enhanced-secureboot вариант ISO остаётся стоковым Ubuntu без добавлений BOSS

- Evidence: `PLAN.md:33` — Wine-интеграция только в minimal/standard/Live, enhanced-secureboot «remains the original Ubuntu environment»; `scripts/media.py:64-71,83-84` сохраняет эти слои неизменными; `README.md:61-65` фиксирует ограничение картинки установщика/App Center.
- Note: задокументированное ограничение объёма варианта (ADR-047-стиль: stock-замена с явной оговоркой), обычный GRUB-путь BOSS это не затрагивает; риск — пользователь Secure Boot-варианта не получит BOSS-окружение, что в SPEC §12 не оговорено.

## Checked

- `ADR.md` (все ADR-001–071) и `SPEC.md` (§1–14) целиком; `PLAN.md`: workflow, milestones, smoke tests, engineering notes, USB, approaches, shortcut rollout, decision history.
- `README.md`, `STEP.md`, `RELEASE.md`, `CHANGELOG.md` — заявленные journey, релизный процесс, отложенные пункты.
- Установка/обновление: `install-online.sh`, `docs/install.sh`, `docs/index.html`, `install.sh` (grep по `--live`/online), `scripts/check.ts`, `scripts/package-source.sh` (через grep).
- Релиз: `.github/workflows/release.yml`, ADR-070/071 против SPEC §10/§13 и `PLAN.md:131`.
- Совместимость: `tests/windows-smoke.test.ts`, `overlay/usr/share/applications/bogdanov-wine.desktop`, SPEC §7/§12, ADR-052/062.
- Варианты ISO: `scripts/media.py:50-109` (enhanced-secureboot, pruning), `PLAN.md:33,217,220`.
- Поиск устаревших экспериментов: grep по `TODO|FIXME|pending|defer|experiment|obsolete|PoC|superseded` по md/ts/sh/json вне исключённых каталогов; объект вне MVP от product-пути (theme VM 9p `PLAN.md:57-64`, `scripts/boss-watch.ts`, `scripts/vm-scenes.ts` — помечены dev-only, в ISO не попадают).

## Not applicable

- Веб-аккаунты/авторизация/финансовые потоки: продукта-веба нет, регистрация опциональна, телеметрии нет (`SPEC.md:111`, ADR-043); статичный сайт в `docs/` рассмотрен только как поверхность install-journey.
- USB-команды проекта (`flash`/`install`): явно post-MVP (`SPEC.md:119`, ADR-053, `PLAN.md:105-114`); ручная запись ISO стандартным инструментом из README — не проектный journey MVP и в блокеры не выносилась.
- Матрица совместимости третьих приложений и Proton/игровой стек: прямо отложены (`SPEC.md:105`, ADR-052/062); в scope этой фазы только когерентность заявленных journey, не полнота совместимости.
- Мобильные/респонсивные клиентские сценарии: репозиторий — сборщик ISO + хост-CLI + desktop overlay, клиентского приложения нет (`git ls-files`).

## Tool findings

- `git status --porcelain` → только `?? review/` (грязь вне `review/` отсутствует, вердикт выносим); `git rev-parse HEAD` → `b2e51fe32985788bea142374830b8ded5f8a6610943b07fac6e61776eb65a68b` (совпадает с baseline).
- `diff install-online.sh docs/install.sh` → identical.
- `npm test` → 24/24 pass (включая EXE/MSI forwarding probes и alias-тесты).
- `npm run typecheck` → exit 0.
- `npm run check` → FAIL только на отсутствующих в окружении ревьюера инструментах: `shellcheck missing`, `pyflakes missing` («Run npm run setup»); typescript, biome, tests, release version consistency, desktop entries — ok. Это состояние окружения ревьюера, не находка по коду.

## Recommendations

- B1: привести online-journey к одному состоянию до его рекламирования — единый источник скрипта (`docs/install.sh` генерируется из `install-online.sh` либо наоборот) + проверка равенства в `npm run check`; входная команда для curl-less профиля Ubuntu Desktop 26.04 (python3-вариант либо явная предпосылка curl); статус пути (MVP или not-yet-published) зафиксировать в ADR → SPEC §3/§12, а в README/на сайте до публикации пина — честная пометка недоступности.
- N1: внести в SPEC §10/§13 узкое исключение ADR-070/071 (tag-only, без PR-CI) и актуализировать абзац опций `PLAN.md:131`.
- N2: удалить/переписать `PLAN.md:101-103` под поставленное состояние и согласовать список алиасов с SPEC §8.
- N3: в таблице SPEC §7 для MVP оставить «Wine», Proton вынести в отложенное.
- N5: одной строкой в SPEC §12/§10 оговорить, что enhanced-secureboot вариант остаётся стоковым.

## Decision

pending
