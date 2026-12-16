# План интеграции «Мастерской настроения»

## Execution shape

SINGLE

## Outcome

Ветка codex/dima-08 в /home/penis/projects/хак/MobGenHack-dima08 содержит принятую функцию настроения из диапазона 0281203df80e4422a179358d2f80a553589e8ddc..6145973c68a60177133aa573dfb71e6528ffeccf без потери уже интегрированных route builder, catch-the-spark, author library, share card, cooperative adventure, tracks investigation, coral garden, тем, публикаций и форматов v1/v2/v3.

Пользовательский результат:

- Для v1, v2 и v3 автор открывает «Мастерскую настроения», выбирает quiet, brave или mysterious, видит предпросмотр и создаёт новую ревизию через edit: { type: 'mood', moodId }; механика, карта, задания и старая версия не меняются.
- Старые игры без mood валидны и отображаются как прежде. Настроенная игра показывает палитру и рассказчика в Книге и мире, сохраняет настроение в публикации и после поддерживаемых правок, включая route и addCache.
- В объединённом мире сохранены единственный владелец состояния JourneyController, coop handoff/outcome, field notes и tracks, коралловый прогресс, modal-фазы, возврат фокуса и рестарт. Настроение меняет только представление и данные игры.
- Сервер различает по discriminant три взаимоисключающих вида edit: строку addCache, объект route и объект mood. Mood работает для любого Game своей формы; route остаётся только для совместимой лесной v3; addCache сохраняет существующее правило canAddCache для любой подходящей v3-игры, включая простые океанские игры.
- Идемпотентность requestId, baseVersionId, 409, 400, 404, защита от занятости и отсутствие лишних записей сохраняются.
- Все существующие и новые страницы работают вместе в production-сборке на обеих темах, при reduced motion, тексте 200% и ширинах по обе стороны изменённых breakpoint без переполнения, обрезания, перекрытий, недоступных контролов и целей меньше 48 CSS px.
- После прохождения независимых гейтов MAIN коммитит только проверенные пути и пушит codex/dima-08. Worker сам не коммитит и не пушит.

## Premises

| # | premise | what would falsify it | how it was verified |
| --- | --- | --- | --- |
| P1 | Рабочая копия MobGenHack-dima08 чистая и находится на codex/dima-08 с HEAD da73d4c4859ac04953b5cc57ad6abf2325e4a312. | Непустой git status --short, другая ветка или другой HEAD. | Выполнено в MobGenHack-dima08: git rev-parse HEAD -> da73d4c4859ac04953b5cc57ad6abf2325e4a312; git branch --show-current -> codex/dima-08; git status --short -> пусто. |
| P2 | Принятый источник настроения находится в коммите 6145973c68a60177133aa573dfb71e6528ffeccf, его merge-base с интеграцией — 0281203df80e4422a179358d2f80a553589e8ddc. | Коммит отсутствует или merge-base отличается. | git rev-parse 6145973... -> 6145973...; git merge-base da73d4c... 6145973... -> 0281203... |
| P3 | Пробный git merge-tree --write-tree HEAD 6145973 возвращает дерево 549b95ff645ab8a7f6be73c43c82920d16361dbf, 6 конфликтов и 8 auto-merge пересечений. | Другой tree SHA, другой список конфликтов или отсутствие пересечений. | Команда в MobGenHack-dima08 вывела tree 549b95ff645ab8a7f6be73c43c82920d16361dbf. Конфликты: HANDOFF.md, PROGRESS.md, README.md, apps/web/src/world/index.tsx, docs/api.md, docs/architecture.md. Auto-merging: apps/api/src/app.ts, apps/web/src/features/player/index.tsx, apps/web/src/styles.css, apps/web/src/world/world.css, packages/contracts/src/index.ts, packages/contracts/src/world.ts, spec/v1.ts, spec/v3.ts. |
| P4 | Настроение добавлено в источник как необязательное поле v1/v2/v3, строгий MoodIdSchema и вариант MoodEditSchema в общем union edit. | В diff 0281203..6145973 нет mood на одном из форматов или edit не содержит mood. | git diff 0281203..6145973 -- spec/v1.ts spec/v3.ts packages/contracts/src/index.ts packages/contracts/src/mood.ts подтверждает moodIds, MoodId, MoodEdit, mood?: MoodId в GameV1/V2/V3 и union ['addCache', RouteEdit, MoodEdit]. |
| P5 | canAddCache не ограничен лесом или art: функция проверяет только лимиты и отсутствие quest типов cache/voyage/garden/investigate/identify. | В canAddCache есть проверка art, themeId или лесной обычности. | packages/contracts/src/world.ts:170-174 читает game.quests.length, game.objects.length и quest.type; условий art/themeId нет. |
| P6 | canBuildRoute ограничен v3, forest art и idea.themeId=forest, только обычными типами talk/collect/deliver/build/pattern и отсутствием gate. | В canBuildRoute нет хотя бы одного из этих ограничений. | packages/contracts/src/route.ts:41-53: ordinaryQuests содержит talk, collect, deliver, build, pattern; canBuildRoute проверяет schemaVersion 3, art forest, themeId forest, все quests ordinary и отсутствие gate. |
| P7 | Текущий интеграционный apps/api/src/generation.ts ошибочно трактует любой не-addCache edit как route, поэтому MoodEdit будет отклонён или уйдёт в route-ветку. | Текущий code уже различает edit по discriminant. | apps/api/src/generation.ts:21-25: routeEdit = input.edit && input.edit !== 'addCache' ? input.edit : undefined; mood-ветки нет. В источнике 6145973:apps/api/src/generation.ts:38-54 mood различается по input.edit.type === 'mood'. |
| P8 | Текущий apps/api/src/app.ts передаёт base в generateChecked только для v3 с совпадающей темой, что исключит mood-правки v1/v2 и часть корректных сценариев. | app.ts уже передаёт base?.game без этого ограничения. | apps/api/src/app.ts:145-156: base: base?.game.schemaVersion === 3 && base.game.idea.themeId === idea.themeId ? base.game : undefined. В источнике 6145973:apps/api/src/app.ts:142-152 передаётся base?.game. |
| P9 | В интеграции единственным владельцем состояния мира является JourneyController, а WorldState.phase имеет значения play, dialogue, challenge, field, end; coop-ожидание блокирует действия до ready. | Другой reducer-владелец, другой список phase или отсутствие блокировки coop waiting. | apps/web/src/features/player/journey.ts:19-61 определяет JourneyController и useJourney; packages/engine/src/world.ts:18-35 задаёт phase union; apps/web/src/world/index.tsx:88-145,228-338 использует journey, waiting/playing и возврат фокуса. |
| P10 | Revision flow задаётся семью фазами idle/pending/retryable/conflict-checking/conflict-newer/occupied/check-failed и хранит один pending request для повтора. | В source другой набор фаз, нет повтора pending или нет branch-check на 409. | git show 6145973:apps/web/src/features/studio/revision-request.ts:5-116 задаёт RevisionPhase, request lock, pendingRef, 409 -> verifyLatest -> conflict-newer/occupied, retry отправляет pendingRef, reset абортирует и очищает. |
| P11 | Текущие e2e уже покрывают addCache, скрытие route для неподходящих игр и составное coop-поведение, которое должно сохраниться. | Указанные сценарии отсутствуют или переименованы. | Прочитано: e2e/light.spec.ts:37-74 (addCache, revision 2, карта/старт/quests сохраняются); e2e/route-builder.spec.ts:264-304 (route скрыт для v2, Океана, переправы, тайника, специального леса); e2e/coop.spec.ts:189-261 (v3 handoff, focus, финал, рестарт, catch); e2e/coral-garden.spec.ts:154-203 и e2e/tracks.spec.ts:285-393. |
| P12 | В установленном окружении Node 22.12.0, Web Inspector доступен, а layout-oracle/audit_layout, Playwright MCP и Browser Inspector MCP отсутствуют. | Другая версия Node или наличие отсутствующих MCP. | PATH=/home/penis/.omo/agent/tmp/node22/bin:$PATH node -v -> v22.12.0. codex mcp list --json содержит web-inspector и не содержит layout-oracle/audit_layout; Playwright MCP и Browser Inspector MCP в списке отсутствуют. |
| P13 | В интеграционной ветке уже есть форматы v1/v2/v3, публикации, библиотека, совместная игра, tracks, coral, catch, route и share; их e2e должны остаться зелёными после объединения. | Полный npm run check или npm run e2e на итоговом дереве показывает регрессию или skipped/failed. | Проверяется обязательным финальным npm run check и npm run e2e; предыдущий принятый интеграционный HEAD da73d4c является базовой точкой, но его числа не переносятся на изменённое дерево. |

