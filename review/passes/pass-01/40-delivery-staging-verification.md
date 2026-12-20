# Phase Report

- Pass: pass-01
- Phase: 40/41 — Delivery: Staging Verification
- Slug: delivery-staging-verification
- Wave: Wave 9: Delivery
- Baseline commit: b2e51fe32985788bea142374830b8ded5f8a6610943b07fac6e61776eb65a68b
- Date: 2026-12-12
- Agent session: ses_d95bd6205ffem5AQlr6U9nmKqD
- Verdict: PASS
- Files changed by reviewer: none (orchestrator verifies with `git status`)

## Blockers

Нет.

## Non-blockers

### N1. Smoke в RELEASE.md тестирует не тот URL, что рекламируется пользователям, а Pages-копия install.sh не связана гейтом

- Evidence: `docs/index.html:60` и `README.md:21` ведут пользователя на `https://vv-bogdanov.github.io/boss/install.sh`, но шаг smoke в `RELEASE.md:63-66` качает скрипт с `raw.githubusercontent.com/.../<tag>/install-online.sh`; `docs/install.sh` — полная копия `install-online.sh` (сейчас байт-в-байт идентична, см. Tool findings), а гейт в `scripts/check.ts:74-81` проверяет только `install-online.sh`.
- Note: при будущем бампе версии/пина правка только одного файла молча разойдётся; вреда сейчас нет — копии идентичны, а пустой пин tarball завершает установку отказом (`install-online.sh:35-38`), поэтому это риск procedure, а не дефект выпуска.

### N2. Финальная VM-приёмка ещё не выполнена (manual GUI installer, Live visual, реальные EXE/MSI, перепроверка шорткатов)

- Evidence: `STEP.md:202-208`, `RELEASE.md:24-28`; отсрочка зафиксирована пользователем в `PLAN.md:83-85`, а backend-проверка передачи EXE/MSI в Wine признана достаточным smoke до MVP (`SPEC.md:105`, ADR-052 в `ADR.md:56`).
- Note: не хватает визуального VM-прогона и реальных EXE/MSI — внешние условия (в этом проходе `vm:*` запрещены); гейты в `RELEASE.md:20-36` не дают тегировать релиз до закрытия пунктов.

### N3. Внешнее размещение ISO (Cloudflare R2) не подключено; ISO живёт только как 7-дневный workflow artifact

- Evidence: `RELEASE.md:32-34`, `RELEASE.md:58`, `.github/workflows/release.yml:135-141`.
- Note: не хватает R2 bucket/кредов хостинга — внешнее условие; процедура публикации R2 и rollback описаны (`RELEASE.md:56-66`, `RELEASE.md:70-81`), отсутствует только внешняя среда.

### N4. `npm run check` в среде ревьюера неполон: нет shellcheck/pyflakes на хосте

- Evidence: `scripts/check.ts:62-72` — отсутствующие инструменты вызывают FAIL с подсказкой `npm run setup`, а не пропускаются.
- Note: не хватает provisioned-хоста (`npm ci && npm run setup`); это условие среды, а не дефект кода на baseline (см. Tool findings).

### N5. Нет пользовательского rollback/uninstall для live-установки; описан только publisher-side rollback релиза

- Evidence: `RELEASE.md:70-81` покрывает draft/unpublish/R2/re-pin предыдущего tarball; обратного пути для уже применившей install.sh машины в документации нет, хотя install.sh резервирует пользовательские файлы и перезаписывает только managed-пути (`install.sh:51-54`).
- Note: основной путь — ISO-установка стоковым установщиком (восстановление = переустановка стокового Ubuntu); пробел — документационный, не блокирует MVP.

## Checked

