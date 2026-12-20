# Phase Report

- Pass: pass-01
- Phase: 26/41 — Operations: Performance & Resource Efficiency
- Slug: operations-performance-resource-efficiency
- Wave: Wave 6: Operations
- Baseline commit: b2e51fe32985788bea142374830b8ded5f8a6610943b07fac6e61776eb65a68b
- Date: 2026-12-12
- Agent session: ses_d95e51997ffel0h8gY59uUtkgv
- Verdict: BLOCKED
- Files changed by reviewer: none (orchestrator verifies with `git status`)

## Blockers

### B1. Source-тарбол для онлайн-установщика включает git-игнорируемый vendor-клон курсоров: размер ×6, пин не воспроизводим между dev-хостом и CI

- Evidence: `scripts/package-source.sh:28-32` — список `--exclude` у `tar` не содержит `boss-cursor/vendor`, хотя `.gitignore:20` определяет `/boss-cursor/vendor/` как локальный checkout апстрима; при этом `scripts/package-source.sh:19-22` обещает воспроизводимый архив, «shown checksum matches a tarball built anywhere (CI included)». Замер потоковым `tar` с точными exclude из скрипта на этом хосте (vendor присутствует): 40 108 записей, из них 39 414 (98%) — `boss-cursor/vendor/`, несжатый поток 256 112 640 байт; тот же tar с дополнительным `--exclude='./boss-cursor/vendor'`: 694 записи и 41 789 440 байт (см. Tool findings). В git vendor не трекается (`git ls-files boss-cursor/vendor` = 0; всего в HEAD 592 файла).
- Impact: задокументированный флоу пина (`STEP.md:242-246`: на dev-хосте прогнать `package:source`, вписать checksum, тегнуть) даёт пин от тарбола с vendor, а CI собирает тарбол без него и гейт `release.yml:111-115` («pinned checksum != built») валит тег-релиз; обходной путь — публиковать тарбол с dev-хоста как есть, тогда каждый пользователь `install-online.sh` качает (`install-online.sh:45-52`) архив кратно больше нужного (несжатый поток ×6,1 к чистому дереву). Это прямая дисфункция bundle size/сетевого ресурса, а не эстетика.
- Recommendation: одна строка — добавить `--exclude='./boss-cursor/vendor'` в список у `scripts/package-source.sh:29-31`, пересобрать пин `TARBALL_SHA256` после фикса. Scope не расширяется.

## Non-blockers

### N1. ISO 11,34 ГБ против стоковых 6,04 ГБ — измерено и осознанно отложено

- Evidence: `STEP.md:36-52` (таблица размеров, слоёное построение −42,5%, pruning −0,906 GiB), `STEP.md:89-107` (отложенное решение про дорогу ниже 10 ГБ с измеренными опциями: zstd-19 даёт лишь ~0,24 ГБ за 4 мин против 8 с, снятие `/pool` — ~1,29 ГБ ценой офлайн-драйверов, drop secureboot-вариантов — ~4,05 ГБ; «not a budget blocker», ~$0.02/мес переплаты R2); бюджета размера в `SPEC.md:113-115` нет, критерии приёмки размер не содержат.
- Note: вреда сейчас не доказано — релизный путь ограждён (`ADR.md:75`, диск-гард ≥80 ГБ), ISO едет workflow-артефактом. Пересмотреть перед первой публикацией, как записано.

### N2. Локальный disk-preflight разрешает старт сборки при объёме ниже документированного пика

- Evidence: `scripts/cli.ts:32` — порог 50e9 байт с текстом «the build needs ~50 GB»; документированный пик — ~55 ГБ (`release.yml:77-84`, разбивка в PLAN-истории: source+extract ~13 ГБ, work ~29 ГБ, output ~11 ГБ), для dev-хоста в README указано ~100 ГБ (`README.md:69`).
- Note: хост с 50–55 ГБ пройдёт preflight и получит ENOSPC посреди долгой сборки; ущерб ограничен потерей времени — кэши/стампы переживают перезапуск (см. Checked), релизный workflow защищён своим порогом 80 ГБ. Имеет смысл выровнять порог/сообщение preflight с пиком 55 ГБ.

### N3. `checkedBuild()` перехеширует весь ISO (~11,3 ГБ) на каждый VM-старт, в autoinstall-потоке — трижды

- Evidence: `scripts/iso.ts:217` — полный streaming SHA-256 без кэша по (size, mtime); вызывается в `scripts/vm.ts:78` на каждый launch, а `desktopVm` добавляет ещё `scripts/autoinstall.ts:18` и повторный `launch()` (`scripts/autoinstall.ts:49`, `scripts/autoinstall.ts:67`) — до трёх полных проходов по одному неизменному файлу за один прогон установки. Памяти это не стоит (`scripts/common.ts:65-69` — потоковый хэш), только латентности порядка десятков секунд на фоне лимита autoinstall 45 мин (`scripts/autoinstall.ts:59`).
- Note: это осознанная integrity-проверка перед VM-запуском; оптимизация (memo в пределах процесса/передача уже проверенного манифеста) уместна только при измеренной боли и не должна ослаблять сверку.

