# Phase Report

- Pass: pass-01
- Phase: 6/41 — Architecture: Data Model & Persistence
- Slug: architecture-data-model-persistence
- Wave: Wave 2: Architecture
- Baseline commit: b2e51fe32985788bea142374830b8ded5f8a6610943b07fac6e61776eb65a68b
- Date: 2026-12-12
- Agent session: ses_d962e5e59ffeERUAzTn2ejm1zk
- Verdict: PASS
- Files changed by reviewer: none (orchestrator verifies with `git status`)

## Blockers

Нет.

## Non-blockers

### N1. Версия релиза продублирована в имени ISO/volid/marker вне проверки check

- Evidence: `scripts/iso.ts:23`, `scripts/iso.ts:138`, `scripts/iso.ts:188` и `scripts/verify.ts:58` жёстко содержат `26.04.1-boss.1`/`BOGDANOV_OS_26_04_BOSS_1`, а `scripts/check.ts:74` сверяет только `install-online.sh` и `release.txt`; при этом `RELEASE.md:15` заявляет три места и enforcement, а `.github/workflows/release.yml:129`, `:139`, `:153` собирают имя ISO из версии `package.json`.
- Note: На текущем baseline все литералы согласованы, поэтому вреда сейчас нет. При следующем bump по документированной процедуре (`RELEASE.md:15`) сборка запишет файл со старым именем, `verify` (та же зашитая volid) пройдёт, а релизный workflow упадёт поздно — на `cat`/upload ожидаемого имени. Минимальное исправление: выводить имя/volid из версии `package.json` либо добавить эти литералы в шаг `scripts/check.ts:74`.

### N2. Ключ кэша сборки не покрывает все входы ui.sh

- Evidence: `scripts/builder.ts:21`–`:34` хэширует install/ui/rootfs/media/delta/components/Dockerfile, overlay, две курсорные темы и расширение, но не `assets/icons/emblem-symbolic-link.svg`, единственный `assets/`-вход в `scripts/ui.sh:229`; дополнительно дерево иконок кэшируется по `scripts/ui.sh:170`–`:178` (tarball SHA + ручная `icons_cache_version`), а при cache-hit фиксы пропускаются (`scripts/ui.sh:179`–`:184`).
- Note: Изменение только этого SVG не меняет ключ (`scripts/builder.ts:35`–`:37`) — корни переиспользуются (`scripts/builder.ts:51`–`:54`), сборка ISO пропускается (`scripts/iso.ts:129`–`:132`). Вреда молчаливой поставки нет: `scripts/verify.ts:123`–`:127` сравнивает эмблему в ISO с текущим исходником и падает громко. Та же fail-safe логика — у ручного bump версии кэша иконок. Не блокер; при желании добавить `assets/icons/emblem-symbolic-link.svg` в список входов `scripts/builder.ts:21`.

### N3. Managed overlay в non-live повторном запуске на уже настроенный корень не обновляется

- Evidence: `install.sh:67`–`:71` перезаписывает managed-пути только при `live=1` (проверено модельной bash-симуляцией условия: non-live+существует → PRESERVE, live → COPY); `components:install` идёт именно non-live путём: `scripts/builder.ts:77`–`:82` → `scripts/components.sh:43` (`install.sh --root`), тогда как `scripts/ui.sh:112`, `:133`, `:145` расширения/курсоры при этом заменяет (`rm -rf`).
- Note: Повторный `components:install` на тот же смонтированный корень может оставить старые `00-bogdanov-ui`/apt-указы при новых расширениях; гейт `scripts/rootfs.sh:48`–`:50` проверяет наличие/профиль, не свежесть содержимого. Основные пути не затронуты: ISO строится на свежих корнях (`scripts/rootfs.sh:11`, `:90`–`:95`), а пользовательский `--live` обновляет managed-файлы. Dev-команда, сегодняшнего вреда нет.

### N4. Идентичность переиспользуемых артефактов местами — size+mtime вместо хэша

