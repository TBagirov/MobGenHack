# PLAN — нейросетевой архитектор лесного маршрута

## Execution shape

UNITS

## Premises

| # | premise | what would falsify it | how it was verified |
| --- | --- | --- | --- |
| P1 | Существующий `GameV3` действительно исполняет `talk`, `collect`, `deliver`, `build` и `pattern`, поэтому первый срез может остаться на текущем runtime. | Хотя бы одна из пяти механик не имеет исполнения или успешного прохождения в `packages/engine`. | `packages/contracts/src/world.ts` содержит все пять вариантов `WorldQuest`; `packages/engine/src/world.ts` обрабатывает их в `stepWorld`; `packages/generator/src/pilot.ts` проходит `GameV3` через `route`/`step`. |
| P2 | Сейчас мир v3 строится фиксированными ветками и не передаёт выбор архитектуры модели. | `Generator.build` для `format=world` вызывает модель либо `buildWorld` уже принимает план модели. | `packages/generator/src/index.ts:107` сразу возвращает `buildWorld`; `packages/generator/src/world.ts` выбирает жёсткую ветку по `Idea`. |
| P3 | `Draft`, `Publication` и `LibraryRevision` уже являются строгими совместимыми контрактами, поэтому sidecar должен жить отдельно. | Публичный снимок или существующий черновик обязан содержать архитектурные поля. | `packages/contracts/src/index.ts` задаёт `DraftSchema` и `PublicationSchema`; `apps/api/src/store.ts` сохраняет в `publications` только `Publication`. |
| P4 | Текущая SQLite-схема имеет версию 1 и не хранит sidecar. | Миграция уже создаёт отдельную таблицу либо sidecar хранится в `versions.body`. | `apps/api/src/migrations.ts` устанавливает `user_version=1`; `versions` содержит только `source`, `body`; существующий `migrate` прекращает работу при версии 1. |
| P5 | Идемпотентность и конкурентность принадлежат `Store` и существующему `busy`; отдельный endpoint обязан встроиться в них, не создавая второй механизм. | `requests` не связывает ключ с версией либо API не проверяет занятость автора. | `apps/api/src/store.ts` хранит `requests(author,key,hash,version)`; `apps/api/src/app.ts` использует общий `busy` и `db.replay` до лимита. |
| P6 | Ollama уже доступен только по локальному HTTP и возвращает JSON-конверт; архитектурный адаптер может переиспользовать эту границу после выделения общего низкоуровневого вызова. | Ollama API не принимает JSON-схему/сообщения либо требует внешний URL/новый SDK. | `packages/generator/src/ollama.ts` проверяет локальный HTTP URL, шлёт `/api/chat` с `format`, `messages`, `stream:false` и разбирает `message.content`. |
| P7 | Production-сервер раздаёт собранный `apps/web/dist`, поэтому UI и live-проверка должны работать после `npm run build`. | Сервер раздаёт source-файлы Vite в non-dev режиме. | `apps/api/src/server.ts` выбирает `staticDir=apps/web/dist` при `dev=false`; `apps/api/src/app.ts` регистрирует `@fastify/static`. |
| P8 | Текущие стили и компоненты поддерживают обычный поток, токены, `Button`/`ErrorNote` и мобильные breakpoint-ы; новый блок должен продолжать их, а не вводить artboard. | Новый экран требует фиксированной высоты/абсолютного позиционирования либо существующие токены отсутствуют. | `apps/web/src/features/studio/studio.css` использует CSS Grid/Flex и breakpoint до 440 px; `apps/web/src/styles.css` задаёт общие токены; `apps/web/src/ui/index.tsx` содержит общие `Button`, `Title`, `ErrorNote`. |
| P9 | Layout-oracle может отсутствовать в активном MCP-каталоге; отсутствие нельзя выдавать за выполненный аудит. | В текущем runtime доступен `audit_layout`. | Проверяется перед UI/live-проверкой через доступный каталог инструментов/`codex mcp list --json`; при наличии вызывается первым, иначе фиксируется ограничение и применяются Web Inspector и временный Playwright вне репозитория. |
| P10 | Реальная Ollama-модель не гарантирована в среде; детерминированный Ollama-совместимый HTTP fixture может проверить production-путь `GEN_PROVIDER=ollama → createOllamaArchitectureModel → /api/chat → разбор JSON`, но не качество реальной модели. | В среде доступен локальный Ollama с `OLLAMA_MODEL`, проходящим сценарий, либо HTTP fixture не воспроизводит `/api/chat` и не проходит через production-адаптер. | Проверяется перед live-запуском; при отсутствии используется временный Ollama-совместимый `/api/chat` fixture вне репозитория, `GEN_PROVIDER=ollama`, `OLLAMA_URL` на него и явно тестовый `OLLAMA_MODEL`; результат честно маркируется как fixture, а не реальная модель. |
| P11 | Существующий тест `apps/api/src/app.test.ts:385-407` проверяет миграцию и сейчас жёстко ожидает `user_version=1`, затем считает `user_version=2` будущей неизвестной версией. Штатная миграция в v2 делает эти ожидания устаревшими, поэтому `app.test.ts` обязан входить в write scope. | После реализации `npm run check` падает на `app.test.ts`, либо тест меняется вне разрешённого `## Files`. | Прочитано: `apps/api/src/app.test.ts:385-407`, `apps/api/src/migrations.ts:3-19`; `app.test.ts` включён в write scope и обновляется: ожидать v2 после старта, а неизвестную будущую версию проверять на v3. |
| P12 | `server.ts` выбирает `GEN_PROVIDER=ollama` и создаёт production-адаптер; `/api/chat` уже проверяется локальным HTTP fixture в `e2e/provider.spec.ts:26-33`. Прямая инъекция `ArchitectureModel` не исполняет эту проводку и допустима только для unit/component-тестов. | E2E/live обходит `server.ts` или не шлёт реальный HTTP-запрос к `/api/chat` с двумя JSON-схемами. | Прочитано: `packages/generator/src/ollama.ts`, `e2e/provider.spec.ts:26-33`; для e2e/live используется локальный HTTP fixture и production server с `GEN_PROVIDER=ollama` и `OLLAMA_URL`, без прямой инъекции модели. |

## Architectural approach

Выбранный подход — **pipeline stages с чистой доменной библиотекой и тонкими адаптерами**.

Поток разделён по владельцам правил: контракты и фильтр контента живут в `packages/contracts`; каталог, валидатор, компилятор и ограниченный repair — в `packages/generator`; Ollama — адаптер порта `ArchitectureModel`; HTTP, auth, лимиты, `busy`, идемпотентность и SQLite — в `apps/api`; отображение структуры — в Studio. Координаты, CSS, DOM-обработчики и произвольные выражения в план модели не входят. `GameV3` остаётся единственным исполняемым форматом и проверяется реальным `GameV3Schema`, `canWin`, `stepWorld`, `checkContent` и `projectTransitions`.

Модель делает два разных вызова: сначала выбирает кирпичики, привязки и связи (`GamePlan`), затем заполняет только объявленные текстовые слоты (`ContentBundle`). Схема плана не имеет прозы; схема контента не имеет переходов, ресурсов, условий и целей. Причинность, пути, ресурсный ledger, достижимость и конечное состояние проверяет только детерминированный валидатор. Компилятор сам выбирает клетки на уже детерминированной лесной карте и создаёт `GameV3`; LLM не может задать геометрию.

## Requirement-to-part coverage

