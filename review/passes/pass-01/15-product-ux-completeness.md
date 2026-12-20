# Phase Report

- Pass: pass-01
- Phase: 15/41 — Product: UX Completeness
- Slug: product-ux-completeness
- Wave: Wave 4: Product
- Baseline commit: b2e51fe32985788bea142374830b8ded5f8a6610943b07fac6e61776eb65a68b
- Date: 2026-12-12
- Agent session: ses_d960c3b06ffeMhCJmT57OHzllj
- Verdict: PASS
- Files changed by reviewer: none

## Blockers

Нет.

## Non-blockers

### N1. Публичные install-journey пока завершаются контролируемым отказом

- Evidence: `install-online.sh:19` — `TARBALL_SHA256` пуст по умолчанию; `install-online.sh:35-38` — отказ без пина; `README.md:33,57-59` — публичные релизы не опубликованы, пин — часть release-процесса; `docs/index.html:37,60-61` — сайт уже ведёт на Releases и one-liner (файл `docs/install.sh` байт-в-байт равен `install-online.sh`, проверено `diff`).
- Note: внешнее условие pre-release, а не дефект состояния: отказ явный, с кодом 2 и без частичного применения. Не хватает опубликованного тарбола и вписанного SHA-256 (шаг ведётся в `RELEASE.md`/`STEP.md`).

### N2. У host CLI нет usage/help, а опечатки в флагах молча игнорируются

- Evidence: `scripts/cli.ts:51,89-94` — неизвестная команда даёт только `Unknown command: <name>` без списка команд, `--help` не обрабатывается; `scripts/common.ts:86-98` — `parseArgs` принимает любой `--key value`, вызывающие читают только знакомые ключи (`scripts/cli.ts:72-73` — опечатка в `--profile` молча даёт default `manual`); справка фактически живёт в `README.md:75-78,83-88` (таблица неполна).
- Note: выход и коды корректны, вред — только трение при ошибке ввода у dev-инструмента; доказанного вреда для конечного пользователя нет.

### N3. Непоследовательная пользовательская обратная связь при сбоях расширения

- Evidence: `extensions/boss@bogdanov-os/extension.js:408-411` — сбой запуска Run-диалога уходит только в `console.error` (Super+R молчит), тогда как недоступность ArcMenu уведомляет пользователя (`extension.js:375`); `extension.js:178-181,202-207` — отсутствие/неактивность Ubuntu Dock молча снимает Start-кнопку и пишет только в консоль.
- Note: в поставляемой конфигурации пути целы (helper проверяется `scripts/verify.ts:141`, dock включён в `overlay/etc/dconf/db/local.d/00-bogdanov-ui:40`); проявляется лишь в уже сломанной установке.

### N4. Визуальная приёмка Live/installed и реальные EXE/MSI остаётся отложенной

- Evidence: `PLAN.md:219` — pending: ручной GUI-installer click-through, Live visual check, real EXE/MSI trials, physical shortcut recheck; проверки запуска VM в этом ревью запрещены (`review/context.md:40-42`).
- Note: внешнее условие, не блокер: не хватает визуального прогона QEMU/KVM и живого Wine-запуска. Косвенные подтверждения есть (`PLAN.md:219` — autoinstall end-to-end ранее пройден; скриншоты сцен в `docs/shots/`).

### N5. Сайт: у карусели нет состояния загрузки/ошибки изображения и явной паузы

- Evidence: `docs/index.html:98` — смена `stage.src` без `onerror`/placeholder (битая картинка покажет alt/caption); `docs/index.html:103-112` — autoplay 4.5 с останавливается только hover'ом, кнопки паузы и `prefers-reduced-motion` нет.
- Note: все `docs/shots/*.jpg` трекаются в репозитории, контент статичен; моция подробнее относится к соседней фазе Accessibility.

## Checked

