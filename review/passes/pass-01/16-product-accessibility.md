# Phase Report

- Pass: pass-01
- Phase: 16/41 — Product: Accessibility
- Slug: product-accessibility
- Wave: Wave 4: Product
- Baseline commit: b2e51fe32985788bea142374830b8ded5f8a6610943b07fac6e61776eb65a68b
- Date: 2026-12-12
- Agent session: ses_d9609f306ffe4OcrBqp0iLIp8Y
- Verdict: PASS
- Files changed by reviewer: none (orchestrator verifies with `git status`)

## Blockers

Нет.

## Non-blockers

### N1. Run-диалог: поле ввода и кнопка истории без программных меток

- Evidence: `overlay/usr/libexec/boss-run-dialog:145-147` — подпись «Open:» создана, но нигде не связана с `Gtk.Entry` (нет `set_mnemonic_widget`/accessible-label; grep по `accessible|mnemonic` в owned UI даёт только `extensions/boss@bogdanov-os/extension.js:242` и tooltip истории `:230`); `overlay/usr/libexec/boss-run-dialog:156-158` — `Gtk.MenuButton` только с `icon_name="pan-down-symbolic"`, без tooltip и accessible name.
- Note: Haupt-контекст частично компенсируется заголовком окна (`overlay/usr/libexec/boss-run-dialog:130`) и тем, что история доступна с клавиатуры через Up/Down (`overlay/usr/libexec/boss-run-dialog:216-221`), а OK/Cancel/Browse — текстовые кнопки (`overlay/usr/libexec/boss-run-dialog:174-181`). Скринридер, вероятно, объявит поле и кнопку без имени; минимальное исправление — связать label↔entry и дать history-кнопке label/tooltip «History». Доказанного вреда для основной функции (ввод с клавиатуры работает) нет, поэтому не blocker.

### N2. Run-диалог: ошибка только визуальная и может обрезаться

- Evidence: `overlay/usr/libexec/boss-run-dialog:163-165` — `Gtk.Label` ошибки без wrap; `_fail` (`overlay/usr/libexec/boss-run-dialog:253-255`) просто ставит текст и `visible=True`, фокус не перемещается, live-announcement не настраивается; окно фиксировано `resizable=False, default_width=520, default_height=178` (`overlay/usr/libexec/boss-run-dialog:130-131`); тексты ошибок приходят из GLib (`overlay/usr/libexec/boss-run-dialog:118-121`) и могут быть длинными.
- Note: при увеличенном масштабе текста длинная ошибка может не поместиться/обрезаться, а пользователь Orca может не услышать её появление. Рекомендация минимальна: `wrap=True` у label ошибки и проверка озвучивания в VM-проходе (см. N7). Пустой ввод при этом корректно отсечён (`sensitive=False` у OK — `overlay/usr/libexec/boss-run-dialog:174,202-204`, гард — `:282-283`).

### N3. Фокус у общих Shell icon-button не описан в shared CSS; фокусная заливка панели — очень слабоконтрастная

- Evidence: `extensions/boss@bogdanov-os/stylesheet.css:8-31` — для quick-settings/notification/modal icon-button заданы rest (`transparent !important`), `:hover`/`:checked` и `:active`, но нет `:focus`; при этом `COOKBOOK.md:529` утверждает, что «keyboard focus still give feedback» (подразумевается upstream Yaru — не проверено). В светлой теме фокус кнопок панели = та же 18%-серая заливка, что hover (`extensions/boss@bogdanov-os/stylesheet-light.css:21-24`); вычисленный контраст этой заливки к фону `#f1f1f1` — 1.20:1.
- Note: клавиатурная работа кнопок не ломается, upstream-тема может давать свой фокусный контур поверх — без VM не доказать. Кандидат в правку на визуальном проходе: добавить `:focus` в селекторы рядом с `:hover` в `stylesheet.css:16-23`.

### N4. Alt+Tab как переключатель приложений отключён дефолтами — расходится с SPEC/COOKBOOK

- Evidence: `overlay/etc/dconf/db/local.d/00-bogdanov-ui:17-18` — `switch-applications=@as []` и `switch-applications-backward=@as []`; при этом `SPEC.md:57` требует «Alt + Tab — Switch windows», а `COOKBOOK.md:559` утверждает «Alt+Tab remains assigned to window switching». Альтернативный клавиатурный путь есть: Super+Tab открывает overview (`overlay/etc/dconf/db/local.d/00-bogdanov-ui:23`).
- Note: для доступности клавиатурное переключение окон не заблокировано (overview + стрелки), поэтому не blocker именно по этому углу; но противоречие SPEC↔dconf надо разрешить на pre-release проверке шорткатов (`PLAN.md:137` — clean-profile acceptance отложена). Если Alt+Tab на чистом профиле мёртв — это находка уже UX-фазы/приёмки §12.

### N5. Grand Theft Focus: безусловное переключение фокуса при demands-attention