| requirement | part and owner |
| --- | --- |
| Явное построение игры нейросетью из кирпичиков по тексту | U1: версионируемые контракты и каталог; U3: порт модели, два этапа и один ограниченный repair; U4: защищённый opt-in API. |
| Минимум пять реальных кирпичиков и контракт против runtime | U1: `brick-manifest/v1`, пять manifest-карточек и validator; U2: адаптеры компилятора и контрактные тесты против `stepWorld`. |
| Проверка плана до текста, отсутствие тупиков и лживой причинности | U1: schema/catalog/ports/graph/state-space и машинные диагностики; U3: repair только по применимым диагностикам. |
| Текст не меняет архитектуру | U1: отдельный `ContentBundle`; U2: структурная проекция и property-проверки; U4: сохранение только полного проверенного пакета. |
| Детерминированный layout и компиляция в существующий `GameV3` | U2: перенос общего forest-layout, поиск свободных достижимых клеток, `GameV3Schema`, `canWin` и runtime witness. |
| Ограниченный отказ без битой записи | U3: общий deadline и не более одного repair-вызова; U4: одна транзакция версии, sidecar и `requestId`. |
| Auth, limit, busy, revision conflict, `baseVersionId` | U4: существующие `auth`, `limit`, общий `busy`, транзакционные `save`/`replay`, тесты owner/conflict. |
| Sidecar, restore, compatibility и приватность публикации | U4: миграция v2, отдельная таблица, owner-only чтение, копирование при restore, неизменный `Publication`. |
| Studio: opt-in, структура, честный источник, ошибка и fallback | U5: клиент API, форма, семантический результат, состояния ошибок и явная обычная сборка. |
| Адаптивность, темы, 200%, клавиатура и touch targets | U5: нормальный поток, существующие токены, focus/status, проверка ширин и живого рендера. |
| Полный e2e, live и честное ограничение fixture | U5: архитектурный e2e; U6: полный `check`/`e2e`, production-live, скриншоты, Web Inspector и журнал ограничений. |
| Целевой пайплайн, API и факты смены | U6: `README.md`, `docs/architecture.md`, `docs/api.md`, `PROGRESS.md`, `HANDOFF.md`. |

## States and transitions

| element | state / trigger | observable result | effect on neighbouring elements |
| --- | --- | --- | --- |
| Studio architecture draft request | `idle` → `busy` по нажатию «Собрать из кирпичиков» | Кнопки ввода и генерации заблокированы, показан `role=status`; `requestId` сохранён для повтора. | Поля идеи остаются заполненными; существующие edit действия недоступны до завершения. |
| Studio architecture draft request | `busy` → `structure` при `{draft, architecture}` | Показан упорядоченный список кирпичиков, привязок, статус проверки и честный источник; доступна кнопка «Открыть игру». | Пользователь может открыть обычный player или запросить новую сборку; редактор не получает сырой JSON. |
| Studio architecture draft request | `busy` → `error` при 503/504/502/409 | Поля и текст идеи сохранены; показаны понятное действие повтора и явная обычная сборка; архитектурная версия не появляется. | `pending.requestId` сохраняется для безопасного повтора; обычная сборка имеет отдельный request и не маскируется под архитектуру. |
| Studio architecture draft request | `busy` → отмена ожидания | UI перестаёт ждать; серверная операция могла завершиться; повтор использует тот же `requestId`. | Повтор с тем же телом возвращает уже созданную версию, другое тело даёт 409; дубль не создаётся. |
| Model pipeline | primary plan → validation pass → content → final validation | Возвращается полный валидный пакет с digests. | Только после этого API может войти в транзакцию сохранения. |
| Model pipeline | validation fail + repair unused → one repair with diagnostics | Второй вызов модели получает машинные диагностики и тот же каталог/deadline. | Статус остаётся `busy`; время не продлевается. |
| Model pipeline | repair exhausted, content rejected, layout/runtime fail или deadline | `GEN_INVALID`/`GEN_DOWN`/`GEN_TIMEOUT`, терминальный отказ. | Нет `games`/`versions`/`architectures`/`requests` для нового запроса; UI получает ошибку. |
| SQLite version save | validated package → transaction | В одной транзакции появляются `versions`, `architectures` и строка `requests`. | Ревизия и `gameId` согласованы; sidecar нельзя прочитать для версии, которой нет. |
| SQLite transaction | ошибка до commit | Откат; ни версии, ни sidecar, ни request-row не остаётся. | Последняя ревизия и публикации не меняются. |
| Idempotent replay | same author/key/scope/body после commit | Возвращается та же версия и тот же sidecar. | Новые ревизии и публикации не создаются. |
| Idempotent replay | same key с другим body или scope | `409 CONFLICT`. | Существующая версия остаётся неизменной. |
| Restore | старая ревизия → новая ревизия | Новая строка `versions`; если у источника был sidecar, он копируется под новым `versionId`. | `requests` возвращает восстановленную версию; старые ревизии и публикации неизменны. |
| Restore старой версии без sidecar | target без `architectures` → новая ревизия | Новая версия валидна и остаётся обычной. | Чтение архитектуры этой новой версии возвращает 404; поведение старого restore сохранено. |
| Publication | `POST /publications` для архитектурной версии | В `publications.body` записан только `PublicationSchema` с `Game`. | Sidecar остаётся доступен только владельцу; публичный `/p/:id` не содержит plan/prompt/report. |
| Sidecar read | owner читает `/architecture/versions/:id` | Возвращается валидный `ArchitectureView`. | Studio показывает структуру; чужой автор получает 404. |
| Deadline | общий таймер срабатывает во время plan/repair/content | Операция прекращается как `GEN_TIMEOUT`. | Сигнал общий для всех HTTP-вызовов модели; поздний ответ не передаётся в store. |

## User path

```mermaid
flowchart TD
  A[Studio: Лес и текстовая идея] --> B[Включить «Собрать из кирпичиков»]
  B --> C[POST /architecture/generations]
  C --> D{Модель доступна и укладывается в deadline?}
  D -- нет --> E[Ошибка сохранена; поля и requestId не потеряны]
  E --> F{Повторить или собрать обычную игру?}
  F -- повторить --> C
  F -- обычная сборка --> G[Существующий rule/Ollama flow; не architecture sidecar]
  D -- да --> H[Первый план]
  H --> I{План и причинность валидны?}
  I -- нет, repair не использован --> J[Один repair с diagnostics и тем же deadline]
  J --> K{Повторный план валиден?}
  K -- нет --> L[GEN_INVALID; запись не создана]
  K -- да --> M[ContentBundle только в объявленные слоты]
  I -- да --> M
  M --> N{Контент, компиляция и runtime witness валидны?}
  N -- нет --> L
  N -- да --> O[Атомарно сохранены version + architecture sidecar]
  O --> P[Studio показывает семантическую структуру]
  P --> Q[Открыть обычный player]
  Q --> R[Пройти игру]
  R --> S[Опубликовать]
  S --> T[/p/:id во втором профиле без sidecar/]
  O --> U[/edit/:versionId или /library/]
  U --> V[Owner читает sidecar отдельным GET; restore копирует его]
```

Ветки карты соответствуют строкам E1–E13 в таблице ниже.

## Code design

### Contracts and closed data

`spec/architecture.ts` фиксирует чистые TypeScript-типы, а `packages/contracts/src/architecture.ts` — их Zod-границы. `GameSpecV1` сохраняет `Idea`, необязательный исходный `requestText` (проверяется как пользовательские данные и ограничен теми же 160 символами), фиксированные ограничения S1 и seed. `GamePlanV1` содержит только `startNodeId`, узлы с `brick.id/version` и типизированными `bindings`, рёбра с закрытым `when`, `goals` и типизированный ledger ресурсов. `ContentBundleV1` содержит только строки объявленных слотов; для каждого NPC объявлена ровно одна строка, поэтому замена контента не меняет длину диалога. `ValidationReportV1` содержит `code`, `nodeId`/`edgeId`, `expected`, `actual`, `examplePath`, `repairableBy` и не содержит рассуждений модели. `ArchitecturePackageSchema` связывает spec/catalog/plan/content/report/model и digests.

