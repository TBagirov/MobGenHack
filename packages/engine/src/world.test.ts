import { expect, it } from 'vitest'
import type { GameV3, WorldQuest } from '@iskra/contracts'
import { CATCH_BOARD_SIZE, initial, route, step, targets, type WorldState } from './index'

const catchQuest = (attempts = 4): Extract<WorldQuest, { type: 'catch' }> => ({
  type: 'catch', objectId: 'spark', attempts, star: 1,
  text: 'Догони лесную искру', hint: 'Подойди к искре и нажми «Поймать».',
})

function game(attempts = 4): GameV3 {
  return {
    schemaVersion: 3,
    idea: {
      themeId: 'forest', world: 'Лес', hero: 'fox', heroName: 'Лисёнок',
      goal: 'find', mission: 'Поймай искру',
    },
    art: 'forest',
    title: 'Поймай искру',
    intro: 'Лисёнок идёт за искрой.',
    winText: 'Искра поймана!',
    map: { width: 24, height: 24, tiles: 'g'.repeat(24 * 24) },
    start: { x: 0, y: 0 },
    hero: { x: 0, y: 0 },
    npcs: [],
    objects: [{ id: 'spark', kind: 'sparkle', label: 'Лесная искра', x: 4, y: 10 }],
    quests: [catchQuest(attempts)],
  }
}

function nearSpark(game: GameV3): WorldState {
  return { ...initial(game), hero: { x: 5, y: 10, facing: 'left' } }
}

function tracksGame(): GameV3 {
  return {
    schemaVersion: 3,
    idea: {
      themeId: 'forest', world: 'Лес', hero: 'fox', heroName: 'Лисёнок',
      goal: 'find', mission: 'Чей это след?',
    },
    art: 'forest', title: 'Чей это след?', intro: 'Лисёнок идёт по следам.',
    winText: 'След раскрыт!', map: { width: 24, height: 24, tiles: 'g'.repeat(24 * 24) },
    start: { x: 0, y: 0 }, hero: { x: 0, y: 0 },
    npcs: [{ id: 'owl', name: 'Сова Луна', x: 2, y: 0, facing: 'left', lines: ['Осмотри улики.'] }],
    objects: [
      { id: 'track-footprint', kind: 'clue', label: 'След на тропе', x: 4, y: 0 },
      { id: 'track-tuft', kind: 'clue', label: 'Клочок на ветке', x: 6, y: 0 },
      { id: 'track-tail', kind: 'clue', label: 'Отметка у травы', x: 8, y: 0 },
    ],
    quests: [
      { type: 'talk', npcId: 'owl', star: 1, text: 'Поговори с совой', hint: 'Иди к сове.' },
      {
        type: 'investigate', star: 1, text: 'Осмотри три улики', hint: 'Иди по указателю.',
        clues: [
          { objectId: 'track-footprint', mark: 'footprint', observation: 'На тропе видны четыре ямки.' },
          { objectId: 'track-tuft', mark: 'tuft', observation: 'На ветке застрял рыжий клочок.' },
          { objectId: 'track-tail', mark: 'tail', observation: 'В траве остался рыжий след хвоста.' },
        ],
      },
      {
        type: 'identify', star: 1, text: 'Выясни владельца следа', hint: 'Открой блокнот.',
        correctId: 'track-fox', explanation: 'Длинный пушистый хвост выдал лиса.',
        variants: [
          { id: 'track-cat', label: 'Кот', figure: 'cat', basedOn: 'track-footprint',
            hint: 'Когти не кошачьи.' },
          { id: 'track-fox', label: 'Лис', figure: 'fox', basedOn: 'track-tail' },
          { id: 'track-owl', label: 'Сова', figure: 'owl', basedOn: 'track-tuft',
            hint: 'Это шерсть, а не перо.' },
        ],
      },
    ],
  }
}

function walkToTarget(game: GameV3, state: WorldState) {
  const path = route(game, state)
  if (!path) throw Error('Цель недоступна')
  let next = state
  for (const dir of path) next = step(game, next, { type: 'move', dir })
  return next
}

function enterCatch(game: GameV3) {
  const near = nearSpark(game)
  expect(step(game, initial(game), { type: 'interact' })).toEqual(initial(game))
  expect(targets(game, near)).toEqual(game.objects)
  const entered = step(game, near, { type: 'interact' })
  expect(entered).toMatchObject({
    phase: 'challenge',
    catch: {
      hero: { x: 0, y: CATCH_BOARD_SIZE - 1 }, spark: { x: 4, y: 0 }, left: game.quests[0].type === 'catch'
        ? game.quests[0].attempts : 0, pace: 0, escaped: false,
    },
  })
  return { near, entered }
}

