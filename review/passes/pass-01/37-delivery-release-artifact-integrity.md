# Phase Report

- Pass: pass-01
- Phase: 37/41 — Delivery: Release Artifact Integrity
- Slug: delivery-release-artifact-integrity
- Wave: Wave 9: Delivery
- Baseline commit: b2e51fe32985788bea142374830b8ded5f8a6610943b07fac6e61776eb65a68b
- Date: 2026-12-12
- Agent session: ses_d95c5b2a4ffeHaZuusACL2sTFV
- Verdict: BLOCKED
- Files changed by reviewer: none (orchestrator verifies with `git status`)

## Blockers

### B1. Source tarball собирается из файловой системы, а не из tracked-дерева: локальный pin не совпадёт с CI

- Evidence: `scripts/package-source.sh:28-32` — `tar -cf - .` со списком исключений без `/boss-cursor/vendor/` и `/.idea/` (оба git-ignored: `.gitignore:20`, `.gitignore:23`), без нормализации прав (`--mode` нет) и без проверки untracked-файлов; `RELEASE.md:40-47` предписывает на чистом (по git status) дереве запустить `npm run package:source` локально, вписать SHA-256 в `install-online.sh` и затегировать; `.github/workflows/release.yml:41` в CI качает только tracked-дерево (`actions/checkout`), а `:101-115` требует `pinned == built` и падает иначе; пин сейчас пуст (`install-online.sh:19`), и установщик без него отказывает (`install-online.sh:35-38`).
- Impact: на дев-хосте в тарболл попадают игнорируемые vendor-клон и IDE-файлы (см. Tool findings: 39 414 записей vendor из 40 052 в существующем локальном тарболле при 592 tracked-файлах; моды 664/775 против git/index 644/755), поэтому SHA-256, запиненный по runbook, не совпадёт с CI-собранным тарболлом — релиз упадёт на проверке пина (`release.yml:111-114`) после дорогой сборки, либо опубликованный локальный тарболл окажется раздутым чужим содержимым. Заявленная воспроизводимость (`scripts/package-source.sh:19-22`, `RELEASE.md:45`) на практике не работает между локальной машиной и CI.
- Recommendation: собирать тарболл из tracked-множества (git archive / `git ls-files`), нормализовать моды 644/755 по exec-биту и падать при dirty/untracked дереве; добавить проверку, что список записей тарболла равен tracked-минус-`install-online.sh`. Новых зависимостей не нужно.

### B2. Версия ISO захардкожена в обход `package.json`, а check это не ловит

- Evidence: `scripts/iso.ts:23` (имя ISO), `scripts/iso.ts:138` (маркер), `scripts/iso.ts:188` (volid), `scripts/iso.ts:206` (scope в build.json) и `scripts/verify.ts:58` (regex volid) содержат литералы `26.04.1-boss.1`/`BOGDANOV_OS_26_04_BOSS_1`; `scripts/check.ts:74-81` сверяет только `package.json` ↔ `install-online.sh` ↔ `release.txt`; при этом `RELEASE.md:15-18` утверждает, что версия живёт в трёх местах и check «fails the build on drift», а `.github/workflows/release.yml:104`, `:129`, `:139`, `:153` выводят имя ISO из версии `package.json`. Сейчас все литералы равны текущей версии (проверено grep), т.е. дефект латентен для `boss.2`.
- Impact: бамп на следующую версию строго по документированному процессу проходит check и tag-гейт (`release.yml:70-74`), но сборка пишет ISO со старым именем, а workflow ищет файлы новой версии (`release.yml:129`, `:139-141`) и роняет релиз после полной сборки; если имя поправить вручную, а volid нет — упадёт verify по `verify.ts:58`.
- Recommendation: выводить имя ISO/marker/volid/scope из одной версии (чтение `package.json` уже есть в `scripts/package-source.sh:13`) и экспортировать volid для verify; заодно добавить `package-lock.json` (версия в `:3`, `:9`) в проверку `check.ts:74-81`.

## Non-blockers

### N1. ISO не является bit-reproducible (и не заявлен как таковой)

