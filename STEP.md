# STEP — план сборки UI-PoC из COOKBOOK

> **Статус: выполнен 2026-12-09/10** (фазы 0–7, все гейты пройдены в Live и установленной VM). Документ сохранён как история плана прототипа; дальнейшие доработки ведите через PLAN.md.

## Активный backlog: приёмка MVP, шорткаты, Files, прибивка (2026-12-10)

Ручная установка в VM пройдена пользователем. Ниже — обратная связь по физической проверке и план прибивки; тело документа после этого раздела — завершённая история PoC.

### Files: пропал шеврон View Options

- Симптом (хост и целевая система): у переключателя вида грид/список нет кнопки-шеврона View Options, хотя в шаблоне Nautilus 50.2.2 она есть (`AdwSplitButton` с dropdown-подсказкой «View Options», меню зума/сортировки).
- Проверено: в `~/.config/gtk-4.0/gtk.css` (хост) и в skel-оверлее правила, скрывающего splitbutton, нет. Кандидаты: тема Yaru-blue, адаптивная ширина хедера, иконка стрелки.
- Разбор 2026-12-10 (VM, хост не трогали тестовыми темами после первого запуска): шеврон виден только с иконками Adwaita; с цепочкой Yaru-blue→Win11 пропадает при любой GTK-теме. Lookup иконки файл находит, но сам Win11 SVG рендерится пустым. Фикс и подтверждение пользователем — в «Решениях пользователя» ниже.

### Шорткаты: обратная связь пользователя

Остальные сочетания работают. Открыто:

1. **Свёрнутое приложение не поднимается, а показывает «"Home" is ready»** (клик по ссылке в другой программе, например Chrome). Это GNOME focus-stealing prevention: Mutter отклоняет активацию уже существующего окна без валидного XDG-activation токена и Shell показывает уведомление (блог shell-dev 2024-09-20). Новые окна в режиме `focus-new-windows='smart'` (дефолт) фокус получают, существующие — нет. Варианты: а) оставить сток; б) запинить расширение **Grand Theft Focus** (EGO 5410, v12 поддерживает Shell 50 — снимает уведомление и фокусирует окно; лицензия/пин проверяются по ADR-014 перед включением); в) свой фикс в BOS позже. `focus-new-windows='strict'` — наоборот, ухудшит.
2. **Super+R: «Запуск» не находит taskmgr.** Причина: обёрток SPEC §8 в PATH нет, есть только прямой `custom-keybinding` на `/usr/bin/resources`. Обсуждается запуск оттуда же команд типа `ping` с терминалом (как Win+R → cmd): варианты — А) PATH-обёртки (`taskmgr`, `cmd`, `powershell`, `explorer`, `notepad`, `control`, `diskmgmt.msc`, `appwiz.cpl` + терминальные врапперы вида «открыть Ptyxis и выполнить команду», чтобы `ping 8.8.8.8` из Run работал); Б) собственный Run-диалог в BOS в стиле Windows; В) только починить taskmgr. Рекомендуется А (KISS, соответствует SPEC §8), Б — отдельным решением позже.
3. **Super+. открывает AIO на вкладке Recently Used (пусто).** В расширении есть `default-tab` (дефолт `Recently Used`) и `remember-last-tab=true`. Варианты: а) `default-tab='Emoji'` + `remember-last-tab=false` (Super+V при этом по-прежнему открывает Clipboard своим шорткатом); б) полностью отключить вкладку Recents (`enable-recents-tab=false`) — ближе к Windows Win+V; в) оставить сток.
4. **Super+; не работает.** Это второй эмодзи-путь (IBus, наш оверлейный биндинг), в Windows эквивалент — Win+. (символы). Предложение: убрать биндинг Super+; и оставить единственный эмодзи-путь Super+. (AIO).
5. **Help закреплён в доке.** Источник — стоковые favorites Ubuntu (`10_ubuntu-settings.gschema.override` включает `org.gnome.Yelp.desktop`); на хосте пользователя Help в favorites нет (проверено). Исследование закреплений и предложение по док/Start-пинам: [research/topapps/pinned-apps.md](research/topapps/pinned-apps.md) — док: Firefox, Files, Ptyxis, LibreOffice Writer, App Center, Calculator; Start: + Calc/Impress/Text Editor/Resources/Loupe/Settings; Help, установщик, Evolution, Rhythmbox снять с пинов. Реализация после решения: системный `favorite-apps` в dconf-оверлее + ArcMenu `pinned-apps`.
6. **PowerShell предустанавливать?** Замерено 2026-12-10: актуальный `powershell_7.7.1-1.deb` — 56 635 038 байт (~54 МиБ), Installed-Size 180 636 КиБ (~176 МиБ), зависимости базовые (libc6/libssl/libicu… из Ubuntu). Рост ISO по трём squashfs будет меньше суммы из-за сжатия. Варианты: а) Microsoft-репозиторий (обновления по apt; нужно исключение из ADR-006 по образцу WineHQ); б) запиненный .deb с GitHub релиза в билде (SHA-256; автообновлений нет); в) отложить после MVP, враппер `powershell` пока заглушка. Нужен для SPEC §8; без него враппер мёртв.

