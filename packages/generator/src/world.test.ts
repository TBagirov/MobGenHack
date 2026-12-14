import { expect, it } from 'vitest'
import { GameV3Schema, type Idea, isWalkable, reachable } from '@iskra/contracts'
import { initial, route, step } from '@iskra/engine'
import legacyWorlds from '../../../spec/worlds.json'
import { buildWorld, canWin } from './world'

const idea: Idea = {
  themeId: 'forest', world: 'Лес', hero: 'fox', heroName: 'Лисёнок',
  goal: 'find', mission: 'Найти искры',
}
const rescueIdea: Idea = { ...idea, goal: 'rescue', mission: 'Помочь совёнку вернуться в гнездо' }

it('20 разных Лесов: смена цели сохраняет карту и меняет порядок прохождения', () => {
  const maps = new Set<string>()
  for (let i = 0; i < 20; i++) {
    const seed = `seed-${i}`
    const find = buildWorld(idea, seed)
    const build = buildWorld({ ...idea, goal: 'build', mission: 'Зажечь маяк' }, seed)
    const rescue = buildWorld(rescueIdea, seed)
    expect(build.map).toEqual(find.map)
    expect(build.start).toEqual(find.start)
    expect(rescue.map).toEqual(find.map)
    expect(rescue.start).toEqual(find.start)
    expect(find.quests.map((q) => q.type)).toEqual(['talk', 'collect', 'build'])
    expect(canWin(find)).toBe(true)
    expect(build.quests.map((q) => q.type)).toEqual(['collect', 'pattern', 'build'])
    expect(canWin(build)).toBe(true)
    expect(rescue.quests.map((q) => q.type)).toEqual(['collect', 'deliver', 'talk'])
    expect(canWin(rescue)).toBe(true)
    maps.add(find.map.tiles)
  }
  expect(maps.size).toBe(20)
})

const oceanIdea = { ...rescueIdea, themeId: 'ocean', world: 'Океан', mission: 'Помочь китёнку' }
const pearlIdea: Idea = { ...oceanIdea, goal: 'find', mission: 'Найти жемчужину' }
const raftIdea: Idea = { ...oceanIdea, goal: 'build', mission: 'Собрать плот' }
it('20 Океанов: три цели проходимы, меняются маршрут и задания, острова сохраняются', () => {
  const maps = new Set<string>()
  const patterns = new Set<string>()
  for (let i = 0; i < 20; i++) {
    const seed = `seed-${i}`
    const game = GameV3Schema.parse(buildWorld(oceanIdea, seed))
    expect(buildWorld(oceanIdea, seed)).toEqual(game)
    const { map, start } = game
    const pearl = GameV3Schema.parse(buildWorld(pearlIdea, seed))
    const raft = buildWorld(raftIdea, seed)
    expect(buildWorld(pearlIdea, seed)).toEqual(pearl)
    expect(buildWorld(raftIdea, seed)).toEqual(raft)
    expect(raft).toMatchObject({ map, start, hero: game.hero })
    expect(raft.npcs[0]).toMatchObject({ id: 'whale', x: game.npcs[0].x, y: game.npcs[0].y })
    expect(raft.quests.map(q => q.type)).toEqual(['collect', 'build', 'talk'])
    const launch = raft.objects.find(o => o.kind === 'target')
    if (!launch) throw Error('Нет места сборки')
    expect(map.tiles[launch.y * map.width + launch.x]).toBe('w')
    expect(pearl.map).toEqual(map)
    expect(pearl.start).toEqual(start)
    expect(pearl.hero).toEqual(game.hero)
    expect(pearl.npcs[0]).toMatchObject({ id: 'whale', x: game.npcs[0].x, y: game.npcs[0].y })
    expect(pearl.npcs[0].lines).not.toEqual(game.npcs[0].lines)
    expect(pearl.objects[0]).toMatchObject({ id: 'pearl', label: 'Жемчужина' })
    expect(pearl.quests.map(q => q.type)).toEqual(['talk', 'pattern', 'collect'])
    expect(route(pearl, initial(pearl))).not.toEqual(route(game, initial(game)))
    const pattern = pearl.quests[1]
    if (pattern.type !== 'pattern') throw Error('Нет морского узора')
    patterns.add(pattern.sequence.join())
    expect(canWin(pearl)).toBe(true)
    expect(map).toMatchObject({ width: 48, height: 48 })
    for (let y = 0; y < map.height; y++) {
      expect(map.tiles[y * map.width]).toBe('w')
      expect(map.tiles[(y + 1) * map.width - 1]).toBe('w')
    }
    expect(game.art).toBe('ocean')
    expect(game.quests.map(q => q.type)).toEqual(['collect', 'deliver', 'talk'])
    expect(game.objects[0].label).toBe('Ракушка')
    expect(game.npcs[0].id).toBe('whale')
    expect(reachable(map, start).size).toBe([...map.tiles].filter(isWalkable).length)
    const isolated = { ...map, tiles: map.tiles.replaceAll('b', 'w') }
    const fromStart = reachable(isolated, start)
    const shell = game.objects[0]
    const whale = game.npcs[0]
    expect(fromStart.has(`${shell.x},${shell.y}`)).toBe(false)
    expect(fromStart.has(`${whale.x},${whale.y}`)).toBe(false)
    expect(reachable(isolated, shell).has(`${whale.x},${whale.y}`)).toBe(false)
    expect(canWin({ ...game, map: isolated })).toBe(false)
    expect(canWin({ ...pearl, map: isolated })).toBe(false)
    expect(canWin({ ...raft, map: isolated })).toBe(false)
    expect(canWin(game)).toBe(true)
    expect(canWin(raft)).toBe(true)
    maps.add(map.tiles)
  }
  expect(maps.size).toBe(20)
  expect(patterns.size).toBeGreaterThan(1)
  expect(() => buildWorld({ ...raftIdea, themeId: 'space', world: 'Космос' }, 'test')).toThrow('GEN_INVALID')
})