## States and transitions

### Revision flow in the shared hook

Один владелец фаз и pending request — useRevisionRequest. MoodWorkshop и RouteBuilder не дублируют request lock, repeat-body и 409-проверку. Для всех строк: пока phase = pending или conflict-checking, выбор опций/модулей и отмена заблокированы; в idle и retryable выбор доступен; в conflict-newer, occupied и check-failed выбор заблокирован до явного открытия актуальной версии или возврата.

| element | state | trigger | observable result | neighbor controls and focus | check |
| --- | --- | --- | --- | --- | --- |
| revision flow | idle | initial render или reset | Ошибка пустая, pending пуст, latestVersionId пуст, выбор настроения/маршрута доступен; primary disabled без выбора. | Secondary «Отменить» enabled; фокус не уходит на body после reset. | e2e/live в e2e/mood.spec.ts: открыть форму без выбора, проверить disabled primary; после выбора primary доступен. |
| revision flow | pending | confirm при выбранном mood/module | Формируется один requestId и одно тело; selection/fieldset disabled; primary показывает прогресс и disabled; cancel disabled. | Повторный клик не создаёт второй запрос; курсор/фокус остаётся на форме, а не на исчезнувшем контроле. | e2e в e2e/mood.spec.ts: два быстрых клика по подтверждению дают ровно один POST /generations; network assertion. |
| revision flow | success | API вернул Draft | onReady(draft) вызывается один раз; новая версия открывается в /play/:id или передаётся callback; старый draft не меняется. | Selection остаётся недоступен до ухода со страницы; success status не оставляет ложную ошибку. | API/e2e: mood v1/v2/v3 и route создают revision+1, новый versionId. |
| revision flow | retryable | non-409 ошибка generate | Сохраняется error-сообщение и тот же pending body; primary меняется на «Повторить»; selection разрешён, но выбор того же варианта не создаёт новый запрос. | Cancel enabled; смена другого варианта вызывает reset и возвращает idle. | e2e route interception в e2e/mood.spec.ts: 503/500 дают retryable, «Повторить» отправляет тот же requestId; смена mood очищает pending. |
| revision flow | conflict-checking | ответ 409 или кнопка «Проверить снова» в occupied/check-failed | latestDraft(base.gameId) запрашивается один раз под request lock; selection/fieldset disabled; primary disabled «Проверяем версию…». | Cancel disabled; после ответа появляется одна из фаз conflict-newer/occupied/check-failed с доступной основной кнопкой. | e2e route interception 409 в e2e/mood.spec.ts: latestDraft вызван, лишних generate нет. |
| revision flow | conflict-newer | latestDraft вернул versionId, отличный от base.versionId | latestVersionId сохранён; primary «Открыть актуальную версию»; secondary «Вернуться»; selection locked. | openLatest вызывает onOpenDraft(latestVersionId) или переход /edit/:latest; фокус доступен на primary. | e2e в e2e/mood.spec.ts: 409 + latest != base показывает conflict-newer; клик открывает актуальную версию. |
| revision flow | occupied | latestDraft вернул тот же base.versionId | primary «Проверить снова», secondary «Вернуться»; selection locked; сообщение о занятости. | Cancel разрешён; повторная проверка возвращает conflict-checking. | e2e route interception в e2e/mood.spec.ts: 409 + latest == base показывает occupied; повторная проверка снова вызывает API. |
| revision flow | check-failed | latestDraft завершился ошибкой | error сохранён, primary «Проверить снова», secondary «Вернуться»; selection locked. | Ошибка доступна screen reader; фокус доступен на primary. | e2e route interception в e2e/mood.spec.ts: ошибка latestDraft даёт check-failed и видимое сообщение. |
| revision flow | occupied/check-failed -> conflict-checking | клик «Проверить снова» | Повторный вызов разрешён только при отсутствии request lock; результат снова переводит в conflict-newer, occupied или check-failed. | Selection остаётся заблокирован; cancel недоступен на время проверки; в conflict-newer кнопки «Проверить снова» нет, доступна только «Открыть актуальную версию». | e2e в e2e/mood.spec.ts: из occupied и check-failed два быстрых клика «Проверить снова» дают не более одного latestDraft; после ответа фаза корректна. |
| revision flow | any non-busy -> idle | cancel в non-busy (idle/retryable/conflict-newer/occupied/check-failed) или смена варианта в retryable | В non-busy cancel возвращает в форму/назад; в retryable смена mood очищает pending/error/latest и возвращает idle. В pending UI не даёт отменить: кнопка «Отменить» disabled. | Выбор снова enabled; primary disabled без выбора; фокус остаётся в форме. | e2e в e2e/mood.spec.ts: в retryable изменить mood и увидеть idle без лишнего POST; в pending убедиться, что «Отменить» disabled. |
| revision flow | unmount | компонент размонтирован во время запроса или пользователь ушёл со страницы | Controller абортится; mounted=false; поздний ответ не вызывает setState/onReady. | Никаких навигаций после unmount; это единственный путь abort для pending в принятом UX. | e2e в e2e/mood.spec.ts: уйти со страницы во время pending, затем отпустить поздний ответ; повторного onReady/навигации нет. |
| revision flow | terminal failure | неустранимый дефект после repair-цикла или неповторяемая live/check/e2e ошибка | Worker останавливается, сообщает точное evidence; MAIN не коммитит и не пушит непроверенное изменение. | Гейт не считается пройденным; изменение остаётся рабочей копией до решения. | Проверка отчёта worker и повторный gate на изменённом дереве. |