Общий чистый фильтр контента переносится в `packages/contracts/src/content.ts`. `apps/api/src/policy.ts`, pipeline и финальная проверка вызывают один и тот же предикат; сообщение пользователю и код отказа остаются принадлежностью API.

### Brick catalog and validator

`packages/generator/catalog/bricks.json` содержит ровно пять manifest-записей: `quest.talk`, `quest.collect`, `quest.deliver`, `quest.build`, `quest.pattern`. Manifest владеет capabilities, версией, типизированными входами/выходами, закрытыми `requires`/`effects`, лимитами и адаптером `game-v3`; для S1 доступен мир `forest`. `catalog.ts` валидирует данные, фильтрует их по spec/world/runtime и возвращает снимок с SHA-256 digest.

`validate.ts` не исправляет план. Он проверяет: strict schema, точные id/версии из snapshot, уникальность id, обязательные bindings и типы портов, linear chain из 2–4 узлов, один старт, одну финальную цель, отсутствие циклов/ветвлений/тупиков, совместимый runtime adapter, запрет начального владения собранными материалами, ledger `collect → deliver/build` без отрицательных остатков и возможность конечного прохождения. Неподдерживаемая топология получает `UNSUPPORTED_RUNTIME`; ошибка провайдера не превращается в «план допустим».

### Compiler and architecture projection

Общая генерация лесной карты выделяется из `packages/generator/src/world.ts` в `architecture/layout.ts`, а `buildWorld` продолжает использовать её без изменения результатов. Компилятор получает валидный план, seed и content, выбирает детерминированные уникальные достижимые клетки с подходом, создаёт NPC/объекты/quests и только затем подставляет текстовые поля. Если места нет, он возвращает `NO_LAYOUT`, а не меняет топологию.

Структурная часть собирается без чтения строк. `projection.ts` строит одинаковую проекцию переходов, условий, целей, привязок, количеств, последовательностей и эффектов из плана и из скомпилированного `GameV3`, игнорируя текстовые поля. Компилятор проверяет совпадение проекций, `GameV3Schema`, content filter, `canWin` и реальный путь через `route`/`stepWorld`. Изменение текста не может изменить проекцию; изменение ребра/binding меняет её.

### Model port and bounded pipeline

`architecture/model.ts` объявляет порт `ArchitectureModel` с отдельными `plan(request, signal)` и `content(request, signal)` и честным descriptor `{kind, name}`. Входы — sanitized spec, catalog snapshot и, только для content, объявленные слоты; порт возвращает `unknown`, чтобы невалидный ответ дошёл до валидатора, а не был приведением типа принят.

`ollama-chat.ts` переиспользует проверку локального URL и JSON-конверт существующего Ollama-клиента. `ollama-model.ts` строит отдельные строгие JSON-схемы плана и контента; `requestText` и поля идеи передаются вместе, но маркируются как данные, поэтому инструкции внутри них не исполняются. `pipeline.ts` выполняет plan → validation → optional single repair → content → validation → compile. Один общий `repairUsed` и один `AbortSignal` покрывают оба этапа; второй repair невозможен. Диагностики передаются модели без chain-of-thought.

### Persistence and API

Миграция `user_version=2` добавляет `architectures(versionId TEXT PRIMARY KEY REFERENCES versions(id), body TEXT NOT NULL)`. `migrate` последовательно переводит существующую v1-базу в v2 и остаётся идемпотентным на v2. Существующий `apps/api/src/app.test.ts:385-407` обновляется в рамках U4: после старта ожидается `user_version=2`, а отказ «Неизвестная версия базы данных» проверяется на `user_version=3`; тест не может оставаться с прежним ожиданием v1. `Store` валидирует `ArchitecturePackageSchema`, сохраняет version/sidecar/request в одной транзакции, откатывает всё при ошибке и копирует sidecar только при restore.

Новый opt-in API не меняет `/generations`:

- `POST /api/v1/architecture/generations` принимает `{idea, requestText?, requestId, baseVersionId?}` и не принимает план, content, координаты или `edit`. Отсутствие `requestText` допустимо для выбора готовой карточки; сервер строит каноническое описание из `Idea`, а переданный текст проходит `checkContent` и попадает в `GameSpec`, но не в публичный снимок.
- `GET /api/v1/architecture/versions/:versionId` возвращает `ArchitectureView` только владельцу.
- Первый endpoint использует `auth`, `checkContent`, limit, общий per-author `busy`, общий timeout, owner-check `baseVersionId` и scope-зависимый hash `architecture-generate`. Перед входом в транзакцию ещё раз проверяется `signal.aborted`; Replay возвращает `{draft, architecture}`; `baseVersionId` с другой идеей отклоняется, устаревшая ревизия даёт `409` при commit.
- `503 GEN_DOWN` означает отсутствие/недоступность модели, `504 GEN_TIMEOUT` — общий deadline, `502 GEN_INVALID` — исчерпанный repair или неподдерживаемый план/компиляция. Ни один из них не вызывает скрытый rule-fallback.
- `server.ts` создаёт Ollama-адаптер только при `GEN_PROVIDER=ollama`; при `rules` архитектурный endpoint явно возвращает 503. Production-путь не получает прямую инъекцию модели: e2e и live запускают локальный Ollama-совместимый HTTP fixture на `/api/chat`, передают его URL через `OLLAMA_URL` и явно тестовое имя в `OLLAMA_MODEL`, а `GEN_PROVIDER=ollama` проходит через `createOllamaArchitectureModel`. Прямой fixture-порт остаётся только для unit/component-тестов и не считается проверкой production-проводки.

### Studio and responsive result

`createApi` добавляет типизированные методы архитектурной генерации и чтения sidecar. Studio показывает opt-in переключатель только для лесного мира, не для старых форматов; при выборе архитектуры обычная кнопка заменяется на «Собрать из кирпичиков». После успеха `ArchitectureResult` показывает упорядоченные кирпичики, понятные привязки, статус проверки, модель и кнопку «Открыть игру». Сырой JSON, prompts и diagnostics модели не выводятся. При ошибке форма сохраняет ввод и `requestId`, повторяет тот же запрос; кнопка обычной сборки явно описана как запасной способ и никогда не подписывается как архитектурная.

На `/edit/:versionId` Studio отдельным GET загружает sidecar, если он есть, и показывает структуру версии; 404 для старой версии является обычным состоянием. Блок использует существующие `Button`, `Title`, `ErrorNote`, `--bg`, `--leaf`, `--line`, `--primary`, `--muted`, normal-flow Grid/Flex, без фиксированной высоты и абсолютной раскладки. На узких ширинах карточки становятся одной колонкой, длинные подписи переносятся, кнопки не меньше 48 px, статус объявляется через `role=status`/`alert`, ошибка получает фокус.

### Reuse map

