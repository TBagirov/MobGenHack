ПРОВЕРКА 2026-12-16: `npm run check` — exit 0 (31 файл, 304 теста, 3 lint-предупреждения); `npm run e2e` — exit 0 (77/77, 3.0m); `npm audit --omit=dev` — 3 продовые уязвимости (2 moderate, 1 high) в `@fastify/static`/`glob`/`minimatch`; `npm ci` — exit 0.

# HANDOFF — ветка `dev` (MobGenHack)

Эта ветка — рабочий снимок для продолжения без таск-скилла. В ней собраны актуальная интеграционная база, готовые части AI-архитектора, незавершённый U4 и планы по двум оставшимся направлениям. Ветка ещё не является принятым релизом: незавершённые изменения нужно доделать и проверить.

## Что уже лежит в ветке

- База `da73d4c` — интегрированные функции MobGenHack: книга v1/v2, миры v3, лес, океан, маршрут, погоня, переправа, голос, редактор, лента, публикация, share, авторская библиотека с восстановлением, coop, tracks и coral garden.
- Коммит `ed1fd6b` (влит merge-коммитом `15b7fe8`) — AI-архитектор, единицы U1–U3: типизированные архитектурные контракты, каталог кирпичиков, валидатор плана, детерминированный компилятор в `GameV3`, отдельные model-вызовы плана и текста, bounded repair и deadline.
- Коммит `0eec8b4` — WIP-снимок U4 из прерванного worker: SQLite sidecar архитектур, миграции, owner-only API, production wiring. Этот коммит НЕ проверен; считать его черновиком.
- `docs/handoff/plans/ai-game-architect.md` — полный план U1–U6. U1–U3 PASSED, U4 IN_PROGRESS, U5–U6 PENDING.
- `docs/handoff/plans/mood-workshop-integration.md` — исправленный план интеграции Mood Workshop.
- `docs/handoff/plans/mood-workshop-source.md` — исходный план самой функции Mood Workshop.
- `docs/handoff/plans/audit-codex-fixes.md` — конкретные исправления по аудиту Codex.

## Что сейчас НЕ сделано

- U4 AI-архитектора не доделан и не проверен; U5 (UI Studio + e2e) и U6 (документация и финальная проверка) не начаты.
- Исходники Mood Workshop НЕ влиты в `dev`. Они лежат в ветке `codex/dima-08-mood` (коммит `6145973c68a60177133aa573dfb71e6528ffeccf`, есть в origin). При вливании будут конфликты с текущей интеграцией — сохранить обе стороны.
- Исправления аудита Codex ещё не внесены.
- На снимке `438d082` проверки прошли: `npm run check` — exit 0 (304 теста, 31 файл; 3 существующих lint-предупреждения), `npm run e2e` — exit 0 (77/77). При этом U4–U6, интеграция Mood и исправления аудита Codex остаются незавершёнными; `npm audit --omit=dev` показывает 3 продовые уязвимости (2 moderate, 1 high) в `@fastify/static`/`glob`/`minimatch`.

## Окружение

Все npm-команды запускать через Node 22:

```bash
export PATH=/home/penis/.omo/agent/tmp/node22/bin:$PATH
node -v   # ожидается v22.12.0
```

## Порядок работы

### 1. Доделать AI-архитектора (U4 → U5 → U6)

1. Прочитай `docs/handoff/plans/ai-game-architect.md`, разделы U4–U6, и текущий diff последнего коммита `0eec8b4`.
2. Запусти `npm run check` и разберись с текущими ошибками U4.
3. Доделай U4: SQLite-миграция и sidecar для архитектур, owner-only атомарные save/read/restore, идемпотентность, production wiring `GEN_PROVIDER=ollama` через реальный `/api/chat`, тесты миграции и API.
4. Доделай U5: UI результата/редактирования в Studio и `e2e/architecture.spec.ts`.
5. Доделай U6: документация, команды проверки, честная фиксация того, что проверено на локальной Ollama-совместимой заглушке, а что требует реальной модели.

Критерий: архитектурный план и текст компилируются в валидный играбельный `GameV3`, меняются только через типизированные кирпичики, ошибки `GEN_DOWN`/`GEN_INVALID`/`GEN_TIMEOUT` не сохраняют частичную игру, owner-only и replay не нарушены.