- Evidence: `extensions/boss@bogdanov-os/extension.js:381-385` — `Main.activateWindow(window)` на каждый `window-demands-attention`, кроме случаев «already focused» и «overview shown»; в gschema расширения только два ключа (`extensions/boss@bogdanov-os/schemas/org.gnome.shell.extensions.boss.gschema.xml:4-11`), opt-out нет.
- Note: поведение — осознанное решение (STEP.md:263-291, option B implemented), а не случайный дефект; риск — дезориентация/ввод не в то окно у клавиатурных и SR-пользователей при фоновых окнах. Зафиксировано как риск на VM-проходе; менять без отдельного решения не рекомендуется (см. AGENTS об ADR-процессе).

### N6. Мелкие контрастные места в светлой теме ниже типовых порогов (декоративные/иконочные)

- Evidence: белый текст на sharing-индикаторе `#da4816` — 4.27:1 (`extensions/boss@bogdanov-os/stylesheet-light.css:52-55`); разделитель дока `rgba(0,0,0,0.12)` на `#f1f1f1` — 1.31:1 (`extensions/boss@bogdanov-os/stylesheet-light.css:101-103`, тёмная тема — 2.69:1, `extensions/boss@bogdanov-os/stylesheet-dark.css:13-15`); рамка поиска ArcMenu `#dddddd` на `#f1f1f1` — 1.20:1 (`extensions/boss@bogdanov-os/stylesheet-light.css:127-130`). Расчёт выполнен локально (`python3 -c`, WCAG relative luminance).
- Note: индикаторы — иконочные (non-text порог 3:1 соблюдён: у recording 5.87:1), разделители декоративны; основной текст панели — `12.88:1` (`#292929` на `#f1f1f1`, `extensions/boss@bogdanov-os/stylesheet-light.css:6-11`). Материального вреда не доказано; перепроверить глифы на визуальном проходе.

### N7. Motion: press-анимация расширения не проверяет системную настройку анимаций

- Evidence: `extensions/boss@bogdanov-os/extension.js:265-268` — `ease({scale 0.8, duration: 100})` на каждое нажатие Start-кнопки без проверки GNOME `enable-animations`.
- Note: анимация короткая (100 ms) и мелкая; vestibular-риск низкий. На VM-проходе убедиться, что при отключённых анимациях поведение соответствует настройке; если нет — одна проверка состояния перед `ease`.

### N8. Внешние условия, недоступные в этом проходе (не blockers)

- Evidence: `review/context.md:56` — визуальная приёмка в VM отложена pre-release; `SPEC.md:115` — та же приёмка в §12.
- Note: не хватает VM/QEMU с Orca: прохождение Start/system-tools меню скринридером, видимость фокуса в тёмной теме, белые кнопки lock/login поверх обоев (`extensions/boss@bogdanov-os/stylesheet-light.css:73-81`), Run-диалог при 200% text-scaling и AT-поведение чужих расширений (ArcMenu и др., пины — `scripts/ui.sh:121-123`).

## Checked

- `extensions/boss@bogdanov-os/extension.js` (полностью): Start-кнопка — локализованное `accessible_name` (`:228,242`), `can_focus: true` (`:245`), маршрутизация клика 1/3 (`:324-329`), клавиатурное открытие system-tools по Menu/Shift+F10 (`:330-337`); keybindings в NORMAL|OVERVIEW|POPUP (`:91-96`); меню при открытии переводит фокус внутрь (`navigate_focus`, `:456`); ошибка ArcMenu — локализованное уведомление, не молчаливый отказ (`:375`).
- `extensions/boss@bogdanov-os/lock-panel.js` (полностью): своих интерактивных контролов нет (только позиция панели/стрелки меню, `:160-186`); стоковый auth UI не заменяется (комментарий `:20-21`).
- `extensions/boss@bogdanov-os/stylesheet.css`, `stylesheet-light.css`, `stylesheet-dark.css` (полностью): цветовые пары пересчитаны (см. N6); светлая панель — 12.88:1.
- `overlay/usr/libexec/boss-run-dialog` (полностью): фокус в поле при активации + выделение текста (`:306-312`), Enter=run (`:147`), Escape=close (`:206-222`), Up/Down=история (`:216-221`), нативный `Gtk.FileChooserNative` с локализованными подписями (`:257-265`), цели кнопок ≥44px (`:182-185`), tooltip у пунктов истории (`:230`).
- `overlay/etc/dconf/db/local.d/00-bogdanov-ui`: дефолты разблокированы (пользователь может переопределить — `:1`); курсор `yaru-white` размер 32 (`:6-7`; тема — белые заливки с тёмным контуром, `boss-cursor/themes/yaru-white/index.theme` Comment); `panel-run-dialog` заменён BOSS-диалогом, Alt+F2 сохранён в gschema расширения (`extensions/boss@bogdanov-os/schemas/org.gnome.shell.extensions.boss.gschema.xml:8-10`); никаких отключений `text-scaling-factor`/high-contrast не найдено (grep по `accessib|orca|magnif|text-scaling|large-text|high-contrast|animations` в `extensions/`, `overlay/`, `scripts/ui.sh`).
- `overlay/etc/skel/.config/gtk-4.0/gtk.css`: карточные тени гейтятся `@media (prefers-contrast: no-preference)` (`:141-161`) — при high-contrast остаётся стоковое оформление; шрифтовых/размерных запретов нет.
- `scripts/ui.sh:400-401` — стандартные размеры шрифтов Noto Sans 11 / Mono 11 как schema-default (пользовательские настройки их перебивают); `scripts/ui.sh:243-248` — иконки-алиасы категорий Accessibility в Settings резолвятся.
- Owned desktop-entries (`overlay/usr/share/applications/*.desktop`): `Name` есть, обе `NoDisplay=true` (Run и wine-handler), поэтому отсутствие `GenericName` роли не играет.
- Host CLI (`scripts/*.ts`): grep по ANSI-последовательностям (`\x1b`, chalk) — пусто; интерфейс текстовый, цвет-зависимого смысла нет.
- Тесты: `npm test` — 24/24 pass; `npm run typecheck` — чисто. Существующие тесты покрывают только синтаксис/схему/пак расширения (`tests/boss-extension.test.ts:13-40`) и resolution-логику Run-диалога (`tests/run-dialog.test.ts`) — AT/фокусных тестов нет, что соответствует отложенной визуальной приёмке.

