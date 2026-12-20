# Phase Report

- Pass: pass-01
- Phase: 17/41 — Product: Interaction & UI Cleanup
- Slug: product-interaction-ui-cleanup
- Wave: Wave 4: Product
- Baseline commit: b2e51fe32985788bea142374830b8ded5f8a6610943b07fac6e61776eb65a68b
- Date: 2026-12-12
- Agent session: ses_d96068746fferIozFKY79pcq2P
- Verdict: PASS
- Files changed by reviewer: none (orchestrator verifies with `git status`)

## Blockers

Нет.

## Non-blockers

### N1. Мёртвые константы и style-hook в расширении BOSS

- Evidence: `extensions/boss@bogdanov-os/extension.js:45` — `RESOURCES_DESKTOP` определён один раз и нигде не используется (тот же литерал дублируется в `SYSTEM_TOOLS` на строке 39); `extensions/boss@bogdanov-os/extension.js:48` — `TERMINAL_COMMANDS` определён один раз и не читается, фактическое разрешение Run живёт во внешнем процессе (`overlay/usr/libexec/boss-run-dialog:61`, комментарий `extension.js:390`); `extension.js:241` — style_class `boss-start-button` не имеет ни одного CSS-правила ни в одном из трёх stylesheet (grep: только эта строка).
- Note: вреда в рантайме нет (unused const, no-op класс), но это уверенно неиспользуемые остатки прежней in-shell реализации Run/Start — удаляются одним мелким патчем без изменения поведения.

### N2. Неиспользуемое CSS-правило `img.shot` на сайте

- Evidence: `docs/index.html:16` — правило `img.shot { ... }`; ни один элемент не имеет `class="shot"` (единственное вхождение grep — само определение), карусель использует `.carousel .stage img` (`docs/index.html:18`).
- Note: уверенно мёртвое правило, остаток до-карусельной разметки; вреда нет.

### N3. Трекинговая тема курсоров `themes/Yaru` не устанавливается в продукт

- Evidence: `scripts/ui.sh:138` — копируются только `yaru-white` и `Yaru Inverted`, стоковая `Yaru` намеренно не копируется (Ubuntu поставляет её сама); `scripts/builder.ts:26` — тот же список из двух тем; `THIRD_PARTY_LICENSES.md:19` — перечислены только две поставляемые темы; при этом в git лежит `boss-cursor/themes/Yaru` (153 файла, ~13 МБ) и описывается как одна из трёх тем в `boss-cursor/README.md:5`.
- Note: в ISO и рантайм не попадает — материального вреда нет, только объём репозитория/исходного тарбола и путаница, какие темы поставляются. Удалять без решения сопровождающего нельзя: возможно, каталог хранится как исходная референс-база (производные темы по `boss-cursor/README.md:11` рендерятся из vendor-SVG, а не из этого каталога).

### N4. Перекрывающиеся правила в skel GTK CSS

- Evidence: `overlay/etc/skel/.config/gtk-4.0/gtk.css:171` (`filechooser placessidebar … > separator {opacity:0}`) перекрывается более широким `filechooser separator {opacity:0}` на строке 219; прозрачный pathbar объявлен трижды — строки 186–200 и повторно 205–213; `font-weight:400` для pathbar-кнопок — строки 202 и 215; фон sidebar задаётся трижды с разными значениями (`--view-bg-color` строки 25–30, `--window-bg-color` строки 87–93, снова `--view-bg-color` для Nautilus строки 101–106).
- Note: точных дублей «селектор+свойство» скрипт-проверка не нашла (0) — пересечения именно по подмножествам селекторов, поэтому по коду не доказуемо, что каждое раннее правило мёртво в portal-контекстах. Консолидация без визуальной VM-проверки до/после рискованна; отнесена к отложенной pre-release приёмке.

### N5. D-Bus диагностика LockPanelBridge без потребителя в репозитории

- Evidence: `extensions/boss@bogdanov-os/lock-panel.js:10` — экспорт интерфейса с `GetStatus`, `lock-panel.js:62` — экспорт на сессионную шину, `lock-panel.js:208` — `_status()` со всей телеметрией панели; git grep по трекаемым файлам не находит вызывающих в `scripts/`, `tests/`, `docs/` и Markdown-документах.
- Note: возможно, метод дёргается вручную сопровождающим в VM (вне репозитория) — поэтому не «уверенно неиспользуемый», но в продукте это лишняя поверхность; нужно подтверждение либо использование, либо удаление экспорта вместе с `_status()`.

### N6. Иконка Run-диалога не имеет провайдера в репозитории