### 2. Исправить аудит Codex

Иди по пунктам `docs/handoff/plans/audit-codex-fixes.md`:

1. Убрать загрузку полной истории библиотеки из `/play/:id` и `/edit/:id`; оставить лёгкую проверку `latestRevision`.
2. Убрать лишнюю повторную валидацию/модерацию на чтении, не ослабив проверку и модерацию записи.
3. В запросе библиотеки применить фильтр `games.author` до оконных функций SQLite.
4. Обновить `@fastify/static` до безопасной версии, совместимой с Fastify 5; проверить `npm audit --omit=dev`.
5. Согласовать coop-правило: неверный ответ `identify` показывает ошибку, но НЕ передаёт ход и НЕ увеличивает `moves`. Обновить `world.ts`, `journey.ts`, тесты, e2e и README.
6. Воспроизвести и устранить причину нестабильного тайм-аута `npm run check` (209/210). Не просто увеличивать тайм-аут.

### 3. Влить Mood Workshop

1. Прочитай `docs/handoff/plans/mood-workshop-integration.md`.
2. Влей источник из `codex/dima-08-mood` (`6145973c68a60177133aa573dfb71e6528ffeccf`) в `dev` так, чтобы сохранить уже интегрированные route builder, catch, author library, share, coop, tracks, coral garden, темы, публикации и v1/v2/v3.
3. Разреши конфликты без удаления файлов и без потери функций. Ожидаемые конфликтные зоны: `HANDOFF.md`, `PROGRESS.md`, `README.md`, `apps/web/src/world/index.tsx`, `docs/api.md`, `docs/architecture.md`.
4. В плане уже исправлены два важных контракта: кнопка «Проверить снова» доступна только в `occupied`/`check-failed` (не в `conflict-newer`); coop-рестарт сохраняет режим и стартует с `actor=guide, ready=true, moves=0` без handoff до первого принятого действия.
5. Реализуй проверки из плана: mood-ревизии v1/v2/v3, route/addCache с сохранением mood, 409/retry/occupied/check-failed, coop/catch/tracks/coral/pattern на отдельных валидных fixture, живые экраны.

### 4. Обязательная проверка после последних изменений

```bash
export PATH=/home/penis/.omo/agent/tmp/node22/bin:$PATH
npm run check
npm run e2e
npm audit --omit=dev
git diff --check
```

- `npm run check` запустить минимум два раза подряд: оба раза exit 0.
- `npm run e2e` должен пройти все сценарии проекта без failed и неожиданных skipped.
- Production live: `npm run build`, затем `PORT=4468 APP_ORIGIN=http://127.0.0.1:4468 DB_PATH=/home/penis/tmp/iskra-dev-live.sqlite GEN_PROVIDER=rules LIMIT_SCALE=20 npm run start` с временной SQLite вне репозитория. Пройти `/create`, `/feed`, `/library`, `/library/:id`, `/edit/:id`, `/play/:id`, `/p/:id`.
- Для UI использовать Web Inspector и реальные скриншоты; проверить светлую/тёмную тему, reduced motion, 200% текста и ширины 320/360/390/439/440/441/768/850/851/1024/1440. Если `layout-oracle/audit_layout` отсутствует, использовать Web Inspector + Playwright вне репозитория и не называть это `audit_layout`.
- Не считать успех тестов заменой живому проходу. После любого исправления, меняющего поведение, повторить затронутые проверки, затем финальный полный прогон.

## Git-правила

- Работать в ветке `dev` (или отдельной ветке от неё).
- Не делать force push, не трогать `main` и `develop` без отдельного указания.
- Не удалять файлы без письменного разрешения.
- Коммитить только явные пути, без `git add -A`.
- Не использовать `git reset --hard`, `git clean`, `rm -rf`.
- Не смешивать несвязанные изменения в одном коммите.

## Ожидаемый конечный результат

В `dev` должны быть:

- рабочий AI-архитектор U1–U6 с тестами и документацией;
- интегрированный Mood Workshop, не ломающий уже существующие возможности;
- все шесть исправлений аудита Codex;
- зелёные стабильные `npm run check` и `npm run e2e`, чистый `npm audit --omit=dev`;
- проверенный production-live со скриншотами и без неожиданных ошибок консоли/сети.
