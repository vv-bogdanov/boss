# Phase Report

- Pass: pass-01
- Phase: 28/41 — Assurance: Application Security Hardening
- Slug: assurance-application-security-hardening
- Wave: Wave 7: Assurance
- Baseline commit: b2e51fe32985788bea142374830b8ded5f8a6610943b07fac6e61776eb65a68b
- Date: 2026-12-12
- Agent session: ses_d95dee182ffe2CUiTYxECFyAqG
- Verdict: PASS
- Files changed by reviewer: none (orchestrator verifies with `git status`)

## Blockers

Нет.

## Non-blockers

### N1. Dev-VM: учётные данные и автологин ограничены гостевой VM, но её консоль не защищена, кроме прав на файлы

- Evidence: `scripts/autoinstall.ts:9` — захешированный пароль `bogdanov`/`bogdanov`; `scripts/autoinstall.ts:33` — identity; `scripts/autoinstall.ts:37` — `AutomaticLoginEnable=true` в установленной dev-VM; `scripts/vm.ts:57` — SPICE `disable-ticketing=on`; `scripts/vm.ts:59` — QMP на unix-socket; `scripts/vm.ts:80` — каталог профиля создаётся без явного режима 0700
- Note: seed и креды вне продуктового ISO (`scripts/autoinstall.ts:8`, `vm/` в `.gitignore:9`) и не попадают в сборку, поэтому это не продуктовый дефолт. Остаточный риск — только локальный: другой пользователь хоста при доступе к каталогу репозитория может открыть SPICE/QMP-сокеты dev-VM. Улучшение: каталоги/сокеты VM под 0700 или SPICE-ticket.

### N2. `curl | sudo bash`: вторая стадия запинена, первая остаётся изменяемой

- Evidence: `docs/index.html:60`, `README.md:21` — one-liner с GitHub Pages; `install-online.sh:4` — one-liner с `main`; `install-online.sh:19,35-38` — без запиненного SHA-256 скрипт отказывает (fail-closed, сейчас пин пуст); `install-online.sh:49-52` — скачивание, проверка SHA-256, распаковка, запуск
- Note: компрометация изменяемой первой стадии обошла бы запин тарбола, но пользователь сознательно запускает установщик проекта под sudo, публичного релиза ещё нет, а для release-smoke уже используется tag-URL (`RELEASE.md:64`). Рекомендуется до первой публикации рекламировать именно tag-URL.

### N3. Копия `docs/install.sh` не покрыта гейтами

- Evidence: `scripts/check.ts:15` — shellcheck только для `install-online.sh`; `scripts/check.ts:77-78` — проверка версии только для `install-online.sh`
- Note: на baseline `docs/install.sh` и `install-online.sh` идентичны (проверено `diff`), но Pages раздаёт копию из `docs/`, а дрейф между копиями гейт не заметит. Рекомендуется генерировать копию из одного источника или проверять равенство в `check`.

### N4. История Run-диалога хранит введённые команды открытым текстом с правами по umask

- Evidence: `overlay/usr/libexec/boss-run-dialog:30` — путь `~/.local/share/boss/run-history`; `overlay/usr/libexec/boss-run-dialog:41-46` — запись без явного режима; `overlay/usr/libexec/boss-run-dialog:293` — сохранение каждой выполненной команды (лимит — `:25`)
- Note: это файл того же пользователя, аналог shell history; вреда без доказанного сценария нет. Дёшево сузить до 0600.

### N5. Builder-контейнер работает с широкой привилегией

- Evidence: `scripts/builder.ts:15` — `--cap-add SYS_ADMIN`, `apparmor=unconfined`; `scripts/builder.ts:64-66` — bind-mount `/work` на запись; `scripts/builder.ts:16` — `/project` только для чтения
- Note: оператору всё равно нужно выполнять собственный код сборки на хосте, docker-socket и хостовая ФС целиком не монтируются, привилегия нужна для mount/chroot (`scripts/rootfs.sh:90,107`). Сужать только при рефакторинге сборщика.

### N6. Release workflow: actions по изменяемым major-тегам, права записи на уровне workflow

- Evidence: `.github/workflows/release.yml:29-30` — `contents: write`; `.github/workflows/release.yml:41,43,136,144` — `actions/checkout@v4`, `actions/setup-node@v4`, `actions/upload-artifact@v4`, `softprops/action-gh-release@v2` без SHA-пинов
- Note: триггеры только tag/`workflow_dispatch`, PR нет (`release.yml:18-27`), исполняемый код — код мейнтейнера на теге, доказанного пути эксплуатации нет; основная проработка — в фазе Secure Supply Chain. Там же — пины по SHA и `persist-credentials: false`.

