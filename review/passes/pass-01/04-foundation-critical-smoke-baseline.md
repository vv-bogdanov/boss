# Phase Report

- Pass: pass-01
- Phase: 4/41 — Foundation: Critical Smoke Baseline
- Slug: foundation-critical-smoke-baseline
- Wave: Wave 1: Foundation
- Baseline commit: b2e51fe32985788bea142374830b8ded5f8a6610943b07fac6e61776eb65a68b
- Date: 2026-12-12
- Agent session: ses_d9631d8c8ffeaXSXH7efHS4qsQ
- Verdict: PASS
- Files changed by reviewer: none

## Blockers

Нет.

## Non-blockers

### N1. Host CLI entrypoint не покрыт ни одним тестом сьюта

- Evidence: `scripts/cli.ts:51-94` — dispatch (`command = 'doctor'` по умолчанию, `default: Unknown command`, `process.exitCode = 1`); в `tests/` нет ни одной ссылки на `cli.ts` (проверено grep), `tests/unit.test.ts:4-6` импортирует функции из `common.ts`/`qmp.ts`/`vm.ts` напрямую в обход entrypoint.
- Note: текущее поведение корректно (ручная проба, см. Tool findings), доказанного вреда нет, а ADR-052 (`ADR.md:56`) ограничивает pre-MVP покрытие двумя smoke-тестами — поэтому non-blocker, а не blocker. Одно black-box утверждение «unknown command → exit 1 + сообщение» закрыло бы startup+failure entrypoint за три строки без новых зависимостей.

### N2. Реальный запуск Wine и загрузка гостевой ОС в smoke baseline не входят

- Evidence: `tests/windows-smoke.test.ts:21-29` подменяет `wine` fake-probe на PATH и проверяет только backend invocation; `SPEC.md:105` и `ADR.md:56` (ADR-052) прямо признают backend invocation check достаточным до MVP, реальные EXE/MSI-прогоны и финальная Live/installed приёмка отложены до pre-release (`PLAN.md:83-85`).
- Note: внешнее условие — нужна VM/QEMU-KVM среда с собранным ISO; отсутствие на текущем этапе не blocker по ADR-052.

### N3. Два теста условно пропускаются в зависимости от окружения

- Evidence: `tests/boss-extension.test.ts:28-30` — pack-тест `skip`, если нет `gnome-extensions`; `tests/unit.test.ts:68,74` — failure-path тесты отказа install-скриптов пропускаются при запуске от root.
- Note: в проверяющем окружении пропусков не было (24 pass / 0 skipped), риск только на других хостах; вред не доказан.

### N4. `npm run check` на проверяющем хосте не проходит целиком из-за отсутствующих host-tools

- Evidence: `scripts/check.ts:63,69` — shellcheck/pyflakes отсутствуют, гейт честно падает с подсказкой `Run npm run setup` вместо skip.
- Note: внешнее условие окружения ревьюера; tsc, Biome, тесты, version consistency и desktop entries при этом ok.

## Checked

- `review/context.md`, `review/templates/phase-report.md`, `review/phases.yaml:20-24` (формулировка угла).
- ADR по теме: `ADR.md:44` (ADR-040), `ADR.md:45` (ADR-041), `ADR.md:54` (ADR-050), `ADR.md:56` (ADR-052), `ADR.md:66` (ADR-062); SPEC §3 (`SPEC.md:17`), §10 (`SPEC.md:105`), §12 (`SPEC.md:115`); `PLAN.md:21,81-85`.
- Все тесты: `tests/windows-smoke.test.ts` (happy path + side effect: EXE/MSI → `wine start /unix` с путём, содержащим пробел и кириллицу, `tests/windows-smoke.test.ts:13-29`; Exec берётся из реального `overlay/usr/share/applications/bogdanov-wine.desktop:5-6`), `tests/unit.test.ts` (failure paths: `tests/unit.test.ts:14-18,68-78`), `tests/boss-extension.test.ts` (startup-adjacent: parse/schema/pack, `tests/boss-extension.test.ts:13-36`), `tests/delta.test.ts` (side effects на ФС, `tests/delta.test.ts:27-44`), `tests/run-dialog.test.ts`, `tests/ui-icons.test.ts`.
- Гейт перед структурными изменениями: `scripts/check.ts:57-60` запускает все `tests/*.test.ts`; build preflight блокируется при падении проверок (`scripts/cli.ts:25-28`).

## Not applicable

- Реальная загрузка Live/installed ОС и визуальная приёмка — вне baseline по ADR-052, отложены до pre-release (`PLAN.md:85`); backend invocation contract признан достаточной заменой (`SPEC.md:105`).
- HTTP/auth/DB smoke journeys: у продукта нет сервера, БД и авторизации (host CLI + сборщик ISO); custom test server запрещён ADR-041 (`ADR.md:45`).

## Tool findings

- `git status --porcelain` → только `?? review/`; `git rev-parse HEAD` → `b2e51fe…` (совпадает с baseline, дерево вне `review/` чисто).
- `npm test` → 24 pass, 0 fail, 0 skipped, ~2.8 c (включая `EXE/MSI is forwarded to Wine (probe)`).
- `npm run typecheck` → exit 0.
- `npm run check` → exit 1 только по `shellcheck missing` и `pyflakes missing`; typescript/biome/tests/release-version/desktop-entries — ok.
- `node scripts/cli.ts definitely-unknown-smoke-cmd` → `ERROR: Unknown command: definitely-unknown-smoke-cmd`, exit 1 (ручная проба entrypoint; в сьюте такого теста нет — см. N1).
- `grep -rn "cli.ts" tests/` → нет совпадений.

## Recommendations

- Добавить один black-box тест entrypoint: spawn `node scripts/cli.ts <unknown>` → exit 1 и `/Unknown command/` в stderr (закрывает startup+failure CLI, без новых зависимостей и без требования KVM/host-tools).
- Не расширять покрытие шире ADR-052 до MVP; реальные Wine-прогоны и VM-приёмку оставить запланированному pre-release гейту (`PLAN.md:83-85`).

## Decision

pending