### Server generation branch map

| element | condition | trigger | observable result | neighbor effect | check |
| --- | --- | --- | --- | --- | --- |
| POST /generations | replay | Тот же author, requestId и hash, что в requests | Возвращается ранее сохранённый Draft до rate-limit, busy, base и save. | Новая строка versions не создаётся; busy не меняется. | API mood.test: повтор возвращает тот же versionId/revision. |
| POST /generations | request hash conflict | Тот же author и requestId, другой payload | 409 CONFLICT, без новых строк. | Latest draft не меняется. | API mood.test: тот же requestId с brave вместо quiet -> 409; latest прежний. |
| POST /generations | busy | У автора уже идёт другая генерация | 409 CONFLICT, без новых строк. | После завершения первой операции авторская блокировка освобождается. | API mood.test: медленная генерация + mood -> 409; slow завершается 200. |
| POST /generations | invalid edit/base | mood с неверным moodId/extra полем, неверный format, чужая base или несовпадающий idea | 400 INVALID; для чужой/несуществующей base 404. | Никакой revisions/requests/versions не создаётся; latest прежний. | API mood.test + route.test: invalidRequests, other author, random base. |
| POST /generations | mood v1/v2/v3 | Валидный base, moodEdit, format book для v1/v2 и world для v3 | 200; revision+1; source rules; game содержит mood; rest игры без mood равен base. | Старая версия и её publication неизменны; повторный requestId возвращает тот же результат. | API mood.test: три формата, publication snapshot, replay. |
| POST /generations | route edit | v3 forest, ordinary quests, no gate, input.format=world, sameIdea | 200; buildRoute создаёт новую версию; mood базы сохраняется. | canBuildRoute не ослаблен; ocean/raft/special/cache получают 400. | API mood.test + existing route.test + e2e route-builder. |
| POST /generations | addCache | v3, input.format=world, sameIdea, canAddCache(base) истинна | 200; addCache создаёт cache; mood базы сохраняется. | canAddCache остаётся без forest/art ограничения: простая океанская v3, удовлетворяющая quest/object limits, допускается; coral/tracks с garden/investigate отклоняются как раньше. | API mood.test + route.test + новый API regression на океанскую addCache. |
| POST /generations | timeout | Generation deadline истёк или signal aborted | 504 GEN_TIMEOUT, без новых строк. | Busy освобождается; latest не меняется. | API mood.test/route timeout + unit pipeline. |
| POST /generations | model down | Generator вернул код GEN_DOWN | 503 GEN_DOWN, без новых строк. | Busy освобождается; partial result не сохраняется. | API 503 test; e2e/live error state. |
| POST /generations | invalid model result | GameSchema, sameIdea, canWin, source или checkContent не проходят | 502 GEN_INVALID, без новых строк. | Busy освобождается; UI переходит в retryable. | API invalid payload tests. |
| POST /generations | save conflict | Store save видит актуальную revision не равную base | 409 CONFLICT, транзакция не создаёт version/request. | Latest остаётся тем, что было. | API concurrent/stale revision tests. |
| POST /generations | terminal failure | Не удалось сохранить атомарность или тесты не могут различить required property | Worker сообщает evidence; MAIN не коммитит и не пушит. | Гейт остаётся незакрытым. | Проверка worker/live/e2e evidence. |

