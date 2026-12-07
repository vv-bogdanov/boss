# Кукбук настройки GNOME на рабочей машине

Настраиваем текущую сессию Ubuntu GNOME небольшими шагами. Перед каждым изменением сохраняем только затрагиваемые файлы и значения. После изменения проверяем вид на одном приложении и записываем способ отката.

## Исходная конфигурация

- GNOME 50, Wayland, светлая Yaru Blue и синий акцент. Кнопки сворачивания, разворачивания и закрытия расположены справа.
- Just Perfection ставит статус-бар внизу. Ubuntu Dock занимает середину той же полосы, а часы и системные индикаторы остаются справа. Для дока используется компактный режим.
- Lock Panel Bridge обслуживает положение панели при блокировке и разблокировке. Tiling Shell отвечает за раскладку окон.

## Шаг 1. Фон кнопок окна

Цель — прозрачный фон кнопок в обычном состоянии с видимой подсветкой при наведении и нажатии. Прозрачный фон подхватывает поверхность заголовка в светлом и тёмном режимах. Это правило относится к стандартным кнопкам GTK 4. Приложения с собственным заголовком проверяются отдельно.

Правило установлено в `$XDG_CONFIG_HOME/gtk-4.0/gtk.css` (обычно `~/.config/gtk-4.0/gtk.css`). Проверка на тестовом окне GTK 4 показала, что круги исчезли, а значки кнопок остались видны. Уже запущенное приложение может потребоваться открыть заново. [Пример для Libadwaita](https://discourse.gnome.org/t/gnome-49-libadwaita-looking-for-help-to-change-close-button-shape-from-rounded-to-squared/33984)

```css
/* BEGIN Bogdanov window controls */
windowcontrols > button:not(:hover):not(:active) > image {
    background-color: transparent;
    background-image: none;
}
/* END Bogdanov window controls */
```

Проверить кнопки на активном и неактивном окне, а также наведение и нажатие. На момент подготовки этого шага пользовательского `gtk.css` не было. Исходное состояние зафиксировано в `~/.local/state/bogdanov-gnome/window-controls.MzXdJB/gtk-css-state.txt`. После применения для отката убрать только блок между маркерами. Если в файле больше ничего нет, можно удалить созданный файл.

## Шаг 2. Фон боковой панели Nautilus

Боковая панель «Файлов» использует цвет области файлов. В светлой Yaru Blue это белый. Для активного и неактивного окна берём цвет из текущей темы. Стандартная подсветка строк остаётся видимой.

Добавить в тот же `gtk.css`:

```css
/* BEGIN Bogdanov Nautilus sidebar */
.nautilus-window overlay-split-view > .sidebar-pane {
    --sidebar-bg-color: var(--view-bg-color);
    --sidebar-backdrop-color: var(--view-bg-color);
}
/* END Bogdanov Nautilus sidebar */
```

После изменения GTK CSS перезапустить тестовое окно «Файлов» через `systemctl --user restart bogdanov-nautilus-preview.service`. Если тестовый сервис уже выгружен, открыть его заново из текущей сессии GNOME:

```bash
systemd-run --user --collect --unit=bogdanov-nautilus-preview \
  --setenv="WAYLAND_DISPLAY=$WAYLAND_DISPLAY" \
  --setenv="XDG_CURRENT_DESKTOP=$XDG_CURRENT_DESKTOP" \
  /usr/bin/dbus-run-session -- /usr/bin/nautilus --new-window /usr/share/themes
```

Для отката убрать только этот блок и снова перезапустить тестовое окно. Копия CSS до правки сохранена в `~/.local/state/bogdanov-gnome/nautilus-sidebar.UVoGTd/gtk.css.before`.

## Шаг 3. Скругление окон

Обычные окна приложений на Libadwaita используют радиус 8 px через переменную темы. Для развёрнутых, полноэкранных и прикреплённых к краю окон действует штатный прямой угол. [Переменные Libadwaita](https://gnome.pages.gitlab.gnome.org/libadwaita/doc/1-latest/css-variables.html#window-radius)

Добавить в тот же `gtk.css`:

```css
/* BEGIN Bogdanov window radius */
window.csd:not(.maximized):not(.fullscreen):not(.tiled):not(.tiled-top):not(.tiled-right):not(.tiled-bottom):not(.tiled-left):not(.solid-csd) {
    --window-radius: 8px;
}
/* END Bogdanov window radius */
```

Проверка отрисовки Libadwaita показала 8 px у обычного окна и 0 px у развёрнутого, полноэкранного и прикреплённого. После правки перезапустить тестовое окно Nautilus по шагу 2. Для отката убрать этот блок. Копия CSS до правки сохранена в `~/.local/state/bogdanov-gnome/window-radius.5eRhee/gtk.css.before`.

## Шаг 4. Иконки Win11

В GNOME активирована тема иконок `Win11` со стандартными жёлтыми папками. Светлый вариант установлен в `~/.local/share/icons/Win11` из коммита `a5b460a407da143b32f19a503d7fcebb3edf2371`. [Страница набора](https://www.opendesktop.org/p/1546069/) · [Исходный репозиторий](https://github.com/yeyushengfan258/Win11-icon-theme/tree/a5b460a407da143b32f19a503d7fcebb3edf2371)

Для повторной установки запустить `bash install.sh --dest "$HOME/.local/share/icons" --theme default` из указанной версии исходников. Установщик создаёт светлый и тёмный варианты и перезаписывает существующие каталоги `Win11` и `Win11-dark`, поэтому при их наличии сначала сохранить копии. Для активации светлого варианта выполнить `gsettings set org.gnome.desktop.interface icon-theme Win11` и перезапустить тестовое окно по шагу 2.

Проверка GTK подтвердила, что значки папки, PDF, обычного текста и пункта «Документы» загружаются из `Win11`. Для отката выполнить `gsettings set org.gnome.desktop.interface icon-theme Yaru-blue` и перезапустить тестовое окно. Исходное значение записано в `~/.local/state/bogdanov-gnome/win11-icons.lpvZxx/icon-theme.before`.

## Шаг 5. Цветные иконки в боковой панели Nautilus

Первый значок в каждой строке боковой панели предпочитает обычный цветной вариант активной темы. Правило ограничено списком мест в Nautilus. В Win11 для «Избранного» и «Сети» GTK использует монохромные варианты, поскольку обычных аналогов для запрошенных имён в теме нет. [Свойства GTK CSS](https://docs.gtk.org/gtk4/css-properties.html)

Добавить в `gtk.css`:

```css
/* BEGIN Bogdanov Nautilus sidebar icons */
.nautilus-window placessidebar row .sidebar-revealer > box > image:first-child {
    -gtk-icon-style: regular;
}
/* END Bogdanov Nautilus sidebar icons */
```

После правки перезапустить тестовое окно по шагу 2. Проверка отрисовки GTK на структуре строки Nautilus подтвердила цветной значок слева и сохранение оформления индикатора справа. Для отката убрать этот блок и снова перезапустить окно. Копия CSS до правки сохранена в `~/.local/state/bogdanov-gnome/nautilus-sidebar-icons.XUi4L9/gtk.css.before`.

## Шаг 6. Скругление всплывающих меню Nautilus

Радиус внешних углов меню «Файлов» уменьшаем с 15 до 8 px. Правило охватывает контекстные меню и меню кнопок, использующие `GtkPopoverMenu` в окне Nautilus.

Добавить в `gtk.css`:

```css
/* BEGIN Bogdanov Nautilus menu radius */
.nautilus-window popover.menu > contents {
    border-radius: 8px;
}
/* END Bogdanov Nautilus menu radius */
```

Тест отрисовки GTK показал 8 px для меню окна Nautilus и 15 px для контрольного меню вне окна и всплывающей панели без класса `menu`. После правки перезапустить тестовое окно по шагу 2. Для отката убрать этот блок и снова перезапустить окно. Копия CSS до правки сохранена в `~/.local/state/bogdanov-gnome/nautilus-menu-radius.oirgCJ/gtk.css.before`.

## Шаг 7. Выделение плиток в Nautilus

В режиме значков радиус выделенной плитки составляет 2 px. Подсветка использует системный акцент с прозрачностью GTK. В обычном состоянии выделения непрозрачность цвета составляет 25%. Внутренний отступ всех плиток уменьшен с 6 до 3 px, чтобы при выделении значок и подпись сохраняли положение. [Принципы использования акцента в Windows](https://learn.microsoft.com/en-us/windows/apps/design/signature-experiences/color#accent-color)

Добавить в `gtk.css`:

```css
/* BEGIN Bogdanov Nautilus grid selection */
.nautilus-window .nautilus-grid-view {
    --bogdanov-file-accent: var(--accent-bg-color);
}

.nautilus-window .nautilus-grid-view gridview > child:selected {
    --accent-bg-color: var(--bogdanov-file-accent);
    border-radius: 2px;
}

.nautilus-window .nautilus-grid-view .nautilus-view-cell {
    padding: 3px;
}
/* END Bogdanov Nautilus grid selection */
```

Тест GTK подтвердил радиус 2 px, внутренний отступ 3 px и подсветку системным синим акцентом с непрозрачностью 25%. После правки перезапустить тестовое окно по шагу 2. Для отката убрать этот блок и снова перезапустить окно. Копия CSS до правки сохранена в `~/.local/state/bogdanov-gnome/nautilus-grid-selection.MZ7920/gtk.css.before`.

## Шаг 8. Ярлык «Пуск» в Ubuntu Dock

Ярлык `bogdanov-arcmenu-launcher.desktop` в `~/.local/share/applications/` открывает уже включённый ArcMenu через его интерфейс D-Bus. В Ubuntu Dock он закреплён первым слева. Кнопка «Показать приложения» с девятью точками остаётся последней. Место открытия меню задаёт сам ArcMenu.

```ini
[Desktop Entry]
Type=Application
Name=Start Menu
Name[ru]=Пуск
Comment=Open ArcMenu
Comment[ru]=Открыть ArcMenu
Icon=/home/dev/.local/share/icons/Win11/categories/32/applications-all-symbolic.svg
Exec=gdbus call --session --dest com.Extensions.ArcMenu --object-path /com/Extensions/ArcMenu --method com.Extensions.ArcMenu.ToggleArcMenu
Terminal=false
StartupNotify=false
Categories=Utility;
```

Для повторения сохранить этот файл и закрепить ярлык «Пуск» первым в доке. Проверка подтвердила порядок избранного и успешный ответ ArcMenu на вызов `ToggleArcMenu`. Для отката открепить «Пуск» и удалить его файл ярлыка. Исходный порядок избранного сохранён в `~/.local/state/bogdanov-gnome/arcmenu-dock.zvFHLp/favorite-apps.before`.

Значок «Пуска» выбран из темы Win11 по точному пути к SVG. На другой машине укажи соответствующий абсолютный путь. Копия ярлыка до замены значка сохранена в `~/.local/state/bogdanov-gnome/arcmenu-icon.jnAw7I/launcher.desktop.before`.

## Архив эксперимента с KDE

Предыдущий кукбук, пакет темы Plasma, набор иконок, лицензии и скрипты предпросмотра сохранены в `~/.local/state/bogdanov-gnome/window-controls.MzXdJB/kde-experiment.tar.gz`. Архив содержит пути относительно корня репозитория. Перед восстановлением проверь контрольную сумму через `sha256sum -c kde-experiment.sha256` из каталога архива и посмотри список файлов командой `tar -tzf kde-experiment.tar.gz`. Восстанавливай нужные пути выборочно.