- Evidence: `overlay/usr/libexec/boss-run-dialog:143` — `icon_name="com.devolutions.remotedesktopmanager"` в шапке окна; `overlay/usr/share/applications/org.bogdanov.RunDialog.desktop:5` — тот же `Icon=`; других ссылок на это имя в репозитории нет, а тема Win11 поставляется внешним pinned-тарболом (`scripts/ui.sh:169`, `scripts/ui.sh:187`).
- Note: из репозитория нельзя доказать отсутствие иконки во внешних Yaru/Win11-темах; если её там нет, шапка Run покажет fallback. Нужна проверка в VM/кэше иконок — внешнее условие этого прохода.

### N7. Живая отдача Pages-симлинка `docs/install.sh` не проверена извне

- Evidence: `docs/install.sh` — симлинк на `../install-online.sh` (mode 120000 в `git ls-files -s`, целевой режим — коммит «Serve installer script at short Pages URL»); короткий URL рекламируется в `docs/index.html:60` и `README.md:21`.
- Note: со стороны репозитория дубля копии нет (симлинк = единый источник, дрейф исключён) — не хватает одной внешней проверки: `curl` живого `https://vv-bogdanov.github.io/boss/install.sh` после публикации. Недоступное внешнее условие, не blocker.

### N8. Устаревшее состояние истории в Run-диалоге

- Evidence: `overlay/usr/libexec/boss-run-dialog:235` — `_pick_history()` ставит текст из popover, но не сбрасывает `_history_index`/`_draft`; `boss-run-dialog:240` — `_history_step()` работает от устаревшего индекса (Up после выбора из popover может вычислить `nxt < -1` и молча ничего не сделать); `boss-run-dialog:202` — ручной ввод текста индекс тоже не сбрасывает.
- Note: мелкое интеракционное расхождение состояния, а не мёртвый код; чинится сбросом индекса в `_pick_history`/`_on_entry_text`.

### N9. Устаревшие токены в пользовательских строках и идентификаторах

- Evidence: `install.sh:124` — «Bogdanov OS PoC installed» (в live-ветке `install.sh:122` слова PoC нет); `extensions/boss@bogdanov-os/extension.js:61` — класс `BosExtension`, `scripts/boss-dev-loader.js:9` — `BosDevelopmentLoader` при правиле ADR-068 (`ADR.md:72`) о токене `BOSS`/`boss` в идентификаторах и сообщениях.
- Note: функционального влияния нет (имена классов внутренние, загрузчик импортирует default-экспорт в `scripts/boss-dev-loader.js:80`); косметика для того же cleanup-патча.

## Checked

- Прочитаны целиком: `extensions/boss@bogdanov-os/extension.js`, `lock-panel.js`, `stylesheet.css`, `stylesheet-light.css`, `stylesheet-dark.css`, `metadata.json`, gschema; `overlay/etc/dconf/db/local.d/00-bogdanov-ui`; `overlay/etc/skel/.config/gtk-4.0/gtk.css`; обе `.desktop`; `overlay/usr/libexec/boss-run-dialog`; все обёртки `overlay/usr/local/bin/*`; `docs/index.html`; `scripts/ui.sh`, `scripts/rootfs.sh`, `install.sh`, `install-online.sh`, `scripts/boss-dev-loader.js`, `scripts/boss-watch.ts`; тесты `boss-extension`, `run-dialog`, `ui-icons`.
- Намеренно сохранённые legacy-шимы не признаны мёртвыми: `LEGACY_START`/`LEGACY_BRIDGE` (`extension.js:20`, миграция favorites `extension.js:350`, защита от двойного lock-panel `extension.js:143`) — это upgrade-путь для уже установленных систем (ADR-013), удалять без данных об установленной базе нельзя.
- Оба варианта стилей не obsolete: `stylesheet-light.css:1` и `stylesheet-dark.css:1` импортируют общий `stylesheet.css`, а пара файлов нужна GNOME Shell 50 для восстановления light-переопределения (`COOKBOOK.md:486`); dev-loader выбирает вариант по той же схеме (`scripts/boss-dev-loader.js:154`).
- Feature flags: в gschema ровно два ключа (`open-system-tools`, `run-dialog` в `…/org.gnome.shell.extensions.boss.gschema.xml:4`), оба привязаны (`extension.js:91`, `extension.js:94`); в `config.json` UI-флагов нет (только ISO/VM пины). Отключённые стоковые маршруты осознанны: `panel-run-dialog=@as []` заменён BOSS-диалогом (`00-bogdanov-ui:15`), `switch-applications=@as []` оставляет Alt+Tab оконному переключению (`COOKBOOK.md:559`, SPEC §6).
- Обёртки `usr/local/bin/*`: все 29 имён верифицируются гейтом `scripts/rootfs.sh:63` и поведенчески тестами `tests/run-dialog.test.ts:91`; повтор паттерна notice-строки — необходимые PATH-точки входа, а не дубликат для консолидации (overlay копируется только регулярными файлами, `install.sh:72`, симлинк-диспетчер не сработает).
- Ассеты живы: `boss-logo.svg` расширения (`extension.js:229`) и pixmaps-вариант (`scripts/ui.sh:343`, `install.sh:98` LOGO) — разные файлы/контексты; все 10 скриншотов `docs/shots/` referenced из `docs/index.html:45`; `assets/screenshot-desktop.png` используется в `README.md:7`; `release.txt` синхронизируется тестом версии (`scripts/check.ts:79`).
- Dock `favorite-apps` (`00-bogdanov-ui:42`) и ArcMenu `pinned-apps` (`00-bogdanov-ui:72`) — разные поверхности (dock vs меню Start), не маршруты-дубли.
- Grep по трекаемым UI-файлам: Geist (ADR-069) и TODO/FIXME отсутствуют (совпадения — ложные подстроки в `dashtodock`/`_fixMenus`); «routes» веб-роутера в проекте нет — аналог (`.desktop`, dconf-биндинги, одна страница docs) проверен выше.