### World, JourneyController and coop phases

Единственный владелец прогресса — JourneyController. Mood-обвязка не создаёт второй reducer, не копирует state/session и не перехватывает действия. WorldPlayer only renders controller state и передаёт действия в act/confirm/startCoop/restart.

| element | state | trigger | observable result | neighbor controls and focus | check |
| --- | --- | --- | --- | --- | --- |
| JourneyController | solo initial | mount или смена game prop | session = soloJourney(initial(game)); phase play; hero/map/questIndex сброшены. | playing=true; map pad, action button и tools доступны; moodRootProps и MoodNarrator отражают game.mood. | packages/engine/src/world.test.ts + e2e mood world. |
| WorldPlayer | dialogue | interact с NPC или fork | phase=dialogue; panel NPC виден; для talk одна кнопка Дальше, для fork две ветки. | map pad/action/tools скрыты; после выбора и возврата в play фокус возвращается на actionButton. | Engine test + e2e world/fork. |
| WorldPlayer | challenge pattern | вход в pattern quest | phase=challenge; PatternChallenge виден; ввод принимает последовательность. | map pad/action скрыты; close возвращает play и восстанавливает фокус на actionButton. | engine world.test + e2e world. |
| WorldPlayer | challenge catch | вход в catch quest | phase=challenge; CatchChallenge виден; state.catch обновляется pursuit-действиями. | keyboard-стрелки обрабатываются только при session.ready и не при document.hidden; map pad скрыт; close возвращает play и фокус. | engine catch + e2e catch/coop. |
| WorldPlayer | field identify | вход в identify quest | phase=field; FieldNotes виден; fieldMistake и confirmedClueId сохраняются. | map pad/action скрыты; close возвращает play и фокус на actionButton; поля tracks/coral не теряются. | engine world.test + e2e tracks. |
| WorldPlayer | bag/hint/exit | нажатие соответствующей tool-кнопки в play | panel переключается; exit panel показывает подтверждение выхода и скрывает playing/tools. | bag/hint/exit не меняют phase; Продолжить закрывает panel и возвращает play; Выйти уходит в /feed. | e2e world/smoke + live. |
| WorldPlayer | end solo | phase=end, mode=solo | Victory виден; CoopOutcome и CoopHandoff отсутствуют; показывается ending/confirmed clue. | map pad/action/tools скрыты; restart сбрасывает state и сохраняет solo-режим. | e2e world/tracks + e2e mood world. |
| WorldPlayer | end coop | phase=end, mode=coop | Victory и CoopOutcome с общим результатом видны; CoopHandoff отсутствует даже если ready=false. | restart сохраняет coop-режим; после restart actor=guide, ready=true, moves=0, CoopHandoff отсутствует; передача хода появляется только после первого принятого действия. | e2e coop/coral/tracks. |
| WorldPlayer | coop waiting | mode=coop, !session.ready, phase != end | CoopHandoff виден; playing=false; map pad, action, tools и обработчики ходов не мутируют state. | CoopBar показывает роли/ход; при подтверждении ready=true handoff исчезает, фокус переходит на первый доступный контрол в .forest-panel, .forest-action или .forest-pad. | e2e coop/coral/tracks: handoff, focus count, same step preserved. |
| WorldPlayer | coop ready after step | ready=true, действие меняет state | После изменения хода игра передаёт turn другому actor и снова показывает CoopHandoff. | Повтор уже выполненного/невалидного действия не создаёт handoff; при возврате ready фокус снова возвращается в карту/активную панель. | e2e coop: повтор предмета не открывает передачу; после handoff фокус в .forest-map button:focus. |
| WorldPlayer | restart | Victory «Сыграть ещё» | JourneyController.restart(): void сбрасывает фазу/прогресс/инвентарь через restartJourney(initial(game), current.mode). | mode сохраняется; coop стартует с actor=guide, ready=true, moves=0 без CoopHandoff, solo сразу play; передача хода появляется только после первого принятого действия. | e2e coop/coral/tracks «Сыграть ещё» + live. |
| WorldPlayer | focus restoration | phase или ready переходит обратно в play | previousPhase ref видит выход из dialogue/challenge/field и фокусит actionButton; wasWaiting ref видит выход из waiting и фокусит доступный контрол. | Не должно быть двух фокусов или фокуса на скрытом/disabled контроле; проверяется document.activeElement. | e2e coop/coral/tracks + Web Inspector focus geometry. |
| WorldPlayer | terminal failure | Обнаружен воспроизводимый конфликт состояния, фокуса, потери progress или падение live/e2e | Worker исправляет в том же diff; при неустранимой ошибке останавливается и MAIN не коммитит/не пушит. | Затронутые live/e2e должны быть перепрогнаны после исправления. | Лог повторного live/e2e и inspection скриншотов. |

