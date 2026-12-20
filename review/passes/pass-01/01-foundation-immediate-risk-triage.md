# Phase Report

- Pass: pass-01
- Phase: 1/41 — Foundation: Immediate Risk Triage
- Slug: foundation-immediate-risk-triage
- Wave: Wave 1: Foundation
- Baseline commit: b2e51fe32985788bea142374830b8ded5f8a6610943b07fac6e61776eb65a68b
- Date: 2026-12-12
- Agent session: ses_d96383b86ffeBxGdBc7duS5N4c
- Verdict: PASS
- Files changed by reviewer: none (orchestrator verifies with `git status`)

## Blockers

Нет.

## Non-blockers

### N1. Первая стадия онлайн-установщика — `curl | sudo bash` с неподшитым `main`

- Evidence: `README.md:21`, `README.md:49`, `docs/index.html:60` — `curl -fsSL https://vv-bogdanov.github.io/boss/install.sh | sudo bash`; `install-online.sh:4` — тот же паттерн с `raw.githubusercontent.com/.../main/install-online.sh`; сами файлы `install-online.sh` и `docs/install.sh` идентичны (`diff` пуст).
- Note: скрипт стартует от root до проверки скачанного payload — пин SHA-256 (`install-online.sh:35-38`, `install-online.sh:50`) защищает только tarball, а не саму первую стадию. Сейчас риск ограничен: пин пуст, поэтому скрипт после проверок EUID/OS/arch отказывается работать (`install-online.sh:35-38`), публичный релиз не опубликован (`README.md:33`), а релизный процесс требует пина и тега (`RELEASE.md:43-49`, `RELEASE.md:64`). Пересмотреть перед первой публикацией; для этой фазы — не blocker.

### N2. Известный dev-пароль VM и autologin — только в VM-seed, не в продукте

- Evidence: `scripts/autoinstall.ts:8-9` — захардкоженный хэш пароля `bogdanov/bogdanov` с пометкой «Development-only … never enter the product ISO»; `scripts/autoinstall.ts:33-34` — identity и storage только на `/dev/vda`; `scripts/autoinstall.ts:37` — `AutomaticLoginEnable=true`; `scripts/autoinstall.ts:27-28`, `scripts/autoinstall.ts:45-48` — seed пишется в `vm/desktop-seed`; `.gitignore:9` — `/vm/` игнорируется; входы сборки в `scripts/builder.ts:21-36` не включают `scripts/autoinstall.ts`.
- Note: не production-credential: диск, seed и autologin ограничены одноразовой dev-VM (`README.md:92`). Остаточный риск только при публикации/копировании `vm/` вне репозитория или переиспользовании диска вне VM; сейчас доказанного вреда нет.

### N3. `tar -xzf` в онлайн-установщике без проверки членов архива

- Evidence: `install-online.sh:52` — распаковка без traversal-проверки, в отличие от защищённых `unpack_zip`/`unpack_tar` в `scripts/ui.sh:90-99` и `scripts/ui.sh:156-161`.
- Note: перед распаковкой стоит fail-closed SHA-гейт (`install-online.sh:35-38`, `install-online.sh:50`), а с пустым пином скрипт вообще не доходит до загрузки; воспроизводимый тарбол собирается в `scripts/package-source.sh:28-32`. Это hardening перед релизом, не немедленный blocker.

### N4. Релизный workflow: экшены по мажорной версии и широкие `contents: write`

- Evidence: `.github/workflows/release.yml:41-46` — `actions/checkout@v4`, `actions/setup-node@v4` без SHA-пинов; `.github/workflows/release.yml:144` — `softprops/action-gh-release@v2`; `.github/workflows/release.yml:29-30` — top-level `permissions: contents: write`.
- Note: смягчения на месте — только tag-пуш и ручной dispatch, PR-триггера нет (`.github/workflows/release.yml:18-27`), релиз создаётся как draft (`.github/workflows/release.yml:143-155`), пин чекается до публикации (`.github/workflows/release.yml:101-115`). Детализация прав и пиннинг по SHA — тема фазы Secure Supply Chain, не stop-the-line.