- **Run dialog (критичный journey Win+R/Alt+F2)** — `overlay/usr/libexec/boss-run-dialog`: пустой ввод запрещён и даёт ошибку (`:65`, OK disabled `:174,202-204`), ошибка выполнения показывается в диалоге и диалог остаётся открытым для повтора (`:163-165,253-255,278-294`), история пишется только на успех и кнопка истории disabled при пустой (`:41-48,156-157,292-294`), Browse — portal chooser (`:257-276`), терминальный fallback сохраняет набранное (`:96`); биндинг в `extensions/boss@bogdanov-os/schemas/org.gnome.shell.extensions.boss.gschema.xml:9`, стоковый prompt отключён `overlay/etc/dconf/db/local.d/00-bogdanov-ui:16`. Покрыто тестами `tests/run-dialog.test.ts:19-56`.
- **Start / system-tools меню** — `extension.js:423-456`: отсутствующие приложения фильтруются (`:459-472`), пустой Power-SubMenu прячется (`:445`), меню не бывает пустым (Search/Run/Desktop всегда есть); недоступный ArcMenu — `notifyError` (`:364-379`); locked-состояние везде закрыто гардами (`:365,388,416`); правый клик, Super+X (`:324-337`, gschema `:5`).
- **Destructive подтверждения** — Power/Log Out/Restart делегируются стоковым `SystemActions` с «…» (`extension.js:436-444`); `vm:stop` — только graceful powerdown без форс-килла, таймаут направляет в `vm:console` (`scripts/vm.ts:132-137`); `--fresh` архивирует старый диск вместо удаления (`scripts/vm.ts:94-96`, `scripts/autoinstall.ts:22,66`); `components:install` требует явный `--root` и отказывает в `/` и корне репозитория (`scripts/cli.ts:68`, `scripts/builder.ts:79`); live-установка сохраняет пользовательские файлы, перезаписывает только managed-пути (`install.sh:51-54,67-71`).
- **Install journey** — usage/отказы с exit 2 и причинами (`install.sh:14-17,21-24,26-37,44-50`), прогресс apt с таймингами (`install.sh:74-79`), финальный success с next-step «log out and back in» (`install.sh:122-124`, `install-online.sh:54`); online-путь печатает URL, проверяет SHA-256 до применения (`install-online.sh:45,49-53`); повторный запуск — refresh-путь (ADR-013).
- **Host CLI: loading/error/success/validation** — preflight до дорогой работы (`scripts/cli.ts:16-34`): нет Node/тулзов/места — actionable-ошибки с командой восстановления; `doctor` называет отсутствующее и куда идти (`scripts/cli.ts:42,46,48-49`); верхний catch печатает `ERROR: …` и ставит exit 1, стек — под `DEBUG` (`scripts/cli.ts:91-94`); `parseArgs` ругается на отсутствующее значение (`scripts/common.ts:94`, тест `tests/unit.test.ts:14-18`).
- **Build/VM recovery** — локи с инструкцией не сносить живые (`scripts/iso.ts:31,93`, `scripts/vm.ts:72`), кэш-расхождение лечится явным удалением (`scripts/iso.ts:37`), resume загрузки (`scripts/iso.ts:41`), success-строки `Verified original`/`Built … SHA256` (`scripts/iso.ts:69,210`), stamp-mismatch переассамблирует (`scripts/iso.ts:130-134`, `scripts/builder.ts:52-55`); VM-стейты: «не установлен»/«другой ISO» ведут к правильной команде (`scripts/vm.ts:82-92,124`), autoinstall ждёт с объяснением смотреть `serial.log`, на ошибке снимает failure.png и пробрасывает исходную (`scripts/autoinstall.ts:58-61,66,78-85`); `npm run check` гоняет все шаги и сообщает всё сразу (`scripts/check.ts:5-7,31-41,91`), `verify` — PASS/FAIL по строкам и сводка (`scripts/verify.ts:16-20,175-176`).
- **Эквивалентность CLI/GUI** — SPEC §8 обёртки все на месте (`overlay/usr/local/bin/*`, список в `scripts/verify.ts:142`); GUI-алиасы помечены `# boss-gui-alias` и не открывают терминал (`overlay/usr/libexec/boss-run-dialog:51-58,92-94`), `cmd` TTY-aware (`overlay/usr/local/bin/cmd:4-15`), alias-notice один раз на сессию и только в TTY (`overlay/usr/local/bin/boss-alias-notice:4`, тесты `tests/run-dialog.test.ts:58-132`); EXE/MSI — `Exec=wine start /unix %f` (`overlay/usr/share/applications/bogdanov-wine.desktop:4`) + mime-defaults при установке (`install.sh:107-110`).
- **Откат desktop-правок** — per-step rollback описан в `COOKBOOK.md` (напр. `:82,115,287`), указатель из `README.md:101`; дефолты dconf unlocked — пользовательские override сохраняются (`overlay/etc/dconf/db/local.d/00-bogdanov-ui:1`).
- **Responsiveness** — сайт: viewport (`docs/index.html:5`), fluid-контейнер и картинки, flex-wrap превью (`docs/index.html:11,16-24`); Run-диалог фиксирован 520×178 (`overlay/usr/libexec/boss-run-dialog:130-131`) и комфортно влезает в VM 1280×800 (`config.json:13-14`); прочие поверхности — стоковые GNOME-компоненты.
- **Recovery-пути загрузки** — GRUB «Try or Install BOSS» и «BOSS (safe graphics)» (`scripts/media.py:129-130`, проверка `scripts/verify.ts:78`).