## User path

~~~mermaid
flowchart TD
    A[/edit/:id] --> B{Какой edit доступен}
    B -- mood v1/v2/v3 --> M[Мастерская настроения]
    B -- route forest v3 --> R[Сборка маршрута]
    B -- addCache подходящая v3 --> C[Добавь тайник]
    M -->|выбран mood| MP[Подтвердить настроение]
    MP -->|200| N[Новая ревизия /play/:id]
    MP -->|503/500| RT[Retryable: Повторить]
    RT -->|retry| MP
    RT -->|другой mood| M
    MP -->|409| CK[Проверка latest draft]
    CK -->|latest != base| CN[Conflict-newer: Открыть актуальную версию]
    CK -->|latest == base| OC[Occupied: Проверить снова]
    CK -->|ошибка latest| EF[Check-failed: Проверить снова]
    CN --> N
    OC --> CK
    EF --> CK
    R -->|200| N
    R -->|409| CK
    C -->|200| N
    N --> P[Игра в реальном runtime]
    P -->|solo/coop, play/dialogue/challenge/field/end| P
    P -->|публикация| PUB[Публикация и просмотр вторым профилем]
~~~

Ветка ошибки проверки latest, повтор после сетевой ошибки, конфликт новой ревизии, занятость, отменённый запрос и coop-waiting имеют отдельные строки в States and transitions и Edge cases.

## Code design

Architectural approach: существующая web-архитектура React + typed contracts + API/service layer + SQLite store. Новый общий слой useRevisionRequest — единственный владелец клиентской ревизии; серверный discriminant и существующие transaction/replay helpers остаются единственными владельцами серверной идемпотентности; JourneyController остаётся единственным владельцем игрового состояния.

| new or changed path | responsibility | interface / contract | owner of the rule |
| --- | --- | --- | --- |
| packages/contracts/src/mood.ts, spec/v1.ts, spec/v3.ts, packages/contracts/src/index.ts, world.ts | Закрытый MoodId, необязательное mood в Game v1/v2/v3, строгий MoodEditSchema и общий GenerationRequest edit union. | MoodIdSchema; MoodEditSchema; GameV1/V2/V3 с mood?: MoodId; edit = addCache | RouteEdit | MoodEdit. | Контракт mood и strict parsing — packages/contracts/src/mood.ts и index.ts. |
| packages/generator/src/mood.ts, route.ts, index.ts | applyMood возвращает независимую копию; inheritMood переносит mood базы только при отсутствии явного mood; buildRoute сохраняет mood. | applyMood(game, moodId); inheritMood(base, next); buildRoute(base, moduleId). | packages/generator/src/mood.ts владеет преобразованием mood; route.ts владеет сохранением mood при route. |
| apps/api/src/generation.ts | Различает edit по discriminant, проверяет base/form/format/sameIdea, применяет route/cache/mood и валидирует GameSchema/canWin/checkContent. | generateChecked(generator, input, gameId, timeout, base?: Game) -> { game, source }. | generation.ts — единственный владелец серверного ветвления edit; canBuildRoute/canAddCache остаются в contracts. |
| apps/api/src/app.ts, store.ts | Сохраняет replay до rate-limit/busy, передаёт base?.game в generateChecked, атомарно пишет version/request и не меняет immutable publication snapshot. | POST /generations; db.replay/draft/latestDraft/save/publish. | app.ts владеет HTTP порядком; store.ts владеет транзакциями и replay. |
| apps/web/src/features/studio/revision-request.ts | Один shared hook для mood и route: request lock, pending body, 409-latest, retry/reset/openLatest. | useRevisionRequest({ api, base, onReady, onOpenDraft }) -> phase/pending/error/latestVersionId/send/retry/reset/checkLatest/openLatest. | revision-request.ts — единственный владелец revision phase machine. |
| apps/web/src/features/studio/mood-workshop.tsx, route-builder.tsx, index.tsx | MoodWorkshop для v1/v2/v3; RouteBuilder использует shared hook; Studio сохраняет route/cache и добавляет mood-вход только для подходящей base. | MoodWorkshop props base/api/onReady/onCancel/onOpenDraft; RouteBuilder props без изменения внешнего контракта. | Studio index решает доступность входов; оба редактора используют один hook. |
| apps/web/src/mood.tsx, features/player/index.tsx, world/index.tsx | moodRootProps и MoodNarrator — presentation-only; Player/WorldPlayer добавляют mood к существующим оболочкам, не меняя JourneyController. | moodRootProps(mood?); MoodNarrator({ mood? }); WorldPlayer props с journey. | JourneyController владеет state/phase; mood-файл владеет только CSS-переменными и подписью рассказчика. |
| apps/web/src/styles.css, world/world.css, features/studio/studio.css | Токенизированные палитры light/dark, focus-visible, hover/active, responsive flow, 48px targets, reduced motion. | CSS variables mood + существующие design tokens/semantic classes. | Общие стили и токены; локальные компоненты не дублируют значения. |
| e2e/mood.spec.ts, apps/api/src/mood.test.ts, packages/contracts/src/mood.test.ts, packages/generator/src/mood.test.ts | Позитивные и отрицательные проверки всех переходов и сохранения соседних функций. | Тесты проверяют observable UI/HTTP/state, а не только DOM-наличие. | Каждый тест принадлежит своему контрактному слою; e2e — пользовательскому пути. |

Reuse map:

- useRevisionRequest переиспользуется MoodWorkshop и RouteBuilder; локальный Phase/PendingRoute/controller в route-builder удаляется, а старое UX сохраняется.
- JourneyController переиспользуется без второго reducer; WorldPlayer получает mood-обёртку, а не копирует coop/phase logic.
- applyMood/inheritMood переиспользуются в generation.ts и тестах, а не реализуются заново в UI.
- canAddCache и canBuildRoute остаются владельцами ограничений; generation.ts не добавляет скрытых лесных ограничений к canAddCache и не ослабляет canBuildRoute.
- app.ts/store.ts переиспользуют существующие replay/busy/transaction helpers, не создавая второй request ledger.

## Edge cases

| class | scenario | expected behaviour | check |
| --- | --- | --- | --- |
| Time and expiry | Generation timeout, abort signal, unmount/navigation during pending, late response after unmount | 504 GEN_TIMEOUT или аборченный при unmount клиентский запрос не создаёт запись и не вызывает onReady; busy освобождается. | API timeout tests, e2e unmount/navigation abort в e2e/mood.spec.ts, live intercepted delayed response. |
| Empty data | Нет выбранного mood/module, пустая или неизвестная missing-detail форма | Primary disabled; подсказка видна; никакой POST не отправляется. | e2e/live: открыть mood workshop без выбора, проверить disabled primary. |
| Error after render | 409, 500/503, ошибка latestDraft после уже показанной формы | UI переходит в conflict-checking/retryable/check-failed, сохраняет ввод и даёт повтор; не показывает ложный успех. | e2e route interception + API mood.test. |
| Repeat action | Двойной клик по подтверждению, повтор после потери ответа, повтор уже найденного предмета | Один POST на действие; retry использует тот же requestId/body; replay возвращает ту же ревизию; повтор действия в coop не открывает handoff. | Network count assertion, API replay test, e2e coop. |
| Roles and permissions | Другой автор, отсутствие сессии, попытка изменить чужую base | 401 до входа только для ожидаемого session call; чужая/несуществующая base — 404; никакой чужой draft не раскрывается. | API mood.test other author/random base + live two profiles. |
| Value boundaries | Неизвестный moodId, лишние поля, mood в неподдерживаемом месте, route/ocean/addCache boundaries | Строгий schema reject 400; canAddCache допускает подходящую Ocean v3 и отклоняет coral/tracks; canBuildRoute требует forest/ordinary/no gate. | Contract tests + API route/mood tests + e2e route-builder. |
| Width and typography | 320/360/390/439/440/441/768/850/851/1024/1440, длинные подписи, 200% text, light/dark, reduced motion | Нет horizontal overflow, clipping, collisions, целей <48px; фокус видим; обязательные анимации отключены при reduced motion; страница reflow, а не fixed artboard. | Web Inspector geometry + screenshots + temporary Playwright fallback на всех перечисленных ширинах. |
| Client/server parity | MoodEdit, route edit, addCache в одном union; mood сохраняется в route/addCache; v1/v2/v3 base formatting | discriminant совпадает на клиенте и сервере; mood не теряется и не превращает route/cache в mood; v1/v2 не требуют v3. | Shared contract tests + API tests + e2e. |
| Concurrency | busy author, two tabs, stale base, conflict-newer, occupied, check-failed | Один 409 без записи; UI различает latest != base и latest == base; повтор checkLatest корректен; после occupied можно проверить снова. | API busy/stale tests + e2e intercepted 409/latest. |
| World/coop regression | waiting handoff, ready confirmation, catch keydown, field notes, tracks/coral progress, restart | During waiting controls blocked; after ready focus restored; progress preserved between handoffs; restart keeps mode and starts with actor=guide, ready=true, moves=0, no CoopHandoff until the first accepted action; mood only changes presentation. | packages/engine/src/journey.test.ts + e2e coop/coral/tracks/catch + live screenshots. |
| Unrepeatable validation | Live/check/e2e failure повторяется после repair-цикла | Worker останавливается, передаёт exact error/log/screenshot, MAIN не коммитит и не пушит. | Gate report + git status/log evidence. |

## Verification

Порядок обязателен: сначала предварительные targeted tests и production build для live, затем полная live-проверка на свежем production-сервере и временной SQLite. Найденные live-дефекты исправляются в том же diff; после исправления повторяются затронутые live-сценарии. Только после последнего live-исправления выполняются финальные полный npm run check и полный npm run e2e на итоговом дереве. Любое последующее изменение кода/тестов/конфигурации снова инвалидирует затронутые проверки, а финальный полный прогон повторяется.

1. Предварительная сборка и targeted tests:

   PATH=/home/penis/.omo/agent/tmp/node22/bin:$PATH npx vitest run packages/contracts/src/mood.test.ts packages/generator/src/mood.test.ts apps/api/src/mood.test.ts

   ожидается exit 0; тесты покрывают v1/v2/v3, независимую копию, inheritMood, route/cache, replay/409/404 и контракт edit.

