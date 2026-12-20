# Multifactor review (read-only, multi-pass)

Повторяемый процесс ревью BogdanovOS по 41 углу из [`phases.yaml`](phases.yaml)
(канонический список фаз pre2prod: `/home/dev/Projects/ZZZ - Old Projects/pre2prod/resources/phases.yaml`,
9 волн). **Ревью ничего не исправляет** — правки решаются отдельно после сводки прохода.

Адаптировано из pre2prod: persistent Reviewer + Worker заменены парой
«оркестратор + отдельный свежий сабагент на угол». Сам CLI pre2prod не запускается:
он создаёт ветку, запускает Worker с правками и checkpoint-коммиты.

## Структура

```text
review/
├── README.md               # этот файл: процесс и правила
├── phases.yaml             # канонический список углов (41 фаза, 9 волн), не редактировать
├── context.md              # контекст-пак BogdanovOS для агентов (карта, исключения, маппинг)
├── templates/
│   ├── agent-prompt.md     # шаблон промпта сабагента на одну фазу
│   ├── phase-report.md     # шаблон отчёта по одной фазе
│   └── summary.md          # шаблон сводки прохода (SUMMARY.md)
├── tools/
│   └── init-pass.py        # создаёт скелет нового прохода passes/pass-NN/INDEX.md
└── passes/
    └── pass-01/INDEX.md    # индекс прохода; отчёты: NN-<slug>.md рядом
```

## Проходы

| Pass | Baseline | Состояние |
|---|---|---|
| [pass-01](passes/pass-01/INDEX.md) | `b2e51fe32985788bea142374830b8ded5f8a6610943b07fac6e61776eb65a68b` | завершён 2026-12-12: 41/41, PASS 24 / BLOCKED 17, raw 18 blockers / 264 non-blockers; см. [SUMMARY](passes/pass-01/SUMMARY.md), decision log пустой |

Новый проход: `python3 review/tools/init-pass.py` → `passes/pass-NN/INDEX.md`
(существующий проход не перезаписывается). В индекс вписать baseline-коммит и дату.

## Как идёт один проход

1. **Baseline.** Оркестратор фиксирует `git rev-parse HEAD` и чистоту дерева
   (допустимы изменения только в `review/`). Этот коммит — объект всех 41 фаз.
2. **Фазы последовательно, по порядку волн** (Foundation → … → Delivery).
   На каждую фазу — один отдельный `general`-сабагент с промптом из
   [`templates/agent-prompt.md`](templates/agent-prompt.md), заполненным по
   [`context.md`](context.md) и текстом угла из `phases.yaml`.
3. **Gate после агента.** Оркестратор проверяет: `git status` не изменился
   вне `review/`; отчёт соответствует [`templates/phase-report.md`](templates/phase-report.md)
   (verdict, blockers/non-blockers, у каждой находки — доказательство `file:line`).
   Негодный отчёт — перезапрос тому же сабагенту, не сохранение «как есть».
4. **Сохранение.** Оркестратор (не агент) пишет отчёт в
   `passes/pass-NN/NN-<slug>.md` и обновляет строку в `INDEX.md`
   (status, число blockers/non-blockers). Никаких правок кода по находкам.
5. **Сводка.** После всех 41 фаз отдельный синтез-агент читает только отчёты
   прохода и собирает `passes/pass-NN/SUMMARY.md` по [`templates/summary.md`](templates/summary.md):
   дедуп находок в кластеры, противоречия между углами, приоритеты, открытые вопросы.
6. **Решение.** Пользователь заполняет decision log в SUMMARY (fix / defer / wontfix).
   Правки и re-review затронутых фаз — отдельный следующий этап вне этого процесса;
   находки, меняющие ADR/SPEC, идут по процедуре AGENTS.md (сначала ADR).

## Правила

- Агент ревьюер файлы не изменяет и сам ничего не сохраняет — возвращает только текст.
- Blocker = только материальный пробел готовности с доказательством `file:line`.
  Недоступные внешние условия (креды, хостинг, VM/железо) классифицируются non-blocker.
- Аспект угла неприменим к проекту — это раздел «Not applicable» с обоснованием, не blocker.
- Фазы не параллелятся: порядок волн логически важен, а последовательная вычитка
  оркестратором держит формат и отсекает шум после Wave 1.
- После Wave 1 (первые 4 фазы) — пауза: проверить шаблон и шум, при необходимости
  поправить `templates/` до остальных волн.
- `review/` — проектная документация процесса ревью; в продукт (ISO, overlay) не входит
  и сабагентам как объект ревью не предлагается (кроме Delivery: Documentation).
