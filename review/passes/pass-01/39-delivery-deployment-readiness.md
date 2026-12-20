# Phase Report

- Pass: pass-01
- Phase: 39/41 — Delivery: Deployment Readiness
- Slug: delivery-deployment-readiness
- Wave: Wave 9: Delivery
- Baseline commit: b2e51fe32985788bea142374830b8ded5f8a6610943b07fac6e61776eb65a68b
- Date: 2026-12-12
- Agent session: ses_d95bfd7e0ffegtaVzfFU7cEm6P
- Verdict: PASS
- Files changed by reviewer: none (orchestrator verifies with `git status`)

## Blockers

Нет.

## Non-blockers

### N1. Внешний шаг публикации ISO (Cloudflare R2) не подключён; локальная подготовка завершена

- Evidence: `.github/workflows/release.yml:12-15`, `.github/workflows/release.yml:135-141` — ISO едет 7-дневным workflow-артефактом, R2 «plugs in here later»; `RELEASE.md:32-34`, `RELEASE.md:58-62` — бакет и ручная публикация описаны как pre-release gate и шаги релиза; `STEP.md:215-217`
- Note: не хватает только внешних кредов/бакета R2 (учётка Cloudflare); подготовлены всё локальное: место вставки в workflow, раскладка `releases/<version>/` + стабильный алиас `bogdanov-os.iso`, проверка checksum перед публикацией черновика (`RELEASE.md:56-57`). По углу фазы внешний шаг без кредов — non-blocking.

### N2. Пин `TARBALL_SHA256` пуст до первого релиза — осознанный fail-closed, а не поломка

- Evidence: `install-online.sh:19`, `install-online.sh:35-38` — пустой пин → отказ с exit 2; `.github/workflows/release.yml:101-115` — тег-сборка падает, пока пин не равен собранному тарболу; `RELEASE.md:43-49` — последовательность «собрать тарбол → вписать пин → коммит → тег»; `README.md:33`, `README.md:58-59` — «public releases are not published yet» сказано открыто
- Note: короткий one-liner заработает после первого пина; до этого отказ безопасен (ничего не применяется без сверки SHA-256, `install-online.sh:49-50`). Улучшать нечего, кроме выполнения записанного процесса первого релиза.

### N3. Нет записанной инструкции по публикации/откату сайта GitHub Pages (`docs/`)

- Evidence: `git ls-files .github` — единственный workflow `release.yml`, pages-workflow нет; grep по `*.md`/`*.yml` не нашёл ни шага публикации `docs/`, ни отката сайта (в `RELEASE.md:38-68` шаги только про релиз); при этом `docs/index.html:60` и `README.md:21` рекламируют короткий URL `vv-bogdanov.github.io/boss/install.sh`
- Note: публикация сайта держится на разовой настройке в Settings UI репозитория, из репозитория не воспроизводима. Доказанного вреда нет (сайт ведётся коммитами в `docs/`), но второй человек не восстановит деплой сайта по репо. Рекомендация — абзац в `RELEASE.md`: источник публикации Pages + откат = `git revert` коммита в `docs/`.

### N4. Симлинк `docs/install.sh -> ../install-online.sh` не защищён проверкой; разрешение симлинка на Pages локально не подтверждено

- Evidence: `git ls-files -s` — `docs/install.sh` mode `120000` (симлинк на `../install-online.sh`, локально `diff` с оригиналом пуст); `scripts/check.ts:74-81` — проверка консистентности читает только `install-online.sh`; `.github/workflows/release.yml:106` — пин сверяется только по `install-online.sh`; `scripts/check.ts:15` — shellcheck-список симлинк не включает (безвредно: он смотрит в уже проверяемый файл)
- Note: дрейфа копий нет по построению, но ничто не упадёт, если симлинк однажды заменят обычной копией или Pages перестанет следовать симлинкам наружу из `docs/` (живой короткий URL локально не проверить; запасной raw-URL уже записан в `RELEASE.md:64`). Минимальная страховка: в `npm run check` добавить утверждение, что `docs/install.sh` резолвится в `install-online.sh`.

### N5. Срок жизни ISO-артефакта (7 дней) не повторён в шаге ревизии черновика

- Evidence: `.github/workflows/release.yml:132`, `.github/workflows/release.yml:140` — «7-day artifact», `retention-days: 7`; `RELEASE.md:56-57` — «Review the draft» без упоминания дедлайна
- Note: проворонивший ревизию мейнтейнер обнаружит истёкший артефакт; восстановление — повторный прогон тега, черновик с checksum-ами при этом не врёт. Одно предложение в `RELEASE.md` снимает риск.

### N6. Self-hosted runner оформлен, но служба не установлена (opt-in путь)

- Evidence: `STEP.md:238-241` — «runner `SAT` configured on this host, service not yet installed»; `.github/workflows/release.yml:38` — по умолчанию hosted `ubuntu-26.04`, self-hosted только по ручному `workflow_dispatch`
- Note: не хватает ручной установки службы на dev-хосте; основной путь (ADR-071) от этого не зависит.

## Checked