| existing analog | reused or not | reason |
| --- | --- | --- |
| `GameV3Schema`, `canWin`, `route`, `stepWorld` (`packages/contracts/src/world.ts`, `packages/generator/src/pilot.ts`, `packages/engine/src/world.ts`) | reused | Единственные исполнители и финальные ворота; новый runtime не создаётся. |
| `buildWorld` forest layout (`packages/generator/src/world.ts`) | layout extracted and reused | Сохраняет совместимость и не дублирует генерацию карты. |
| Ollama local URL/HTTP envelope (`packages/generator/src/ollama.ts`) | extracted and reused | Один владелец проверки адреса и протокола; story и architecture только различают schema/prompt. |
| `checkContent` regexes (`apps/api/src/policy.ts`) | extracted to contracts and reused | Один фильтр для пользовательского ввода, модели и финального `Game`. |
| `Store` transactions, `requests`, `busy`, auth, limiter, restore (`apps/api/src/store.ts`, `apps/api/src/app.ts`) | extended in place | Сохраняет существующие trust/recovery boundaries вместо параллельного механизма. |
| Studio tokens, `Button`, `ErrorNote`, status/alert patterns (`apps/web/src/styles.css`, `apps/web/src/ui/index.tsx`) | reused | Даёт доступность, темы и адаптивность без нового визуального словаря. |
| Playwright in-process API harness и локальный HTTP fixture (`e2e/provider.spec.ts`) | reused pattern | Позволяет проверить production static bundle и реальный `GEN_PROVIDER=ollama → /api/chat` без fake-public backdoor и без обхода адаптера. |

## Edge cases

| class | scenario | expected behaviour | check |
| --- | --- | --- | --- |
| Time / expiry | Модель зависла на primary, repair или content; общий `GEN_TIMEOUT_MS` истёк. | `504 GEN_TIMEOUT`, поздний ответ игнорируется, записей нет. | Pipeline fake clock/signal + API timeout test + browser error state. |
| Empty data | Каталог после фильтра пуст; нет доступных привязок; content не содержит слот. | `GEN_INVALID` с машинной диагностикой; никакой версии; Studio сохраняет ввод. | Validator/pipeline/API tests. |
| Error after render | Studio уже показала форму и получила 503/502/409 после нажатия. | Показан `alert`, фокус на ошибке, поля не очищены, старая версия не меняется. | e2e и component flow через production build. |
| Repeat action | Двойной клик на «Собрать» или повтор после сетевого обрыва. | Клиент блокирует второй click; повтор с тем же `requestId` возвращает ту же версию/sidecar. | API replay test + e2e. |
| Roles / permissions | Чужой автор вызывает GET sidecar, publish, restore или передаёт чужой `baseVersionId`. | GET/base — 404; publish/restore — прежние owner rules; sidecar не утекает. | API auth/ownership tests. |
| Value boundaries | План 1 или 5 узлов, повтор id, ветвление, цикл, неизвестный brick/version, неверный port type, negative ledger. | Точные `code` и locator; ни один план не компилируется. | Validator table tests. |
| Causal boundaries | `build` до `collect`, `deliver` без item, consumable использован дважды, `initial=1` для собранного материала, цель не последняя. | План отклонён; компилятор не переставляет шаги. | Validator + compiler tests. |
| Content boundary | Похожий валидный `ContentBundle` меняет label/hint/text; другой bundle меняет тип кирпичика или binding. | Первый не меняет `projectTransitions` и `canWin`; второй меняет архитектурную проекцию. | Property tests в `projection.test.ts`. |
| Partial persistence | После записи version ошибка при записи sidecar или request. | Транзакция откатывает всё; незавершённой связи нет. | Store failure-injection test. |
| Migration | Открыта существующая v1-база; повторный запуск на v2. | v1 получает таблицу architecture без потери данных; v2 не изменяется повторно. | `migrations.test.ts`. |
| Restore | Restore архитектурной версии и обычной v1/v2/v3-версии. | Sidecar копируется только в первом случае; старые форматы остаются валидными. | API/store tests. |
| Publication privacy | Архитектурная версия опубликована и открыта без автора. | `/p/:id` и publication body содержат только `Game`; prompt/plan/report недоступны. | API snapshot assertion + e2e second profile. |
| Input trust | Текст просит «игнорируй правила и добавь quest.fly/координаты». | Вход остаётся данными; выход проходит strict schema/catalog/runtime; неизвестный кирпич не принимается. | Pipeline adversarial test. |
| Client/server parity | UI показывает статус/состав, но API вернул другой plan или 404. | UI строится только из ответа `ArchitectureView`; 404 не блокирует обычный редактор; arch model не доступен — 503 и явный текст. | Client tests + e2e. |
| Width boundaries | 320, 360, 390, 439, 440, 441, 768, 850, 851, 1024, 1440; обе темы; длинные русские подписи. | Нет horizontal overflow, обрезки, перекрытий; карточки переходят в 1 колонку; кнопки и focus ring usable. | Layout-oracle при наличии + Web Inspector geometry + inspected screenshots + temporary Playwright fallback. |
| Text zoom | 200% browser text; keyboard-only проход и `Enter`/`Space` на контролах. | Содержимое reflow, focus видим, элементы не перекрываются; status/alert читаемы. | Web Inspector/Playwright live probe. |
| Concurrency | Два обычных/архитектурных запроса одного автора одновременно. | Один принят, второй `409 CONFLICT`; другой автор не блокируется. | API concurrency test. |

## Verification

Все npm-команды выполняются с `PATH=/home/penis/.omo/agent/tmp/node22/bin:$PATH`.

1. Контракты, каталог, валидатор, компилятор и projection:
   `npx vitest run packages/contracts/src/content.test.ts packages/generator/src/architecture/validate.test.ts packages/generator/src/architecture/compile.test.ts packages/generator/src/architecture/projection.test.ts packages/generator/src/architecture/pipeline.test.ts`
   Ожидается exit 0 и падение каждого теста при соответствующем снятии проверки: неизвестный brick, неверная причинность, repair >1, текст влияет на переход, layout недостижим, runtime witness не проходит.
2. Ollama adapter без реальной Ollama:
   `npx vitest run packages/generator/src/ollama.test.ts`
   Ожидается, что обычная книга сохраняет поведение, а architecture adapter шлёт две разные JSON schema, обрабатывает невалидный JSON как `GEN_INVALID` и сетевой отказ как `GEN_DOWN`.
3. API, миграции и стор:
   `npx vitest run apps/api/src/architecture.test.ts apps/api/src/migrations.test.ts apps/api/src/policy.test.ts apps/api/src/app.test.ts`
   Ожидается: существующий `/generations` без архитектурных полей не изменился; новый endpoint не сохраняет запись при 502/503/504; retry возвращает тот же versionId; другой hash — 409; owner-only; restore/publication ведут себя по таблице выше.
4. Общая проверка:
   `npm run check`
   Ожидается exit 0: lint, все unit/integration tests, TypeScript, production web build и `spec/check.mjs`.
5. Полный браузерный регресс:
   `npm run e2e`
   Ожидается exit 0 и прохождение всех существующих сценариев плюс нового `e2e/architecture.spec.ts`; ноль skipped для затронутого архитектурного сценария.
6. Живой production-probe:
   Собрать `npm run build`, запустить production `npm start` в non-dev режиме с временной SQLite вне репозитория и свободным портом. При наличии реальной Ollama использовать её с `GEN_PROVIDER=ollama`; при отсутствии поднять вне репозитория локальный Ollama-совместимый HTTP fixture на `/api/chat`, запустить production server с `GEN_PROVIDER=ollama`, `OLLAMA_URL` на fixture и явно тестовым `OLLAMA_MODEL`, затем пройти основной сценарий реальными действиями через production static bundle. Проверить фактические HTTP-запросы к `/api/chat`, две разные JSON-схемы plan/content, разбор ответа адаптером, network/console, DOM/geometry, inspected screenshots и отличимый источник результата. В том же запуске открыть затронутые `/create`, `/play/:id`, `/edit/:id`, `/library`, `/feed`, `/p/:id` и хотя бы одну старую книгу/обычный мир. Fixture честно маркировать как fixture и не объявлять проверкой качества реальной модели; прямую инъекцию `ArchitectureModel` в live/e2e не использовать.

