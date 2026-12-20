# Phase Report

- Pass: pass-01
- Phase: 30/41 — Assurance: Legal & Compliance Readiness
- Slug: assurance-legal-compliance-readiness
- Wave: Wave 7: Assurance
- Baseline commit: b2e51fe32985788bea142374830b8ded5f8a6610943b07fac6e61776eb65a68b
- Date: 2026-12-12
- Agent session: ses_d95d8ff3affe4YVpztLzAz9pvm
- Verdict: PASS
- Files changed by reviewer: none (orchestrator verifies with `git status`)

## Blockers

Нет.

## Non-blockers

### N1. Предпубликационный legal-gate не включён в RELEASE.md

- Evidence: `RELEASE.md:20-36` — gates перед тегом: acceptance, размер ISO, R2, `npm run check`; legal-проверки нет. Требование при этом зафиксировано: `ADR.md:50` (ADR-046: перед публикацией проверить условия редистрибуции модифицированной Ubuntu и проприетарных приложений), `SPEC.md:121`, `PLAN.md:169`.
- Note: вреда сейчас нет — публичных релизов пока нет (`README.md:33`), а ADR-046 обязателен. Риск только в том, что чек-лист релиза можно пройти буквально, не заметив ADR-046.

### N2. Нет privacy/terms-страницы и раскрытия процессоров для живого сайта

- Evidence: `docs/index.html:85-88` — footer содержит только MIT и trademark-строку Canonical; privacy/terms нет. Проект сам cookies и аналитику не ставит (grep по `docs/index.html`: совпадений `cookie|analytics|gtag|<script src>` нет), но хостинг и дистрибуция идут через внешние процессоры: GitHub Pages/Releases (`README.md:49`), запланированный Cloudflare R2 (`RELEASE.md:32-34`), Ubuntu APT, WineHQ APT, EGO, codeload/raw.githubusercontent (`scripts/ui.sh:124-127,187`).
- Note: внешнее условие — условия обработки логов GitHub Pages вне репозитория; список процессоров нужно зафиксировать до первой публикации, сейчас это открытый пункт, а не доказанный вред.

### N3. Trademark-дисклеймеров Microsoft/Windows (и Wine/GNOME) нет

- Evidence: `docs/index.html:87` — есть только «Ubuntu is a trademark of Canonical Ltd. This project is not affiliated with Canonical.» Поиск `microsoft|trademark|affiliat` по репозиторию других дисклеймеров не дал, при этом Windows/Win11-именование сквозное: `README.md:3,27`, `docs/index.html:34`. Смягчает: `ADR.md:20` (ADR-020) и `SPEC.md:29` — оригинальные Microsoft/Apple artwork исключены.
- Note: номинативное использование смягчает риск; одна строка non-affiliation в README и на сайте закрывает вопрос дёшево. Юридическая оценка юрисдикции недоступна в этой среде.

### N4. Инвентарь лицензий не ставится в образ, гейты проверяют только AIO

- Evidence: `THIRD_PARTY_LICENSES.md:12-13,17` утверждает, что `LICENSE`/`COPYING` лежат в установленных ArcMenu, Just Perfection и Win11-темах; фактически гейтится только AIO — `scripts/rootfs.sh:62`, `scripts/verify.ts:149`. Сам `THIRD_PARTY_LICENSES.md` в образ не копируется (grep: только ссылки из `README.md:104` и `docs/index.html:86`); в образе лишь манифесты пинов `scripts/ui.sh:428-437` без URL источников.
- Note: утверждение про Win11 COPYING верно (установщик пинованного коммита копирует COPYING/AUTHORS — см. Tool findings), но standalone-получатель ISO не получит указателей на исходники copyleft-компонентов внутри образа; пока релиз не опубликован — улучшение до публикации.

### N5. Область корневого MIT двусмысленна относительно вендоренных CC-BY-SA/GPL частей

- Evidence: `LICENSE:1-3` — MIT на весь репозиторий без оговорок; в том же дереве лежат курсоры CC-BY-SA-4.0 (`THIRD_PARTY_LICENSES.md:19`, нотисы в темах, напр. `boss-cursor/themes/yaru-white/THIRD-PARTY-NOTICE.txt:3`) и каталог соседа BOSS-расширения без собственного LICENSE — `extensions/boss@bogdanov-os/metadata.json:2-8` лицензионного поля не содержит.
- Note: инвентарь (`THIRD_PARTY_LICENSES.md:3-6`) и нотисы тем это разъясняют; достаточно одной уточняющей строки и LICENSE-файла в расширении при установке.

### N6. Происхождение AI-assisted ассетов задокументировано без инструмента и его условий

- Evidence: `THIRD_PARTY_LICENSES.md:26-28` — логотипы и обои «drawn by the project owner (AI-assisted) and cleared for redistribution … (owner confirmation 2026-12-11)»; какой AI-инструмент и его условия на выход не указаны.
- Note: подтверждение владельца есть; запись инструмента/условий — дешёвое усиление доказательства прав. Внешние условия генерации вне репозитория недоступны для проверки.

### N7. Warranty-дисклеймер не виден пользователю до установки

- Evidence: `LICENSE:15` («AS IS», без гарантий) — единственный warranty-текст; на сайте (`docs/index.html:58-61`) и в README (`README.md:18-22,45-50`) one-liner `curl | sudo bash` предлагается без дисклеймера и без предложения прочитать скрипт. Совместимость при этом ограничена честно: `ADR.md:36` (ADR-036), `SPEC.md:74`, `README.md:5` (реальные EXE/MSI-прогоны ещё pending).
- Note: доказанного вреда нет; одна строка в footer/README перед первой публикацией.