- `review/context.md`, `review/phases.yaml` (угол фазы), `review/templates/phase-report.md`; `ADR.md:44-47` (ADR-040/041/043), `ADR.md:56-57` (ADR-052/053), `ADR.md:61` (ADR-057), `ADR.md:74-75` (ADR-070/071); `SPEC.md:105` (§10), `SPEC.md:115` (§12).
- Подготовленная процедура вместо недоступного стейджинга: `RELEASE.md:20-36` (pre-release gates), `RELEASE.md:38-68` (cut/publish/smoke), `RELEASE.md:70-81` (rollback); `STEP.md:202-208`, `STEP.md:210-217` (остаток перед первым тегом).
- Smoke/критичные E2E-аналоги: `tests/windows-smoke.test.ts:13-30` (EXE/MSI → `wine start /unix`, пробелы и кириллица); `scripts/verify.ts:16-20,175-176` (post-build проверки ISO, ненулевой exit при FAIL); `scripts/autoinstall.ts:41` (маркеры готовности `BOGDANOV_DESKTOP_READY` + `wine --version` + проверка NAME), `scripts/autoinstall.ts:59-76` (ожидание install/readiness, скриншот при сбое); плановые команды `PLAN.md:18-21`, `PLAN.md:41-43`.
- Health/readiness-аналоги (HTTP health endpoint в ОС нет): `scripts/check.ts:31-92` (все шаги даже при FAIL, fail при отсутствии тулзов); doctor-проверки хоста в `scripts/cli.ts:35-50` (`/dev/kvm`, прошивка, инструменты); `scripts/vm.ts:27-34` (running-проверка по pid/cmdline), `scripts/vm.ts:128-139` (graceful powerdown без форса).
- Миграции (БД нет — см. Not applicable): rerun-семантика `install.sh:7-8,51-54,69` (ADR-013, `ADR.md:17`); консистентность версии/пина `scripts/check.ts:74-81` и `.github/workflows/release.yml:101-115`; слойная цепочка squashfs и её проверка `scripts/verify.ts:26-29,89-95`; отказ при чужом ISO-состоянии VM с сохранением диска `scripts/autoinstall.ts:22`, `scripts/vm.ts:92-96`.
- Recovery/rollback: `RELEASE.md:70-81`; `--fresh` с переименованием старой VM-директории в `.previous-<ts>` (`scripts/vm.ts:94-96`); сохранение логов autoinstall (`scripts/autoinstall.ts:62`); пошаговые rollback в `COOKBOOK.md` (dev-хост).
- Телеметрия: ADR-043 (`ADR.md:47`), `SPEC.md:111`; grep по `telemetry|analytics|gtag` — следов аналитики нет, в `docs/index.html:90-113` только inline-карусель без внешних ресурсов.
- Расхождение путей публикации: `docs/index.html:60`, `README.md:21,49` (Pages URL) против `RELEASE.md:63-66` (raw tag URL); сравнение `docs/install.sh` и `install-online.sh` (Tool findings).

## Not applicable

- HTTP-заголовки стейдж-сервера: серверного кода в проекте нет; единственная web-поверхность — статичная GitHub Pages страница из `docs/` (кастомные заголовки платформой не настраиваются из репозитория, файла `_headers`/server-конфига нет и не нужен по KISS). Проверка заголовков при первой публикации — рекомендация ниже, не блокер.
- Миграции БД: персистентной БД нет (context.md §Data model); применён аналог — rerun/refresh install.sh, проверка цепочек squashfs и пинов версии (см. Checked).
- Uptime/health endpoint/telemetry pipeline развёрнутого стейджинга: продукт — ISO/ОС, телеметрия запрещена ADR-043; health заменён на `check`/`verify`/autoinstall-маркеры и doctor.
- Развёрнутый staging URL: в репозитории отсутствует (README.md:33 — публичных релизов ещё нет); по углу фазы ревьюировалась подготовленная процедура, отсутствие кредов/R2 — non-blocker N3.

## Tool findings

- `git status --porcelain` → только `?? review/`; `git log -1` → `b2e51fe Record Live BOSS user and screenshot automation` (совпадает с baseline; вердикт выносится).
- `npm test` → 24 pass, 0 fail, 0 skipped.
- `npm run typecheck` → exit 0.
- `npm run check` → tsc/biome/tests/release-version/desktop-entries ok; FAIL только `shellcheck missing` и `pyflakes missing` (хост ревьюера не provisioned, `scripts/check.ts:62-72`); после прогона `git status` не изменился.
- `diff install-online.sh docs/install.sh` → файлы идентичны; SHA-256 обоих `30574fa67ae02ffb607b6956732ce5b203b5c02bba6bcd756f379791aa36e6ad`; ссылок на `docs/install` в `scripts/` и `tests/` нет (grep пуст).
- `npm run verify` и `vm:*` не запускались: вне разрешённого read-only списка (verify пишет в `work/verify-tmp`, `scripts/verify.ts:62-63`); записанные в репозитории результаты (verify 72/72 и пройденный autoinstall 2026-12-11, `PLAN.md` история и `STEP.md:202-205`) независимо здесь не перепроверялись.

## Recommendations

- Перед первой публикацией: добавить в version-consistency шаг `scripts/check.ts:74-81` проверку равенства `docs/install.sh` и `install-online.sh` (одна строка) и в smoke шага 8 `RELEASE.md:63-66` — curl именно Pages URL из `docs/index.html:60`, который показывается пользователям (закрывает N1).
- При первой публикации на provisioned-хосте: зафиксировать в release notes/STEP результат `curl -I` для Pages и R2 URL рядом с `sha256sum -c` из `RELEASE.md:64-66` (единственная доступная проверка заголовков для платформенных хостингов).
- Дописать абзац пользовательского rollback для live-установки: re-pin предыдущего tarball либо явное «uninstall не предусмотрен, переустановите стоковый Ubuntu» (закрывает N5 без нового кода).
- Пункты N2/N3 уже гейтятся `RELEASE.md:24-34` — нового scope не добавлять, просто выполнить записанный чеклист перед первым тегом.

## Decision

pending
