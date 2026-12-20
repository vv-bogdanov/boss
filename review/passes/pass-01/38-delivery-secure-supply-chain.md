# Phase Report

- Pass: pass-01
- Phase: 38/41 — Delivery: Secure Supply Chain
- Slug: delivery-secure-supply-chain
- Wave: Wave 9: Delivery
- Baseline commit: b2e51fe32985788bea142374830b8ded5f8a6610943b07fac6e61776eb65a68b
- Date: 2026-12-12
- Agent session: ses_d95c1e890ffe7AgnVn0SAUjB9B
- Verdict: PASS
- Files changed by reviewer: none (orchestrator verifies with `git status`)

## Blockers

Нет.

## Non-blockers

### N1. Экшены не закреплены по SHA, а `contents: write` действует на весь job

- Evidence: `.github/workflows/release.yml:29-30` — top-level `permissions: contents: write`; `.github/workflows/release.yml:41,43,136,144` — `actions/checkout@v4`, `actions/setup-node@v4`, `actions/upload-artifact@v4`, `softprops/action-gh-release@v2` по изменяемым major-тегам.
- Note: доказанного компрометации нет, триггер только tag/`workflow_dispatch` (`release.yml:18-27`), релиз — draft (`release.yml:143-147`); но токен доступен на всём пути, включая шаги `npm ci`/сборки (`release.yml:86-99`), а образ билдера при этом закреплён по digest (`scripts/Builder.Dockerfile:1`). SHA-пины и `persist-credentials: false` у checkout — дешёвое усиление без расширения scope.

### N2. Автоматических vulnerability/secret-сканирования в гейте нет

- Evidence: `scripts/check.ts:43-89` — шаги tsc/biome/тесты/shellcheck/python/версии/desktop entries, audit и secret-scan отсутствуют; `PLAN.md:191-192` — принята процедура «Quarterly manual `npm audit` review; Dependabot PRs are declined»; `RELEASE.md:68` упоминает лишь просмотр CodeQL/Dependabot alerts.
- Note: runtime-зависимостей ноль, dev-зависимостей три (`package.json:39-43`), в трекиваемых файлах секретов grep не нашёл (см. Tool findings); риск текущий низкий, это принятое решение, а не доказанный пробел.

### N3. SBOM/подпись/provenance-аттестация отложены, пока только checksums

- Evidence: `RELEASE.md:83-89` — «releases ship checksum-only» до решения по подписи; `STEP.md:189-191` — signing отложен по решению пользователя, процесс TBD; `STEP.md:181-182` — SBOM из in-image манифестов ещё предстоит; в draft-релиз (`release.yml:150-155`) уходят tarball, `.sha256`, `build.json`, но не манифесты пакетов.
- Note: сырьё для SBOM уже производится — `scripts/rootfs.sh:127` (версии пакетов), `scripts/ui.sh:423-437` (`ui.txt`), `scripts/iso.ts:206` (`build.json` с gitCommit/sourceSha256/rootsSha256); публикация отдельной подписью сейчас не оправдана pre-release статусом.

### N4. Версии APT-пакетов не закреплены (воспроизводимость ограничена signed-репозиториями)

- Evidence: `scripts/Builder.Dockerfile:2-4`, `.github/workflows/release.yml:64-65`, `install.sh:77-78` — установка пакетов без версий по именам; при этом WineHQ подключён через `Signed-By` (`overlay/etc/apt/sources.list.d/bogdanov-winehq.sources:6`), Ubuntu-пакеты идут из подписанных репозиториев (ADR-006).
- Note: целостность/подлинность пакетов обеспечивает подпись репозитория, а не пин версии; повторная сборка того же тега в другой день может дать иные версии пакетов, однако фактические версии фиксируются в манифестах образа (`rootfs.sh:127`) и checksum публикуется после сборки.

### N5. Настройки GitHub вне репозитория нельзя подтвердить из кода

- Evidence: `RELEASE.md:12-14,78-81` утверждает tag-ruleset, `RELEASE.md:68` — CodeQL/Dependabot alerts, `SECURITY.md:11-15` — private vulnerability reporting; в репозитории этих настроек нет (единственный workflow — `.github/workflows/release.yml`).
- Note: не хватает доступа/подтверждения настроек репозитория и регистрации self-hosted runner; без них enforced только то, что enforce'ит сам workflow (version- и disk-гарды, `release.yml:67-84`, fail-closed пин tarball `release.yml:101-115`).

### N6. `docs/install.sh` — byte-identical дубль без drift-гарда

- Evidence: `docs/install.sh` идентичен `install-online.sh` на baseline (проверено `diff`), но `scripts/check.ts:74-81` сверяет только корневой `install-online.sh`; workflow читает пин только из корневого файла (`release.yml:106`).
- Note: сейчас расхождения нет; риск — будущий дрейф сервированной копии. Один шаг сравнения в check закрывает класс дрейфа.

## Checked