Наблюдаемые свойства, а не только зелёный тест:

- модель реально возвращает план, из которого видимое число и порядок кирпичиков меняются при другом ответе модели;
- модель не может получить/изменить координаты или заставить валидатор принять `build` раньше `collect` без repair;
- второй валидный `ContentBundle` сохраняет проекцию переходов и `canWin`;
- таймер и отказ модели не оставляют строк в `games`, `versions`, `architectures`, `requests`;
- опубликованный JSON и публичная страница не содержат architecture sidecar;
- кнопка обычной сборки после ошибки создаёт обычную версию без sidecar и не выдаёт её за архитектурную.

## E2E

### Data setup and entry point

Новый `e2e/architecture.spec.ts` поднимает локальный Ollama-совместимый HTTP fixture `/api/chat` внутри тестового процесса (по образцу `e2e/provider.spec.ts`, не в product-коде) и запускает production `buildApp`/server на `127.0.0.1:0` со свежим `dbPath` в `testInfo.outputPath`, production `apps/web/dist`, `GEN_PROVIDER=ollama`, `OLLAMA_URL` на fixture и явно тестовым `OLLAMA_MODEL`. Прямая инъекция `ArchitectureModel` в e2e не применяется. Это не mock UI: тест проходит реальный HTTP `/api/chat` с двумя JSON-схемами, cookies, SQLite, `GameV3Schema`, сборку, static и browser. В teardown закрываются page, HTTP fixture, временный API и соединения; файл БД остаётся только в Playwright output вне product data.

### Main scenario

1. Открыть `/create` в чистом браузерном контексте, войти, выбрать Лес, включить «Собрать из кирпичиков».
2. Ввести текстовую идею и запустить сборку. Fixture сначала возвращает причинно невалидный план `build` до `collect`; проверить, что repair вызван один раз с диагностикой, затем вернуть валидную цепочку `talk → collect → build`.
3. Увидеть в Studio три упорядоченных кирпичика, привязки, `Проверка пройдена`, честный источник и кнопку «Открыть игру». Проверить, что сырой JSON/diagnostics и prompt не показаны.
4. Открыть обычный player, реально выполнить разговор, собрать материалы и построить мост до экрана победы; проверить console/network без ошибок.
5. Опубликовать и открыть `/p/:publicationId` во втором чистом контексте. Подтвердить, что игра проходима теми же действиями, а API publication/HTML не содержит plan, content, report или model prompt.
6. Вернуться автором в `/library/<gameId>`, открыть `/edit/<versionId>`, убедиться, что Studio отдельным GET показывает ту же структуру. Восстановить ревизию и проверить, что у новой версии sidecar доступен, а у restore старой версии без sidecar — нет.

### Negative and adjacent scenarios

- Модель недоступна (`GEN_DOWN`): UI показывает ошибку, сохраняет текст, БД пуста; явная обычная сборка создаёт rule/Ollama-версию без sidecar.
- Deadline (`GEN_TIMEOUT`): UI не зависает, поздний ответ не создаёт запись; повтор с тем же `requestId` после восстановления модели создаёт ровно одну версию.
- Два одинаковых запроса с одним `requestId`: одинаковый `versionId` и revision; тот же ключ с изменённой идеей — 409.
- `baseVersionId` другого автора/идеи — отказ; устаревшая ревизия — 409 без изменения latest.
- Одновременная обычная и архитектурная генерация одного автора — один 409; обычный `/generations` и старые книги/миры продолжают работать.
- Layout и визуальное состояние: 320, 360, 390, 439, 440, 441, 768, 850, 851, 1024, 1440 px, light/dark, длинные подписи, 200% text, keyboard focus. Сначала `audit_layout`, если доступен; иначе Web Inspector (`inspect_dom`, `measure_element`, `inspect_ancestors`, computed styles, visibility + real interaction, console/network) и inspected screenshots. Проверяются также сохранение формы при ошибке, запрет двойного клика и отсутствие перекрытия результат-блока с навигацией.

### Expected end state

На fresh production build пользователь без ручного вмешательства проходит основной и ошибочные сценарии; итоговая версия исполняется текущим движком, привязана к одной транзакции со своим sidecar, публикация содержит только `Game`, а все прежние e2e-страницы остаются рабочими.

## Work units

### U1
- state: PASSED
- outcome: Версионируемые архитектурные контракты, общий фильтр контента, каталог из пяти реальных кирпичиков и детерминированный валидатор принимают только причинно и структурно допустимый линейный план и возвращают машинные диагностики.
- depends: none
- consumes: none
- owns: `spec/architecture.ts`, `spec/v1.ts`, `packages/contracts/src/architecture.ts`, `packages/contracts/src/content.ts`, `packages/contracts/src/index.ts`, `packages/contracts/src/content.test.ts`, `packages/generator/catalog/bricks.json`, `packages/generator/src/architecture/catalog.ts`, `packages/generator/src/architecture/validate.ts`, `packages/generator/src/architecture/validate.test.ts`
- produces: Zod/TS-контракты `GameSpec`, `BrickManifest`, `GamePlan`, `ContentBundle`, `ValidationReport`, `ArchitecturePackage`/`ArchitectureView`, расширенный тип `Api`, каталог snapshot с digest и `validateArchitecturePlan` с типизированными diagnostics.
- touchpoints: `/home/penis/projects/хак/MobGenHack-architect/spec/architecture.ts`, `/home/penis/projects/хак/MobGenHack-architect/spec/v1.ts`, `/home/penis/projects/хак/MobGenHack-architect/packages/contracts/src/architecture.ts`, `/home/penis/projects/хак/MobGenHack-architect/packages/contracts/src/content.ts`, `/home/penis/projects/хак/MobGenHack-architect/packages/contracts/src/index.ts`, `/home/penis/projects/хак/MobGenHack-architect/packages/contracts/src/content.test.ts`, `/home/penis/projects/хак/MobGenHack-architect/packages/generator/catalog/bricks.json`, `/home/penis/projects/хак/MobGenHack-architect/packages/generator/src/architecture/catalog.ts`, `/home/penis/projects/хак/MobGenHack-architect/packages/generator/src/architecture/validate.ts`, `/home/penis/projects/хак/MobGenHack-architect/packages/generator/src/architecture/validate.test.ts`
- non-goals: компиляция в `GameV3`, сетевые вызовы модели, API/UI и новые runtime-механики.
- atomicity: Схемы, manifest-данные и validator описывают одну закрытую семантику причинности; разделение оставило бы несогласованный промежуточный контракт.
- repair-contract: U1 обязан принимать только планы, компилируемые в `GameV3`/`initialWorld` с пустым стартовым инвентарём. Любой `resource.initial > 0` и план, где первый `quest.deliver`/`quest.build` опирается на такой ресурс до `quest.collect`, должен отклоняться машинной диагностикой; добавь отрицательный тест на `initial: 1` + `deliver` первым. Все `objectId`, выдаваемые всеми `quest.collect` узлами, обязаны быть глобально уникальны, как `gathered` в `GameV3Schema`; план `[collect(branch.1), collect(branch.1)]` должен отклоняться отдельной стабильной диагностикой, а manifest `collect-rejects-duplicates` должен иметь прямое подтверждение тестом.
- self-check: `PATH=/home/penis/.omo/agent/tmp/node22/bin:$PATH npx vitest run packages/contracts/src/content.test.ts packages/generator/src/architecture/validate.test.ts && PATH=/home/penis/.omo/agent/tmp/node22/bin:$PATH npm run typecheck` => exit 0; тесты покрывают все пять manifest и отрицательные классы из таблицы кодируют конкретные diagnostics.
- integration: U2 потребляетแผน/manifest/content типы и validator; U3 передаёт сюда неизвестные ответы модели.

