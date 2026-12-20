# Phase Report

- Pass: pass-01
- Phase: 5/41 — Architecture: System Shape & Dependency Boundaries
- Slug: architecture-system-shape-dependency-boundaries
- Wave: Wave 2: Architecture
- Baseline commit: b2e51fe32985788bea142374830b8ded5f8a6610943b07fac6e61776eb65a68b
- Date: 2026-12-12
- Agent session: ses_d9630978dffex4XEzClJFvkFav
- Verdict: PASS
- Files changed by reviewer: none (orchestrator verifies with `git status`)

## Blockers

Нет.

## Non-blockers

### N1. Сломанный альтернативный entrypoint `build-iso.sh` расходится с SPEC/PLAN

- Evidence: `build-iso.sh:4` — `exec node scripts/cli.mjs build "$@"`, но в репозитории есть только `scripts/cli.ts`; `SPEC.md:14` и `PLAN.md:7` описывают `build-iso.sh` как рабочий тонкий вход в сборку, а запуск даёт `MODULE_NOT_FOUND`.
- Note: Основной путь не затронут (`package.json:26`, `README.md:76`, `.github/workflows/release.yml:93` используют `npm run build`), поэтому не blocker; вред — ложный контракт границы и ложная уверенность гейта, который только shellcheck-ит файл (`scripts/check.ts:15`). Починка — одна строка на `cli.ts` или удаление файла с правкой SPEC/PLAN.

### N2. Версия релиза не имеет единого источника; часть продублирована вне гейта проверки

- Evidence: `scripts/iso.ts:23`, `scripts/iso.ts:138`, `scripts/iso.ts:188`, `scripts/iso.ts:206` и `scripts/verify.ts:58` жёстко содержат `26.04.1-boss.1`/`BOGDANOV_OS_26_04_BOSS_1`, а `scripts/check.ts:74` сверяет только `install-online.sh` и `release.txt`; при этом `.github/workflows/release.yml:104` и `:139` собирают имя ISO из версии `package.json`.
- Note: Сейчас все значения согласованы, доказанного вреда нет; риск проявится только при следующем бампе версии, когда гейт пройдёт, а релизный workflow не найдёт файл. Дешевле всего — расширить шаг в `check.ts` существующей проверкой, без нового конфига.

### N3. `ui.sh` — монолит на 438 строк с определением окружения по наличию `/work`

- Evidence: `scripts/ui.sh:39` и `scripts/ui.sh:174` выбирают путь кэша по `[[ -d /work ]]`, `scripts/ui.sh:307` повторяет ту же проверку; тот же файл скачивает расширения/иконки, правит иконки, логотипы, схемы и пишет манифест `scripts/ui.sh:423`.
- Note: Двойное назначение (builder-container и live-хост) прямо следует из ADR-012 (`ADR.md:16`), изображения не расходятся в две копии логики; пока файл — одна стадия пайплайна, разбиение было бы церемонией. Риск роста — только если в `ui.sh` продолжат добавлять новые стадии поверх существующих.

### N4. Межъязыковые контракты пайплайна держатся на строках в файлах-манифестах без схем

- Evidence: `scripts/media.py:53` пишет `roots.txt`/`layers.txt`/`sources.json`, которые читает `scripts/rootfs.sh`; список врапперов продублирован в `scripts/rootfs.sh:63` и `scripts/verify.ts:142`; цепочка слоёв продублирована в `scripts/verify.ts:29` и выводится в `scripts/media.py:4`.
- Note: Это осознанная файловая граница между host-TS, container-bash и python-хелперами (ADR-067, `ADR.md:71`); рассинхронизация ловится `verify_root` в `rootfs.sh` и `npm run verify`. Улучшение без вреда сейчас — выводить проверочные списки из фактического содержимого `overlay/usr/local/bin/`, но это не требуется для когерентности.

### N5. Расширение BOSS зависит от приватных внутренностей чужих расширений GNOME

- Evidence: `extensions/boss@bogdanov-os/extension.js:65` — `Main.panel._rightBox`, `extension.js:186` — динамический импорт модуля Ubuntu Dock, `extension.js:222` — приватные поля `dash._container`/`dash._scrollView`, `extension.js:368` — D-Bus ArcMenu, `extension.js:167` — настройки Just Perfection.
- Note: ADR-065 (`ADR.md:69`) прямо разрешает расширение там, где стоковая конфигурация не справляется, а версия базы запинена (Ubuntu 26.04.1/GNOME 50), ошибки подключения гасятся в `extension.js:202`; это главный канал апстрим-хрупкости, но не дефект формы при запиненной базе.

### N6. Недоступные в этой среде проверки — только внешние условия, не дефекты архитектуры

- Evidence: `npm run check` упал только на отсутствующих `shellcheck`/`pyflakes` (устанавливаются через `scripts/cli.ts:11` в `npm run setup`); визуальная приёмка VM отложена pre-release (`PLAN.md:3`); `install-online.sh:35` fail-closed отказывает при пустом `TARBALL_SHA256` (`install-online.sh:19`) до релизного пина.
- Note: Не хватает: хостовых инструментов check-гейта в среде ревьюера, визуального VM-прогона и релизного checksum-пина; ни одно из условий не является блокером формы системы.

