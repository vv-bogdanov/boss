# Context pack: BogdanovOS для агентов ревью

Заполняется оркестратором в каждый промпт фазы (вместе с `templates/agent-prompt.md`).
Baseline-коммит подставляется при создании прохода (см. `passes/pass-NN/INDEX.md`).

## Что за проект

Bogdanov OS (BOSS) — сборщик Ubuntu Desktop 26.04.1 LTS: стоковая ОС + overlay,
GNOME-интерфейс «как Windows», совместимость через WineHQ. Своё — только сборка
и интеграция, апстрим не форкается (ADR-001–015). Требования: `SPEC.md`;
решения: `ADR.md`; ход работ и история: `PLAN.md`. Приоритеты оценки (SPEC §14):
надёжность → знакомый UX → совместимость с апстримом → низкая стоимость поддержки →
меньше своего кода → меньше зависимостей → полировка.

## Карта репозитория (объекты ревью)

| Область | Где | Что это |
|---|---|---|
| Host CLI (TypeScript/Node) | `scripts/cli.ts`, `common.ts`, `builder.ts`, `iso.ts`, `verify.ts`, `check.ts`, `vm.ts`, `qmp.ts`, `autoinstall.ts`, `vm-scenes.ts`, `boss-watch.ts` | команды из `package.json` (`setup/preload/build/vm:*`, `test`, `check`) |
| Build-скрипты (bash) | `install.sh`, `install-online.sh`, `build-iso.sh`, `scripts/ui.sh`, `rootfs.sh`, `components.sh`, `package-source.sh`, `Builder.Dockerfile` | применение overlay, сборка ISO, онлайн-установка |
| Build-утилиты (python) | `scripts/media.py`, `delta.py` | медиа/ISO-метаданные, дельты squashfs |
| Overlay | `overlay/etc`, `overlay/usr` | dconf-дефолты, темы, иконки, обои, desktop-entries, схемы |
| Расширение | `extensions/boss@bogdanov-os/` | GNOME Shell extension (JS + gschema) |
| Курсорные темы | `boss-cursor/themes/{Yaru,Yaru Inverted,yaru-white}` | Xcursor-бины + SVG-source, CC-BY-SA-4.0 |
| Assets/бренд | `assets/`, `config.json` | логотипы, обои, пины версий/хешей |
| Тесты | `tests/*.test.ts` | `npm test` (node --test); гейт — `npm run check` |
| Документация | `*.md` в корне, `docs/`, `rebranding/COOKBOOK.md`, `research/` | ADR/SPEC/PLAN/STEP/COOKBOOK и пр. |

## Исключения (не объекты ревью)

- `.git/`, `node_modules/`
- `original/`, `work/`, `output/`, `vm/` — git-игнорируемые артефакты (ISO, корни, VM-диски)
- `boss-cursor/vendor/` — полный клон upstream `ubuntu/yaru` (~37k файлов, только источник курсоров)
- бинарные ассеты перечислять не нужно: `boss-cursor/themes/*/cursors/*` (семплировать по необходимости)
- `review/` — процесс самого ревью (агент его не ревьюит, кроме Delivery: Documentation по запросу оркестратора)
- `scripts/__pycache__/`

## Разрешённые проверки (read-only)

`git status/log/diff/ls-files`, точечные `grep`/`find`/`wc`, `npm test`,
`npm run typecheck`, `npm run check`. Запрещены: правки файлов, `npm run setup/build/vm:*`,
`components:install`, любые команды записи (в т.ч. `--write` у линтеров).
У каждой находки — доказательство `path:line` из реально прочитанных файлов;
команды и их результаты — в раздел Tool findings отчёта, а не в blocker.

## Маппинг углов на проект

Веб-формулировки фаз применяются по смыслу к сборке ОС; аналог отсутствует —
явный «Not applicable» с обоснованием.

- **Runtime contracts / границы** — аргументы CLI и `install.sh`, env, пути пользователя,
  `config.json`, скачиваемый tarball в `install-online.sh` (SHA-256), парсинг ISO/медиа в `media.py`.
- **Data model & persistence** — БД нет: overlay/dconf-дефолты, skel, состояние VM (`vm/`
  вне ревью), применяемые при установке настройки. «No persistent data» — честный pass-основание там уместно.
- **Type safety** — строгий TS в `scripts/*.ts` и `tests/`; bash/python — нетипизированные зоны, оценивать отдельно.
- **Product/UX/accessibility** — только код/конфиг/overlay/dconf; визуальная приёмка в VM отложена pre-release (PLAN) — отсутствие визуальной проверки это non-blocker, не blocker.
- **Performance** — размер ISO/слоёв, время сборки: только измеренные/записанные в репозитории цифры; спекулятивная оптимизация — не blocker.
- **Privacy/security** — секреты в скриптах и репозитории, загрузки по сети, телеметрия отсутствует по ADR-043, права на установку/удаление.
- **CI/release** — `npm run check` как гейт; tag-only релиз по ADR-070/071; PR-CI отсутствует по ADR-041 (не трактовать как blocker без учёта ADR).
- **Deployment/staging, USB** — стаджинга и USB-пути вне MVP (ADR-053 и др.); недоступность внешней среды — non-blocker.

## Заметки по baseline

- Текущая (на момент подготовки каркаса) точка: `b2e51fe`. Каждый проход фиксирует свой
  baseline в `INDEX.md`; находки относятся только к коду этого коммита.
- Известный отложенный долг (не находки по умолчанию, сверяться с PLAN):
  финальная визуальная приёмка Live/installed и реальные EXE/MSI-прогоны отложены до pre-release;
  installer-branding ограничен стоковым UX (документированное ограничение).