### N7. Загрузка в `ui.sh` читает ответ целиком в память до проверки SHA-256

- Evidence: `scripts/ui.sh:60-61` — `urlopen(..., timeout=180)` и `response.read()`; `scripts/ui.sh:67-69` — SHA-256 сверяется после загрузки
- Note: URL и хеши запинены (`scripts/ui.sh:121-127,169,187-188`), источник — фиксированные HTTPS-ориджины в disposable builder-контейнере; вред требует компрометации ориджина. Улучшение: стримовый хеш с лимитом размера.

### N8. Релизный тарбол собирается из всего дерева, включая неотслеживаемые файлы

- Evidence: `scripts/package-source.sh:28-32` — `tar -cf - .` с исключениями только для перечисленных каталогов
- Note: workflow собирает тарбол из чистого checkout тега, поэтому доказанной утечки нет; локальный шаг пининга включает любой неотслеживаемый файл корня (например, случайный секретный файл), если он там есть. Надёжнее собирать список из `git ls-files`.

## Checked

- Граница доверия продукта: стоковая ОС безAccounts/сервера; ADR-005, ADR-043, ADR-045 требуют сохранять stock security mechanisms, телеметрии нет; в оверлее нет sudoers/polkit/setuid/SSH-доступа (grep по `overlay/`, `extensions/`), dconf не отключает блокировку и не включает автологин (`overlay/etc/dconf/db/local.d/00-bogdanov-ui`), продуктовый пользователь создаётся стоковым установщиком; Live-пользователь BOSS с пустым паролем — стоковое поведение Casper (`scripts/media.py:121-126`), в установленную систему не переносится.
- Аутентификация/авторизация/сессии/tenancy: пользовательских аккаунтов, сессий приложения и мультитенантности в коде нет (grep по tracked `.ts/.js/.py/.sh`: нет HTTP-серверов и `.listen`); сетевой поверхности у гостя — NAT user-mode, hostfwd только на loopback в theme-профиле (`scripts/vm.ts:53-55`); Run-диалог и инструменты в расширении недоступны с экрана блокировки (`extensions/boss@bogdanov-os/extension.js:388`, `:416`); lock-panel экспортирует на session-bus только read-only `GetStatus` (`lock-panel.js:62-65`).
- Инъекции: весь хост-CLI запускает процессы массивами без shell (`scripts/common.ts:73`, вызовы `run(...)` в `scripts/cli.ts`, `scripts/iso.ts`, `scripts/builder.ts`); grep по `shell: true`, `eval(` в tracked коде пуст; Gio.Subprocess — массивом (`extension.js:402`); обёртки передают `"$@"` в кавычках (`overlay/usr/local/bin/cmd:7,13`); Run-диалог исполняет только текст самого пользователя от его же имени, без sudo (`overlay/usr/libexec/boss-run-dialog:96,115`) — это осознанный Windows-семантика Win+R (ADR-032), не граница привилегий.
- Запуск EXE/MSI двойным кликом — обязательное поведение MVP (SPEC §7, ADR-030), Exec Guard осознанно отложен (ADR-051); как блокер не трактуется.
- Path traversal: `install.sh:20,59-63` — realpath и отказ при выходе за целевой корень, гарды live/mounted (`install.sh:25-37`); `scripts/ui.sh:88-99` — zip с проверкой `is_relative_to`, `scripts/ui.sh:154-161` — tar с той же проверкой и `filter='data'`; `scripts/media.py:19` — `yaml.safe_load`, `scripts/media.py:29` — regex-валидация путей слоёв; профиль VM валидируется regex (`scripts/vm.ts:23`); `components:install` отказывает на `/` и корень репозитория (`scripts/builder.ts:79`), `scripts/components.sh:5` дополнительно требует os-release цели; `scripts/delta.py` работает только с потомками scandir-деревьев и пересоздаёт симлинки как симлинки (`delta.py:124-135`).
- Загрузки/SSRF-аналог: все источники — HTTPS с пинами: ISO — GPG + запиненный SHA-256 (`scripts/iso.ts:62-68`, проверка скачанного — `:36-45`), расширения/иконки — запиненные SHA-256 (`scripts/ui.sh:121-127,169,187-188`), WineHQ — `Signed-By` ключевых колец (`overlay/etc/apt/sources.list.d/bogdanov-winehq.sources:2,6`), базовый образ builder — digest-пин (`scripts/Builder.Dockerfile:1`); ретраи ограничены (3 попытки с timeout в `ui.sh:57-66`, curl `--retry 3` в `iso.ts:41`); env-оверрайды URL/хеша в online-установщике задаёт сам пользователь с sudo (`install-online.sh:15,19`).
- Загрузки пользователем (uploads), webhooks, rate-limit эндпоинты: отсутствуют как класс (см. Not applicable).
- Секреты и журналирование: grep по tracked файлам нашёл только dev-VM хеш (`scripts/autoinstall.ts:9`); `DEBUG`-стэк в CLI (`scripts/cli.ts:92`) и логи lock-panel (фиксированные сообщения, `lock-panel.js:201-206`) секретов не содержат; в `build.json` — только хеши/коммит (`scripts/iso.ts:206`).
- Вывод/XSS: статичная страница без внешних скриптов; скрипт пишет только `textContent`, данные — из статичных атрибутов (`docs/index.html:98-101`).
- Тесты: см. Tool findings.