it('входит в погоню только рядом с искрой, закрывает её и сбрасывает вместе с игрой', () => {
  const current = game()
  const { near, entered } = enterCatch(current)
  const closed = step(current, entered, { type: 'close' })
  expect(closed).toMatchObject({ phase: 'play', hero: near.hero })
  expect(closed.catch).toBeUndefined()
  expect(step(current, entered, { type: 'reset' })).toEqual(initial(current))
})

it('не тратит попытку о границу и двигает искру только на каждом втором валидном ходе', () => {
  const current = game()
  let state = enterCatch(current).entered
  expect(step(current, state, { type: 'pursuit', dir: 'down' })).toBe(state)
  state = step(current, state, { type: 'pursuit', dir: 'right' })
  expect(state.catch).toMatchObject({ hero: { x: 1, y: 4 }, spark: { x: 4, y: 0 }, left: 3, pace: 1 })
  state = step(current, state, { type: 'pursuit', dir: 'up' })
  expect(state.catch).toMatchObject({ hero: { x: 1, y: 3 }, spark: { x: 4, y: 1 }, left: 2, pace: 0 })
})

it('засчитывает захват ровно один раз и не двигает искру после победы', () => {
  const current = game()
  const state: WorldState = {
    ...enterCatch(current).near,
    phase: 'challenge',
    catch: { hero: { x: 3, y: 4 }, spark: { x: 4, y: 4 }, left: 2, pace: 1, escaped: false },
  }
  const won = step(current, state, { type: 'pursuit', dir: 'right' })
  expect(won).toMatchObject({ phase: 'end', result: 'win', stars: 1 })
  expect(won.catch).toBeUndefined()
  expect(step(current, won, { type: 'pursuit', dir: 'left' })).toBe(won)
})

it('после исчерпания ходов перезапускает только погоню и помечает попытку', () => {
  const current = game(2)
  let state = enterCatch(current).entered
  state = step(current, state, { type: 'pursuit', dir: 'right' })
  state = step(current, state, { type: 'pursuit', dir: 'up' })
  expect(state).toMatchObject({
    phase: 'challenge', stars: 0,
    catch: { hero: { x: 0, y: 4 }, spark: { x: 4, y: 0 }, left: 2, pace: 0, escaped: true },
  })
  state = step(current, state, { type: 'pursuit', dir: 'right' })
  expect(state.catch).toMatchObject({ hero: { x: 1, y: 4 }, left: 1, escaped: false })
})

it('осматривает три улики по одной и не кладёт их в рюкзак', () => {
  const current = tracksGame()
  const initial = initialWorldForTest(current)
  expect(initial).toMatchObject({ questIndex: 0, stars: 0, progress: 0, flags: {}, inventory: [] })
  expect(initial.fieldMistake).toBeUndefined()
  expect(initial.confirmedClueId).toBeUndefined()
  let state = walkToTarget(current, initial)
  state = step(current, state, { type: 'interact' })
  state = step(current, state, { type: 'choose', i: 0 })
  expect(state).toMatchObject({ questIndex: 1, stars: 1, progress: 0, flags: {}, inventory: [] })
  for (let index = 0; index < 3; index += 1) {
    state = walkToTarget(current, state)
    state = step(current, state, { type: 'interact' })
    expect(state.inventory).toEqual([])
    expect(Object.values(state.flags)).toHaveLength(index + 1)
    if (index < 2) {
      expect(state).toMatchObject({ phase: 'play', questIndex: 1, progress: index + 1, stars: 1 })
      const repeated = step(current, state, { type: 'interact' })
      expect(repeated).toBe(state)
      const ids = targets(current, state).map(({ id }) => id)
      expect(ids).toHaveLength(2 - index)
    }
  }
  expect(state).toMatchObject({ phase: 'play', questIndex: 2, stars: 2, progress: 0, inventory: [] })
  expect(Object.values(state.flags)).toEqual([true, true, true])
})

it('открывает блокнот, сохраняет ошибку и подтверждает верный ответ уликой', () => {
  const current = tracksGame()
  let state: WorldState = {
    ...initialWorldForTest(current), questIndex: 2, stars: 2,
    flags: { 'track-footprint': true, 'track-tuft': true, 'track-tail': true },
  }
  expect(route(current, state)).toEqual([])
  expect(step(current, state, { type: 'choose', i: 0 })).toBe(state)
  state = step(current, state, { type: 'interact' })
  expect(state.phase).toBe('field')
  expect(step(current, state, { type: 'choose', i: 99 })).toBe(state)
  state = step(current, state, { type: 'choose', i: 0 })
  expect(state).toMatchObject({ phase: 'field', stars: 2, fieldMistake: 'track-cat' })
  expect(state.hero).toEqual(initialWorldForTest(current).hero)
  state = step(current, state, { type: 'close' })
  expect(state).toMatchObject({ phase: 'play', fieldMistake: 'track-cat', stars: 2 })
  state = step(current, state, { type: 'interact' })
  expect(state.fieldMistake).toBe('track-cat')
  state = step(current, state, { type: 'choose', i: 1 })
  expect(state).toMatchObject({
    phase: 'end', result: 'win', stars: 3, confirmedClueId: 'track-tail',
  })
  expect(state.ending).toContain('Длинный пушистый хвост выдал лиса.')
  expect(state.ending).toContain('Отметка у травы')
  expect(state.ending).toContain('В траве остался рыжий след хвоста.')
  expect(step(current, state, { type: 'choose', i: 1 })).toBe(state)
  expect(step(current, state, { type: 'reset' })).toEqual(initialWorldForTest(current))
})