- Evidence: `scripts/builder.ts:44`–`:48` переиспользует корни по size+mtime при том, что SHA-256 в штампе хранится (`scripts/builder.ts:72`); аналогично md5-кэш `scripts/iso.ts:169`–`:172`, штамп слоёв по размеру `scripts/rootfs.sh:21`, поверхностный reuse распаковки `scripts/iso.ts:77` (каталог + штамп, без проверки содержимого).
- Note: Правки исходников от этого не страдают — входы хэшируются по содержимому (`scripts/builder.ts:35`–`:37`); риск ограничен git-игнорируемыми кэшами при timestamp-сохраняющей подмене (`cp -p`/tar-restore того же размера) и частично ловится пост-проверками (`scripts/verify.ts:91`, `:95`). Спекулятивный сценарий tamper-уровня, не блокер.

### N5. Формы persisted-JSON валидируются только кастом

- Evidence: `scripts/common.ts:41` (`config.json as Config` без runtime-проверки), `scripts/vm.ts:9` (`machine: unknown`), равенство машин — `JSON.stringify` (`scripts/vm.ts:43`–`:45`).
- Note: Файлы доверенные и трекаются в репозитории; битый `config.json` упадёт downstream в аргументах QEMU (`scripts/vm.ts:48`), а перестановка ключей в `config.json` даёт ложный mismatch → `--fresh` с сохранением диска (`scripts/vm.ts:92`, `:94`–`:96`) — отказ в безопасную сторону. Улучшение без доказанного вреда.

### N6. Внешняя проверка отложена (non-blocker)

- Evidence: `review/context.md:56`, `PLAN.md:85`.
- Note: Не хватает визуальной приёмки применённых по умолчанию настроек на чистом Live/installed в VM на этом baseline и реальных EXE/MSI-прогонов через Wine-prefix; по правилам фазы это условие среды, а не дефект модели данных.

## Checked

- Своей БД нет: поиск по tracked `scripts/ overlay/ extensions/ tests/ install*.sh config.json package.json` (`sqlite|postgres|mysql|redis|mongodb|leveldb`) — совпадений нет; рантайм-зависимостей нет, только dev-инструменты (`package.json:39`–`:43`), согласуется с ADR-067.
- Конфигурация сборки: единый `config.json` (пин исходного ISO + ресурсы VM), тип `Config` в `scripts/common.ts:8`–`:23`; согласованность версии релиза между тремя местами — `scripts/check.ts:74`–`:81`.
- Persistence пользовательских настроек: `overlay/etc/dconf/profile/user:4`–`:5` и `ubuntu:4-5` — `user-db:user` выше `system-db:local`; дефолты в `overlay/etc/dconf/db/local.d/00-bogdanov-ui:1` объявлены unlocked, компилируются `dconf update` (`scripts/ui.sh:421`); schema-оверрайды `99_bogdanov.gschema.override` (`scripts/ui.sh:394`–`:420`); skel — только для новых пользователей (`overlay/etc/skel/.config/gtk-4.0/gtk.css:1`–`:5`), существующие файлы и профили сохраняет `install.sh:52`–`:54`, `:69`–`:71` (ADR-013).
- Владение/upstream-целостность: dpkg-divert `/etc/os-release` идемпотентен по truename (`install.sh:80`–`:90`), меняются только display-поля (`install.sh:98`), технические идентификаторы стоковые; аналогичные divert-ы pixmap-ов в `scripts/ui.sh:332`–`:347`; пакеты — стоковый APT (`install.sh:77`–`:78`), манифест версий пишется в образ (`install.sh:120`).
- Wine: проект не управляет префиксом — нет `WINEPREFIX` в скриптах/overlay; обработчик `overlay/usr/share/applications/bogdanov-wine.desktop:5` (`wine start /unix %f`), стандартный per-user префикс upstream по `SPEC.md:65`.
- Идентификаторы сущностей: UUID и схема расширения (`extensions/boss@bogdanov-os/metadata.json:2`, `:8`), профили VM по белому списку (`scripts/vm.ts:22`–`:24`), цепочка слоёв squashfs как dot-идентификаторы Casper/Subiquity (`scripts/rootfs.sh:14`–`:18`, `:130`–`:148`).
- Целостность артефактов: подпись манифеста + пин SHA-256 источника (`scripts/iso.ts:62`–`:68`); штампы `extracted.json`/`completed.json`/`iso-stamp.json` (`scripts/iso.ts:77`–`:84`, `scripts/builder.ts:74`, `scripts/iso.ts:114`–`:134`); `output/build.json` с провенансом (`scripts/iso.ts:206`) и повторной сверкой хэша перед VM (`scripts/iso.ts:214`–`:218`); атомарная запись JSON tmp+rename (`scripts/common.ts:47`–`:52`) у state/штампов; `wx`-локи от параллельных сборок/загрузок/VM (`scripts/iso.ts:29`–`:33`, `:90`–`:95`, `scripts/vm.ts:69`–`:74`).
- Жизненный цикл VM-состояния: `state.json` с `isoSha256`+`machine` (`scripts/vm.ts:101`–`:102`), mismatch отказывает в загрузке (`scripts/vm.ts:92`), `--fresh` переименовывает каталог с сохранением диска (`scripts/vm.ts:94`–`:96`), диск без метаданных не перезаписывается (`scripts/vm.ts:99`); стадии установки `created/installing/installed/ready` (`scripts/autoinstall.ts:54`–`:55`, `:63`–`:64`, `:76`); все артефакты вне репозитория (`.gitignore:2`–`:9`).
- Границы транзакций: установка в корень не атомарна (apt → divert → mimeapps → ui.sh, `install.sh:74`–`:121`), но идемпотентна и безопасна к повтору (ADR-013), пользовательские профили не трогаются; временных файлов/отката за пределы этого не требуется на PoC-стадии.

