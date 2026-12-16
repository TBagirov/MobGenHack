import { describe, expect, it } from 'vitest'
import {
  GameSchema,
  GameV3Schema,
  isWalkable,
  type GameAction,
  type GameStep,
  type GameV2,
  type GameV3,
  type Scene,
  type WorldQuest,
} from '@iskra/contracts'
import books from '../../../spec/games.json'
import worlds from '../../../spec/worlds.json'
import {
  applyJourney,
  confirmJourney,
  coopJourney,
  initial,
  restartJourney,
  route,
  soloJourney,
  step,
  targets,
  type JourneySession,
  type WorldState,
} from './index'

function takeTurn<S>(session: JourneySession<S>, transition: (state: S) => S): JourneySession<S> {
  const actor = session.actor
  const acted = applyJourney(session, actor, transition)
  expect(acted).not.toBe(session)
  expect(acted.state).not.toBe(session.state)
  expect(acted.moves).toBe(session.moves + 1)
  expect(acted.ready).toBe(false)
  expect(acted.actor).not.toBe(actor)
  expect(applyJourney(acted, actor, transition)).toBe(acted)
  expect(confirmJourney(acted, actor)).toBe(acted)
  const confirmed = confirmJourney(acted, acted.actor)
  expect(confirmed.ready).toBe(true)
  expect(confirmed.actor).toBe(acted.actor)
  return confirmed
}

const laterScenes: [Scene, Scene] = [
  {
    text: 'Вторая сцена выбора.',
    hint: 'Выбери ответ.',
    choices: [
      { label: 'Первый ответ', feedback: 'Верно.', stars: 1 },
      { label: 'Второй ответ', feedback: 'Почти.', stars: 0 },
    ],
  },
  {
    text: 'Третья сцена выбора.',
    hint: 'Выбери ответ.',
    choices: [
      { label: 'Первый ответ', feedback: 'Верно.', stars: 1 },
      { label: 'Второй ответ', feedback: 'Почти.', stars: 0 },
    ],
  },
]

const searchBook = {
  schemaVersion: 2,
  idea: {
    themeId: 'forest',
    world: 'Лес',
    hero: 'owl',
    heroName: 'Сова',
    goal: 'rescue',
    mission: 'Помочь совёнку вернуться в гнездо',
  },
  art: 'forest',
  title: 'Дорога к гнезду',
  scenes: [
    {
      text: 'Интерактивная сцена для проверки.',
      hint: 'Нажми на предмет.',
      items: [
        { id: 'feather', label: 'Перо первое', x: 20, y: 30 },
        { id: 'feather', label: 'Перо второе', x: 60, y: 40 },
        { id: 'feather', label: 'Перо третье', x: 80, y: 70 },
      ],
      complete: 'Все перья найдены.',
      skip: 'Можно идти дальше.',
    },
    laterScenes[0],
    laterScenes[1],
  ],
  endings: { win: 'Победа.', retry: 'Ещё немного!' },
} satisfies GameV2

const buildBook = {
  ...searchBook,
  idea: { ...searchBook.idea, goal: 'build', mission: 'Собрать мостик' },
  title: 'Мост над ручьём',
  scenes: [
    {
      text: 'У ручья лежат детали. Собери мостик.',
      hint: 'Доска ложится на пролёт.',
      pieces: [
        { id: 'plank', label: 'Доска' },
        { id: 'log', label: 'Бревно' },
      ],
      places: [
        { label: 'Пролёт', accepts: 'plank', x: 50, y: 42 },
        { label: 'Опора', accepts: 'log', x: 20, y: 68 },
      ],
      complete: 'Мостик готов.',
      skip: 'Пойдём без мостика.',
    },
    laterScenes[0],
    laterScenes[1],
  ],
} satisfies GameV2

const catchWorld: GameV3 = {
  ...GameV3Schema.parse(worlds[0]),
  title: 'Догони искру',
  intro: 'Лисёнок идёт за лесной искрой.',
  winText: 'Искра поймана!',
  map: { width: 24, height: 24, tiles: 'g'.repeat(24 * 24) },
  start: { x: 0, y: 0 },
  hero: { x: 0, y: 0 },
  npcs: [],
  objects: [{ id: 'spark', kind: 'sparkle', label: 'Лесная искра', x: 4, y: 10 }],
  quests: [
    {
      type: 'catch',
      objectId: 'spark',
      attempts: 12,
      star: 1,
      text: 'Догони лесную искру',
      hint: 'Подойди к искре и нажми «Поймать».',
    } satisfies Extract<WorldQuest, { type: 'catch' }>,
  ],
}