it('жемчужина недоступна до диалога и узора, после сброса её нужно найти заново', () => {
  const game = buildWorld(pearlIdea, 'pearl')
  const [pearl] = game.objects
  const first = initial(game)
  const early = { ...first, hero: { ...first.hero, x: pearl.x, y: pearl.y } }
  expect(step(game, early, { type: 'interact' })).toBe(early)
  let state = first
  function approach() {
    const path = route(game, state)
    if (!path?.length) throw Error('Нужен маршрут')
    for (const dir of path) state = step(game, state, { type: 'move', dir })
  }
  approach()
  state = step(game, state, { type: 'interact' })
  for (const _ of game.npcs[0].lines) state = step(game, state, { type: 'choose', i: 0 })
  const pattern = game.quests[1]
  if (pattern.type !== 'pattern') throw Error('Нет узора')
  state = step(game, state, { type: 'interact' })
  for (const input of pattern.sequence) state = step(game, state, { type: 'challenge', input })
  expect(state).toMatchObject({ questIndex: 2, stars: 2, inventory: [] })
  expect(step(game, state, { type: 'interact' })).toBe(state)
  approach()
  state = step(game, state, { type: 'interact' })
  expect(state).toMatchObject({ result: 'win', stars: 3, inventory: ['pearl'] })
  expect(step(game, state, { type: 'reset' })).toEqual(first)
})

it.each([rescueIdea, oceanIdea])('$world: доставка требует нужный предмет и соседнюю клетку, начисляет одну звезду', (request) => {
  const game = buildWorld(request, 'delivery')
  const [collect, delivery] = game.quests
  if (collect.type !== 'collect' || delivery.type !== 'deliver') throw Error('Нет цепочки доставки')
  let state = initial(game)
  const walkToGoal = () => {
    const path = route(game, state)
    if (!path) throw Error('Цель недоступна')
    for (const dir of path) state = step(game, state, { type: 'move', dir })
  }
  walkToGoal()
  state = step(game, state, { type: 'interact' })
  expect(state).toMatchObject({ questIndex: 1, stars: 1, inventory: [delivery.objectId] })
  expect(step(game, state, { type: 'interact' })).toBe(state)
  walkToGoal()
  for (const inventory of [[], ['другой-предмет']]) {
    const withoutItem = { ...state, inventory }
    expect(step(game, withoutItem, { type: 'interact' })).toBe(withoutItem)
  }
  state = step(game, state, { type: 'interact' })
  expect(state).toMatchObject({ questIndex: 2, stars: 2, inventory: [], phase: 'play' })
  state = step(game, state, { type: 'interact' })
  expect(state).toMatchObject({ questIndex: 2, stars: 2, inventory: [], phase: 'dialogue' })
  for (const _ of game.npcs[0].lines) state = step(game, state, { type: 'choose', i: 0 })
  expect(state).toMatchObject({ stars: 3, result: 'win' })
})