- Целевой staging/prod выбран из существующих: бесплатный GitHub-hosted `ubuntu-26.04` по умолчанию, self-hosted — opt-in (`ADR.md:74-75` ADR-070/071, `.github/workflows/release.yml:1-15`, `.github/workflows/release.yml:38`); черновик GitHub Release как staging-гейт перед публикацией (`.github/workflows/release.yml:143-155`, `RELEASE.md:56-62`); QEMU/KVM VM как локальная staging-среда (`SPEC.md:103-107`, ADR-053/057 в `ADR.md:57-58`).
- Конфигурация: пин базового образа и отпечаток ключа (`config.json:5-6`), Node из `.nvmrc` + `engines` (`package.json:16-18`) и `npm ci` по lockfile в workflow (`.github/workflows/release.yml:43-46`, `.github/workflows/release.yml:86-87`); workflow валиден как YAML (парсинг, триггер только `v*`-теги + dispatch, `permissions: contents: write`).
- Окружение и секреты: `secrets.*` в workflow не используются, только встроенный `GITHUB_TOKEN`; раннер-токен — ручная настройка, в репозиторий не коммитится (`STEP.md:229`); dev-креды VM `bogdanov/bogdanov` только в сиде под gitignored `vm/` (`scripts/autoinstall.ts:8-9`, `scripts/autoinstall.ts:33`, `.gitignore:9`); env-оверрайды `BOGDANOV_TARBALL_URL`/`BOGDANOV_TARBALL_SHA256` задокументированы (`install-online.sh:9-10`).
- Health-аналоги: гейт `npm run check` в префлайтах сборки (`scripts/cli.ts:27`), `npm run verify` — пост-билд проверки ISO (`scripts/verify.ts:1-2`, шаг в `.github/workflows/release.yml:95-96`), `doctor` — готовность хоста (`scripts/cli.ts:35`), VM-маркеры установки/десктопа (`scripts/autoinstall.ts:24`, `scripts/autoinstall.ts:29`), smoke опубликованных артефактов включая disposable VM (`RELEASE.md:63-66`).
- Деплой: пошаговый runbook от freeze до smoke (`RELEASE.md:38-68`), теги `v*` защищены ruleset (`RELEASE.md:12-14`), диск-гард ≥80 GB при пике ~55 GB fail-closed (`.github/workflows/release.yml:77-84`, ADR-071).
- Откат: черновик/опубликованный релиз/R2-объекты/тег (`RELEASE.md:70-81`); установленные системы обновляются повторным one-liner'ом, настройки сохраняются (`install-online.sh:8-9`, ADR-013 в `ADR.md:17`).
- Артефакты `original/`, `work/`, `output/`, `vm/` не трекаются (`.gitignore:2-9`, `git ls-files` пуст).

## Not applicable

- Серверные сервисы и HTTP health/readiness-эндпоинт: проекта-сервиса нет, продукт — ISO-образ и скрипт установки поверх стоковой Ubuntu; службы остаются стоковыми (ADR-005, `ADR.md:9`). Health заменён `verify`/`doctor`/VM-маркерами (см. Checked).
- Миграции БД и персистентные данные приложения: БД нет; аналог миграции — идемпотентный refresh установленного через повторный запуск `install-online.sh` с сохранением пользовательских настроек.
- Многоокруженческая схема (staging/prod кластеры) и секреты-менеджер: одинаковая схема «тег → сборка в hosted runner → черновик → ручная ревизия → публикация» покрывает pre-release проверку (ADR-070/071); отдельного staging-хостинга не требуется, креды в репозиторий не закладываются конструктивно.
- Runtime-контейнер как цель деплоя: Docker здесь только builder-инструмент сборки ISO (ADR-067, `ADR.md:71`), деплой-артефакт — ISO и source-тарбол.

## Tool findings

- `git status --porcelain`: грязно только внутри `review/` (файлы самого ревью); вне `review/` дерево чисто, `HEAD` = baseline `b2e51fe`. Вердикт выносится.
- `git tag -l`: тегов нет — первый релиз ещё не резался (согласуется с N2).
- `diff install-online.sh docs/install.sh`: идентичны; `git ls-files -s docs/install.sh` — mode `120000`, симлинк на `../install-online.sh` (коммит `9846971` «Serve installer script at short Pages URL»).
- grep по workflow/`RELEASE.md`/`STEP.md`/`install-online.sh`: `secrets.`/`R2`-креды отсутствуют; единственные env — `BOGDANOV_TARBALL_URL`/`BOGDANOV_TARBALL_SHA256` (`install-online.sh:15`, `install-online.sh:19`).
- YAML-парсинг `.github/workflows/release.yml`: ок; permissions `{contents: write}`; триггер `push.tags [v*]` + `workflow_dispatch` (hosted/self-hosted); шаги: checkout → setup-node → free disk → host tools → tag/version → disk check → `npm ci` → check → build → verify → package → pin check → notes → artifact → draft release.
- `npm test`: 24/24 pass.
- `npm run typecheck`: pass (exit 0).
- `npm run check`: шаги tests, release version consistency, desktop entries — ok; FAIL только `shellcheck` и `python (pyflakes)` — «missing. Run npm run setup» на этом хосте (ревьюеру `setup` запрещён); среде ревью не хватает хост-инструментов, к деплой-готовности не относится.
- После проверок `git status` вне `review/` по-прежнему чист.

## Recommendations

- В `RELEASE.md` добавить короткий подраздел про GitHub Pages: источник публикации `docs/`, куда смотреть при «короткий URL не отдаёт install.sh» и откат сайта через `git revert` (закрывает N3, часть N4).
- В `RELEASE.md:56-57` вписать дедлайн ревизии черновика: ISO работает 7 дней как артефакт прогона (N5).
- В `scripts/check.ts` (шаг release version consistency) добавить утверждение, что `docs/install.sh` — симлинк/копия текущего `install-online.sh` (N4), чтобы дрейф падал на гейте, а не на живом сайте.
- Когда бакет R2 появится: вписать в workflow шаг загрузки с именованными секретами окружения (без значений в репо) на уже отмеченном месте (`.github/workflows/release.yml:15`), шаги `RELEASE.md:58-62` при этом остаются ручной ревизией перед снятием драфта.

## Decision

pending