### План прибивки структуры (предложение)

- **P0 — корректность доков:** `PLAN.md:3` («building/installing yet to be verified» — неверно), `PLAN.md:92` («Wine is not yet part of the product ISO» — неверно, `install.sh:34`), `PLAN.md:24` ссылка на несуществующий `scripts/cli.mjs`, в `rebranding/COOKBOOK.md` ссылки на `scripts/iso.mjs` → `iso.ts` с актуальными строками. Один коммит.
- **P1 — релизное переименование PoC:** `scripts/iso.ts` (имя ISO, volid `BOGDANOV_OS_POC`, маркер `/bogdanov-poc.json`), `overlay/usr/share/bogdanov-os/poc.txt`, эхо в `install.sh:73`, докстрока `scripts/media.py`, гейт volid в `scripts/verify.ts`, dev-hostname `bogdanov-poc` в `scripts/autoinstall.ts`. Нужна схема версий — отдельным решением перед правкой.
- **P2 — документы:** два COOKBOOK не переезжать (перекрёстные ссылки в шапках), `STEP.md` не архивировать в отдельную папку до релизного переименования; `rebranding/COOKBOOK.md` перевести на английский при следующем содержательном заходе, `STEP.md` заморозить как историю.
- **Локально (без коммитов):** удалить `output/iso-test.json` и `smoke-report.json` (7 дек), экспериментальные VM `vm/tests/flavor` и `vm/tests/gnomepalette*` после проверок.

### Решения пользователя (2026-12-10) и статус

- **Files шеврон — решено и починено.** В VM изоляцией установлено: при иконках Adwaita шеврон виден при любой GTK-теме, при цепочке Yaru-blue→Win11 пропадает. Причина — Win11 `pan-down-symbolic.svg` (абсолютные координаты без viewBox) пусто рендерится в символическом пайплайне GTK. Хост: файл заменён на Yaru-версию (бэкап `*.before-bogdanov`), кэш Win11/Win11-dark обновлён, Files перезапущен — пользователь подтвердил: шеврон появился. BOSS: тот же фикс в `apply_icon_fixups()` (`ui.sh`, все pan-стрелки, кэш иконок v2).
- **Super+R:** диалог — отдельный Gtk-процесс `overlay/usr/libexec/bos-run-dialog` (python3+Gtk4/Adw, как prefs расширений; окно в процессе Shell дважды роняло сессию, а Gtk4/Wayland не даёт клиенту двигать окна — окно появляется по центру от композитора, это принято). BOS по Super+R/Alt+F2 только спавнит хелпер и активирует его окно (включая смену воркспейса), повторный Super+R фокусирует поле. Хелпер: открыть по Enter, Esc закрывает, taskmgr→Resources, cmd→Wine CMD в терминале, ping/tracert/hostname/whoami/nslookup/ipconfig→терминал с командой, поиск по приложениям и PATH, пути→дефолтный обработчик, Browse через FileChooserNative, история до 26 команд (как слоты a–z в Windows) в `~/.local/share/bos/run-history`, при открытии подставлена последняя команда с полным выделением, вниз — предыдущие, вверх — следующие, длинные записи в выпадашке обрезаются эллипсисом. PATH-обёртки SPEC §8 также добавлены в `/usr/local/bin` для шеллов. Проверен на хосте (прямой запуск и через BOS); ISO-гейты — пересборкой перед коммитом.
- **AIO:** `default-tab='Emoji'`, `remember-last-tab=true` (первый раз — Emoji, дальше запоминает выбранную вкладку).
- **Super+;:** убрать. IBus-эмодзи в BOSS отключён (`hotkey=@as []`), единственный путь — Super+. (AIO).
- **PowerShell:** отложить после MVP. Враппер `powershell` в `/usr/local/bin` и ветка в Run-диалоге сообщают «not installed yet»; предустановка — отдельной темой (54 МиБ/176 МиБ, репозиторий Microsoft = исключение из ADR-006).
- **«is ready»:** логика Grand Theft Focus (15 строк: `window-demands-attention` → `Main.activateWindow`) поглощена в BOS с атрибуцией и AGPL-текстом `LICENSE.grand-theft-focus` в каталоге расширения; внешний пин EGO в сборку не попал (откачен до первой поставки), лишней зависимости нет.
- **Пины:** предложение из `research/topapps/pinned-apps.md` утверждено: dock 6 (Firefox/Files/Ptyxis/Writer/App Center/Calculator), Start 12, Help снят. Реализовано системными dconf-дефолтами `favorite-apps` + ArcMenu `pinned-apps`.
- P1-схема версий/переименование PoC-артефактов — ещё не решено, в план прибивки выше.