- Зависимости и lockfile: `package.json`, `package-lock.json` — 3 dev-зависимости, `npm ci` в CI (`release.yml:86-87`), версии Node закреплены `.nvmrc` + `engines` (`package.json:16-18`, `release.yml:43-46`), рантайм-зависимостей нет (ADR-067).
- Lifecycle scripts: парсинг lockfile — ни одного `hasInstallScript`; все resolved URL — `registry.npmjs.org` по HTTPS, у всех пакетов есть `integrity` (см. Tool findings).
- Workflow: триггеры только `v*` tags и ручной dispatch (`release.yml:18-27`); self-hosted runner — только ручной opt-in, tag-пуши не идут на dev-host (`release.yml:38`, ADR-070/071); `workflow_dispatch`-ввод runner ограничен choice-списком; `secrets.*` в workflow/скриптах не используются.
- Образы: `scripts/Builder.Dockerfile:1` — `ubuntu@sha256:<digest>`, образ локальный `bogdanov-builder:local` (`scripts/builder.ts:12`), в реестр не публикуется.
- Загрузки и верификация: Ubuntu ISO — подписанный `SHA256SUMS` через `gpgv` с закреплённым fingerprint/keyring (`config.json:5-7`, `scripts/iso.ts:59-68`) и закреплённым SHA-256; online installer — fail-closed при пустом пине (`install-online.sh:19,35-38`) и проверка SHA-256 перед применением (`install-online.sh:49-50`), релизный workflow требует пин и сверяет его с построенным tarball (`release.yml:101-115`); tarball воспроизводим (`scripts/package-source.sh:27-33`).
- Сторонние артефакты в сборке: GNOME-расширения и Win11-тема — пины по SHA-256 (`scripts/ui.sh:67-69,121-127,169,187-188`), LICENSE с ветки `main`, но с закреплённым хешем; распаковка zip/tar защищена от traversal (`scripts/ui.sh:84-101,150-163`); установщик Win11 выполняется внутри chroot из закреплённого tarball (`scripts/ui.sh:192`).
- APT-цепочка: WineHQ через `Signed-By` keyring (`bogdanov-winehq.sources:6`), unattended-upgrades покрывает WineHQ (`overlay/etc/apt/apt.conf.d/90-bogdanov-unattended-upgrades:3-6`).
- Секреты: grep по трекиваемым файлам (без исключённых `boss-cursor/themes` бинарей) — совпадений с паттернами токенов/приватных ключей нет; единственный credential-like литерал — dev-only тестовый хеш автoinstall, явно «never enter the product ISO» (`scripts/autoinstall.ts:8-9,33`).
- Provenance-манифесты: `build.json` (`scripts/iso.ts:206`), in-image `packages.txt`/`ui.txt`/`*.manifest` (`install.sh:120`, `ui.sh:423-437`, `rootfs.sh:127`).
- Не-HTTPS загрузок в скриптах/workflow не найдено.

## Not applicable

- Сканирование публикуемого контейнерного образа в реестре — образ билдера локальный и не публикуется (`scripts/builder.ts:12`); закрепление по digest уже есть.
- PR-CI и Dependabot PRs — неприменимы по принятым решениям: PR не принимаются (`CONTRIBUTING.md:3-5`), общий CI/PR-automation вне scope (ADR-041, ADR-070), вместо этого quarterly manual audit (`PLAN.md:191-192`).
- Enterprise provenance (SLSA-аттестации, Sigstore) и релизная подпись — отложены осознанным решением до post-testing процесса (`RELEASE.md:83-89`, `STEP.md:189-191`, `PLAN.md:185-187`); для текущего pre-release статуса checksum-only достаточен.
- Управление продакшн-секретами/KMS — в проекте нет развёрнутого сервиса и секретов в workflow не используется; единственный токен — ephemeral `GITHUB_TOKEN`.

## Tool findings

- `git status --porcelain` — только `?? review/`; `git rev-parse HEAD` совпадает с baseline `b2e51fe…` — дерево вне `review/` чистое.
- Парсинг `package-lock.json` (python3, read-only): 15 пакетов (включая корневой), `hasInstallScript` — отсутствуют, `resolved` без `https://registry.npmjs.org/` — отсутствуют, пакетов без `integrity` — отсутствуют, все пакеты `dev: true`.
- Secret-grep (python3 по `git ls-files`, исключены `boss-cursor/themes/*` и `review/`): 133 файла, hits — пусто.
- `npm test` — 24 passed, 0 failed.
- `npm run typecheck` — успешно (exit 0).
- `npm run check` — exit 1 только из-за отсутствующих локальных инструментов: `[check] FAIL shellcheck: shellcheck missing`, `[check] FAIL python (pyflakes + compile): pyflakes missing`; остальные шаги (typescript, biome lint, tests, release version consistency, desktop entries) — ok.
- `grep` по `http://` в скриптах/workflow/конфигах — совпадений нет; `grep` по `secrets.`/`GITHUB_TOKEN` в workflow/скриптах — явных использований нет.

## Recommendations

- Закрепить экшены по full SHA (в первую очередь `softprops/action-gh-release`) и добавить `persist-credentials: false` в checkout; при желании — вынести draft-release в отдельный job с `contents: write` только там.
- Зафиксировать результат quarterly `npm audit` (дата/вывод) в PLAN.md либо добавить один audit-шаг перед `npm run check` в release workflow; secret-scan — только если появится первый секрет/секретная поверхность.
- При подключении R2 и signing-процесса публиковать существующие манифесты (`*.manifest`, `ui.txt`, `build.json`) как SBOM-ассет; до этого checksum-only оставить как есть.
- Подтвердить вне репозитория: tag-ruleset, CodeQL/Dependabot/secret-scanning, private vulnerability reporting, регистрацию self-hosted runner; статус одной строкой отразить в `RELEASE.md`.
- Добавить в `npm run check` сравнение `docs/install.sh` с `install-online.sh` (одна строка).

## Decision

pending
