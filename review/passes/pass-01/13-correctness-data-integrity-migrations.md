# Phase Report

- Pass: pass-01
- Phase: 13/41 — Correctness: Data Integrity & Migrations
- Slug: correctness-data-integrity-migrations
- Wave: Wave 3: Correctness
- Baseline commit: b2e51fe32985788bea142374830b8ded5f8a6610943b07fac6e61776eb65a68b
- Date: 2026-12-12
- Agent session: ses_d9611283dffewhzdxMj4DVBpGX
- Verdict: PASS
- Files changed by reviewer: none (orchestrator verifies with `git status`)

## Blockers

Нет.

## Non-blockers

### N1. Stale wx-локи после SIGKILL/потери питания требуют ручного удаления

- Evidence: `scripts/iso.ts:90-95`, `scripts/autoinstall.ts:13-16`, `scripts/vm.ts:69-74` — эксклюзивное создание lock-файла (`wx`) в `finally` снимается, но при жёстком убийстве процесса файл остаётся; сообщения build/desktop (`scripts/iso.ts:93`, `scripts/autoinstall.ts:16`) не подсказывают удаление stale-лока, в отличие от download (`scripts/iso.ts:31`) и VM (`scripts/vm.ts:72`). Тот же класс: backup в `mktemp -d` у `scripts/components.sh:6,30-42` теряется при SIGKILL — trap restore не сработает.
- Note: поведение fail-closed (повторный запуск блокируется, а не портит данные), локи лежат в git-игнорируемых `work/`/`vm/`, имя файла сообщение называет. Улучшение формулировок, не дефект целостности.

### N2. Окно rename-до-state в autoinstall: повторный запуск после крэша между ними упадёт на отсутствующем serial.log

- Evidence: `scripts/autoinstall.ts:62-64` — `rename(serial.log → install-serial.log)` выполняется до записи `stage: installed`; при крэше в этом окне rerun снова читает `serial.log` (`scripts/autoinstall.ts:60`) и получает сырой ENOENT без подсказки про `--fresh` (который путь восстановления даёт: `scripts/autoinstall.ts:66`, `scripts/vm.ts:94-96`).
- Note: окно — миллисекунды, поверхность — только dev-VM в `vm/`; диск не повреждается, следующий `--fresh` архивирует профиль и ставит заново.

### N3. boss-watch никогда не чистит старые ревизии и бэкапы

- Evidence: `scripts/boss-watch.ts:79-88` — каждый publish создаёт новый каталог `boss-revisions/<uuid>`, удалений нет; `scripts/boss-watch.ts:65-71` — при смене loader делается новый `boss-dev-backup.*` в XDG_STATE. Loader-у нужен только `current` + `good` (`scripts/boss-dev-loader.js:89-92,121-125`).
- Note: инструмент только dev-хоста, ревизии — текстовые файлы расширения; рост медленный и вручную удаляемый. Restore прежней установки документирован как ручной откат из бэкапа (`COOKBOOK.md:20-22`).

### N4. Кэш иконок Win11 доверяет только наличию index.theme и заполняется неатомарно

- Evidence: `scripts/ui.sh:179` — cache-hit определяется наличием четырёх `index.theme`; перезаполнение `scripts/ui.sh:307-313` делает `rm -rf` + копирование по темам без маркера завершённости. Крэш посреди копирования оставит формально валидный, но неполный кэш до ручного сброса или бампа `icons_cache_version` (`scripts/ui.sh:170-172`).
- Note: поверхность — косметика в dev-кэше `work/ui-cache/`; `scripts/verify.ts:124-127` ловит хотя бы отсутствие emblem-файла. Остальные ассеты кэша при этом хэшируются по tarball (`scripts/ui.sh:169,187-188`), риск ограничен пре­рванной локальной сборкой.

### N5. Переиспользование корней в builder сверяет размер+mtime, хотя sha256 уже посчитан и сохранён