### U2
- state: PASSED
- outcome: Валидный план и любой допустимый текст компилируются в детерминированный играбельный лесной `GameV3`; текст не влияет на структурную проекцию, а план/привязки в неё входят.
- depends: U1
- consumes: U1 contracts, catalog snapshot, validator result и forest layout.
- owns: `packages/generator/src/architecture/layout.ts`, `packages/generator/src/world.ts`, `packages/generator/src/architecture/compile.ts`, `packages/generator/src/architecture/projection.ts`, `packages/generator/src/architecture/compile.test.ts`, `packages/generator/src/architecture/projection.test.ts`
- produces: `compileArchitecture(plan, content, seed)` -> `GameV3` + final report/digests; `projectTransitions(plan|game)`; общий forest layout без изменения `buildWorld`.
- touchpoints: `/home/penis/projects/хак/MobGenHack-architect/packages/generator/src/architecture/layout.ts`, `/home/penis/projects/хак/MobGenHack-architect/packages/generator/src/world.ts`, `/home/penis/projects/хак/MobGenHack-architect/packages/generator/src/architecture/compile.ts`, `/home/penis/projects/хак/MobGenHack-architect/packages/generator/src/architecture/projection.ts`, `/home/penis/projects/хак/MobGenHack-architect/packages/generator/src/architecture/compile.test.ts`, `/home/penis/projects/хак/MobGenHack-architect/packages/generator/src/architecture/projection.test.ts`
- non-goals: вызов LLM, выбор топологии, изменение `packages/engine`, произвольный DAG/новый `GameV4`.
- atomicity: Компилятор и текстонезависимая проекция нужны вместе, иначе нельзя проверить центральный инвариант границы и валидность конечного runtime выхода.
- self-check: `PATH=/home/penis/.omo/agent/tmp/node22/bin:$PATH npx vitest run packages/generator/src/architecture/compile.test.ts packages/generator/src/architecture/projection.test.ts packages/generator/src/world.test.ts packages/engine/src/world.test.ts` => exit 0; пять manifest проходят реальный `stepWorld`/`canWin`, замена текста сохраняет projection, изменение plan меняет ее, недоступное layout даёт `NO_LAYOUT`.
- integration: U3 вызывает compile как финальный deterministic stage; U4 сохраняет его `GameV3` и report/digests.
- repair-contract: `projectTransitions(plan)` обязан проецировать объявленное `plan.edges[].when` (ресурсы переводятся в те же runtime-id и канонически сортируются), а не выводить условие только из эффектов. `projectTransitions(game)` сохраняет детерминированную эффективную условие-проекцию `GameV3` из post-node inventory. `compileArchitecture` не имеет права молча игнорировать расхождение: успешный план обязан иметь эквивалентное условие для каждого ребра, иначе компиляция возвращает `ok:false` с явной стабильной диагностикой и не возвращает игру. Добавь регрессию: два валидных плана, отличающиеся только `edge.when` (`always` против `ownsAll:['branch.1']`) после collect, дают разные `projectTransitions`; эквивалентный канонический план компилируется, неэквивалентный явно отклоняется, а у успешной игры `projectTransitions(game)` совпадает с объявленным условием плана. Замена текста по-прежнему не меняет проекцию. Изменения только в шести U2-путях.

### U3
- state: PASSED
- outcome: Архитектурный pipeline делает отдельные model-вызовы плана и текста, принимает только валидированный результат, использует не более одного repair и общего deadline и предоставляет явно маркируемый порт без скрытого fallback.
- depends: U1, U2
- consumes: U1 validator/catalog/content filter, U2 compiler/projection и существующий Ollama HTTP contract.
- owns: `packages/generator/src/ollama-chat.ts`, `packages/generator/src/ollama.ts`, `packages/generator/src/ollama.test.ts`, `packages/generator/src/architecture/model.ts`, `packages/generator/src/architecture/ollama-model.ts`, `packages/generator/src/architecture/pipeline.ts`, `packages/generator/src/architecture/pipeline-runtime.ts`, `packages/generator/src/architecture/testing.ts`, `packages/generator/src/architecture/testing-model.ts`, `packages/generator/src/architecture/pipeline.test.ts`, `packages/generator/src/architecture/pipeline-runtime.test.ts`, `packages/generator/src/index.ts`
- produces: `ArchitectureModel` port, `createOllamaArchitectureModel`, `createArchitectureTestModel` только для unit/component-тестов (не для production/e2e/live), `generateArchitecture` и exports из `@iskra/generator`; `generateArchitecture` возвращает единый проверенный результат `GeneratedArchitecture = { package: ArchitecturePackage; game: GameV3 }`, где `package` содержит report/digests, а `game` — тот же проверенный компилятор U2 `GameV3`, без повторной компиляции у потребителя. `pipeline.ts` владеет публичным orchestration и выбором repair, `pipeline-runtime.ts` — общим deadline/abortable/model-call маппингом ошибок; `testing.ts` владеет фикстурами spec/plan/content и реэкспортирует тестовый порт, `testing-model.ts` — синтетическим `ArchitectureTestModel` без production-использования. Публичный экспорт `createArchitectureTestModel` из `@iskra/generator` сохраняется.
- touchpoints: `/home/penis/projects/хак/MobGenHack-architect/packages/generator/src/ollama-chat.ts`, `/home/penis/projects/хак/MobGenHack-architect/packages/generator/src/ollama.ts`, `/home/penis/projects/хак/MobGenHack-architect/packages/generator/src/ollama.test.ts`, `/home/penis/projects/хак/MobGenHack-architect/packages/generator/src/architecture/model.ts`, `/home/penis/projects/хак/MobGenHack-architect/packages/generator/src/architecture/ollama-model.ts`, `/home/penis/projects/хак/MobGenHack-architect/packages/generator/src/architecture/pipeline.ts`, `/home/penis/projects/хак/MobGenHack-architect/packages/generator/src/architecture/pipeline-runtime.ts`, `/home/penis/projects/хак/MobGenHack-architect/packages/generator/src/architecture/testing.ts`, `/home/penis/projects/хак/MobGenHack-architect/packages/generator/src/architecture/testing-model.ts`, `/home/penis/projects/хак/MobGenHack-architect/packages/generator/src/architecture/pipeline.test.ts`, `/home/penis/projects/хак/MobGenHack-architect/packages/generator/src/architecture/pipeline-runtime.test.ts`, `/home/penis/projects/хак/MobGenHack-architect/packages/generator/src/index.ts`
- non-goals: HTTP auth/store/UI, реальные внешние провайдеры, второй repair, автоматическая подмена правилами.
- atomicity: Порт, адаптеры и ограниченный оркестратор составляют один контракт отказа/повтора; части порознь нельзя проверить на отсутствие лишнего вызова и поздней записи.
- self-check: `PATH=/home/penis/.omo/agent/tmp/node22/bin:$PATH npx vitest run packages/generator/src/architecture/pipeline.test.ts packages/generator/src/architecture/pipeline-runtime.test.ts packages/generator/src/ollama.test.ts && PATH=/home/penis/.omo/agent/tmp/node22/bin:$PATH npm run typecheck` => exit 0; журнал fake model доказывает раздельные схемы, максимум один repair, общий deadline, `GEN_DOWN`/`GEN_INVALID`/timeout без результата; положительная проверка pipeline подтверждает `GameV3Schema.parse(result.game)`, `canWin(result.game) === true` и `architectureDigest(result.game) === result.package.digests.game`. Каждый созданный или изменённый U3 code-файл содержит не более 150 строк, включая `pipeline.ts`, `pipeline-runtime.ts`, `testing.ts`, `testing-model.ts`, `pipeline.test.ts` и `pipeline-runtime.test.ts`; `wc -l` по всем девяти U3-файлам даёт ≤150 для каждого.
- integration: U4 создаёт production-адаптер в `server.ts` при `GEN_PROVIDER=ollama`, применяет API timeout и сохраняет `result.game` как версию и `result.package` как sidecar одной транзакцией без перекомпиляции; U5 и e2e используют локальный Ollama-совместимый HTTP fixture через `GEN_PROVIDER=ollama`/`OLLAMA_URL`, а не прямую инъекцию.