### N4. delta.py хэширует оба дерева целиком; тайминг дельты не отделён от squashfs/rsync

- Evidence: `scripts/delta.py:59-65`, `scripts/delta.py:197` — для каждого регулярного файла одинакового размера считаются полные SHA-256 parent и child (комментарий фиксирует сознательный correctness-тradeoff против mtime); в `scripts/rootfs.sh:129-149` один `[timing]` покрывает delta.py + mksquashfs + rsync-снапшот prev-root.
- Note: доказанного узкого места нет — величина не измерена отдельно. По правилу «optimize only evidenced bottlenecks» сначала разделить тайминги; ослаблять хэш-эквивалентность (mtime/size) без данных нельзя.

### N5. `vm --fresh` архивирует предыдущие VM-диски без какой-либо чистки

- Evidence: `scripts/vm.ts:94-96` — `rename(directory, …previous-<ts>)`; grep по `previous-` в scripts/docs даёт единственное место (код), процедуры удаления нет; диск — qcow2 до `config.json:12` 64 GiB (тонкий, фактический размер — установленная система), а сценарный драйвер делает fresh на каждый прогон (`scripts/vm-scenes.ts:107`).
- Note: dev-хост со временем копит архивные диски в git-игнорируемом `vm/` (сохранение состояния — ADR-058, намеренное); продуктовый ISO не затрагивается, вред — только заполнение dev-диска. Достаточно документированной чистки (`rm -rf vm/*.previous-*`) или prune «последний».

### N6. Фактические build/boot-тайминги неизмеряемы в этом ревью

- Evidence: команды записи запрещены контекстом ревью (`npm run build`, `vm:*`), визуальная VM-приёмка отложена до pre-release (`STEP.md:15-17`).
- Note: не хватает собранного ISO и прогона в QEMU/KVM на хосте с KVM; по recorded-цифрам репозитория (STEP ISO-раздел, rootfs `[timing]`-логи в коде) блокеров не видно — это недостающее внешнее условие, не находка.

## Checked

- Squashfs/ISO: кэш извлечения слоёв по штампу (`scripts/rootfs.sh:16-35`), `-processors "$(nproc)"` у unsquashfs/mksquashfs (`scripts/rootfs.sh:31`, `scripts/rootfs.sh:136`), zstd-3 с измеренным обоснованием «43% faster than level 6 for +3% size» (`scripts/rootfs.sh:134-135`), слоёные дельты дали −8,47 GiB по замеру (`STEP.md:47-52`); apt-архивы/листы переиспользуются между рутами (`scripts/rootfs.sh:91-93`).
- Кэши сборки: reuse кастомных рутов по ключу входов (`scripts/builder.ts:21-56`), пропуск пересборки ISO при неизменных входах (`scripts/iso.ts:109-134`), md5-кэш вместо перехеширования ~20 ГБ маппингов (`scripts/iso.ts:155-182`), кэш загрузок расширений/иконок между тремя рутами и сборками (`scripts/ui.sh:33-35`, `scripts/ui.sh:179-184`, `scripts/ui.sh:307-313`); streaming-хэши без буферизации в RAM (`scripts/common.ts:65-69`, `scripts/iso.ts:174-176`).
- Сеть: загрузка исходного ISO через resumable curl с retry и lock от конкурентных загрузок (`scripts/iso.ts:25-52`); pequeños fetch расширений последовательны, но закэшированы и с retry/backoff (`scripts/ui.sh:36-82`); поток целиком в память (`ui.sh:61`) при размерах зip расширений проблемы не создаёт — доказательств вреда нет.
- Конкурентность/ресурсы: блокировки build/download/VM-launch/autoinstall от параллельных тяжёлых операций (`scripts/iso.ts:29-33`, `scripts/iso.ts:90-95`, `scripts/vm.ts:69-74`, `scripts/autoinstall.ts:13-16`); VM-конфиг 4 CPU / 8192 MiB / тонкие 64 GiB (`config.json:9-15`, `scripts/vm.ts:48`, `:100`), релизный workflow: concurrency без cancel, timeout 180 мин, диск-гард ≥80 ГБ и уборка тулчейнов (`release.yml:32-39`, `:54-59`, `:77-84`).
- Runtime в госте: расширение без периодических таймеров/поллинга — единственный timeout 16 мс на время нажатия кнопки, снимается при destroy (`extensions/boss@bogdanov-os/extension.js:276-293`); перестановка часов — через compositor later, не таймер (`extension.js:154-174`); CSS мал (gtk.css 252 строки + extension 191 строк), тяжёлых blur/backdrop-эффектов в overlay не найдено — соответствует приоритету performance в ADR-019.
- Polling хост-тулинга: waitFor-интервалы 25 мс–5 с с дешёвыми пробами (pid/cmdline, serial.log) (`scripts/common.ts:100-108`, `scripts/vm.ts:118-137`, `scripts/autoinstall.ts:59-73`); boss-watch поллит раз в 350 мс, но дерево расширения ~72K — нагрузка пренебрежима, инструмент dev-only (`scripts/boss-watch.ts:102-118`); фиксированные sleep в vm-scenes и задержки ввода QMP 35–60 мс/клавишу — dev-драйвер скриншотов, в ISO не поставляется (`scripts/vm-scenes.ts:8-10`, `scripts/qmp.ts:83-92`).
- Размеры активов: overlay 932K, обои 260–277K каждое, поставляемые две курсорные темы по ~12,3 MiB логических — пренебрежимо против цепочки 5,83 ГБ (`STEP.md:64-69`, `STEP.md:81-82`); root-owned size-учёт в репозитории ведётся (`wc`/`du` замеры в Tool findings).
- Скорость гейтов: тесты и check быстрые (см. Tool findings); последовательные шаги `scripts/check.ts` суммарно секунды — параллелить нечего.
- Запрет на спекулятивную оптимизацию соблюдён в самом проекте: zstd-уровень выбран по замеру, level-19 измерен и отвергнут (`STEP.md:93-96`), хэш-эквивалентность delta.py сознательно не ослаблена.