## Not applicable

- Веб-семантика (ARIA, landmarks, DOM-порядок): веб-UI в проекте нет; применимые аналоги — AT-SPI имена у St/Gtk контролов, проверены выше.
- Интерактивные флоу установщика, Plymouth/GRUB/GDM: стоковые (ADR-037, `SPEC.md:99`), проект меняет только логотипы/брендинг (`scripts/ui.sh:343-382`); их доступность — upstream.
- Внутренняя доступность чужих расширений (ArcMenu, Just Perfection, DING, All-in-One Clipboard) и стоковых приложений: код upstream, пины в `scripts/ui.sh:121-123`, в репозитории только dconf-конфиг (`overlay/etc/dconf/db/local.d/00-bogdanov-ui:39-81`).
- Временные лимиты/таймауты для пользователя, аудио/видео (субтитры), жесты: в owned UI таких сценариев нет — единственный `timeout_add` — поллинг отпускания кнопки (`extensions/boss@bogdanov-os/extension.js:276`), не лимит для пользователя. Десктопная ОС: клавиатура и мышь — оба пути проверены.

## Tool findings

- `git status --porcelain; git rev-parse HEAD` — только `?? review/` (исключённая область по context), HEAD = baseline `b2e51fe32985788bea142374830b8ded5f8a6610943b07fac6e61776eb65a68b`. Дерево вне `review/` чисто, вердикт выносим.
- `npm test` — 24 pass, 0 fail (2757 ms), включая `BOSS extension.js parses`, `BOSS schemas compile`, `BOSS extension packs`, все run-dialog resolution тесты.
- `npm run typecheck` (`tsc --noEmit`) — без ошибок.
- После проверок `git status --porcelain` — по-прежнему только `?? review/`; reviewer файлов не менял.
- Grep-обследование: `accessib|orca|magnif|text-scaling|high-contrast|reduce-motion|focus` по owned UI; `transition|animation|ease|timeout_add` по CSS/расширению/Run-диалогу (единственная анимация — N7); `accessible|tooltip|mnemonic` (результат — N1); ANSI в `scripts/*.ts` — пусто.
- Контрасты посчитаны `python3 -c` по WCAG luminance из фактических hex/rgba значений стилей (результаты — N6, Checked).

## Recommendations

- Батч «Run-диалог» (минимальный, без новых зависимостей): связать label «Open:» с entry, дать history-кнопке доступное имя/tooltip, `wrap=True` для label ошибки — одна правка `overlay/usr/libexec/boss-run-dialog`, затем VM-чек с Orca.
- Батч «Фокус»: добавить `:focus` рядом с `:hover` в `extensions/boss@bogdanov-os/stylesheet.css:16-23` после подтверждения в VM, что upstream Yaru не даёт собственный видимый фокус на этих кнопках (иначе не трогать).
- Разрешить расхождение Alt+Tab (`overlay/etc/dconf/db/local.d/00-bogdanov-ui:17-18` vs `SPEC.md:57` vs `COOKBOOK.md:559`) на pre-release проверке шорткатов: либо вернуть бинд, либо исправить документы.
- Pre-release VM-чеклист доступности (один проход, не код): Orca по Start/system-tools/Run, фокус в тёмной и светлой темах, lock-screen панель на светлых обоях, 150–200% text-scaling в Run-диалоге, анимации OFF. До MVP не конвертить в автоматику (ADR-041, `review/context.md:56`).

## Decision

pending