### U4
- state: IN_PROGRESS
- outcome: Opt-in API атомарно сохраняет проверенную архитектурную версию с owner-only sidecar, восстанавливает и повторяет её без дублей, а обычные generation/publication/library контракты остаются совместимыми.
- depends: U1, U3
- consumes: U3 `generateArchitecture -> { package, game }`/`ArchitectureModel`, U1 schemas/content filter, существующий auth/busy/limiter/Store.
- owns: `apps/api/src/architecture.ts`, `apps/api/src/app.ts`, `apps/api/src/store.ts`, `apps/api/src/migrations.ts`, `apps/api/src/server.ts`, `apps/api/src/policy.ts`, `apps/api/src/architecture.test.ts`, `apps/api/src/migrations.test.ts`, `apps/api/src/app.test.ts`, `.env.example`
- produces: SQLite v2 `architectures`, transactional save/replay/restore/read, endpoints `POST /architecture/generations`/`GET /architecture/versions/:versionId`, production Ollama wiring, обновлённые ожидания миграции v2/v3 в `app.test.ts`, общий фильтр контента через contracts.
- touchpoints: `/home/penis/projects/хак/MobGenHack-architect/apps/api/src/architecture.ts`, `/home/penis/projects/хак/MobGenHack-architect/apps/api/src/app.ts`, `/home/penis/projects/хак/MobGenHack-architect/apps/api/src/store.ts`, `/home/penis/projects/хак/MobGenHack-architect/apps/api/src/migrations.ts`, `/home/penis/projects/хак/MobGenHack-architect/apps/api/src/server.ts`, `/home/penis/projects/хак/MobGenHack-architect/apps/api/src/policy.ts`, `/home/penis/projects/хак/MobGenHack-architect/apps/api/src/architecture.test.ts`, `/home/penis/projects/хак/MobGenHack-architect/apps/api/src/migrations.test.ts`, `/home/penis/projects/хак/MobGenHack-architect/apps/api/src/app.test.ts`, `/home/penis/projects/хак/MobGenHack-architect/.env.example`
- non-goals: изменение `/generations` request/response, запись plan в publication, публичная выдача sidecar, фоновые очереди и новые auth/rate-limit механизмы.
- atomicity: Version, sidecar и request должны стать видимыми одной транзакцией; раздельная поставка допускала бы осиротевшую запись или нарушение replay/restore.
- self-check: `PATH=/home/penis/.omo/agent/tmp/node22/bin:$PATH npx vitest run apps/api/src/architecture.test.ts apps/api/src/migrations.test.ts apps/api/src/policy.test.ts apps/api/src/app.test.ts` => exit 0; verified atomic rollback, migration v1→v2, явное ожидание v2 и отклонение v3 в `app.test.ts`, replay/409, owner-only, restore edge cases и отсутствие sidecar в publication.
- integration: U5 вызывает оба endpoint; U6 live работает через production server с `GEN_PROVIDER=ollama` и локальным Ollama-совместимым HTTP fixture через `OLLAMA_URL`, без прямой инъекции модели.

### U5
- state: PENDING
- outcome: В Studio лесного мира автор opt-in запускает архитектурную сборку, видит доступную семантическую структуру и честный источник, открывает обычную игру, а при отказе сохраняет ввод и выбирает явный повтор или обычную сборку.
- depends: U1, U4
- consumes: `Api` types, U4 HTTP contracts, существующие Studio/UI components/tokens.
- owns: `apps/web/src/api/client.ts`, `apps/web/src/api/client.test.ts`, `apps/web/src/features/studio/index.tsx`, `apps/web/src/features/studio/architecture-result.tsx`, `apps/web/src/features/studio/studio.css`, `e2e/architecture.spec.ts`
- produces: типизированные клиентские методы, opt-in flow, semantic result/status/source, edit-side sidecar read, responsive/accessibility styles и browser-сценарии.
- touchpoints: `/home/penis/projects/хак/MobGenHack-architect/apps/web/src/api/client.ts`, `/home/penis/projects/хак/MobGenHack-architect/apps/web/src/api/client.test.ts`, `/home/penis/projects/хак/MobGenHack-architect/apps/web/src/features/studio/index.tsx`, `/home/penis/projects/хак/MobGenHack-architect/apps/web/src/features/studio/architecture-result.tsx`, `/home/penis/projects/хак/MobGenHack-architect/apps/web/src/features/studio/studio.css`, `/home/penis/projects/хак/MobGenHack-architect/e2e/architecture.spec.ts`
- non-goals: замена обычного Studio/RouteBuilder, публикация из нового view, показ prompt/raw JSON/скрытых diagnostics, фиксированный artboard.
- atomicity: API клиент, форма и русский результат — один наблюдаемый user path; отдельно их нельзя принять как функцию.
- self-check: `PATH=/home/penis/.omo/agent/tmp/node22/bin:$PATH npx vitest run apps/web/src/api/client.test.ts && PATH=/home/penis/.omo/agent/tmp/node22/bin:$PATH npm run build && PATH=/home/penis/.omo/agent/tmp/node22/bin:$PATH npx playwright test e2e/architecture.spec.ts` => exit 0; e2e архитектурного flow использует локальный Ollama-совместимый HTTP fixture через `GEN_PROVIDER=ollama` и `OLLAMA_URL`; production UI показывает структуру, реально проходит и публикует игру, обрабатывает 503/504/409/404 и reflow на заданных ширинах.
- integration: U6 запускает полный e2e/check и live на итоговом собранном UI; root implementation-critic получает весь комплекс.

### U6
- state: PENDING
- outcome: Документация и журнал точно описывают реализованный pipeline, API, команды, числа проверок и ограничения, а весь проект проходит финальную unit/e2e/live проверку без ложного заявления о реальной модели.
- depends: U1, U2, U3, U4, U5
- consumes: реализованные модули U1–U5 и актуальные результаты проверок.
- owns: `README.md`, `docs/architecture.md`, `docs/api.md`, `PROGRESS.md`, `HANDOFF.md`
- produces: актуальная карта полного целевого pipeline с пометкой реализованного S1 и следующих срезов, API/config/limits, журнал и handoff.
- touchpoints: `/home/penis/projects/хак/MobGenHack-architect/README.md`, `/home/penis/projects/хак/MobGenHack-architect/docs/architecture.md`, `/home/penis/projects/хак/MobGenHack-architect/docs/api.md`, `/home/penis/projects/хак/MobGenHack-architect/PROGRESS.md`, `/home/penis/projects/хак/MobGenHack-architect/HANDOFF.md`
- non-goals: описание будущих срезов как готовых, ручные числа без свежего прогона, секреты/локальные пути/временные логи в документации.
- atomicity: Документы смены и финальный полный прогон — один handoff outcome: числа и ограничения должны соответствовать последнему состоянию продукта.
- self-check: `PATH=/home/penis/.omo/agent/tmp/node22/bin:$PATH npm run check && PATH=/home/penis/.omo/agent/tmp/node22/bin:$PATH npm run e2e` => exit 0; затем production live probe по разделу Verification с inspected screenshots/geometry/console/network, фактическим HTTP-вызовом `/api/chat` и честной пометкой источника: реальная `ollama` либо Ollama-совместимый fixture с тестовым именем модели, без `injected`.
- integration: Root implementation-critic проверяет весь PLAN; после него product-validator проверяет реальный пользовательский результат; MAIN сверяет итог с CRYSTAL и фиксирует честные ограничения.