## Not applicable

- Query count / латентность БД и HTTP API: БД и серверного рантайма в репозитории нет — продукт собирается локально в ISO, рантайм хоста — CLI и builder-контейнер, в госте — GNOME Shell; зависимость только dev-инструменты (`package.json:39-43`).
- Web-bundle / фронтенд-оптимизация: бандлера и веб-приложения нет, `docs/index.html` — статика; применимый аналог «бандла» (source-тарбол и ISO) покрыт в B1/N1.

## Tool findings

- `git status --porcelain` → только `?? review/` (вне review/ дерево чисто, вердикт выносим); `git rev-parse HEAD` → `b2e51fe32985788bea142374830b8ded5f8a6610943b07fac6e61776eb65a68b` — совпадает с baseline pass-01.
- `npm test` (`/usr/bin/time`) → 24/24 pass, duration_ms 2703,7, elapsed 2,83s, maxrss 85048kB.
- `npm run typecheck` → чисто, elapsed 0,87s, maxrss 244692kB.
- `npm run check` → elapsed 3,77s; шаги typescript/biome/tests/release-version/desktop-entries ок, FAIL только `shellcheck missing` и `pyflakes missing` — в этом окружении утилиты не установлены (ставится через `npm run setup`, запрещён в ревью); к производительности продукта не относится.
- Тарбол (потоковый tar со списком exclude из `scripts/package-source.sh:28-32`, без записи в репо): с vendor на диске — 40 108 записей из них 39 414 vendor (98%), 256 112 640 байт; с дополнительным exclude vendor — 694 записи, 41 789 440 байт; `du -sh boss-cursor/vendor` → 585M, `find boss-cursor/vendor -type f | wc -l` → 24624; для сравнения `git ls-files | wc -l` → 592.
- Размеры по дереву: `du -sh overlay extensions assets` → 932K / 72K / 484K; темы курсоров — по 13M (`du`) / ~12,3 MiB логических каждая; обои `overlay/usr/share/backgrounds/*` → 272K/260K.
- ISO-цифры взяты из репозитория (`STEP.md:40-45`): stock 6 482 409 472; layered+pruned 11 343 036 416 байт; цепочка bogdanov 5 833 474 048 байт.

## Recommendations

- B1: добавить `--exclude='./boss-cursor/vendor'` в `scripts/package-source.sh` и пересобрать пин — иначе тег-релиз падает на checksum-гейте либо пользователям онлайн-установщика уходит кратно раздутый тарбол.
- Выровнять порог свободного места в `scripts/cli.ts:32` с документированным пиком ~55 ГБ (как в workflow — ≥80 ГБ с запасом), чтобы preflight не пропускал обречённую сборку.
- Перед любыми оптимизациями: разделить `[timing]` у delta.py от mksquashfs/rsync в `scripts/rootfs.sh:129-149` и при появления боли рассмотреть in-process memo для `checkedBuild()` (`scripts/iso.ts:217`) без ослабления integrity-сверки.
- Задокументировать очистку `vm/*.previous-*` (N5) в README/STEP одной строкой.
- Решение по размеру ISO под 10 ГБ (N1) принять до первой публикации, как уже записано в `STEP.md:89-107`.

## Decision

pending