- Evidence: `scripts/rootfs.sh:136` (squash options без фиксации времени), `scripts/rootfs.sh:107-116` (свежий initrd UUID на каждую сборку), `scripts/iso.ts:188` (xorriso без commit-date), `install.sh:70` (overlay копируется без `-p` — mtime = время сборки), `install.sh:77-78` и `scripts/Builder.Dockerfile:2-4` (apt-пакеты без пинов версий).
- Note: это соответствует политике живых репозиториев апстрима (ADR-014) и формулировкам «repeatable checksum-backed build», а не byte-identical; опубликованный SHA-256 валиден для конкретной сборки. Улучшение: явно зафиксировать это различие в `RELEASE.md` рядом с утверждением о тарболле, не усложняя сборку.

### N2. Остались внешние условия первого публичного релиза

- Evidence: `RELEASE.md:32-34` (R2 не подключён), `release.yml:135-141` (ISO — 7-дневный workflow artifact), `STEP.md:214-217` (acceptance, R2 и пин — remaining before first public tag), `CHANGELOG.md:12-13` (версия boss.1 помечена not yet published), `RELEASE.md:85-89` (signing отложен, checksum-only).
- Note: по правилам фазы недоступные креды/бакет/GitHub-настройки — non-blockers; процедура публикации R2 и откат описаны (`RELEASE.md:58-81`). Не хватает: бакета R2, GitHub ruleset для тегов и фактического прогона workflow.

### N3. Hosted-runner путь сборки не подтверждён прогоном

- Evidence: сборка требует Docker с `SYS_ADMIN` и bind-mounts (`scripts/builder.ts:14-16`, `:64-66`, `scripts/rootfs.sh:90` overlay-mount); hosted-шаги workflow ставят только apt-инструменты (`release.yml:61-65`) и сразу идут в `npm run build` (`release.yml:92-93`), диск при этом ограждён (`release.yml:77-84`).
- Note: в репозитории нет записи о завершённом hosted-прогоне; первый тег станет таким прогоном. Отказ там безопасен (draft-релиз, артефакт не публикуется), поэтому non-blocker.

### N4. Ключи локальных кэшей сборки неполны и частично ручные

- Evidence: ключ корней (`scripts/builder.ts:21-36`) не включает `assets/icons/emblem-symbolic-link.svg`, копируемый в `scripts/ui.sh:229`; кэш иконок выбирается по ручному `icons_cache_version` (`scripts/ui.sh:170-179`).
- Note: расхождение эмблемы ловит post-build verify (`scripts/verify.ts:123-127`), а в CI кэшей нет (чистый checkout), поэтому риск ограничен локальными пересборками.

### N5. Пакетный инвентарь не публикуется отдельным ассетом, SBOM отложен

- Evidence: версии пакетов фиксируются внутри образа (`scripts/rootfs.sh:127`, `install.sh:120`), а `build.json` несёт только хеши слоёв и исходников (`scripts/iso.ts:206`); в draft-релиз манифесты не выгружаются (`release.yml:150-155`); SBOM вынесен в remaining work (`STEP.md:181-182`).
- Note: для целостности по SHA-256 достаточно; публикация готовых манифестов — улучшение без доказанного вреда сейчас.

## Checked

- Сборочный конвейер релиза: tag↔version гейт, `npm ci` по lockfile, check → build → verify → package → pin-check, draft-релиз с тарболлом, чексуммами и `build.json` (`.github/workflows/release.yml:67-155`); диск-гард ≥80 GB (`release.yml:77-84`).
- Пины входа: базовый ISO — SHA-256 + фингерпринт подписи + проверка GPG-манифеста (`config.json:5-7`, `scripts/iso.ts:62-68`); builder-образ — digest-пин базы (`scripts/Builder.Dockerfile:1`); загрузки расширений/иконок в UI — SHA-256-пины (`scripts/ui.sh:121-127`, `:169`, `:187-188`, проверка в `:67-69`).
- Целостность ISO: SHA-256 в `.sha256` + stable alias (`scripts/iso.ts:192`, `:197`), манифест `build.json` с gitCommit/gitDirty/rootsSha256 (`scripts/iso.ts:206`), verify сверяет хеш ISO, обе boot-платформы BIOS/UEFI, volid, хеши слоёв и md5sum (`scripts/verify.ts:45-58`, `:89-95`); мёртвые слои вырезаны, secureboot-варианты сохранены (`scripts/verify.ts:83-86`).
- Зависимости: runtime-зависимостей нет, только dev (`package.json:39-43`), `private: true` (`package.json:5`), Node `>=24 <25` (`package.json:17`) синхронизирован с lockfile и `.nvmrc` (workflow: `release.yml:43-46`); тесты и `node_modules` в ISO не копируются (overlay-only копия — `install.sh:72`).
- Startup гейты хоста: Node 24, обязательные бинарники, check перед кастомизацией, ≥50 GB диска (`scripts/cli.ts:13-33`); Docker-daemon как условие builder (`scripts/builder.ts:10-12`).
- Размер артефакта: 11 343 036 416 байт (совпадает с `CHANGELOG.md:17` и фактическим файлом в `output/`), пик сборки ~55 GB задокументирован и ограждён в CI.
- Метаданные версии на baseline: все литералы версии согласованы с `package.json:3` (grep по tracked-коду вне исключений).