### N5. Builder-контейнер с `SYS_ADMIN` и `apparmor=unconfined`

- Evidence: `scripts/builder.ts:15-16` — `--cap-add SYS_ADMIN --security-opt apparmor=unconfined`, проект смонтирован read-only; `scripts/builder.ts:64-66` — `/source` read-only, каталог сборки `/work` — единственный rw-монт; `scripts/rootfs.sh:2` — «Runs only inside the builder's private mount namespace».
- Note: локальная сборка ISO с overlay-монтами, контейнер эфемерный (`--rm`), сетевых/production-подключений нет. Не немедленный риск по углу фазы.

### N6. `npm run check` не пройден полностью в окружении ревьюера

- Evidence: `scripts/check.ts:62-71` — шаги shellcheck и pyflakes требуют установленных инструментов.
- Note: в окружении ревьюера отсутствуют `shellcheck` и `pyflakes3` (см. Tool findings); это внешнее условие, не находка по коду. Перед релизным гейтом прогнать там, где выполнен `npm run setup`.

## Checked

- `review/context.md`, `review/templates/phase-report.md`, `review/phases.yaml` (угол фазы дословно), `ADR.md`, `SPEC.md`, `SECURITY.md` (полностью).
- Скрипты установки и сборки: `install.sh`, `install-online.sh`, `docs/install.sh`, `build-iso.sh`, `scripts/rootfs.sh`, `scripts/components.sh`, `scripts/ui.sh` (полностью), `scripts/package-source.sh`, `scripts/Builder.Dockerfile`.
- Host CLI: `scripts/cli.ts`, `scripts/common.ts`, `scripts/builder.ts`, `scripts/iso.ts`, `scripts/autoinstall.ts`, `scripts/vm.ts`, `scripts/qmp.ts`, `scripts/vm-scenes.ts`, `scripts/check.ts`, `scripts/boss-watch.ts`, `scripts/boss-dev-loader.js`.
- Конфиги и workflow: `.github/workflows/release.yml` (полностью), `config.json`, `.gitignore`, `package.json` (скрипты и зависимости), overlay — `overlay/etc/apt/sources.list.d/bogdanov-winehq.sources`, `overlay/etc/apt/apt.conf.d/90-bogdanov-unattended-upgrades`, `overlay/etc/default/grub.d/20-bogdanov.cfg`, `overlay/etc/dconf/db/local.d/00-bogdanov-ui`.
- Документация по установке/релизу: `README.md`, `RELEASE.md` (разделы про онлайн-установку и пин).
- Grep-проверки по трекаемым файлам (без `.git`, `node_modules`, `boss-cursor/vendor`, бинарных курсоров и `review/`): секреты/токены/ключи, деструктивные команды, sudoers/polkit/autologin, curl/wget/http-загрузки, слушающие сокеты и debug-доступ, ip/URL-хосты, ssh/scp/docker push/release-подключения, `dd`/`mkfs`/`wipefs`.

## Not applicable

- Accidental production connections / production credentials: в репозитории нет production-окружения и деплой-целей — только локальная сборка/VM и draft-релиз на GitHub (`.github/workflows/release.yml:143-155`, `draft: true`); `ssh`/`scp`/`docker push`/`kubectl` в трекаемых файлах не найдены. Неприменимо как stop-the-line риск на этой стадии.
- Деструктивная запись на USB/дисковые устройства: кода `dd`/`mkfs`/`wipefs`/`shred` в трекаемых файлах нет; USB-работа отложена до после VM-приёмки (`ADR.md:57` — ADR-053, `SPEC.md:119`).
- Обычное hardening-углубление (подписи релизов, SBOM, скан уязвимостей зависимостей, пиннинг экшенов по SHA): угол фазы прямо предписывает игнорировать на этой стадии; подписи отложены до отдельного процесса (`RELEASE.md:83-89`).
- Публичный debug/admin-доступ сервера: серверного компонента нет — только unix-сокеты QEMU/SPICE/QMP внутри `vm/` (`scripts/vm.ts:57-59`) и loopback-форвард в theme-VM (`scripts/vm.ts:54`); слушателя на `0.0.0.0` в коде нет.