## Not applicable

- Web-приложение с сессиями/аккаунтами/формами и серверными состояниями: проекта нет — это сборщик ОС; own-поверхности — GNOME extension, Run-диалог, CLI, статический сайт и стоковый installer (ADR-037, SPEC §9), их внутренние empty/error состояния принадлежат upstream и проектом не переопределяются.
- USB-write journey с подтверждением устройства: не реализована и отложена до VM-acceptance (ADR-053, SPEC §13); README предупреждает, что imaging-tool сотрёт носитель (`README.md:40-41`), подтверждение там — у внешнего инструмента.
- Платёжные/финансовые деструктивные действия и удаление persisted-данных пользователей: отсутствуют (нет БД и аккаунтов, ADR-043).

## Tool findings

- `git status --porcelain` — только `?? review/` (грязь вне review/ нет, вердикт выносится); `git rev-parse HEAD` = baseline `b2e51fe…`.
- `npm test` — 24/24 pass, 0 fail (`tests/run-dialog.test.ts`, `tests/boss-extension.test.ts`, windows-smoke EXE/MSI forwarding и др.).
- `npm run typecheck` — exit 0.
- `npm run check` — typescript/biome/tests/release-consistency/desktop-entries ok; **FAIL**: `shellcheck missing` и `pyflakes missing` в среде ревью (шаги не пропущены молча, честно отчитались с подсказкой `Run npm run setup`, `scripts/check.ts:63,69`) — факт окружения, не дефект кода.
- `diff install-online.sh docs/install.sh` — файлы идентичны.
- `grep TERMINAL_COMMANDS extensions/` — единственное вхождение, константа `extension.js:48-54` никем не читается (маршрутизация живёт в python-fallback `overlay/usr/libexec/boss-run-dialog:96`).
- Запрещённые `setup/build/vm:*` не запускались.

## Recommendations

- При release: вписать `TARBALL_SHA256` (N1) — уже запланировано в `RELEASE.md`/`STEP.md`, scope не расширять.
- Минимально: список команд в ошибке unknown-command и паритета ради `notifyError` в catch `_toggleRunDialog` (`extension.js:410`) — обе правки по одной строке, закрывают N2/N3.
- При следующем касании extension удалить мёртвую `TERMINAL_COMMANDS` (`extension.js:48-54`).
- Карусели сайта: пауза по `prefers-reduced-motion` и `onerror` на stage-картинке — в пакете с фазой Accessibility, не отдельным заходом.

## Decision

pending
