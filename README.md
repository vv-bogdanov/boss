# Bogdanov OS

Ubuntu Desktop LTS с GNOME, привычным пользователю Windows интерфейсом, собственным дизайном и запуском совместимых Windows-приложений. Бесплатно, открыто, с минимумом собственного кода и сопровождения.

Статус: в `config.json` закреплён официальный Ubuntu Desktop 26.04.1 LTS для amd64. SHA256 взят из подписанного манифеста Ubuntu. Сборка и загрузка этой основы в QEMU/KVM ещё не проверены.

Для сборки: хост Ubuntu 26.04 amd64, Node.js 24 с npm, интернет и свободное место для ISO/VM. Для испытаний нужны аппаратная виртуализация и доступ на чтение/запись к `/dev/kvm`; для окна VM — графическая сессия.

Из корня скачанного проекта, если используешь nvm:

```bash
nvm install
nvm use
npm ci
npm run setup
npm run build
```

Без nvm установи Node.js 24 с npm перед этими шагами и начни с `npm ci`. Node нужен только на хосте, в ISO он не добавляется.

`npm run setup` выполняет `sudo apt-get update` и установку системных зависимостей: QEMU/KVM, модуля SPICE, UEFI, просмотрщика VM, инструментов ISO/SquashFS, проверки подписей и Python. Список пакетов хранится в `scripts/cli.mjs`. Команда запрашивает пароль sudo в терминале, допускает повторный запуск и затем запускает проверку окружения. Саму сборку запускай обычным пользователем, без sudo.

```bash
npm run doctor        # Проверить окружение без установки пакетов
npm run preload       # Заранее скачать и проверить официальный ISO
npm run build         # Скачать недостающее, распаковать и собрать ISO в output/
npm test              # Два минимальных smoke: EXE/MSI передаются в Wine
npm run vm:installer  # Открыть ISO в VM для ручной установки
npm run vm:installer -- --profile theme  # Открыть официальный ISO Ubuntu в отдельной VM
```

`setup` не включает виртуализацию в BIOS/UEFI и не меняет группы пользователя. Ошибку доступа к `/dev/kvm` нужно устранить на хосте и повторить `npm run doctor`. Пакеты устанавливаются только явной командой `setup`; `build` не вызывает sudo. Исходные загрузки, сборки и VM находятся в игнорируемых Git каталогах `original/`, `work/`, `output/`, `vm/`.

`npm ci` устанавливает зависимости Node-проекта; компоненты ОС применяются отдельной командой `npm run components:install -- --root /путь/к/rootfs`. Она не выбирает корень хоста по умолчанию.

Визуальные VM сохраняют диск между запусками. `vm:installer` открывает собранный ISO в профиле `manual`. Профиль `theme` открывает официальный ISO Ubuntu Desktop для ручной установки, отдельно от сборок проекта. У VM по умолчанию 4 vCPU, 8 ГБ RAM и разреженный диск 64 ГБ. Параметры хранятся в `config.json`.

```bash
npm run vm:start -- --profile manual      # Загрузить вручную установленную систему без ISO
npm run vm:console -- --profile manual    # Подключиться к работающей VM
npm run vm:shell -- --profile manual      # Отправить Ctrl+Alt+T и подключить экран
npm run vm:stop -- --profile manual       # Запросить штатное выключение гостя
npm run vm:installer -- --profile manual --fresh  # Сохранить старый диск и начать заново
```

Для отдельной VM темы укажи `--profile theme` и в командах управления. Закрытие окна просмотрщика оставляет VM работающей. Для установки после смены ISO нужен явный `--fresh`. Прежний каталог VM будет сохранён. `vm:desktop` временно сообщает о недоступности автоустановки. Её перенос на штатный Autoinstall Ubuntu отслеживается в [плане](PLAN.md#визуальная-проверка-vm).

Профиль `theme` предоставляет каталоги `overlay/usr/share/themes/` и `overlay/usr/share/icons/` для чтения через VirtIO 9p. После ручной установки создай в госте каталоги `/usr/local/share/themes` и `/usr/local/share/icons` и добавь в гостевой `/etc/fstab`:

```fstab
bogdanov-themes /usr/local/share/themes 9p trans=virtio,version=9p2000.L,cache=none,ro,nodev,nosuid,nofail,x-systemd.automount 0 0
bogdanov-icons /usr/local/share/icons 9p trans=virtio,version=9p2000.L,cache=none,ro,nodev,nosuid,nofail,x-systemd.automount 0 0
```

Для SSH профиль `theme` пробрасывает локальный порт `127.0.0.1:2224` на порт 22 гостя. Сервер и ключ на новой VM настраиваются отдельно. Локальные эксперименты с GNOME описаны в [кукбуке](COOKBOOK.md).

`npm test` запускает только два быстрых smoke обработчика Windows-файлов. Пробник вместо команды Wine проверяет передачу EXE/MSI и пути с пробелами/кириллицей. Реальный Wine, VM и загрузки программ для этих тестов не нужны; совместимость приложений они не проверяют. Расширенное покрытие — после MVP.

Скрипт сборки PoC добавляет маркер `bogdanov-poc.json`. Интеграция темы, брендинга и Wine в ISO относится к отдельному этапу. USB отложен до результата в VM. 3D-ускорение пока не подтверждено.

На старой основе Kubuntu (коммит `7c553f8`) проверены подпись, пересборка, установка Calamares, загрузка с диска и KVM. Старые ISO удалены. Диски VM сохранены. Для Ubuntu Desktop нужна отдельная визуальная приёмка.

Эксперимент с Wine 10 подтвердил запуск WinSCP и выполнение MSI-установки в отдельной VM. Гарантии работы произвольных Windows-приложений нет; Wine ещё не включён в продуктовый ISO. Минимальный обработчик `overlay/usr/share/applications/bogdanov-wine.desktop` делегирует EXE/MSI готовой команде `wine start /unix`.

Особенность текущего окружения агента: sudo запрещён флагом no-new-privileges, системный SPICE-пакет пока не виден. Испытания выполнены с официальными пакетами SPICE, распакованными локально в original/tools/root, через QEMU_MODULE_DIR и LD_LIBRARY_PATH. Это временный обход окружения, не часть setup: на обычном хосте зависимости устанавливает `npm run setup`.

Если локальные пакеты уже распакованы и `npm run doctor` сообщает об отсутствии SPICE, выполните из корня проекта перед запуском VM:

```bash
export QEMU_MODULE_DIR="$PWD/original/tools/root/usr/lib/x86_64-linux-gnu/qemu"
export LD_LIBRARY_PATH="$PWD/original/tools/root/usr/lib/x86_64-linux-gnu${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
```

- [SPEC.md](SPEC.md) — что должно работать.
- [PLAN.md](PLAN.md) — реализация, обязательные smoke-автотесты и сохранённые идеи.
- [ADR.md](ADR.md) — решения, каждое одной строкой.
- [AGENTS.md](AGENTS.md) — правила работы и пересмотра решений.
- [research/topapps](research/topapps/README.md) — рейтинги Windows-программ; Zorin Exec Guard отложен после MVP.