- Evidence: `scripts/builder.ts:43-55` — reuse-решение по `size`/`mtimeMs`; `scripts/builder.ts:67-74` — sha256 корней пишется в stamp, но в reuse-проверке не используется. Ниже по цепочке расхождение всё равно ловится: `scripts/verify.ts:89-91` сверяет sha256 слоёв из ISO с manifest, а `scripts/iso.ts:129,206-209` привязывает пересборку к ключу+size+mtime готового ISO.
- Note: чтобы проскользнуть, нужно точечное повреждение с сохранением размера и mtime в локальном dev-дереве; защита в глубину есть, цена вопроса — хэширование гигабайтов squashfs на каждом reuse (от него md5cache в `scripts/iso.ts:155-182` специально уходит).

### N6. Запись /etc/os-release и mimeapps.list на живой системе — in-place, без tmp+rename

- Evidence: `install.sh:99-101` (`write_text`), `install.sh:102-110` (`mime.open('w')`); при этом TS-сторона проекта уже использует атомарный паттерн `scripts/common.ts:47-52`.
- Note: окно записи одного маленького файла, rerun чинит оба файла детерминированно (`install.sh:91-111` идемпотентен), пользовательский `~/.config/mimeapps.list` не затрагивается — страдает только системный дефолт при точном попадании крэша.

### N7. `npm run check` в окружении ревью не проходит из-за отсутствующих shellcheck/pyflakes

- Evidence: `scripts/check.ts:62-72` — шаги корректно фейлятся с setup-подсказкой, а не пропускаются молча; в этом окружении инструментов нет, `npm run setup` ревьюеру запрещён.
- Note: внешнее условие среды, не дефект проекта; тесты и typecheck в том же прогоне зелёны (см. Tool findings).

## Checked

- Граница baseline: `git status` — чисто вне `review/` (только `?? review/`), HEAD == baseline b2e51fe; вердикт выносится.
- ADR-013/044/058/059 и SPEC §9–13, §14 прочитаны; PLAN по rerun/backup/VM-состоянию (`PLAN.md:11,27,37-43,221-222`, «No installed systems require migration» — `PLAN.md:209`).
- Своей БД/хранилища нет: `git grep` по sqlite/SQL/localStorage/тулам БД по owned-коду — совпадений нет (только лицензионная проза); runtime-зависимостей ноль (`package.json:39-43` — только devDeps). «Persistent data» проекта — (a) системные дефолты в образе: dconf system-db unlocked (`overlay/etc/dconf/db/local.d/00-bogdanov-ui:1-3`, профили `overlay/etc/dconf/profile/user:4-5`), gschema override, skel; (b) правки живой системы; (c) dev-состояние в git-игнорируемых `original/work/output/vm` (`.gitignore`) и XDG у boss-watch.
- Атомарные записи и порядок «сначала успех, потом маркер»: tmp+rename JSON (`scripts/common.ts:47-52`), download .part+sha256+rename (`scripts/iso.ts:35-47`), extract в tmp с последующей записью stamp (`scripts/iso.ts:73-85`), ISO через `.part` с записью stamp последней (`scripts/iso.ts:139-191,209`), кэш загрузок ui.sh через tmp.replace (`scripts/ui.sh:74-76`), указатель ревизии boss-watch через rename (`scripts/boss-watch.ts:84-86`) + `good`-fallback loader (`scripts/boss-dev-loader.js:103-125`).
- Идемпотентность/rerun: copy-if-absent + whitelist перезаписи только управляемых путей (`install.sh:51-72`), идемпотентные ветки dpkg-divert (`install.sh:81-90`, `scripts/ui.sh:332-342`), fetch с sha256-гейтом до `rm -rf` (`scripts/ui.sh:111-113`), детерминированный tarball (`scripts/package-source.sh:19-33`), uefi.fd копируется только при отсутствии (`scripts/vm.ts:105`), диск без метаданных не перезаписывается (`scripts/vm.ts:99`).
- Частичные сбои: `set -euo pipefail` во всех shell-скриптах; trap-восстановление resolv.conf/policy-rc.d/cdrom.sources (`scripts/components.sh:7-22`), чистка staging (`scripts/ui.sh:28`, `install-online.sh:43-44`), umount-trap (`scripts/rootfs.sh:6-11`); stamp сносится до пересборки (`scripts/builder.ts:57`) и пишется после успеха; verify-гейт перед squash (`scripts/rootfs.sh:39-97`) и пост-чек ISO (`scripts/verify.ts`). Расхождение ISO/build.json после крэша обнаруживается в `checkedBuild` (`scripts/iso.ts:214-218`).
- Транзакции/уникальность делегированы апстриму: apt/dpkg и их локи, diversions — реестр dpkg (ADR-005 `ADR.md:9`); пины sha256 источника с GPG-проверкой манифеста (`scripts/iso.ts:62-68`, `config.json:5`), пины расширений/иконок (`scripts/ui.sh:121-127,169`), пустой пин tarball = отказ (`install-online.sh:35-38`), релизный workflow их же и enforced (`release.yml:101-115`) при сериализации повторов по ref (`release.yml:32-34`).
- Единственная runtime-запись расширения в пользовательские настройки — одноразовая миграция favorite-apps с сохранением остальных и гардом is_writable (`extension.js:20,350-353`), идемпотентна по построению; gschema только дефолты (`org.gnome.shell.extensions.boss.gschema.xml:4-11`).
- VM-состояние: stage-машина на атомарном `state.json` (`scripts/autoinstall.ts:55,64,76`), привязка к sha образа и конфигу (`scripts/vm.ts:43-45,84,92`), `--fresh` архивирует старый профиль вместо удаления (`scripts/vm.ts:94-96`) — соответствует ADR-058.