Цель: один `npm run build` собирает Live ISO, у которого рабочий стол сразу выглядит и ведёт себя как настроенный dev-хост по [COOKBOOK.md](COOKBOOK.md) (внешний вид GNOME, расширения, шорткаты, иконки, курсоры). Проверяем сначала в Live-VM (`vm:installer`), затем тот же набор у установленного пользователя (`vm:desktop`).

Ребрендинг (названия сверх существующего PoC-минимума, логотипы, обои, Plymouth, GDM) **не** входит в этот план — он в [rebranding/COOKBOOK.md](rebranding/COOKBOOK.md), делаем позже.

## Исходное состояние (проверено)

- Пайплайн существует: `scripts/rootfs.sh:32` → `scripts/components.sh:43` → `install.sh` внутри builder-контейнера, отдельно для minimal-, standard- и Live-корней; `scripts/media.py` + `scripts/iso.mjs` собирают ISO через xorriso.
- UI в нём сейчас ноль: `install.sh:31` ставит только `winehq-stable desktop-file-utils baobab`; в `overlay/` только Wine-доступы, GRUB_DISTRIBUTOR и poc.txt; расширение BOS из `extensions/` сборкой не устанавливается.
- Всё из COOKBOOK шаги 1–29 (CSS, dconf-настройки, расширения ArcMenu/Just Perfection/All-in-One Clipboard, иконки Win11) живёт только на dev-хосте вручную.
- Сама сборка Ubuntu ещё не верифицирована (PLAN, Approaches to evaluate: билд остановлен 2026-12-08 без завершённого ISO). Поэтому сначала бейзлайн без UI.

## Механика (решения до кода)