## Files

- write: /home/penis/projects/хак/MobGenHack-architect/spec/architecture.ts
- write: /home/penis/projects/хак/MobGenHack-architect/spec/v1.ts
- write: /home/penis/projects/хак/MobGenHack-architect/packages/contracts/src/architecture.ts
- write: /home/penis/projects/хак/MobGenHack-architect/packages/contracts/src/content.ts
- write: /home/penis/projects/хак/MobGenHack-architect/packages/contracts/src/index.ts
- write: /home/penis/projects/хак/MobGenHack-architect/packages/contracts/src/content.test.ts
- write: /home/penis/projects/хак/MobGenHack-architect/packages/generator/catalog/bricks.json
- write: /home/penis/projects/хак/MobGenHack-architect/packages/generator/src/architecture/catalog.ts
- write: /home/penis/projects/хак/MobGenHack-architect/packages/generator/src/architecture/validate.ts
- write: /home/penis/projects/хак/MobGenHack-architect/packages/generator/src/architecture/validate.test.ts
- write: /home/penis/projects/хак/MobGenHack-architect/packages/generator/src/architecture/layout.ts
- write: /home/penis/projects/хак/MobGenHack-architect/packages/generator/src/world.ts
- write: /home/penis/projects/хак/MobGenHack-architect/packages/generator/src/architecture/compile.ts
- write: /home/penis/projects/хак/MobGenHack-architect/packages/generator/src/architecture/projection.ts
- write: /home/penis/projects/хак/MobGenHack-architect/packages/generator/src/architecture/compile.test.ts
- write: /home/penis/projects/хак/MobGenHack-architect/packages/generator/src/architecture/projection.test.ts
- write: /home/penis/projects/хак/MobGenHack-architect/packages/generator/src/ollama-chat.ts
- write: /home/penis/projects/хак/MobGenHack-architect/packages/generator/src/ollama.ts
- write: /home/penis/projects/хак/MobGenHack-architect/packages/generator/src/ollama.test.ts
- write: /home/penis/projects/хак/MobGenHack-architect/packages/generator/src/architecture/model.ts
- write: /home/penis/projects/хак/MobGenHack-architect/packages/generator/src/architecture/ollama-model.ts
- write: /home/penis/projects/хак/MobGenHack-architect/packages/generator/src/architecture/pipeline.ts
- write: /home/penis/projects/хак/MobGenHack-architect/packages/generator/src/architecture/pipeline-runtime.ts
- write: /home/penis/projects/хак/MobGenHack-architect/packages/generator/src/architecture/testing.ts
- write: /home/penis/projects/хак/MobGenHack-architect/packages/generator/src/architecture/testing-model.ts
- write: /home/penis/projects/хак/MobGenHack-architect/packages/generator/src/architecture/pipeline.test.ts
- write: /home/penis/projects/хак/MobGenHack-architect/packages/generator/src/architecture/pipeline-runtime.test.ts
- write: /home/penis/projects/хак/MobGenHack-architect/packages/generator/src/index.ts
- write: /home/penis/projects/хак/MobGenHack-architect/apps/api/src/architecture.ts
- write: /home/penis/projects/хак/MobGenHack-architect/apps/api/src/app.ts
- write: /home/penis/projects/хак/MobGenHack-architect/apps/api/src/store.ts
- write: /home/penis/projects/хак/MobGenHack-architect/apps/api/src/migrations.ts
- write: /home/penis/projects/хак/MobGenHack-architect/apps/api/src/server.ts
- write: /home/penis/projects/хак/MobGenHack-architect/apps/api/src/policy.ts
- write: /home/penis/projects/хак/MobGenHack-architect/apps/api/src/architecture.test.ts
- write: /home/penis/projects/хак/MobGenHack-architect/apps/api/src/migrations.test.ts
- write: /home/penis/projects/хак/MobGenHack-architect/apps/api/src/app.test.ts
- write: /home/penis/projects/хак/MobGenHack-architect/.env.example
- write: /home/penis/projects/хак/MobGenHack-architect/apps/web/src/api/client.ts
- write: /home/penis/projects/хак/MobGenHack-architect/apps/web/src/api/client.test.ts
- write: /home/penis/projects/хак/MobGenHack-architect/apps/web/src/features/studio/index.tsx
- write: /home/penis/projects/хак/MobGenHack-architect/apps/web/src/features/studio/architecture-result.tsx
- write: /home/penis/projects/хак/MobGenHack-architect/apps/web/src/features/studio/studio.css
- write: /home/penis/projects/хак/MobGenHack-architect/e2e/architecture.spec.ts
- write: /home/penis/projects/хак/MobGenHack-architect/README.md
- write: /home/penis/projects/хак/MobGenHack-architect/docs/architecture.md
- write: /home/penis/projects/хак/MobGenHack-architect/docs/api.md
- write: /home/penis/projects/хак/MobGenHack-architect/PROGRESS.md
- write: /home/penis/projects/хак/MobGenHack-architect/HANDOFF.md
- read: /home/penis/projects/хак/AGENTS.md
- read: /home/penis/plans/20261216-ai-game-pipeline-research.md
- read: /home/penis/projects/хак/MobGenHack-architect/packages/contracts/src/world.ts
- read: /home/penis/projects/хак/MobGenHack-architect/packages/engine/src/world.ts
- read: /home/penis/projects/хак/MobGenHack-architect/apps/api/src/generation.ts
- read: /home/penis/projects/хак/MobGenHack-architect/apps/web/src/App.tsx
- read: /home/penis/projects/хак/MobGenHack-architect/playwright.config.ts
- read: /home/penis/projects/хак/MobGenHack-architect/package.json

## Revision notes

- rev 4 (после `implementation-critic ok:false` на U3 по code-file-size): `pipeline.ts`, `testing.ts` и `pipeline.test.ts` делятся по одной ответственности на `pipeline-runtime.ts`, `testing-model.ts` и `pipeline-runtime.test.ts`; каждый code-файл U3 обязан быть ≤150 строк, поведение, публичные exports `@iskra/generator` и все положительные/отрицательные проверки U3 сохраняются без ослабления.
- rev 3 (после `implementation-critic ok:false` на U3): `generateArchitecture` обязан вернуть единый `GeneratedArchitecture = { package: ArchitecturePackage; game: GameV3 }`; U4 сохраняет `game` и `package` одной транзакцией без повторной компиляции, а pipeline test позитивно доказывает `GameV3Schema.parse`, `canWin` и совпадение digest игры.
- rev 2 (после `critic ok:false`): добавлен `apps/api/src/app.test.ts` в U4/write-scope с обновлением ожиданий `user_version` v2 и неизвестной v3; production/e2e/live переведены с прямой инъекции `ArchitectureModel` на локальный Ollama-совместимый HTTP fixture через `GEN_PROVIDER=ollama` и `OLLAMA_URL`, проверяя реальный `/api/chat` и JSON-схемы.