it('узор блокирует перемещение, сбрасывает только позицию и даёт одну звезду', () => {
  const game = buildWorld({ ...idea, goal: 'build', mission: 'Зажечь маяк' }, 'pattern')
  const quest = game.quests[1]
  if (quest.type !== 'pattern') throw Error('Нет узора')
  let state = initial(game)
  for (let i = 0; i < 3; i++) {
    const path = route(game, state)
    if (!path) throw Error('Предмет недоступен')
    for (const dir of path) state = step(game, state, { type: 'move', dir })
    state = step(game, state, { type: 'interact' })
  }
  const collected = state
  expect(collected.inventory).toHaveLength(3)
  expect(route(game, collected)).toEqual([])
  expect(step(game, collected, { type: 'challenge', input: quest.sequence[0] })).toBe(collected)
  state = step(game, state, { type: 'interact' })
  expect(state).toMatchObject({ phase: 'challenge', stars: 1 })
  expect(step(game, state, { type: 'move', dir: 'up' })).toBe(state)
  expect(step(game, state, { type: 'challenge', input: -1 })).toBe(state)
  state = step(game, state, { type: 'challenge', input: quest.sequence[0] })
  expect(state.challenge).toEqual({ position: 1, mistake: false })
  state = step(game, state, { type: 'challenge', input: (quest.sequence[1] + 1) % 4 })
  expect(state.challenge).toEqual({ position: 0, mistake: true })
  expect(state.inventory).toBe(collected.inventory)
  expect(state.flags).toBe(collected.flags)
  expect(state.stars).toBe(1)
  const closed = step(game, state, { type: 'close' })
  expect(closed).toMatchObject({ phase: 'play', questIndex: 1, stars: 1 })
  expect(closed.inventory).toBe(collected.inventory)
  state = step(game, closed, { type: 'interact' })
  for (const input of quest.sequence) state = step(game, state, { type: 'challenge', input })
  expect(state).toMatchObject({ phase: 'play', questIndex: 2, stars: 2, progress: 0 })
  expect(state.challenge).toBeUndefined()
  expect(state.inventory).toBe(collected.inventory)
  expect(step(game, state, { type: 'challenge', input: quest.sequence.at(-1) ?? 0 })).toBe(state)
})

it('снимок Леса из прежней сборки по-прежнему доводит автопилот до победы', () => {
  const legacy = GameV3Schema.parse(legacyWorlds[0])
  expect(legacy.quests.map((quest) => quest.type)).not.toContain('pattern')
  expect(canWin(legacy)).toBe(true)
})

it('ходы игрока: препятствие, диалог, три разных находки, трата и единственная победа', () => {
  const game = buildWorld(idea, 'forest')
  let state = initial(game)
  const start = state
  expect(step(game, state, { type: 'interact' })).toBe(start)
  for (let i = 0; i < 6; i++) state = step(game, state, { type: 'move', dir: 'down' })
  expect(step(game, state, { type: 'move', dir: 'down' })).toBe(state)
  state = step(game, state, { type: 'interact' })
  expect(state.phase).toBe('dialogue')
  expect(step(game, state, { type: 'move', dir: 'left' })).toBe(state)
  for (const _ of game.npcs[0].lines) state = step(game, state, { type: 'choose', i: 0 })
  expect(state.stars).toBe(1)
  for (let i = 0; i < 4; i++) {
    const path = route(game, state)
    if (!path) throw Error('Цель недоступна')
    for (const dir of path) state = step(game, state, { type: 'move', dir })
    state = step(game, state, { type: 'interact' })
    expect(step(game, state, { type: 'interact' })).toBe(state)
    expect(state.inventory).toHaveLength(i === 3 ? 0 : i + 1)
  }
  expect(state).toMatchObject({ phase: 'end', stars: 3, result: 'win' })
  expect(step(game, state, { type: 'reset' })).toEqual(start)
})