## Not applicable

- Веб-маршрутизация/страницы SPA и серверный feature-flag сервис: роутера нет, сайт — одна страница `docs/index.html`, флаги отсутствуют как класс (см. Checked).
- Визуальная VM-приёмка консолидированного CSS и иконок: отложена до pre-release (context, SPEC §12) — отнесена к N4/N6 как внешнее условие, а не blocker.
- Исключённые области (`boss-cursor/vendor/`, `work/`, `original/`, `output/`, `vm/`, бинарное содержимое курсорных тем): не объекты ревью; по `boss-cursor/themes/*` считались только состав/количество файлов.

## Tool findings

- `git status --porcelain` → только `?? review/`; `git diff` пуст; HEAD = baseline `b2e51fe32985788bea142374830b8ded5f8a6610943b07fac6e61776eb65a68b` до и после ревью — дерево вне `review/` чисто, вердикт вынесен.
- `git ls-files` → 592 файла (461 в `boss-cursor/`, из них темы; 50 overlay; 8 `extensions/`); `git ls-files -s` — единственный симлинк вне тем: `docs/install.sh`.
- `npm test` → 24 pass / 0 fail.
- `npm run typecheck` → exit 0, ошибок нет.
- `npm run check` → тесты ok, release version consistency ok, desktop entries ok; FAIL только из-за отсутствующих в окружении инструментов: `shellcheck missing`, `pyflakes missing` («code checks failed: shellcheck, python») — `npm run setup` в этом проходе запрещён, к коду не относится.
- Подсчёты grep: `TERMINAL_COMMANDS` — 1 вхождение, `RESOURCES_DESKTOP` — 1, `boss-start-button` — только `extension.js:241`, `img.shot` — только определение `docs/index.html:16`; потребителей `GetStatus`/`LockPanelBridge` D-Bus вне самого файла нет.
- Скрипт-скан дублей «селектор+свойство» по `gtk.css` и `<style>` в `docs/index.html` → 0 точных дублей (пересечения в N4 — по подмножествам селекторов).

## Recommendations

- Один мелкий cleanup-патч без редизайна: удалить `TERMINAL_COMMANDS`, `RESOURCES_DESKTOP`, класс `boss-start-button` и правило `img.shot` (N1, N2), переименования из N9 — по желанию; после патча прогнать `npm test` + `npm run typecheck`.
- Отдельным решением сопровождающего: удалить `boss-cursor/themes/Yaru` из git либо задокументировать в `boss-cursor/README.md` причину хранения неустанавливаемой темы (N3); подтвердить потребителя D-Bus `GetStatus` или убрать экспорт (N5).
- Сброс `_history_index` в `_pick_history`/`_on_entry_text` Run-диалога (N8) — минимальный фикс состояния.
- Перед любыми правками `gtk.css` (N4) и иконки Run (N6) — визуальная проверка в VM; живую отдачу Pages `install.sh` подтвердить одним `curl` после публикации (N7).
- Legacy-шимы `LEGACY_*` в `extension.js` не удалять в cleanup-батче без данных об установленной базе.

## Decision

pending