2. Production live:

   Собрать production client, поднять apps/api/src/server.ts с временной SQLite вне репозитория на отдельном порту и двумя изолированными browser profiles. Проверить реальные пользовательские сценарии: вход, создание v1/v2/v3, Mood Workshop, публикацию, открытие вторым профилем, route-правку с сохранением mood, addCache с сохранением mood (включая подходящую Ocean v3), v3 с tracks/coral и mood, coop handoff с блокировкой действий и возвратом фокуса, conflict/occupied/retry/error states, клавиатурный доступ. Проверить страницы /, /create, /feed, /library, /library/:id, /edit/:id, /play/:id, /p/:id в light/dark, 200% text, reduced motion и на ширинах 320, 360, 390, 439, 440, 441, 768, 850, 851, 1024, 1440 CSS px. Для UI-аудита сначала вызвать audit_layout/layout-oracle, если он реально доступен; в текущем окружении он отсутствует, поэтому использовать Web Inspector (inspect_dom, measure_element, inspect_ancestors, computed styles, visibility + real interaction, console/network) и временный Playwright вне репозитория. Сохранить и реально осмотреть скриншоты ключевых состояний. Недопустимы horizontal overflow, обрезанный/перекрытый текст, контролы вне viewport, цели меньше 48x48 CSS px, невидимый focus-visible, animation-only смысл при reduced motion.

   Диагностика: ожидается только pre-login 401 NO_SESSION для /api/v1/session; любые другие 401, failed requests, 5xx, unexpected console errors и pageerror считаются дефектом. Временные серверы и процессы остановить; SQLite, профили, скрипты и скриншоты держать вне репозитория.

3. Финальный полный check:

   PATH=/home/penis/.omo/agent/tmp/node22/bin:$PATH npm run check

   ожидается exit 0: Biome, все Vitest-наборы, TypeScript, Vite production build и spec/check.mjs. В выводе присутствуют mood-тесты contracts/generator/API и все прежние наборы.

4. Финальный полный e2e:

   PATH=/home/penis/.omo/agent/tmp/node22/bin:$PATH npm run e2e

   ожидается exit 0: Playwright проходит все сценарии проекта, включая mood, coop, coral-garden, tracks, catch, route-builder, author-library, share, voice fallback, feed, game, ocean, provider, revision, world и light; failed и неожиданных skipped нет. После любого изменения, влияющего на результат, полный e2e повторяется.

5. Проверка артефактов и границ:

   - git status --short показывает только объявленные пути; удалений нет; git diff --check чист; конфликтных маркеров и MERGE_HEAD нет.
   - Публикации и старые версии неизменны; новая версия имеет тот же gameId, новый versionId и revision+1.
   - Соблюдать проектный предел из 88-code-writing: изменённый code-файл не превышает 500 строк, а свыше 500 до 1000 допускается с письменным обоснованием; уже существующие крупные файлы не рефакторить ради размера. Новые выделенные модули имеют одну ответственность; .md не считается.
   - Временные файлы и тестовые профили не находятся в репозитории.

## E2E

Сценарий 1 — основная Mood-ревизия. Вход: чистый профиль, production server, временная SQLite. Шаги: войти; открыть /create; создать v1 и v2 книги и v3 мир; для каждой открыть /edit/:id; выбрать quiet/brave/mysterious; увидеть предпросмотр и рассказчика; подтвердить; проверить status и переход; открыть /play/:id и увидеть mood-палитру/рассказчика; опубликовать и открыть /p/:id во втором профиле. Ожидание: revision+1, новая versionId, старые версии и публикации не изменены, второй профиль видит mood, ошибок консоли/сети нет.

Сценарий 1b — обычная регенерация из mooded base и отдельный remix. Вход: mooded версии v1, v2 и v3 из сценария 1. Шаги: открыть /edit/:id mooded-версии; внести разрешённое изменение идеи в Studio; нажать «Создать новую версию» без mood/route/cache edit; проверить, что запрос содержит baseVersionId и не содержит edit; убедиться, что получена revision+1 с тем же gameId, обновлённой идеей и сохранённым mood. Отдельно открыть опубликованную /p/:id, нажать «Сделать свою версию» и создать новую игру без baseVersionId. Ожидание: обычная регенерация сохраняет mood (inheritMood), идею и gameId; remix без base создаёт новый gameId и не наследует mood.

Сценарий 2 — route/addCache и сохранение mood. Вход: те же два профиля, отдельные generation actors при необходимости. Шаги: создать v3 с mood; выполнить route edit и убедиться, что mood сохранился; вернуться к базе и выполнить addCache; для подходящей Ocean v3 проверить addCache; для coral/tracks проверить отсутствие addCache; для ocean/raft/special проверить отсутствие route. Ожидание: mood не теряется в route/cache; canBuildRoute/canAddCache не расширены и не сужены; публикация открывается вторым профилем.

Сценарий 3 — revision states. Вход: Playwright route interception или контролируемая задержка/409/ошибка. Шаги: подтвердить mood, перехватить 503 и проверить retryable + повтор того же requestId; перехватить 409 с latest != base и проверить conflict-newer/open latest (кнопки «Проверить снова» здесь нет); перехватить 409 с latest == base и проверить occupied, затем два быстрых клика «Проверить снова» и не более одного latestDraft; перехватить ошибку latestDraft и проверить check-failed с доступным «Проверить снова»; в pending убедиться, что кнопка «Отменить» disabled, затем уйти со страницы во время pending и после позднего ответа убедиться, что onReady/навигация не происходят. Ожидание: ни одного лишнего POST, ни одной лишней записи, корректные соседние контролы и фокус.

Сценарий 4 — мир, tracks/coral/catch/pattern и coop на отдельных валидных fixture. Контракт packages/contracts/src/world.ts:248-255 разрешает investigate/identify только в лесной цепочке ровно talk → investigate → identify, поэтому pattern, catch, garden и identify нельзя смешивать в одной v3-игре. Вход: отдельные валидные v3 fixture, каждая с mood и проходящая GameV3Schema.