## Not applicable

- OCI-контейнер как дистрибутивный артефакт и его startup/health: целевой артефакт — загрузочный ISO (ADR-039), builder-контейнер — только сборочное окружение (`scripts/builder.ts:14-17`), наружу не поставляется.
- JS-бандл и source maps: `tsconfig.json:8` — `noEmit`, host CLI запускается из TS через Node 24 type stripping (`package.json:20-37`); в поставку source maps не попадают, потому что компилируемого JS-артефакта нет.
- Публикация npm-пакета: `package.json:5` — `private: true`, workflow публикации в npm отсутствует; npm — только инструмент сборки, версионирование — OS-схема (`RELEASE.md:9-14`).

## Tool findings

- `git status --porcelain` — только `?? review/`; `git rev-parse HEAD` = `b2e51fe32985788bea142374830b8ded5f8a6610943b07fac6e61776eb65a68b` (совпадает с baseline); `git tag -l` — пусто.
- `npm test` — 24/24 pass; `npm run typecheck` — exit 0.
- `npm run check` — exit 1 на этом хосте: шаги tsc/biome/tests/release-version-consistency/desktop-entries ок, но `shellcheck` и `pyflakes` отсутствуют в PATH (в CI их ставит `release.yml:65`); `npm run setup` не запускался (запрещён условиями ревью).
- Листинг существующего локального тарболла `output/bogdanov-os-26.04.1-boss.1-source.tar.gz` (не пересобирался ревьюером): 40 052 записей, из них 39 414 — `boss-cursor/vendor/`, 11 — `.idea/`; tracked-файлов в репозитории 592; моды записей 664/775 против git 644/755 (`git ls-files -s`, локальный umask 0002, файлы пакета — 664).
- `git ls-files | wc -l` = 592; размер vendor на диске — 585 MB, файлов — 24 624 (`find boss-cursor/vendor -type f | wc -l`).
- Проверка lockfile (python3, read-only): name/version `bogdanov-os` / `26.04.1-boss.1` в `package-lock.json:3`, `:9` совпадают с `package.json:3`; 15 пакетов, все dev-only.
- Фактический ISO в `output/`: 11 343 036 416 байт — совпадает с `CHANGELOG.md:17`.
- `grep SOURCE_DATE_EPOCH` по сборочным скриптам и workflow — только `scripts/package-source.sh:27`; в squashfs/xorriso параметры времени не передаются.

## Recommendations

- Исправить B1 (tracked-only тарболл + нормализация мод + тест на состав архива) и B2 (единый источник версии + покрытие check) — минимальные правки в `scripts/package-source.sh` и `scripts/iso.ts`/`scripts/check.ts`, без новых зависимостей.
- После исправлений прогнать документированную процедуру пина в чистом клоне и сверить SHA-256 с CI-сборкой до первого публичного тега.
- Зафиксировать в `RELEASE.md` различие «тарболл воспроизводим byte-for-byte / ISO повторяем, но не bit-identical» (N1) и не тащить SOURCE_DATE_EPOCH-сантехнику в ISO без отдельного решения.
- При подключении R2 (N2) добавить `packages.txt`/манифесты слоёв в состав релизных ассетов — это закрывает N5 тем же существующим механизмом.

## Decision

pending