## Not applicable

- Tenancy и мульти-пользовательская изоляция: BOSS — однопользовательская десктопная ОС; аккаунт создаёт стоковый установщик (`SPEC.md:99`), регистрация и телеметрия отсутствуют по ADR-043 (`ADR.md:47`).
- Реляционные сущности, CRUD, кросс-хранилищные транзакции и миграции схемы пользовательской БД: прикладной БД и собственных пользовательских данных нет; персистентность — upstream-хранилища (dpkg, dconf/GSettings, Wine-префикс) плюс версионируемые файлы конфигурации/штампы сборки.
- Backup/restore и retention пользовательских данных: явно отложены после MVP (ADR-044, `ADR.md:48`); проект сам пользовательских данных не хранит.
- Спекулятивные хранилища: не введены — ни БД, ни очереди, ни кэши-сервисы; только файлы в git-игнорируемых каталогах сборки/VM.

## Tool findings

- `git status --porcelain` — только `?? review/`; `git rev-parse HEAD` = `b2e51fe32985788bea142374830b8ded5f8a6610943b07fac6e61776eb65a68b` (совпадает с baseline; дерево вне `review/` чистое, вердикт вынесен).
- Поиск БД-движков по tracked-файлам (`git ls-files scripts overlay extensions tests install.sh install-online.sh config.json package.json | xargs grep -lEi 'sqlite|postgres|mysql|redis|mongodb|leveldb'`) — совпадений нет.
- `npm test` — 24 pass, 0 fail.
- `npm run typecheck` — exit 0.
- `npm run check` — failures только `shellcheck` и `python (pyflakes + compile)` из-за отсутствующих в окружении бинарей (`shellcheck missing`, `pyflakes missing`); шаги typescript/biome/tests/release version consistency/desktop entries — ok.
- Bash-модель условия `install.sh:69`: non-live managed+exists → PRESERVE, live managed+exists → COPY (подтверждает чтение кода для N3); результат — в Tool findings, не в blocker.

## Recommendations

- Включить имя ISO и volid в проверку консистентности версии (`scripts/check.ts:74`) или выводить их из `package.json` — одна правка закрывает поздний отказ релизного workflow (N1).
- Добавить `assets/icons/emblem-symbolic-link.svg` в список входов хэша сборки (`scripts/builder.ts:21`) (N2).
- Решить, должен ли non-live rerun на уже настроенный корень обновлять managed overlay так же, как `--live`, и зафиксировать решением в `install.sh:67`–`:71` (N3).

## Decision

pending