## Checked

- `ADR.md` (ADR-001–071, особое внимание ADR-018/020/036/043/046), `SPEC.md` (§5, §7, §11–14), `PLAN.md` (релизы и правовой долг: `PLAN.md:158,169,214,228`), `LICENSE`, `THIRD_PARTY_LICENSES.md` (полностью), `README.md`, `RELEASE.md`, `SECURITY.md`, `CONTRIBUTING.md`, `CHANGELOG.md` (голова), `package.json`.
- Сайт: `docs/index.html` (весь файл, включая footer и скрипты), `docs/install.sh` сверен с `install-online.sh`.
- Лицензионные цепочки поставки: `scripts/ui.sh` (EGO-расширения, AIO LICENSE `scripts/ui.sh:124-127`, BOSS-копия, курсоры, Win11-пин и его установщик, манифесты `ui.txt`), `scripts/rootfs.sh:54-76`, `scripts/verify.ts:122-149`, `scripts/package-source.sh`.
- Курсорные темы: `boss-cursor/README.md`, `THIRD-PARTY-NOTICE.txt` и `LICENSE_CCBYSA` по темам (выборочно).
- Поиск по репозиторию (без исключённых `review/`, `vendor/`, артефактов): `licen[cs]e|copyright|redistribut|trademark|proprietary|terms`, `privacy|cookie|gdpr|jurisdiction|disclaimer|warrant`, `telemetry|whoopsie|apport|analytics|tracking`, список всех URL в поставляемых скриптах/overlay/workflow, шаблоны `.github/ISSUE_TEMPLATE/`.

## Not applicable

- Cookies/трекинг проекта: проект cookies не ставит, аналитики и внешних скриптов в `docs/index.html` нет; обработка логов хостингом — см. N2.
- Возрастное регулирование (COPPA и аналоги): общецелевая ОС, аккаунты необязательны (`ADR.md:47`), возрастного контента нет.
- Отраслевое регулирование (медицина, финансы, юриспруденция): таких функций и заявлений нет; совместимость ограничена проверенными случаями (`SPEC.md:74`).
- Оплата/подписки/возвраты: бесплатный OSS без платежей.
- Права субъектов данных (экспорт/удаление) в отношении проекта: проект персональных данных не собирает (ADR-043, `SECURITY.md:19-20`); данные в GitHub issues пользователь передаёт добровольно.
- Jurisdiction/governing law и сертификация: договоров с пользователями нет (MIT), заявлений о сертификации/GDPR-соответствии не делается; определение юрисдикции — недоступное внешнее условие.

## Tool findings

- `git status --porcelain` → только `?? review/`; дерево вне `review/` чистое, HEAD = `b2e51fe32985788bea142374830b8ded5f8a6610943b07fac6e61776eb65a68b` («Record Live BOSS user and screenshot automation»). Вердикт вынесен.
- `npm test` → 24 pass, 0 fail.
- `npm run typecheck` → exit 0.
- `diff -q docs/install.sh install-online.sh` → файлы идентичны.
- `webfetch` установщика Win11-icon-theme пинованного коммита `a5b460a` → `cp -r "${SRC_DIR}"/{COPYING,AUTHORS} "${THEME_DIR}"` присутствует: утверждение `THIRD_PARTY_LICENSES.md:17` верно.
- grep `cookie|analytics|gtag|plausible|<script src>|<link|@import` по `docs/index.html` → совпадений нет (единственный скрипт — собственная карусель).
- grep `telemetry|popularity|whoopsie|apport|metrics` по `overlay/`, `install.sh`, `scripts/ui.sh`, `docs/` → совпадений нет; политика «no telemetry» держится на отсутствии кода, а не на отключении стокового.
- `scripts/package-source.sh` собирает тарболл из рабочего дерева с исключениями `.git/work/output/original/vm/node_modules` — `THIRD_PARTY_LICENSES.md` и нотисы тем в дистрибутив попадают, в образ — нет (см. N4).

## Recommendations

- Добавить в `RELEASE.md` (pre-release gates) явный пунктик ADR-046: проверка условий редистрибуции Ubuntu и проприетарных компонентов + сверка `THIRD_PARTY_LICENSES.md` с фактическим содержимым образа.
- Перед первой публикацией: короткая privacy/terms-справка одной страницей (или блок в footer сайта и README) со списком процессоров (GitHub Pages/Releases, Cloudflare R2 после подключения, Canonical/Ubuntu APT, WineHQ, EGO) и утверждением «проект не собирает данные».
- Дополнить trademark-строки: Canonical уже есть (`docs/index.html:87`); добавить non-affiliation для Microsoft/Windows, WineHQ и GNOME в README и на сайт.
- Установить `THIRD_PARTY_LICENSES.md` в образ (`/usr/share/doc/bogdanov-os/`) и расширить verify-гейты: наличие LICENSE у ArcMenu/Just Perfection, COPYING у Win11-тем, LICENSE у BOSS-расширения — по образцу существующей проверки AIO (`scripts/verify.ts:149`).
- Уточнить область MIT одной строкой в шапке `LICENSE` («MIT applies to project-authored code; third-party components keep their licenses — see THIRD_PARTY_LICENSES.md») и записать AI-инструмент обоев/логотипов с его условиями в инвентарь.
- Всё выше — документация и одна-две проверки в существующем verify; новых зависимостей и страниц-порталов не требуется (KISS/YAGNI), сертификация не заявляется.

## Decision

pending