describe('совместный сеанс', () => {
  it('начинает соло и кооператив с первого участника и не считает no-op ходом', () => {
    const initialBook = GameSchema.parse(books[0])
    if (initialBook.schemaVersion === 3) throw Error('books.json должен содержать книгу')
    const state = initial(initialBook)
    const solo = soloJourney(state)
    const coop = coopJourney(state)

    expect(solo).toMatchObject({ mode: 'solo', actor: 'guide', ready: true, moves: 0 })
    expect(coop).toMatchObject({ mode: 'coop', actor: 'guide', ready: true, moves: 0 })
    expect(applyJourney(solo, 'guide', (value) => value)).toBe(solo)
    expect(applyJourney(coop, 'guide', (value) => value)).toBe(coop)
    expect(applyJourney(solo, 'keeper', (value) => value)).toBe(solo)
    expect(confirmJourney(solo, 'guide')).toBe(solo)
  })

  it('передаёт ход только после принятого изменения и подтверждения получателем', () => {
    const first = GameSchema.parse(books[0])
    if (first.schemaVersion === 3) throw Error('books.json должен содержать книгу')
    const game = first as GameV2
    const start = coopJourney(initial(game))
    const acting = start.actor
    const acted = applyJourney(start, acting, (state) =>
      step(game, state, { type: 'pick', choice: 0 }),
    )

    expect(acted.state).not.toBe(start.state)
    expect(acted).toMatchObject({ ready: false, moves: 1 })
    const recipient = acted.actor
    expect(recipient).not.toBe(acting)
    expect(applyJourney(acted, acting, (state) => state)).toBe(acted)
    expect(applyJourney(acted, recipient, (state) => state)).toBe(acted)
    expect(confirmJourney(acted, acting)).toBe(acted)
    expect(confirmJourney(acted, recipient)).toMatchObject({ ready: true, actor: recipient })
  })

  it('перезапускает выбранный режим с первого участника без прохождения reset через ход', () => {
    const first = GameSchema.parse(books[0])
    if (first.schemaVersion === 3) throw Error('books.json должен содержать книгу')
    const game = first as GameV2
    const initialBook = initial(game)
    const used = takeTurn(coopJourney(initialBook), (state) =>
      step(game, state, { type: 'pick', choice: 0 }),
    )
    expect(used.state).not.toBe(initialBook)
    expect(restartJourney(initialBook, 'coop')).toMatchObject({
      mode: 'coop',
      state: initialBook,
      actor: 'guide',
      ready: true,
      moves: 0,
    })
    expect(restartJourney(initialBook, 'solo')).toMatchObject({
      mode: 'solo',
      actor: 'guide',
      ready: true,
      moves: 0,
    })
  })

  it('передаёт ход после шага погони и не принимает ввод до подтверждения получателя', () => {
    const near: WorldState = {
      ...initial(catchWorld),
      hero: { x: 5, y: 10, facing: 'left' as const },
    }
    const entered = takeTurn(coopJourney(near), (state) =>
      step(catchWorld, state, { type: 'interact' }),
    )
    expect(entered.state.phase).toBe('challenge')

    const first = applyJourney(entered, entered.actor, (state) =>
      step(catchWorld, state, { type: 'pursuit', dir: 'up' }),
    )
    expect(first.state).not.toBe(entered.state)
    expect(first).toMatchObject({ ready: false, moves: entered.moves + 1 })
    expect(first.state.catch).toMatchObject({ left: 11, hero: { x: 0, y: 3 } })

    const blocked = applyJourney(first, first.actor, (state) =>
      step(catchWorld, state, { type: 'pursuit', dir: 'down' }),
    )
    expect(blocked).toBe(first)
    const confirmed = confirmJourney(first, first.actor)
    expect(confirmed).toMatchObject({ ready: true, moves: entered.moves + 1 })
    expect(confirmed.state).toBe(first.state)
    expect(confirmed.state.catch).toMatchObject({ left: 11, hero: { x: 0, y: 3 } })
  })
})