## Not applicable

- Ограничения/уникальность/транзакции схемы БД и миграции схемы: базы данных нет, schema-миграций нет; обновления системы — штатный путь Ubuntu (ADR-006/014), системные дефолты не трогают user-db (`overlay/etc/dconf/profile/user:4-5`). «No installed systems require migration» — `PLAN.md:209`.
- Продуктовый backup/restore пользовательских данных: отложен после MVP (ADR-044, `ADR.md:48`; SPEC §13, `SPEC.md:121`; варианты — `PLAN.md:164`). Вместо него в scope MVP: пересобираемость из закешированного/перепроверяемого источника и сохранение VM-дисков.
- Многопользовательская конкурентность/tenancy: host CLI — однопользовательский dev-инструмент; защита от конкурентных запусков — wx-локи (`scripts/iso.ts:29,92`, `scripts/vm.ts:71`, `scripts/autoinstall.ts:15`) и upstream-локи apt/dpkg.
- Retention/экспорт/удаление пользовательских данных и аккаунты: не собираются; телеметрии нет (ADR-043, `ADR.md:47`).

## Tool findings

- `git status --porcelain` → только `?? review/`; `git rev-parse HEAD` → `b2e51fe32985788bea142374830b8ded5f8a6610943b07fac6e61776eb65a68b`; `git diff` пуст (до и после проверок).
- `npm test` → 24/24 pass, 0 fail (~2.8 s), включая тесты delta.py и sameImage/state.
- `npm run typecheck` → exit 0, ошибок нет.
- `npm run check` → exit 1: FAIL только `shellcheck` и `python (pyflakes + compile)` — инструменты отсутствуют в окружении ревью (`scripts/check.ts:63,69`); typescript, biome, tests, release-version-consistency, desktop entries — ok.
- `git grep` свипы: DB/SQLite/localStorage по owned-коду — пусто; write-API в TS — только перечисленные в Checked места; `set_` GSettings в shipped-коде — одна миграция (`extension.js:353`); локи — четыре wx-точки, все в `finally` снимаются.

## Recommendations

- Кандидат в батч: унифицировать две in-place записи `install.sh:99-110` под уже существующий tmp+rename паттерн (`scripts/common.ts:49-51`) — os-release/mimeapps через временный файл в том же каталоге.
- Кандидат в батч: маркер `.complete` (записывается последним) или атомарная смена каталога для icons-кэша (`scripts/ui.sh:179,307-313`).
- Кандидат в батч: прунинг boss-watch — оставлять `current` + `good` + последний бэкап, остальное удалять при publish (`scripts/boss-watch.ts:79-88`); заодно stale-подсказки в сообщениях локов build/desktop по образцу `scripts/iso.ts:31`.
- Мелочь: в autoinstall читать `install-serial.log` как fallback, если `serial.log` уже переименован (`scripts/autoinstall.ts:60-64`), либо писать stage до rename.

## Decision

pending