## Tool findings

- `git status --porcelain` → только `?? review/` (вне `review/` дерево чисто); `git rev-parse HEAD` → `b2e51fe32985788bea142374830b8ded5f8a6610943b07fac6e61776eb65a68b` (совпадает с baseline); `git diff --stat` → пуст. Вердикт выносится.
- `git grep` по секретам (`password|secret|api_key|token|private key|ghp_|github_pat_|AKIA|BEGIN … PRIVATE KEY`, трекаемые файлы без исключённых каталогов): совпадений, кроме dev-VM пароля в `scripts/autoinstall.ts:9` и текстовых упоминаний в `PLAN.md:25,42,219`, `README.md:92`, `research/topapps/README.md:31` — нет. `git grep 'secrets\.'` → совпадений нет.
- `git grep` по деструктивным командам: `rm -rf` встречается только в ограниченных местах — `install-online.sh:44` (mktemp-каталог), `scripts/rootfs.sh:11,29,117,143,151` (внутри builder-неймспейса, пути от `/work`), `scripts/ui.sh:112,133,145,181,296,308` (управляемые пути под `$target`), `scripts/components.sh:20` (свой mktemp), `.github/workflows/release.yml:57` (фиксированные пути hosted-раннера, шаг отключён для self-hosted — `.github/workflows/release.yml:55`). Защиты от host-root: `install.sh:26-37`, `scripts/components.sh:5`, `scripts/builder.ts:79`, `scripts/ui.sh:22-24`.
- `git grep` по слушателям/доступу: `0.0.0.0`/`listen(`/`createServer` не найдены; только `scripts/vm.ts:54` (`hostfwd=tcp:127.0.0.1:2224-:22`, loopback) и unix-сокеты QMP/SPICE (`scripts/vm.ts:57-59`). `NOPASSWD`/sudoers/polkit в overlay отсутствуют.
- `git grep` по загрузкам: не-HTTPS загрузок не найдено; ISO проверяется по GPG-подписи с закреплённым отпечатком (`scripts/iso.ts:62-68`, `config.json:5-6`), расширения/иконки в `scripts/ui.sh:67-69` — по SHA-256 до распаковки.
- `git grep -E '\b(dd|mkfs|wipefs|shred|fdisk|sfdisk|parted)\b'` → совпадений нет.
- `diff install-online.sh docs/install.sh` → файлы идентичны.
- `npm run check` (read-only): typescript ok, biome lint ok, тесты 24/24 pass, release version consistency ok, desktop entries ok; FAIL — `shellcheck missing`, `pyflakes missing` (инструменты отсутствуют в окружении ревьюера; `scripts/check.ts:62-71`); код выхода 1. После прогона `git status` не изменился (только `?? review/`).

## Recommendations

- Перед первой публикацией: в `README.md:21,49` и на сайте заменить one-liner с `main` на URL тега (как уже предусмотрено в `RELEASE.md:64`) и явно указать, что перед `sudo bash` скрипт сам откажется работать без проставленного пина (`install-online.sh:35-38`); либо предложить пользователю сначала скачать и посмотреть скрипт.
- В фазе Secure Supply Chain: запинить GitHub Actions по полному SHA и сузить `permissions` до уровня job в `.github/workflows/release.yml:29-30`, `41-46`, `144`.
- Сохранить текущее разделение: dev-пароль `bogdanov/bogdanov` только в игнорируемом `vm/` (`scripts/autoinstall.ts:8-9`, `.gitignore:9`); при подготовке релизного окружения дополнительно убедиться, что `vm/` не попадает ни в один публикуемый артефакт (механизм уже есть в `scripts/package-source.sh:29-32`).
- Релизный гейт `npm run check` гонять в окружении с установленными `shellcheck` и `pyflakes3` (см. N6), а не по частичному прогону.

## Decision

pending