## Not applicable

- Веб-аутентификация, авторизация по ролям, tenancy, сессии приложения, CSRF, куки: продукта-сервера нет — это сборщик ОС и локальные инструменты; multi-user граница — штатные механизмы Ubuntu/GNOME (ADR-005), собственных аккаунтов нет (ADR-043).
- SSRF, uploads, webhook-приёмники, rate limits на эндпоинты: входящих сетевых поверхностей нет; единственные исходящие загрузки — запиненные HTTPS-выборы из Checked. D-Bus в расширении — только локальная session-bus.
- XSS поверх пользовательского ввода: серверного рендера нет, единственный JS сайта ввода не отражает (см. Checked).

## Tool findings

- `git status --porcelain` — только `?? review/`; `git rev-parse HEAD` = `b2e51fe…` (baseline точный, дерево вне `review/` чисто). `git diff --stat HEAD` — пуст.
- `git ls-files` (без `review/`, `boss-cursor/themes/`) — 592 файла, из них кода приложения: 17 `.ts`, 3 `.js`, 8 `.sh`, 2 `.py`; ARP-обёртки оверлея прочитаны все (`overlay/usr/local/bin/*`).
- Grep секретов (`password|secret|token|api[_-]?key|PRIVATE KEY`) по tracked файлам без тем курсоров — единственный реальный секретный материал: dev-VM хеш `scripts/autoinstall.ts:9`; остальные совпадения — слово «token» в ADR-068 и документации.
- Grep `shell: true|eval(|http://|chmod 777|sudoers|pkexec|AutomaticLogin` — совпадений нет, кроме dev-VM автологина (`scripts/autoinstall.ts:37`); `http://` в кодовом наборе отсутствует; `sudo|pkexec` в `overlay/` и `extensions/` отсутствуют.
- Grep серверов (`createServer|.listen(|hostfwd|0.0.0.0`) — единственный результат: loopback hostfwd `scripts/vm.ts:54`.
- `diff -u install-online.sh docs/install.sh` — идентичны.
- `npm test` — 24 passed, 0 failed.
- `npm run typecheck` — чисто (exit 0, вывод пуст).
- `npm run check` — biome, тесты, version consistency, desktop entries: ok; шаги `shellcheck` и `python (pyflakes + compile)` упали только из-за отсутствия бинарников `shellcheck`/`pyflakes3` на этом хосте («Run npm run setup») — это отсутствие инструментов окружения, не дефект кода; `git status` после проверок прежний (`?? review/`).

## Recommendations

- До первой публичной публикации: заменить рекламируемый one-liner на tag-URL (N2) и закрыть дрейф `docs/install.sh` равенством в `npm run check` либо генерацией из одного источника (N3).
- Один локальный hardening-батч без изменения архитектуры: 0700 на каталоги/сокеты VM-профилей (N1), 0600 на run-history (N4), стримовый лимит загрузки в `fetch()` (N7), список файлов тарбола из git (N8).
- В фазе Secure Supply Chain: SHA-пины actions и `persist-credentials: false`, прицельно пересмотреть `contents: write` (N6); сужение `--cap-add SYS_ADMIN` — только если сборщик всё равно перестраивается (N5).

## Decision

pending