describe('совместимость действий движка с сеансом', () => {
  it('сохраняет исходный объект для повторов и границ в Книге v1', () => {
    const raw = GameSchema.parse(books[0])
    if (raw.schemaVersion === 3) throw Error('books.json должен содержать книгу')
    const game = raw
    const start = initial(game)
    expect(step(game, start, { type: 'next' })).toBe(start)
    const feedback = step(game, start, { type: 'pick', choice: 0 })
    expect(step(game, feedback, { type: 'pick', choice: 0 })).toBe(feedback)
    expect(step(game, feedback, {
      type: 'pick',
      choice: 2,
    } as unknown as GameAction)).toBe(feedback)
    const session = soloJourney(start)
    expect(applyJourney(session, 'guide', (state) => step(game, state, { type: 'next' }))).toBe(
      session,
    )
  })

  it('сохраняет исходный объект для поиска, сборки, выбора и переходов v2', () => {
    const searchStart = initial(searchBook)
    expect(step(searchBook, searchStart, { type: 'next' })).toBe(searchStart)
    const found = step(searchBook, searchStart, { type: 'find', item: 0 })
    expect(step(searchBook, found, { type: 'find', item: 0 })).toBe(found)
    expect(step(searchBook, found, { type: 'find', item: 99 })).toBe(found)
    const complete: GameStep = { phase: 'search', index: 0, stars: 1, found: [0, 1, 2] }
    expect(step(searchBook, complete, { type: 'skip' })).toBe(complete)
    expect(step(searchBook, complete, { type: 'find', item: 0 })).toBe(complete)

    const buildStart = initial(buildBook)
    expect(step(buildBook, buildStart, { type: 'place', piece: 0, place: 1 })).toBe(buildStart)
    expect(step(buildBook, buildStart, { type: 'place', piece: 9, place: 0 })).toBe(buildStart)
    const placed = step(buildBook, buildStart, { type: 'place', piece: 0, place: 0 })
    expect(step(buildBook, placed, { type: 'place', piece: 0, place: 0 })).toBe(placed)
    const built: GameStep = { phase: 'build', index: 0, stars: 1, filled: [0, 1] }
    expect(step(buildBook, built, { type: 'skip' })).toBe(built)
    expect(step(buildBook, built, { type: 'place', piece: 1, place: 1 })).toBe(built)
  })

  it('сохраняет исходный объект для движения, взаимодействия, диалога, узора и переправы', () => {
    const game = GameV3Schema.parse(worlds[0])
    const base = initial(game)
    const dirs = ['up', 'right', 'down', 'left'] as const
    let blockedState: WorldState | undefined
    let blockedDir: (typeof dirs)[number] | undefined
    for (let y = 0; y < game.map.height && !blockedState; y++) {
      for (let x = 0; x < game.map.width && !blockedState; x++) {
        if (!isWalkable(game.map.tiles[y * game.map.width + x])) continue
        for (const dir of dirs) {
          const [dx, dy] = dir === 'up' ? [0, -1] : dir === 'right' ? [1, 0] : dir === 'down' ? [0, 1] : [-1, 0]
          const nx = x + dx
          const ny = y + dy
          const open = nx >= 0 && ny >= 0 && nx < game.map.width && ny < game.map.height &&
            isWalkable(game.map.tiles[ny * game.map.width + nx])
          if (!open) {
            blockedState = { ...base, hero: { x, y, facing: 'down' } }
            blockedDir = dir
            break
          }
        }
      }
    }
    if (!blockedState || !blockedDir) throw Error('На карте нет стены для проверки движения')
    expect(step(game, blockedState, { type: 'move', dir: blockedDir })).toBe(blockedState)

    const goals = targets(game, base)
    const far = Array.from({ length: game.map.width * game.map.height }, (_, index) => ({
      x: index % game.map.width,
      y: Math.floor(index / game.map.width),
    })).find(({ x, y }) =>
      isWalkable(game.map.tiles[y * game.map.width + x]) &&
      goals.every((goal) => Math.abs(goal.x - x) + Math.abs(goal.y - y) > 2),
    )
    if (!far) throw Error('На карте нет клетки вдали от цели')
    const away = { ...base, hero: { ...far, facing: 'down' as const } }
    expect(step(game, away, { type: 'interact' })).toBe(away)
    expect(step(game, base, { type: 'close' })).toBe(base)

    const dialogue: WorldState = { ...game, ...base, phase: 'dialogue' }
    expect(step(game, dialogue, { type: 'choose', i: 7 })).toBe(dialogue)

    const pattern = {
      type: 'pattern' as const,
      sequence: [0, 1, 2],
      star: 0 as const,
      text: 'Повтори узор',
      hint: 'Нажми символы',
    }
    const patternGame: GameV3 = { ...game, quests: [pattern, pattern] }
    let challenge = step(patternGame, initial(patternGame), { type: 'interact' })
    challenge = step(patternGame, challenge, { type: 'challenge', input: 1 })
    expect(step(patternGame, challenge, { type: 'challenge', input: 1 })).toBe(challenge)

    const voyage = GameV3Schema.parse(worlds[1])
    const voyageStart = initial(voyage)
    expect(step(voyage, voyageStart, { type: 'returnToPier' })).toBe(voyageStart)
  })
})