function initialWorldForTest(current: GameV3) {
  return initial(current)
}

function gardenGame(): GameV3 {
  const objects: GameV3['objects'] = [
    ...[2, 6, 10].map((x, index) => ({
      id: `coral-sprout-${index}`,
      kind: 'resource' as const,
      label: 'Коралловый росток',
      x,
      y: 2,
    })),
    ...[2, 6, 10].map((x, index) => ({
      id: `coral-bed-${index}`,
      kind: 'target' as const,
      label: 'Коралловая грядка',
      x,
      y: 4,
    })),
  ]
  return {
    schemaVersion: 3,
    idea: {
      themeId: 'ocean',
      world: 'Океан',
      hero: 'cat',
      heroName: 'Кот',
      goal: 'rescue',
      mission: 'Оживи кораллы',
    },
    art: 'ocean',
    title: 'Оживи кораллы',
    intro: 'Кот отправляется в подводный сад.',
    winText: 'Коралловый сад снова цветёт!',
    map: { width: 24, height: 24, tiles: 'g'.repeat(24 * 24) },
    start: { x: 0, y: 0 },
    hero: { x: 0, y: 0 },
    npcs: [],
    objects,
    quests: [
      {
        type: 'collect',
        objectIds: objects.slice(0, 3).map((object) => object.id),
        star: 1,
        text: 'Собери три ростка',
        hint: 'Найди ростки на острове.',
      },
      {
        type: 'garden',
        objectIds: objects.slice(0, 3).map((object) => object.id),
        placeIds: objects.slice(3).map((object) => object.id),
        star: 1,
        text: 'Оживи кораллы',
        hint: 'Посади ростки в пустые грядки.',
      },
    ],
  }
}

function nearBed(game: GameV3, state: WorldState, index: number): WorldState {
  const bed = game.objects.find((object) => object.id === `coral-bed-${index}`)
  if (!bed) throw Error('Нет грядки')
  return { ...state, hero: { ...state.hero, x: bed.x + 1, y: bed.y, facing: 'left' } }
}

it('не тратит чужой предмет и не закрывает грядку без ростка', () => {
  const game = gardenGame()
  const garden = { ...initial(game), questIndex: 1, stars: 1 }
  for (const inventory of [[], ['coral-sprout-unknown'], ['coral-bed-0']]) {
    const state = nearBed(game, { ...garden, inventory }, 0)
    expect(step(game, state, { type: 'interact' })).toBe(state)
  }
})

it('расходует по одному ростку, понимает повтор, побеждает на третьей грядке и сбрасывается', () => {
  const game = gardenGame()
  let state: WorldState = {
    ...initial(game),
    questIndex: 1,
    stars: 1,
    inventory: ['coral-sprout-0', 'coral-sprout-1', 'coral-sprout-2'],
  }
  expect(targets(game, state).map((object) => object.id)).toEqual(['coral-bed-0', 'coral-bed-1', 'coral-bed-2'])

  state = nearBed(game, state, 0)
  state = step(game, state, { type: 'interact' })
  expect(state).toMatchObject({
    phase: 'play',
    progress: 1,
    inventory: ['coral-sprout-1', 'coral-sprout-2'],
    flags: { 'coral-bed-0': true },
  })
  expect(step(game, state, { type: 'interact' })).toBe(state)
  expect(targets(game, state).map((object) => object.id)).toEqual(['coral-bed-1', 'coral-bed-2'])

  state = step(game, nearBed(game, state, 1), { type: 'interact' })
  expect(state).toMatchObject({
    phase: 'play',
    progress: 2,
    inventory: ['coral-sprout-2'],
    flags: { 'coral-bed-0': true, 'coral-bed-1': true },
  })
  state = step(game, nearBed(game, state, 2), { type: 'interact' })
  expect(state).toMatchObject({
    phase: 'end',
    result: 'win',
    stars: 2,
    progress: 3,
    inventory: [],
    flags: { 'coral-bed-0': true, 'coral-bed-1': true, 'coral-bed-2': true },
  })
  expect(step(game, state, { type: 'interact' })).toBe(state)
  expect(step(game, state, { type: 'reset' })).toEqual(initial(game))
})