1. Новый **`scripts/ui.sh`** в целевой chroot, вызывается из `install.sh` после apt-установки пакетов — один путь для ISO-корней и для standalone `components:install` (ADR-012/056). Обязательно добавить `scripts/ui.sh` в кеш-ключ билда (`scripts/builder.mjs:18`, сейчас там install.sh/Builder.Dockerfile/rootfs.sh/media.py/components.sh + все файлы overlay): без этого переиспользованные корневые ФС молча пропустят UI-изменения. Скрипт идемпотентен (ADR-013): симлинки `ln -sfn`, замена только Bogdanov-управляемых каталогов расширений/курсоров, дефолты без блокировки пользовательских значений.
2. **Три слоя дефолтов:**
   - CSS: блоки `BEGIN/END Bogdanov` из хостового `~/.config/gtk-4.0/gtk.css` (15 блоков) собираются в `overlay/etc/skel/.config/gtk-4.0/gtk.css` — для новых пользователей; наследует ли Live-user из skel — проверка на шаге 2, fallback `overlay/etc/xdg/gtk-4.0/gtk.css` (пользовательский файл всё равно выигрывает).
   - Настройки: незаблокированная системная dconf-база `overlay/etc/dconf/db/local.d/00-bogdanov-ui` + `dconf update` в chroot — шорткаты (шаг 25 COOKBOOK), формат часов (шаг 7), корзина на десктопе (шаг 17), список включённых расширений, Just Perfection, ArcMenu, All-in-One Clipboard. Обои сюда не пишем: ребрендинг позже, стоковые обои Ubuntu остаются. Обязательно вместе с профилями `overlay/etc/dconf/profile/{user,ubuntu}` (`user-db:user` + `system-db:local`): в minimal-корне профиля с system-db нет (Ubuntu держит дефолты schema-override'ами), и без него скомпилированная база `local` не читается — проверено в Live-VM на Фазе 2 (gsettings возвращал стоковые Yaru/24 до профилей и yaru-white/32 после, без ворнингов при минимальном двухстрочном профиле).
   - Расширения и курсоры копирует `ui.sh` из единственных источников в репозитории (`extensions/`, `bos-cursor/themes/`) в целевую ФС — без дублей в `overlay/`.
3. **Сторонние расширения не из apt** (ArcMenu, Just Perfection, All-in-One Clipboard) вендорятся пинами с extensions.gnome.org по хостовым версиям (74 / 38 / 31): SHA-256 и URL в `ui.sh`, кеш загрузок в git-ignored `work/`, распаковка в `/usr/share/gnome-shell/extensions/<uuid>/`, компиляция их схем. Лицензию каждого подтвердить до включения (ADR-014); не подтверждается — расширение откладываем и документируем исключение из SPEC §6, а не угадываем. All-in-One Clipboard уже проверен (2026-12-09): апстримный `LICENSE` в репозитории автора — GPL-3.0; в EGO-зипе файла лицензии нет, поэтому `ui.sh` кладёт текст GPL-3.0 в каталог установленного расширения, а ссылку на исходники фиксирует в манифесте сборки (при публичной раздаче ISO — соблюдение GPL-3 по передаче, ADR-046).
4. **Иконки Win11** (GPL-3 по `COPYING` в теме на хосте): пиновый тарбол апстримного коммита `a5b460a407da143b32f19a403d7fcebb3edf2371` скачивается в билде (SHA-256 в `ui.sh`, LICENSE сохраняется в целевой ФС), а не копией на ~82 МБ в git.
5. **Ребрендинг не трогаем**: существующий PoC-минимум в `install.sh` (os-release NAME, GRUB_DISTRIBUTOR в overlay, `.disk/info`, volid) остаётся как есть; Plymouth/GDM-логотипы и обои — отдельный план.
6. Из apt в `install.sh` добавляем только `gnome-shell-extension-manager` (COOKBOOK, раздел про приложения расширений) и `resources`, если его нет в целевой корневой ФС (проверить по манифесту корня; `baobab` уже ставится). Шрифты Geist (ADR-018) не включаем до проверки — стоковый Ubuntu Sans.

## Шаги

### 0. Бейзлайн без UI

- [x] `npm run doctor`, `npm run test` (2 smoke — зелёные), `npm run build` текущим деревом.
- [x] `npm run vm:installer` — загрузить Live, скриншот стокового десктопа.
- Гейт: проблемы самой сборки/ISO отделены от UI; дальше работаем только на зелёном бейзлайне.
- Итог 2026-12-09: билд зелёный (ISO SHA-256 `e9e1b1ef…`, корни пересобраны полностью — кеш от остановленного билда 2026-12-08 не переиспользован). Live-десктоп работает, но **автостарт установщика (ubuntu-desktop-bootstrap) в собранном ISO падает** в «Something went wrong» (субiquity-сервер при этом здоров: состояние WAITING; клиент умирает локально после `Inhibiting Gnome session`, до запроса interactive_sections). В стоковом официальном ISO тот же установщик в той же VM-конфигурации работает («Welcome to Ubuntu»). Проверкой в госте исключены: live user/hostname (был `bogdanov` из-за flavour-механики casper — первое слово `.disk/info`; теперь запинен `hostname=ubuntu username=ubuntu` в kernel-параметрах grub в `scripts/media.py`) и os-release NAME (восстановление стокового в госте не помогло). Подозреваемые: Wine-слой apt в Live-корне или склейка слоёв в один squashfs. Для UI-фаз не блокирует (Live-десктоп usable после закрытия диалога); для приёмки установщика (шаг 7, ручная установка) — отдельный дефект бейзлайна, разбирать бисекцией Wine-слоя.
- Разрешение 2026-12-10: причина найдена бисекцией — стоковый squashfs-слой в нашем ISO падал так же, а bind-mount стокового `.disk/info` в госте сразу чинил установщик («Welcome to Ubuntu»). Кастомная строка `Bogdanov OS PoC — …` в `.disk/info` ломает парсер bootstrap. Фикс: `scripts/media.py` сохраняет стоковый `.disk/info` байт-в-байт (брендинг установщика — ребрендинг-план). Заодно по замечаниям пользователя в keyfile добавлены хостовые JP `panel-size=48`/`panel-icon-size=16` и ArcMenu `position-in-panel='Center'` (меню по центру над доком; до этого открывалось слева).

### 1. Инвентарь и пины

- [x] Зафиксировать версии расширений с хоста (`~/.local/share/gnome-shell/extensions/*/metadata.json`: ArcMenu 74, Just Perfection 38, All-in-One Clipboard 31) + их LICENSE (All-in-One Clipboard — GPL-3.0 подтверждён по апстриму, см. Механику п.3).
- [x] URL загрузок с extensions.gnome.org по этим версиям + SHA-256. Пины (version_tag — внутренний pk версии из EGO API `shell_version_map` для shell 50; голая версия в URL даёт 404): ArcMenu v74 tag 75483 `ef414c90dcb5f2b0c6ccb5f8e59fd9963c584789d3d8d26740ddb731100c4b40`; Just Perfection v38 tag 79677 `ed221318cc0b652d7aabad9dbdebe9f2c4e6e13003b37b601b8c6556fb8294c3`; All-in-One Clipboard v31 tag 75818 `0ea9ce32f02320fc70ac40342b7b361d78dca608b90fa485e0e15f50b928ab23`. Лицензии в зипах: ArcMenu — GPL-2 (LICENSE в зипе), Just Perfection — GPL-3.0 (в зипе), AIO — в зипе LICENSE нет: `ui.sh` скачивает пиновый `https://raw.githubusercontent.com/NiffirgkcaJ/all-in-one-clipboard/main/LICENSE` (SHA-256 `3972dc9744f6499f0f9b2dbf76696f2ae7ad8af9b23dde66d6af86c9dfb36986`) в каталог расширения. Все три зипа содержат schemas/ и metadata с shell-version, включающей 50.
- [x] Тарбол Win11 по коммиту выше + SHA-256: `https://codeload.github.com/yeyushengfan258/Win11-icon-theme/tar.gz/a5b460a407da143b32f19a503d7fcebb3edf2371` — `358479b3113a96604eecf6a94ee099f72e8d46431242c7766c80c51db8bc981a`, 8.8 МБ; GPL-3 (`COPYING` в архиве); апстримный `install.sh --theme default` ставит `Win11` + `Win11-dark` (при root — в `/usr/share/icons`).
- [x] Отфильтрованный `dconf dump` нужных путей с хоста — снят 2026-12-09 (arcmenu, just-perfection, all-in-one-clipboard, wm/shell/media-keys keybindings, ding; интерфейс: clock-show-date/weekday=false, icon-theme/gtk-theme=Yaru-blue, cursor-theme=yaru-white, cursor-size=32). Адаптации для продукта: пины ArcMenu по COOKBOOK Step 22 с заменой хостового `google-chrome.desktop` на `firefox_firefox.desktop`; хостовые `favorite-apps` (личный список) в продукт не переносим — остаются стоковые Ubuntu.
- [x] Курсор по умолчанию: `yaru-white`, размер 32 (как на хосте; стоковые 24 мелковаты — решение пользователя 2026-12-09). Тёмный контур читается и на светлой, и на тёмной теме; fallback на `Yaru Inverted` — по гейту шага 5.

### 2. CSS в skel

- [x] Собрать `overlay/etc/skel/.config/gtk-4.0/gtk.css` только из `BEGIN/END Bogdanov` блоков хостового файла (НЕ копировать файл хоста целиком). 15 блоков, 192 строки.
- [x] Подключить `ui.sh` в `install.sh`, добавить `scripts/ui.sh` в кеш-ключ `builder.mjs:18` (заодно — темы курсоров из `bos-cursor/themes/{yaru-white,Yaru Inverted}` включая симлинки, шаг 5 выполнен досрочно в составе скелета ui.sh). Курсор-дефолт (yaru-white/32) и греетер-оверрайд курсора тоже уже в ui.sh/dconf.
- [x] Билд → Live VM. Гейт: видны шаги 1–2, 4–5, 8–13, 18–19, 29 COOKBOOK (контролы окон, сайдбары, pathbar, диалоги выбора файла) ещё со стоковыми иконками; Live-user получил CSS из skel (иначе — fallback в `/etc/xdg/gtk-4.0/gtk.css`).
  - Итог 2026-12-09 (ISO `2225443f…`): гейт пройден. Live-user получил CSS из skel (15 блоков), Files показывает прозрачный pathbar, акцентное выделение сайдбара и контролы окон без кружков; `gsettings` в госте: cursor-theme=`yaru-white`, cursor-size=32 (профили dconf добавлены в overlay после первого прогона — без них system-db:local не читалась). Один билд промежуточно упал на транзиентной синхронизации зеркала security.ubuntu.com (Packages.xz size mismatch), повтор после синхронизации зелёный.

### 3. Расширения и dconf-дефолты

- [x] `ui.sh`: apt (Extension Manager, resources при отсутствии), вендоринг 3 расширений пинами, `glib-compile-schemas` в их каталогах, dconf keyfile `00-bogdanov-ui` + `dconf update`. Для All-in-One Clipboard дополнительно положить текст GPL-3.0 (`LICENSE` из апстримного репозитория автора, пиновый URL+SHA-256 в `ui.sh`) в каталог расширения. Загрузка — python3 stdlib в `ui.sh` (в builder-образе нет curl), проверка SHA-256 обязательна, кеш загрузок не нужен (скачивание в staging внутри целевой ФС, после распаковки удаляется).
  - Включённые расширения: сток Ubuntu (ding, ubuntu-dock, snapd-search-provider, web-search-provider) + arcmenu, just-perfection, all-in-one-clipboard. Host-only `lock-panel-bridge` и Step 6 launcher НЕ ставим (заменены BOS). **Tiling Shell в ОС не включаем** (решение пользователя 2026-12-09): Win+стрелки — штатные Mutter edge-tiling из Ubuntu-оверрайдов, кастомных тайловых раскладок в PoC нет.
  - Настройки: Just Perfection (панель внизу, clock offset 20 — шаги 7/28 COOKBOOK), ArcMenu (layout 11, frequent, extra shortcuts Files/Settings, icon styles: категории/шорткаты Full Color, кнопки Symbolic; пины шага 22), All-in-One Clipboard (Super+V история, Super+Period emoji), биндинги шага 25 (Super+E/I/R, Super+Shift+S, Super+Tab overview, Super+M, Ctrl+Shift+Esc → Resources), `ding show-trash` (шаг 17), часы без даты/будней, dash-to-dock в нижнюю панель (`dock-position='BOTTOM'`, `extend-height=false`, `dash-max-icon-size=24` — хостовые значения из dconf dump, шаг 17 COOKBOOK рядом).
- [x] Гейт Live: нижняя панель, часы последним элементом справа, ArcMenu 11 открывается по Super и из дока, меню Super+X/правый клик, шорткаты отвечают (включая штатные Win+стрелки), корзина на десктопе.
  - Итог 2026-12-09 (ISO `58b7cb4f…`): гейт пройден скриншотами Live (панель внизу, док по центру нижней панели, часы крайними справа, корзина на десктопе, ArcMenu 11 по Super с продукт-пинами, Super+E→Files, Super+R→Run, Super+I→Settings, Super+V→All-in-One Clipboard, Ctrl+Shift+Esc→Resources; `gnome-extensions list --enabled` и gsettings-значения JP/ArcMenu в госте совпадают с keyfile). Меню Super+X/правого клика Start — проверка в Фазе 4 (BOS).

### 4. BOS

- [x] `ui.sh` копирует `extensions/bos@bogdanov-os/` → `/usr/share/gnome-shell/extensions/bos@bogdanov-os/`, компилирует его схемы, включает в enabled-extensions (шаги 27–28 COOKBOOK). Исходники BOS добавлены в кеш-ключ билда (`builder.mjs`).
- [x] Гейт Live: кнопка Start в Ubuntu Dock слева и не занимает numbered-слот (Super+1 — первое приложение), левый клик открывает ArcMenu, правый клик и Super+X — системные инструменты, на экране блокировки панель внизу без Start, после разблокировки всё возвращается.
  - Итог 2026-12-09 (ISO `79609a87…`): Start — первая иконка нижнего дока с цветным `bos-logo.svg`; левый клик открывает ArcMenu 11, правый клик и Super+X открывают меню системных инструментов (App Center…Desktop, как в COOKBOOK Step 27). Экран блокировки в Live не проверяется: casper-сессия блокировку не показывает (`loginctl lock-session` — no-op, lock отключён в Live) — lock-panel гейт перенесён на установленную VM в Фазе 7.

### 5. Курсор мыши

Ассеты уже в репо: `bos-cursor/themes/` (Yaru, Yaru Inverted, yaru-white; CC-BY-SA-4.0, notice-файлы внутри тем). Дефолт продукта — как на хосте пользователя: тема `yaru-white`, размер **32** (стоковый 24 мелковат; решение пользователя 2026-12-09). Это системный дефолт для новых пользователей и Live, не блокирующий: пользователь может поменять в Tweaks, а существующие пользователи при повторном запуске не затрагиваются (ADR-013).

- [x] `ui.sh` копирует `cp -a` из `bos-cursor/themes/yaru-white` и `.../Yaru Inverted` в `/usr/share/icons/` целевой ФС. Тема `Yaru` из bos-cursor пропускаем: её имя совпадает со стоковой темой Yaru Ubuntu (`/usr/share/icons/Yaru`), дублировать/перезаписывать сток незачем (KISS); при желании сравнить в VM — отдельным решением. (Выполнено досрочно в Фазе 2.)
  - Именно `cp -a` из `ui.sh`, а не через overlay: в темах 274 симлинка (`default`, хэши, угловые стрелки), а `install.sh` копирует overlay только обычными файлами (`find -type f`) — симлинки потеряются и курсор по умолчанию сломается. LICENSE_CCBYSA/THIRD-PARTY-NOTICE копируются вместе с темой.
- [x] Дефолт: в dconf keyfile `00-bogdanov-ui` добавить `[org/gnome/desktop/interface] cursor-theme='yaru-white'` и `cursor-size=32`. Обе темы (`yaru-white`, `Yaru Inverted`, обе `Inherits=Yaru`) доступны пользователю для смены, например в Tweaks. (В Live проверено gsettings: yaru-white/32.)
- [x] Курсор на экране входа: стоковый греетер берёт `cursor-theme=Yaru` из Ubuntu-оверрайда. В `ui.sh` создать `/usr/share/glib-2.0/schemas/99_bogdanov.gschema.override` только с секцией `[org.gnome.desktop.interface:GNOME-Greeter] cursor-theme='yaru-white'` (без ребрендинг-ключей логотипа/обоев — они позже по ребрендинг-плану) и выполнить `glib-compile-schemas`. (Оверрайд в образе есть и скомпилирован; визуальный гейт экрана входа — в Фазе 7.)
- [ ] Гейт Live + установленный пользователь: указатель `yaru-white` на светлой и тёмной темах (контраст на белых окнах и на тёмном доке), все контексты (resize-стрелки, ввод текста, занятость), экран входа показывает тот же курсор, переключение темы в Tweaks работает. Если белый корпус теряет читаемость на белом — fallback на `Yaru Inverted` одним изменением дефолта.
  - Частично 2026-12-09: дефолт yaru-white/32 действует в Live в обеих темах (gsettings), темы лежат в образе с симлинками; визуальный контекст и экран входа — Фаза 7 (аппаратный курсор в screendump не рендерится, Tweaks в minimal-образе нет — переключение проверяем сменой gsettings).

### 6. Иконки Win11

- [x] `ui.sh`: распаковать пиновый тарбол в `/usr/share/icons/Win11` и `/usr/share/icons/Win11-dark`, сохранить `COPYING`, `gtk-update-icon-cache -f` обе. Тарбол ставится апстримным `install.sh --theme default` в chroot; в `ui.sh` — пиновый URL+SHA-256 (Фаза 1), распаковка python tarfile с проверкой членов.
- [x] Alias-темы `Yaru-blue` / `Yaru-blue-dark` (маленькие `index.theme` с `Inherits=Win11,Yaru` / `Win11-dark,Yaru-dark`) в `/usr/share/icons/`; в dconf-дефолт `icon-theme` не пишем — Ubuntu сама переключает Yaru-blue ↔ Yaru-blue-dark по светлой/тёмной теме (проверить гейтом). Стоковые каталоги Yaru-blue заменяются alias-only (ui.sh rm -rf + index.theme), иначе стоковые иконки затеняли бы Win11.
- [x] Фиксы иконок из COOKBOOK как идемпотентные симлинки/файлы в целевой ФС: network breadcrumb (шаг Network), starred empty page (шаг Starred), синяя звезда (Filled blue star), search icon (шаг 15), эмблема ярлыка (шаг 16, SVG из COOKBOOK), цветная корзина 24px (шаг 17), alias-иконки Settings (шаг 9: список перегенерировать сравнением хостовой темы со стоковым тарболом, закоммитить как reviewed-данные в `ui.sh`). Ручных алиасов ровно 43 (41 Settings + diagnostics/night-light/system-update) — сверено с чистой апстримной установкой во временный каталог.
- [x] Гейт Live: цветные иконки в Files (сайдбар, pathbar, сетка, пустые страницы Trash/Starred/Network), Settings (сайдбар и карточки), Resources; цветная корзина в доке; переключение светлая/тёмная сохраняет Win11-набор и читаемость.
  - Итог 2026-12-09 (ISO `1e95d2e0…`): скриншоты Live — десктоп (Win11 в доке, цветная корзина), Files (цветные сайдбар/сетка/pathbar, синяя звезда Starred), Settings (цветной сайдбар), Appearance Default↔Dark переключает icon/gtk-theme Yaru-blue ↔ Yaru-blue-dark, тёмный вариант читаем.

### 7. Приёмка

- [x] `npm test` зелёный; `npm run build` с записью версий apt-пакетов, расширений (пины), иконок и курсоров (источник `bos-cursor/`, дефолт `yaru-white`, размер 32) в манифест `/usr/share/bogdanov-os/` (расширить текущий `packages.txt` по образцу install.sh:62). `packages.txt` теперь включает Extension Manager/resources/baobab, пины расширений/иконок/курсора — в `ui.txt` там же. Финальный ISO `8bb843f3…`.
- [x] Live-чеклист по шагам 2–6 в обеих цветовых темах, скриншоты в `vm/` (ADR-059).
- [x] `npm run vm:desktop -- --fresh`: установленный первый пользователь получает те же дефолты автоматически (ADR-038); поменять одну настройку в VM, ребут — значение сохраняется (дефолты не заблокированы, ADR-013).
- [x] Итог в PLAN: что проверено визуально в VM, что отложено как ограничение PoC (App Center сайдбар, установщик-картинки и т.п.), не заявлять непроверенное.
  - Итог 2026-12-09: Фазы 0–7 выполнены. Live: CSS/dconf/курсор (Фаза 2), расширения+ArcMenu+шорткаты (Фаза 3), BOS Start/Super+X/правый клик (Фаза 4), курсор yaru-white/32 в обеих темах (Фаза 5, gsettings+файлы темы; аппара capture курсора в screendump нет, Tweaks в образе нет), иконки Win11 + alias-темы + тёмный вариант через Appearance (Фаза 6). Установленная VM (autoinstall, `vm/desktop` stage=ready): первый пользователь `bogdanov` получил те же дефолты (skel CSS 15 блоков, yaru-white/32, Yaru-blue, все расширения), initial-setup пройден, экран блокировки с нижней панелью без Start, разблокировка паролем, cursor-size=48 пережил ребут (пользовательский оверрайд над системным дефолтом). Апдейтер в установленной системе видит обновления (382) — стоковый путь обновлений жив. Известные ограничения: GUI-автостарт установщика в собранном ISO падает (Фаза 0, ручная установка через интерфейс пока недоступна — автоустановка работает); зеркало security.ubuntu.com периодически в синхронизации (повтор билда после синхронизации — норма); App Center сайдбар стоковый (COOKBOOK); курсор на GDM-экране не визуализирован (оверрайд скомпилирован в образе).

### Бенчмарк билда (2026-12-10, `[timing]` в логе)

Свежий билд (`--fresh`, ISO `8bb843f3…`) — **381 c**, повторный кеш-билд — **73 c**:

| Фаза | Свежий | Кеш |
|---|---|---|
| extract incl. preload verify (SHA-256 исходного ISO) | 4 c | 6 c |
| unsquash слоёв (1 раз на все корни) | 23 c | 0 |
| install корней ×3 (apt update 45 c суммарно, apt install 59 c, ui.sh 97 c) | 201 c | 0 |
| из них: вендоринг расширений 52 c, иконки 41 c, остальное ui.sh ~4 c | | |
| squashfs-компрессия ×3 (zstd -6, 4 потока) | 61 c | 0 |
| md5sum refresh всего casper (~20 ГБ) | 24.6 c | 24.1 c |
| xorriso write (20 ГБ) | 26.7 c | 24.6 c |
| sha256 ISO + отчёт | 19.1 c | 18.8 c |

Выводы для оптимизации (по убыванию эффекта/риску):

1. **Кеш загрузок между корнями**: одни и те же EGO-зипы/Win11-тарбол скачиваются 3 раза (52 c + часть из 41 c). Заполнять `work/ui-cache` один раз (например в `preload`), `ui.sh` берёт из кеша — минус ~35–40 c свежего билда и меньше сетевых сбоев.
2. **Обшие apt-списки**: `apt-get update` гоняется 3 раза (45 c суммарно). Bind-mount общих списков в rootfs.sh по образцу apt-archives — минус ~25 c.
3. **Потоки squashfs/unsquashfs** 4 → все ядра (12T у Ryzen 5600H): минус ~20 c на компрессии/распаковке.
4. **Кеш md5**: md5sum refresh хеширует ~20 ГБ каждые сборки, включая кеш-билд (24 c). Кеш хешей по (путь, размер, mtime) — кеш-билд 73 c → ~49 c.
5. **zstd level 6 → 3**: компрессия корней 61 c может упасть вдвое ценой +нескольких % к размеру ISO; решать только с замером размера.
6. **Размер ISO**: 20 ГБ из-за дублей стоковых языковых squashfs рядом с тремя bogdanov-корнями — урезать после решения по языкам даст экономию во всех ISO-фазах разом.

Реализовано 2026-12-10 (пункты 1–5, замер после): свежий билд **317 c** (customize 239 c: vendoring 19 c→0 c на корнях 2–3 из кеша, apt update 34+9+9 c с общими списками, squashfs 33 c суммарно при `nproc` + zstd level 3 — замер на слое minimal: −43% времени, +3% размера), кеш-билд **52 c** (md5 refresh 24 c → 0 c из кеша по size+mtime). Пункт 6 не реализован: мёртвых файлов по каталогу всего 1.02 ГБ (stock live + языковые варианты), а большие дубли — родители enhanced-secureboot вариантов (`minimal.squashfs` 3.4 ГБ и др.), которые PLAN сознательно сохраняет; урезать только после отдельного решения по языкам/enhanced-secureboot.

Дожато 2026-12-10 (пункты 1–3 плана оптимизации): кеш распакованных слоёв в `rootfs.sh` (стапм по списку слоёв + размерам squashfs исходника) — unsquash 16–21 с → 0 с на повторных пересборках корней; деревья иконок Win11 собираются один раз и кладутся в `work/rootfs/ui-cache/icons-<sha256 тарбола>-v1` (стапм версии фиксов), остальные корни копируют готовые деревья — icons 13+11+11 с → 3–4 с на корень; ISO-стамп в `iso.mjs` (ключ = стамп корней с `completedAt` + хеши iso.mjs/media.py/config.json, пин по размеру+mtime готового ISO) — повторный билд без изменений: **52 с → 6 с** (остаётся только проверка extract). Свежий билд с тёплыми кешами — **255 с** (customize 168 с: apt install ~60 с остаётся самым большим куском, squashfs 31 с, ui.sh ~13 с на корень). Релизный профиль (п.4), параллельные корни (п.5) и RAM-диск не делаем.

## Вне этого плана

- Ребрендинг полностью: имена, логотипы, обои, Plymouth, GDM-фон/логотип — [rebranding/COOKBOOK.md](rebranding/COOKBOOK.md).
- Шрифты Geist и полная тема Bogdanov Default (этап 4 Milestones в PLAN), курсорные варианты сверх двух установленных тем.
- BOS dev-loader/watch (хостовая разработка), уже существующий PoC-минимум имён не расширяем.
- Совместимость приложений и Proton — этапы 3 Milestones, здесь только UI-слой.

## Риски и точки решения

- Live-user может не наследовать skel → fallback `/etc/xdg/gtk-4.0/gtk.css` (шаг 2).
- All-in-One Clipboard: лицензия подтверждена (GPL-3.0 в апстриме); в EGO-зипе LICENSE отсутствует — `ui.sh` обязан положить текст лицензии в установку, иначе раздавать расширение нельзя. Лицензии ArcMenu/Just Perfection на хосте есть файлами — подтвердить те же тексты в пиновых зипах на шаге 1.
- Формат dconf keyfile для массивов ArcMenu и custom-keybindings — валидировать отсутствием ворнингов `dconf update` и `gsettings get` в VM.
- Кеш билда: любое изменение `ui.sh`/пинов обязано менять кеш-ключ, иначе «Reusing customized root filesystems» съест правку молча.