describe('эталонные маршруты в совместном режиме', () => {
  it('проходит все 8 маршрутов каждой книги v1 с чередованием ролей', () => {
    for (const raw of books) {
      const game = GameSchema.parse(raw)
      if (game.schemaVersion === 3) throw Error('books.json должен содержать книги')
      for (let path = 0; path < 8; path++) {
        let session = coopJourney(initial(game))
        for (let scene = 0; scene < 3; scene++) {
          const noop = applyJourney(session, session.actor, (state) =>
            step(game, state, { type: 'next' }),
          )
          expect(noop).toBe(session)
          const choice = path & (1 << scene) ? 1 : 0
          session = takeTurn(session, (state) => step(game, state, { type: 'pick', choice }))
          session = takeTurn(session, (state) => step(game, state, { type: 'next' }))
        }
        expect(session.state.phase).toBe('end')
      }
    }
  })

  it('проходит поисковую и сборочную книги v2', () => {
    let search = coopJourney(initial(searchBook))
    for (const item of [0, 1, 2])
      search = takeTurn(search, (state) => step(searchBook, state, { type: 'find', item }))
    search = takeTurn(search, (state) => step(searchBook, state, { type: 'next' }))
    for (let scene = 0; scene < 2; scene++) {
      search = takeTurn(search, (state) => step(searchBook, state, { type: 'pick', choice: 0 }))
      search = takeTurn(search, (state) => step(searchBook, state, { type: 'next' }))
    }
    expect(search.state.phase).toBe('end')

    let build = coopJourney(initial(buildBook))
    build = takeTurn(build, (state) => step(buildBook, state, { type: 'place', piece: 0, place: 0 }))
    build = takeTurn(build, (state) => step(buildBook, state, { type: 'place', piece: 1, place: 1 }))
    build = takeTurn(build, (state) => step(buildBook, state, { type: 'next' }))
    for (let scene = 0; scene < 2; scene++) {
      build = takeTurn(build, (state) => step(buildBook, state, { type: 'pick', choice: 0 }))
      build = takeTurn(build, (state) => step(buildBook, state, { type: 'next' }))
    }
    expect(build.state.phase).toBe('end')
  })

  it('проходит эталонные миры v3 через route и step', () => {
    for (const raw of worlds) {
      const game = GameV3Schema.parse(raw)
      let session = coopJourney(initial(game))
      let budget = 500
      while (session.state.phase !== 'end' && budget-- > 0) {
        const state = session.state
        const quest = game.quests[state.questIndex]
        if (state.phase === 'dialogue') {
          session = takeTurn(session, (value) => step(game, value, { type: 'choose', i: 0 }))
          continue
        }
        if (state.phase === 'challenge' && state.challenge) {
          if (quest.type !== 'pattern') throw Error('Испытание без узора')
          const input = quest.sequence[state.challenge.position]
          session = takeTurn(session, (value) => step(game, value, { type: 'challenge', input }))
          continue
        }
        const path = route(game, state)
        if (!path) throw Error(`Нет маршрута в мире «${game.title}»`)
        for (const dir of path)
          session = takeTurn(session, (value) => step(game, value, { type: 'move', dir }))
        session = takeTurn(session, (value) => step(game, value, { type: 'interact' }))
      }
      expect(budget).toBeGreaterThanOrEqual(0)
      expect(session.state.phase).toBe('end')
      if (session.state.phase === 'end') expect(session.state.result).toBe('win')
    }
  })
})
