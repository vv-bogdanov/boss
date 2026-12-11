# Ребрендинг: Ubuntu → Bogdanov OS

Что и где нужно заменить, чтобы стоковая Ubuntu Desktop 26.04.1 LTS выглядела как Bogdanov OS. Карта проверена на хосте с Ubuntu 26.04.1 LTS (совпадает с закреплённой базой в `config.json`) и по исходникам в `original/iso/` (извлечённый ISO).

Связанные документы: [SPEC §4 «Брендинг»](../SPEC.md#4-branding), `ADR-009/010` (один репозиторий, поддерживаемые оверрайды, малые оверрайды вместо копий), `ADR-013` (идемпотентность, сохранение пользовательских настроек), `ADR-020` (оригинальные логотипы и обои, без арта Microsoft/Apple), `ADR-021` (брендинг через поддерживаемые оверрайды, технические идентификаторы Ubuntu сохраняются), `ADR-047` (стоковая замена дорогого несущественного изменения + документированное ограничение).

## Границы переименования

- Меняются только отображаемые имя и картинки: `NAME`, `PRETTY_NAME`, `LOGO` в os-release и визуальные ассеты ниже.
- Не меняются: `ID=ubuntu`, `ID_LIKE=debian`, `VERSION_ID`, кодовые имена, репозитории и механизм обновлений. Иначе сломаются apt, unattended-upgrades и совместимость пакетов (`ADR-021`).
- Подписанные EFI-бинарники ISO (`EFI/boot/shimx64.efi`, `grubx64.efi`) не заменяются: прошивочный логотип UEFI и Secure Boot остаются как есть, это не уровень ОС.
- Ассеты внутри снапов (установщик Ubuntu Desktop Bootstrap, App Center) read-only и оверрайдом не заменить — см. шаг 9.

## Как файлы попадают в систему (важно для всех шагов)

`install.sh:16-28` копирует из `overlay/` только обычные файлы и только если файл назначения ещё не существует (исключения: `bogdanov-wine.desktop` и `usr/share/bogdanov-os/*`). Последствия:

- Симлинки в overlay не копируются (`find -type f`) — класть только обычные файлы.
- Существующие апстримные файлы оверрайдом не перезаписываются. Поэтому везде ниже схема одна: **новый файл со своим именем + ссылка на него из нового конфига** (os-release LOGO, gsettings-override `99_...`, alternatives Plymouth, drop-in `grub.d/20-bogdanov.cfg`). Единственное исключение — `/etc/os-release`: dpkg-diversion, уже реализован в `install.sh:33-50`.
- После добавления gsettings-override нужно пересобрать схемы в целевой системе: `glib-compile-schemas /usr/share/glib-2.0/schemas` (добавить в `install.sh`/`components.sh`).

## Инвентарь: где что лежит

| Поверхность | Файл на Ubuntu 26.04 | Что сейчас | Статус в репо |
|---|---|---|---|
| Имя ОС / «О системе» | `/usr/lib/os-release` → `/etc/os-release` | `NAME="Ubuntu"`, `LOGO=ubuntu-logo` | ✅ PoC: NAME/PRETTY в `install.sh:47` |
| Логотипы | `/usr/share/pixmaps/ubuntu-logo.svg`, `ubuntu-logo-text[-dark].svg/png` | Логотип Ubuntu (белый текст на тёмном, `#fff` + оранжевый) | ❌ нет файлов Bogdanov |
| GRUB установленной системы | `/etc/default/grub` (`GRUB_DISTRIBUTOR`), drop-in'ы `/etc/default/grub.d/*.cfg` | Динамически из os-release; графической темы нет | ✅ PoC: `overlay/etc/default/grub.d/20-bogdanov.cfg` |
| GRUB Live-ISO | Внутри ISO: `boot/grub/grub.cfg`, `boot/grub/loopback.cfg` | «Try or Install Ubuntu», «Ubuntu (safe graphics)» | ❌ не переименовано (пробел, шаг 6) |
| ISO-носитель | `.disk/info`, volume label ISO | `Ubuntu 26.04.1 LTS "Resolute Raccoon" ...` | ✅ PoC: `scripts/media.py:69`, `-volid BOGDANOV_OS_POC` в `scripts/iso.mjs:117` |
| Plymouth (загрузка) | Alternatives `default.plymouth` → тема `bgrt`; картинки `/usr/share/plymouth/themes/spinner/` (`watermark.png` = симлинк на `ubuntu-logo-text-dark.png`, 187×72) | Прошивочный логотип железа (BGRT) + Ubuntu-watermark + стоковый спиннер | ❌ своей темы нет (шаг 5) |
| Вход GDM: логотип | `[org.gnome.login-screen] logo=...` в `/usr/share/glib-2.0/schemas/10_ubuntu-settings.gschema.override` | `/usr/share/pixmaps/ubuntu-logo-text-dark.svg` | ❌ (шаг 3) |
| Вход GDM: фон греетера | `[org.gnome.desktop.background:GNOME-Greeter]` в том же файле | `warty-final-ubuntu.png` / `ubuntu-wallpaper-d.png` | ❌ (шаг 3) |
| Обои рабочего стола | `[org.gnome.desktop.background:ubuntu]` в том же файле; файлы `/usr/share/backgrounds/` | `warty-final-ubuntu.png` (светлая) / `ubuntu-wallpaper-d.png` (тёмная) | ❌ (шаг 3) |
| Экран блокировки | `[org.gnome.desktop.screensaver:ubuntu] picture-uri` | `warty-final-ubuntu.png` | ❌ (шаг 3) |
| Иконка дистрибутива | `/usr/share/icons/Yaru/{16..256}/places/distributor-logo.png`, `scalable/places/distributor-logo-symbolic.svg` | Ubuntu в Yaru | ❌ придёт с темой Bogdanov Default (шаг 8) |
| Установщик | Bootstrap/Subiquity в squashfs ISO; дефолты — `20_ubuntu-desktop-installer-*.gschema.override` | Ubuntu | ⚠️ имя — проверить в VM; ассеты snap не заменить (шаг 9) |
| Прочее (по желанию) | `/etc/lsb-release`, `/etc/issue`, звуки `/usr/share/sounds/Yaru` | Ubuntu | В SPEC §4 не требуются |

## Нужные ассеты (создать до шагов 2–5)

- [ ] Мастер-логотип: SVG (знак отдельно и версия «знак + текст Bogdanov OS» горизонтально), оригинальный арт (`ADR-020`).
- [x] `boss-logo.svg` — квадратный знак для `LOGO=` в os-release (2026-12-10: новые имена `boss-*` для ссылок, которые мы контролируем — `LOGO=` и login-screen override; но gnome-control-center и Plymouth watermark жёстко зашиты на стоковые пути `ubuntu-logo-text*`, поэтому те base-files файлы диверсифицируются в `ui.sh` и заменяются тем же содержимым BOSS).
- [x] `boss-logo-text.svg` (тёмные глифы для светлого фона) и `boss-logo-text-dark.svg` (белые глифы для тёмного фона) — аналоги пары ubuntu-logo-text/-dark. PNG 187×72 генерируются при билде (`rsvg-convert` в `ui.sh`), не лежат в репозитории.
- [x] Обои: `bogdanov-wallpaper-light.jpg`, `bogdanov-wallpaper-dark.jpg` — 1672×941 JPEG q95, конвертированы из пользовательских PNG (2026-12-10) и уже стоят по умолчанию через schema-override в `ui.sh` (шаг 3).
- [ ] `watermark.png` для Plymouth: прозрачный PNG белого логотипа с текстом, ориентир — стоковый 187×72 (для hi-dpi лучше в 2–4 раза больше, Plymouth сам масштабирует).
- [ ] Опционально: кадры спиннера свои (простые точки/дуга), если не переиспользуем стоковые (см. шаг 5, лицензия).

Исходники-мастера держать в `assets/branding/src/` (SPEC §3: `assets/` — общий арт), экспорты класть в `overlay/...` по путям из шагов ниже. Сейчас каталога `assets/` в репозитории нет.

## Шаг 1. Имя ОС в os-release — сделано в PoC, добавить LOGO

Уже работает (`install.sh:33-50`): dpkg-diversion `/etc/os-release` → `/etc/os-release.ubuntu`, генерируется из `/usr/lib/os-release` с заменой `NAME`/`PRETTY_NAME`, остальные ключи (`ID=ubuntu` и т.д.) сохраняются.

Добавить в словарь `branding` в `install.sh:47`: `'LOGO': '"boss-logo"'` — тогда «О системе» покажет наш знак из `/usr/share/pixmaps/` (шаг 2). About-имя (PRETTY_NAME) — «Bogdanov OS Suite (BOSS)» по ADR-066.

Проверка (в целевой VM, не на хосте): `grep -E '^(NAME|PRETTY_NAME|LOGO|ID)=' /etc/os-release`; открыть GNOME Settings → About; убедиться, что apt/обновления работают как обычно.

## Шаг 2. Логотипы в pixmaps

Файлы в overlay (новые имена, апстримные не трогаем):

```
overlay/usr/share/pixmaps/boss-logo.svg
overlay/usr/share/pixmaps/boss-logo-text.svg
overlay/usr/share/pixmaps/boss-logo-text-dark.svg
```

Проверка: шаг 1 (About). Откат: удалить файлы, вернуть `LOGO=ubuntu-logo`.

## Шаг 3. Один gsettings-override на обои, блокировку и GDM

Файл `overlay/usr/share/glib-2.0/schemas/99_bogdanov.gschema.override` (номер `99_` — по конвенции glib-compile-schemas файлы с большим номером имеют высший приоритет над `10_ubuntu-settings`):

```ini
[org.gnome.desktop.background:ubuntu]
picture-uri='file:///usr/share/backgrounds/bogdanov-wallpaper-light.jpg'
picture-uri-dark='file:///usr/share/backgrounds/bogdanov-wallpaper-dark.jpg'

[org.gnome.desktop.screensaver:ubuntu]
picture-uri='file:///usr/share/backgrounds/bogdanov-wallpaper-light.jpg'

[org.gnome.desktop.background:GNOME-Greeter]
picture-uri='file:///usr/share/backgrounds/bogdanov-wallpaper-light.jpg'
picture-uri-dark='file:///usr/share/backgrounds/bogdanov-wallpaper-dark.jpg'

[org.gnome.login-screen]
logo='/usr/share/pixmaps/boss-logo-text-dark.svg'
```

Плюс в `install.sh`/`components.sh` после копирования overlay: `glib-compile-schemas /usr/share/glib-2.0/schemas` в chroot целевой системы. Сами обои: `overlay/usr/share/backgrounds/bogdanov-wallpaper-{light,dark}.png`.

Альтернатива для GDM — `[org/gnome/login-screen] logo=...` в `/etc/gdm3/greeter.dconf-defaults` (файл документирует ровно этот ключ). Не используем: три поверхности греетера уже задаются одним schema-override рядом с обоями рабочего стола, второй механизм только добавит рассинхрон.

Проверка (новый пользователь в VM — существующие пользователи schema-override не перекрашивает, это правильно по `ADR-013`): рабочий стол в светлой и тёмной теме, `Super+L` (блокировка), экран входа после логаута/ребута — логотип под списком пользователей и фон; `gsettings get org.gnome.desktop.background picture-uri` в сессии `ubuntu`.

## Шаг 4. GRUB установленной системы — сделано в PoC

`overlay/etc/default/grub.d/20-bogdanov.cfg` задаёт `GRUB_DISTRIBUTOR="Bogdanov OS"`; после установки в целевой системе выполнить `update-grub`, заголовок меню станет «Bogdanov OS». Графической темы GRUB в Ubuntu нет — текстовое меню для MVP достаточно (`ADR-047`); если позже захотим картинку: `GRUB_THEME=/usr/share/grub/themes/bogdanov/theme.txt` в тот же drop-in и тема в `overlay/usr/share/grub/themes/bogdanov/`.

Проверка: ребут VM, заголовок пункта загрузки; Live-меню — шаг 6.

## Шаг 5. Plymouth: своя тема загрузки

Сейчас на хосте: `default.plymouth` → `bgrt` (приоритет 110), тема bgrt использует `ImageDir=/usr/share/plymouth/themes//spinner`, `UseFirmwareBackground=true` — виден прошивочный логотип железа, а `watermark.png` спиннера — симлинк на Ubuntu-логотип. Пока тема bgrt, наш логотип не показать в принципе. Статус 2026-12-10: `watermark.png` (через диверсию `ubuntu-logo-text-dark.png`) и `bgrt-fallback.png` уже BOSS в установленной системе; Live-initrd перегенерируется при билде (`rootfs.sh` для bogdanov-live + подмена в `media.py finish`), чтобы и Live-загрузка показывала BOSS. Полная своя тема с `UseFirmwareBackground=false` — позже.

Своя тема `overlay/usr/share/plymouth/themes/bogdanov/`:

```
bogdanov.plymouth
watermark.png      (наш белый логотип с текстом)
throbber-*.png     (свои кадры, либо опция B ниже)
animation-*.png    (если нужны для two-step)
```

Скелет `bogdanov.plymouth` (ключи сверены со стоковыми `bgrt.plymouth`/`spinner.plymouth` на хосте):

```ini
[Plymouth Theme]
Name=Bogdanov
Description=Bogdanov OS boot splash
ModuleName=two-step

[two-step]
Font=Ubuntu 12
ImageDir=/usr/share/plymouth/themes/bogdanov
HorizontalAlignment=.5
VerticalAlignment=.7
WatermarkHorizontalAlignment=.5
WatermarkVerticalAlignment=.96
Transition=none
BackgroundStartColor=0x000000
BackgroundEndColor=0x000000
ProgressBarBackgroundColor=0x606060
ProgressBarForegroundColor=0xffffff
MessageBelowAnimation=true

[boot-up]
UseEndAnimation=false
UseFirmwareBackground=false

[shutdown]
UseEndAnimation=false
UseFirmwareBackground=false

[reboot]
UseEndAnimation=false
UseFirmwareBackground=false
```

Кадры спиннера — два варианта, выбрать и проверить в VM:

- **A. Свои кадры** в `ImageDir` темы (оригинальные простые точки). Полностью свой арт, без вопросов лицензий.
- **B. Script-тема** (`ModuleName=script`, `bogdanov.script`): кадры грузить по абсолютным путям из стокового `/usr/share/plymouth/themes/spinner/`, свой только watermark. Так устроены темы у Ubuntu Core (документация «Add a splash screen», documentation.ubuntu.com). Синтаксис скрипта сверить с примерами Plymouth и проверить в VM — не проверен в проекте.

Копировать стоковые кадры файлами в overlay не рекомендуется: это полная копия апстрима (`ADR-010` против) и нужен разбор лицензии/происхождения (`ADR-014/046`).

Активация в целевой системе (в `install.sh`/`components.sh`, после overlay):

```bash
chroot "$target" update-alternatives --install /usr/share/plymouth/themes/default.plymouth default.plymouth /usr/share/plymouth/themes/bogdanov/bogdanov.plymouth 120
chroot "$target" update-alternatives --set default.plymouth /usr/share/plymouth/themes/bogdanov/bogdanov.plymouth
chroot "$target" update-initramfs -u
```

(`plymouthd.conf` не трогаем: файл существует в целевой системе, оверрайд его не перезапишет — см. «Как файлы попадают в систему». Приоритет 120 > стокового bgrt 110.)

Проверка — только ребут VM: загрузка, завершение работы, перезагрузка; заодно режим без `splash` (текст) не должен ломаться. На живом хосте Plymouth виден только после ребута — не тестировать на хосте.

## Шаг 6. Live-ISO: меню GRUB и носитель

Сделано: `.disk/info` (`scripts/media.py:69`), volume label и `bogdanov-poc.json` (`scripts/iso.mjs:90,117`), пересчёт контрольных сумм изменённых файлов (`scripts/iso.mjs:95-115`).

Осталось в `scripts/media.py` (функция, которая копирует `boot/grub` и правит `layerfs-path`): переименовать пункты меню в `grub.cfg` и `loopback.cfg`:

- `Try or Install Ubuntu` → `Try or Install Bogdanov OS`
- `Ubuntu (safe graphics)` → `Bogdanov OS (safe graphics)`

Проверка: извлечь `boot/grub/grub.cfg` из собранного ISO и `grep -i ubuntu` (допустимы только технические пути); ребут VM с ISO — меню загрузки.

## Шаг 7. GRUB_DISTRIBUTOR и имя после установки

См. шаг 4. Дополнительно убедиться в VM, что установщик не затирает имя своим: после установки `/target/etc/os-release` в установленной системе — наш вариант (diversion применяется в rootfs до упаковки, `install.sh` вызывается и для Live, и для install-корней, PLAN §Development workflow).

## Шаг 8. Иконка дистрибутива (distributor-logo)

Сток: Yaru `places/distributor-logo.png` (все размеры) + `distributor-logo-symbolic.svg`. Файлы Yaru оверрайдом не перезаписать (существуют). Нормальный путь: тема Bogdanov Default наследует Yaru и переопределяет `places/distributor-logo*` у себя — это задача этапа 4 (Interface, PLAN Milestones), вместе с остальной темой. До неё «О системе» закрываем шагом 1–2 (`LOGO=` в pixmaps). Статус 2026-12-10: distributor в Yaru уже заменён прямым overwrite в `ui.sh` (PNG всех размеров генерируются из `distributor-logo.svg`, symbolic — из файла пользователя).

## Шаг 9. Установщик (Bootstrap/Subiquity)

- Имя: проверить в VM, что установщик показывает «Bogdanov OS» (основание: `NAME` из os-release уже заменён в rootfs). Не проверено — только визуальная приёмка `vm:installer`.
- `.disk/info` — стоковый байт-в-байт (шаг 6): кастомная первая строка ломает парсер bootstrap, доказано бисекцией 2026-12-10.
- Картинки и тексты внутри снапа установщика оверрайдом не заменить (read-only squashfs). Форка снапа нет (`ADR-004`). Если вид установщика останется ubuntu-ым — документированное ограничение MVP по `ADR-047`, доработка — отдельной темой после MVP.
- Эксперимент 2026-12-10: Welcome-логотип живёт в Flutter-ассетах снапа (`assets/welcome/logo-{light,dark}.svg`). Bind-mount поверх них снаружи снапа не виден (snap-confine монтирует squashfs поверх), внутри snap-shell — виден только запущенному оттуда клиенту; сервер и клиент живут в разных mount namespaces. Продуктивно закрепить проверку нельзя без перепаковки снапа (seed-asserts), поэтому вид установщика остаётся стоковым Ubuntu осознанно (документированное ограничение), а имя на десктопе — «Install Bogdanov OS» от os-release.
- Применение темы после установки — автоматически (`ADR-038`): установленные обои/GDM/Plymouth берутся из той же корневой ФС.

## Шаг 10. Превью на живом хосте (не продукт!)

Системные поверхности хоста (os-release diversion, Plymouth, GRUB-меню) на рабочем хосте не трогаем: Plymouth/GRUB видны только после ребута, а diversion os-release влияет на инструменты самого хоста. Для «посмотреть, как будет выглядеть» достаточно пользовательского уровня:

```bash
gsettings set org.gnome.desktop.background picture-uri "file://$PWD/assets/branding/bogdanov-wallpaper-light.jpg"
gsettings set org.gnome.desktop.background picture-uri-dark "file://$PWD/assets/branding/bogdanov-wallpaper-dark.jpg"
gsettings set org.gnome.desktop.screensaver picture-uri "file://$PWD/assets/branding/bogdanov-wallpaper-light.jpg"
```

Откат: `gsettings reset org.gnome.desktop.background picture-uri` (и т.д.). Остальной вид хоста — по корневому [COOKBOOK.md](../COOKBOOK.md) (тема, иконки, BOSS через `npm run boss:watch`).

Системный ребрендинг хоста для экспериментов — только с бэкапами (`*.before`) по образцу install.sh и пониманием, что обновления пакетов Ubuntu могут откатить файлы без diversion/alternatives. В продукт это не идёт.

## Порядок внедрения и приёмки

1. Ассеты (чеклист выше) — от дизайнера/владельца; до их появления шаги 2–3 и 5 не выполнить даже плейсхолдерно можно на существующем `boss-logo.svg` из `extensions/boss@bogdanov-os/` — но это плейсхолдер, не финальный логотип.
2. Overlay + install.sh (шаги 1–5), `media.py` (шаг 6).
3. `npm run build`, затем `npm run vm:installer` (Live-меню, установщик, первая загрузка) и `npm run vm:desktop` (автоустановка, рабочий стол, блокировка, вход).
4. Визуальная приёмка по SPEC §4/§12: имя в About, GRUB, Plymouth (boot/shutdown/reboot), GDM-логотип и фон, обои светлая/тёмная, экран блокировки. Скриншоты остаются в `vm/` (`ADR-059`).
5. Зафиксировать в PLAN §Engineering notes, что именно проверено; непроверенные пункты (установщик, script-тема Plymouth, About-иконка) не заявлять как готовые (`AGENTS.md`: различать проверку вызова, запуск и визуальную приёмку).

## Источники

- Локальный хост Ubuntu 26.04.1 LTS: `/usr/share/glib-2.0/schemas/10_ubuntu-settings.gschema.override`, `/usr/share/plymouth/themes/{bgrt,spinner}`, `/etc/gdm3/greeter.dconf-defaults`, `/usr/share/pixmaps/ubuntu-logo*`, `/usr/share/icons/Yaru/**/distributor-logo*` — проверено осмотром файлов.
- Извлечённый ISO в `original/iso/`: `boot/grub/grub.cfg`, `boot/grub/loopback.cfg`, `.disk/info`.
- Документация Ubuntu Core «Add a splash screen» (documentation.ubuntu.com): структура Plymouth-темы (`.plymouth` + `.script` + изображения), включение через `quiet splash`.
- man `glib-compile-schemas`: файлы оверрайдов с большим номером (`nn_` 00–99) имеют высший приоритет.
- wiki.ubuntu.com/Live_CD_customization — общий исторический гайд по ремастерингу и смене дефолтов (тема, обои, иконки); Cubic (discourse.ubuntu.com) рассматривался как альтернатива, но не вписывается в автоматическую сборку — см. PLAN §Approaches to evaluate.