## Checked

- `review/context.md`, `review/phases.yaml`, `review/templates/phase-report.md`, `ADR.md`, `SPEC.md`, релевантные разделы `PLAN.md` (workflow, build, VM, история решений).
- Host CLI и граф импортов: `scripts/common.ts`, `scripts/cli.ts`, `scripts/builder.ts`, `scripts/iso.ts`, `scripts/vm.ts`, `scripts/autoinstall.ts`, `scripts/qmp.ts`, `scripts/verify.ts`, `scripts/check.ts`, `scripts/boss-watch.ts`, `scripts/vm-scenes.ts`, `package.json`, `config.json`.
- Граница host/container/target: `scripts/Builder.Dockerfile`, `scripts/rootfs.sh`, `scripts/components.sh`, `scripts/ui.sh`, `scripts/media.py`, `install.sh`, `install-online.sh`, `build-iso.sh`.
- Продуктовая часть: `overlay/` (структура), `extensions/boss@bogdanov-os/extension.js`, `.github/workflows/release.yml`, `.gitignore`.
- Граф зависимостей TS: `common ← builder ← iso ← vm ← autoinstall/vm-scenes`, `qmp ← vm/autoinstall`, `verify/check ← common/iso`, `cli` — корень; внешних runtime-импортов нет, циклов не видно (grep по импортам, см. Tool findings).
- Разделение side effects: оркестрация только через `run()` в `scripts/common.ts:70`; мутации цели — только `install.sh`/`ui.sh` в целевом rootfs; артефакты — в git-игнорируемых `original/ work/ output/ vm/`; мьютексы сборки/загрузки/VM/установки — `scripts/iso.ts:27`, `scripts/iso.ts:90`, `scripts/vm.ts:69`, `scripts/autoinstall.ts:13`.
- Масштабные допущения явные и согласованы: минимум 50 ГБ в префлайге (`scripts/cli.ts:32`), пик ~55 ГБ и порог 80 ГБ в релизе (`.github/workflows/release.yml:77`), одна машина/один пользователь/один профиль amd64 — соответствует ADR-001/ADR-008/ADR-067.

## Not applicable

- Серверная часть, БД, мультитенантность, очереди и горизонтальный масштаб: продукта-сервиса нет — это ассемблер ISO (`SPEC.md:9`, `ADR.md:12`); «бизнес-ядро» по смыслу угла — сама сборка/интеграция, побочные эффекты изолированы по каталогам выше.
- Рантайм на целевой системе: Node в ISO не поставляется (ADR-067, `ADR.md:71`; builder/chroot остаются на bash), поэтому применимость host-CLI ограничена хостом сборки.
- USB-пути, продакшн-хостинг и staging: вне MVP и отложены после VM-приёмки (`SPEC.md:107`, `ADR.md:53`), в форме системы не участвуют.

## Tool findings

- `git status --porcelain` — только `?? review/`; дерево вне `review/` чистое, `git rev-parse HEAD` = baseline `b2e51fe…`.
- `git ls-files | wc -l` — 592 файла; `wc -l scripts/*.ts scripts/*.py scripts/*.sh *.sh` — крупнейшие: `scripts/ui.sh` — 438 строк, `scripts/delta.py` — 248, `scripts/iso.ts` — 219; суммарно ~2637 строк хелперов.
- Grep импортов `scripts/*.ts` — только `node:` и относительные `./*.ts`; внешних runtime-зависимостей нет, dev-only — `typescript`, `@types/node`, `@biomejs/biome` (`package.json:39`).
- `node scripts/cli.mjs build` — `MODULE_NOT_FOUND` (см. N1).
- `npm test` — 24/24 pass; `npm run typecheck` — успешно.
- `npm run check` — exit 1 только из-за отсутствующих в среде `shellcheck` и `pyflakes` (`[check] FAIL shellcheck`, `[check] FAIL python`); tsc, biome, тесты и остальные шаги — ok.

## Recommendations

- Исправить `build-iso.sh` на `scripts/cli.ts` либо удалить его и снять упоминания из `SPEC.md:14`/`PLAN.md:7` — один из двух вариантов, без новой инфраструктуры.
- Расширить существующий release-version шаг в `scripts/check.ts:74` проверкой жёстких строк в `scripts/iso.ts` и `scripts/verify.ts` (N2).
- При следующем добавлении враппера — выводить проверочный список в `rootfs.sh`/`verify.ts` из `overlay/usr/local/bin/`, а не третьей копией (N4); до этого — не трогать.
- Не вводить новые слои/абстракции: текущая форма (host-TS оркестрация → digest-пиненный builder → один `install.sh`/`ui.sh` на все пути установки) уже минимальна по ADR-007/008/012/067.

## Decision

pending