4a. mood + catch + coop: fixture с quests talk → collect → catch. Пройти play→dialogue→play, войти в challenge catch, проверить keyboard-стрелки и статус шагов, закрыть challenge с возвратом фокуса, запустить coop, проверить waiting handoff, отсутствие мутаций, подтвердить ready, сделать шаг и снова увидеть handoff; проверить общий финал и «Сыграть ещё»: coop-режим сохранён, actor=guide, ready=true, handoff отсутствует до первого принятого действия, затем после действия handoff снова появляется.

4b. mood + tracks: fixture с quests talk → investigate → identify. Пройти play→dialogue→play, собрать улики, войти в field identify, проверить неверный и верный вариант, закрыть field с возвратом фокуса; в совместимом coop-режиме проверить handoff и сохранение улик/прогресса между подтверждениями, а после «Сыграть ещё» — чистый сброс прогресса при сохранении coop-режима и ready=true, mood остаётся на всех экранах.

4c. mood + coral garden: fixture с quests talk → collect → garden. Пройти garden в solo, затем в coop проверить waiting handoff, посадку только после готовности, возврат в solo и сохранение mood и прогресса.

4d. mood + pattern: валидный v3 fixture с pattern (например, лесной route-паттерн). Проверить challenge pattern: ошибочный ввод сбрасывает прогресс, верная последовательность завершает этап, close возвращает play и фокус на actionButton; mood не меняет sequence, состояние или переходы.

Ожидание для 4a–4d: JourneyController остаётся единственным владельцем, mood не ломает phases, state сохраняется, фокус восстанавливается в .forest-map/.forest-panel/.forest-action, а каждый fixture валиден по контракту без искусственного смешивания несовместимых quest-цепочек.

Сценарий 5 — полный обход и адаптивность. Вход: production build с временной SQLite. Шаги: открыть все страницы /, /create, /feed, /library, /library/:id, /edit/:id, /play/:id, /p/:id в light/dark, на ширинах 320/360/390/439/440/441/768/850/851/1024/1440, при 200% тексте и reduced motion. Проверить реальные interactions, снимки экрана, геометрию, focus-visible, контраст, overflow и console/network. Ожидание: все страницы доступны, ни одного дефекта из списка выше; screenshots просмотрены; временные процессы остановлены.

## Files

- write: /home/penis/projects/хак/MobGenHack-dima08/HANDOFF.md
- write: /home/penis/projects/хак/MobGenHack-dima08/PROGRESS.md
- write: /home/penis/projects/хак/MobGenHack-dima08/README.md
- write: /home/penis/projects/хак/MobGenHack-dima08/apps/api/src/app.ts
- write: /home/penis/projects/хак/MobGenHack-dima08/apps/api/src/generation.ts
- write: /home/penis/projects/хак/MobGenHack-dima08/apps/api/src/mood.test.ts
- write: /home/penis/projects/хак/MobGenHack-dima08/apps/web/src/features/player/index.tsx
- write: /home/penis/projects/хак/MobGenHack-dima08/apps/web/src/features/studio/index.tsx
- write: /home/penis/projects/хак/MobGenHack-dima08/apps/web/src/features/studio/mood-workshop.tsx
- write: /home/penis/projects/хак/MobGenHack-dima08/apps/web/src/features/studio/revision-request.ts
- write: /home/penis/projects/хак/MobGenHack-dima08/apps/web/src/features/studio/route-builder.tsx
- write: /home/penis/projects/хак/MobGenHack-dima08/apps/web/src/features/studio/studio.css
- write: /home/penis/projects/хак/MobGenHack-dima08/apps/web/src/mood.tsx
- write: /home/penis/projects/хак/MobGenHack-dima08/apps/web/src/styles.css
- write: /home/penis/projects/хак/MobGenHack-dima08/apps/web/src/world/index.tsx
- write: /home/penis/projects/хак/MobGenHack-dima08/apps/web/src/world/world.css
- write: /home/penis/projects/хак/MobGenHack-dima08/docs/api.md
- write: /home/penis/projects/хак/MobGenHack-dima08/docs/architecture.md
- write: /home/penis/projects/хак/MobGenHack-dima08/e2e/mood.spec.ts
- write: /home/penis/projects/хак/MobGenHack-dima08/packages/contracts/src/index.ts
- write: /home/penis/projects/хак/MobGenHack-dima08/packages/contracts/src/mood.test.ts
- write: /home/penis/projects/хак/MobGenHack-dima08/packages/contracts/src/mood.ts
- write: /home/penis/projects/хак/MobGenHack-dima08/packages/contracts/src/world.ts
- write: /home/penis/projects/хак/MobGenHack-dima08/packages/generator/src/index.ts
- write: /home/penis/projects/хак/MobGenHack-dima08/packages/generator/src/mood.test.ts
- write: /home/penis/projects/хак/MobGenHack-dima08/packages/generator/src/mood.ts
- write: /home/penis/projects/хак/MobGenHack-dima08/packages/generator/src/route.ts
- write: /home/penis/projects/хак/MobGenHack-dima08/spec/v1.ts
- write: /home/penis/projects/хак/MobGenHack-dima08/spec/v3.ts
- read: /home/penis/projects/хак/AGENTS.md
- read: /home/penis/projects/хак/MobGenHack-dima08/START.md
- read: /home/penis/projects/хак/MobGenHack-dima08/package.json
- read: /home/penis/projects/хак/MobGenHack-dima08/playwright.config.ts
- read: /home/penis/.codex/tasks/--home-penis-projects-хак-MobGenHack-dima08--/2026-12-16/20261216-072700-integrate-mood-workshop.md
- read: /home/penis/.codex/tasks/--home-penis-projects-хак-MobGenHack-dima08--/2026-12-16/20261216-072700-integrate-mood-workshop.interpretation.md
