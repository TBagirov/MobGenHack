import { expect, it } from 'vitest'
import { coralGarden, GameV3Schema, type Idea, isWalkable, reachable } from '@iskra/contracts'
import { initial, route, step } from '@iskra/engine'
import legacyWorlds from '../../../spec/worlds.json'
import { buildWorld, canWin } from './world'

const idea: Idea = {
  themeId: 'forest', world: 'Лес', hero: 'fox', heroName: 'Лисёнок',
  goal: 'find', mission: 'Найти искры',
}
const rescueIdea: Idea = { ...idea, goal: 'rescue', mission: 'Помочь совёнку вернуться в гнездо' }
const catchIdea: Idea = { ...idea, goal: 'find', mission: 'Поймай искру' }
const tracksIdea: Idea = { ...idea, goal: 'find', mission: 'Чей это след?' }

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

it('20 разных Лесов: погоня за искрой проходима, сохраняет карту и имеет три задания', () => {
  for (let i = 0; i < 20; i++) {
    const seed = `seed-${i}`
    const find = buildWorld(idea, seed)
    const game = buildWorld(catchIdea, seed)
    expect(game.map).toEqual(find.map)
    expect(game.start).toEqual(find.start)
    expect(game.quests.map((q) => q.type)).toEqual(['talk', 'collect', 'catch'])
    expect(game.objects.map((o) => o.label)).toEqual([
      'Светящийся цветок', 'Светящийся цветок', 'Светящийся цветок', 'Лесная искра',
    ])
    const quest = game.quests.at(-1)
    if (quest?.type !== 'catch') throw Error('Нет погони за искрой')
    expect(quest.attempts).toBe(12)
    expect(canWin(game)).toBe(true)
    const impossible = { ...game, quests: [...game.quests.slice(0, -1), { ...quest, attempts: 1 }] }
    expect(canWin(impossible)).toBe(false)
  }
})

it('20 разных Лесов: расследование детерминировано, проходимо и опирается на три улики', () => {
  const cases = new Set<string>()
  const orders = new Set<string>()
  for (let index = 0; index < 20; index += 1) {
    const seed = `tracks-${index}`
    const find = buildWorld(idea, seed)
    const game = buildWorld(tracksIdea, seed)
    expect(buildWorld(tracksIdea, seed)).toEqual(game)
    expect(game.map).toEqual(find.map)
    expect(game.start).toEqual(find.start)
    expect(game.quests.map(({ type }) => type)).toEqual(['talk', 'investigate', 'identify'])
    const investigated = game.quests[1]
    const identify = game.quests[2]
    if (investigated?.type !== 'investigate' || identify?.type !== 'identify') throw Error('Нет расследования')
    expect(investigated.clues).toHaveLength(3)
    expect(new Set(investigated.clues.map(({ objectId }) => objectId)).size).toBe(3)
    expect(new Set(investigated.clues.map(({ mark }) => mark)).size).toBe(3)
    const clueIds = investigated.clues.map(({ objectId }) => objectId)
    expect(game.objects.filter(({ kind }) => kind === 'clue').map(({ id }) => id)).toEqual(clueIds)
    expect(identify.variants).toHaveLength(3)
    expect(identify.variants.every(({ basedOn }) => clueIds.includes(basedOn))).toBe(true)
    expect(identify.variants.every(({ id, hint }) => id === identify.correctId || Boolean(hint))).toBe(true)
    const correct = identify.variants.find(({ id }) => id === identify.correctId)
    if (!correct) throw Error('Нет верной версии')
    const basis = investigated.clues.find(({ objectId }) => objectId === correct.basedOn)
    const object = game.objects.find(({ id }) => id === basis?.objectId)
    expect(correct.basedOn).toBe('track-tail')
    expect(object?.kind).toBe('clue')
    expect(game.winText).toContain(correct.label.toLowerCase())
    expect(canWin(game)).toBe(true)
    cases.add(correct.id)
    orders.add(identify.variants.map(({ id }) => id).join(','))
  }
  expect(cases.size).toBeGreaterThan(1)
  expect(orders.size).toBeGreaterThan(1)
})

const oceanIdea = { ...rescueIdea, themeId: 'ocean', world: 'Океан', mission: 'Помочь китёнку' }
const pearlIdea: Idea = { ...oceanIdea, goal: 'find', mission: 'Найти жемчужину' }
const raftIdea: Idea = { ...oceanIdea, goal: 'build', mission: 'Собрать плот' }
const coralIdea: Idea = { ...oceanIdea, mission: coralGarden.label }
it('20 Океанов: четыре цели проходимы, меняются маршрут и задания, острова сохраняются', () => {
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
    expect(raft.quests.map(q => q.type)).toEqual(['collect', 'build', 'voyage'])
    const compass = buildWorld({ ...pearlIdea, mission: 'Найти компас' }, seed)
    expect(compass.map).toEqual(map)
    expect(canWin(compass)).toBe(true)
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
    if (!map.crossing) throw Error('Нет переправы')
    const island = reachable(map, map.crossing.landing)
    expect(island.size + reachable(map, start).size).toBe([...map.tiles].filter(isWalkable).length)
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

it('20 Океанов: сад из трёх ростков и грядок детерминирован, достижим и сходится автопилотом', () => {
  for (let i = 0; i < 20; i++) {
    const seed = `seed-${i}`
    const base = buildWorld(oceanIdea, seed)
    const game = GameV3Schema.parse(buildWorld(coralIdea, seed))
    expect(buildWorld(coralIdea, seed)).toEqual(game)
    expect(game.map).toEqual(base.map)
    expect(game.start).toEqual(base.start)
    expect(game.hero).toEqual(base.hero)
    expect(game.quests.map((quest) => quest.type)).toEqual(['talk', 'collect', 'garden'])
    expect(game.objects.filter((object) => object.kind === 'resource')).toHaveLength(3)
    expect(game.objects.filter((object) => object.kind === 'target')).toHaveLength(3)
    expect(game.objects.map((object) => object.id)).toEqual([
      'coral-sprout-0',
      'coral-sprout-1',
      'coral-sprout-2',
      'coral-bed-0',
      'coral-bed-1',
      'coral-bed-2',
    ])
    const cells = new Set(game.objects.map((object) => `${object.x},${object.y}`))
    expect(cells.size).toBe(6)
    const blocked = new Set([game.hero, ...game.npcs].map((point) => `${point.x},${point.y}`))
    const walks = reachable(game.map, game.start)
    for (const object of game.objects) {
      const key = `${object.x},${object.y}`
      expect(walks.has(key)).toBe(true)
      expect(blocked.has(key)).toBe(false)
      expect(game.map.tiles[object.y * game.map.width + object.x]).toMatch(/[gp]/)
    }
    expect(canWin(game)).toBe(true)
    const disconnected = { ...game.map, tiles: game.map.tiles.replaceAll('b', 'w') }
    expect(canWin({ ...game, map: disconnected })).toBe(false)

    const pearl = buildWorld(pearlIdea, seed)
    const edited = buildWorld(coralIdea, seed, pearl.map)
    expect(edited.map).toEqual(pearl.map)
    expect(buildWorld(coralIdea, seed, edited.map)).toEqual(edited)
    expect(canWin(edited)).toBe(true)
  }
})

it('сад расходует ростки по одному, показывает три победы грядок и даёт звезду на третьей', () => {
  const game = buildWorld(coralIdea, 'coral-flow')
  const garden = game.quests[2]
  if (garden.type !== 'garden') throw Error('Нет задания сада')
  let state = initial(game)
  const approach = () => {
    const path = route(game, state)
    if (!path) throw Error('Цель недоступна')
    for (const dir of path) state = step(game, state, { type: 'move', dir })
  }
  approach()
  state = step(game, state, { type: 'interact' })
  while (state.phase === 'dialogue')
    state = step(game, state, { type: 'choose', i: 0 })
  for (let i = 0; i < 3; i++) {
    approach()
    state = step(game, state, { type: 'interact' })
    expect(state.inventory).toHaveLength(i + 1)
  }
  expect(state).toMatchObject({ questIndex: 2, stars: 2, progress: 0, phase: 'play' })
  for (let planted = 0; planted < 3; planted++) {
    const before = new Set(Object.entries(state.flags).filter(([, value]) => value).map(([id]) => id))
    approach()
    state = step(game, state, { type: 'interact' })
    expect(state.progress).toBe(planted + 1)
    expect(state.inventory).toHaveLength(2 - planted)
    expect(garden.placeIds.filter((id) => state.flags[id] && !before.has(id))).toHaveLength(1)
    if (planted < 2) expect(state.phase).toBe('play')
  }
  expect(state).toMatchObject({ phase: 'end', result: 'win', stars: 3, progress: 3, inventory: [] })
  expect(step(game, state, { type: 'interact' })).toBe(state)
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

it('снимок плота до переправы и его правки сохраняют карту и разговор', () => {
  const legacy = GameV3Schema.parse(legacyWorlds[1])
  expect(legacy.map.crossing).toBeUndefined()
  expect(canWin(legacy)).toBe(true)
  const edited = buildWorld(pearlIdea, 'legacy-raft', legacy.map)
  expect(edited.map).toEqual(legacy.map)
  expect(buildWorld(legacy.idea, 'legacy-raft', edited.map)).toEqual(legacy)
})

it('переправа отклоняет тайник на старте, отрезанный причал и сухопутный обход', () => {
  const game = buildWorld(raftIdea, 'strait')
  const c = game.map.crossing
  if (!c) throw Error('Нет переправы')
  const chest = game.objects.find(o => o.id === 'chest')
  if (!chest) throw Error('Нет тайника')
  const moved = { ...game, objects: game.objects.map(o => o === chest ? { ...o, x: game.start.x + 1, y: game.start.y } : o) }
  expect(GameV3Schema.safeParse(moved).success).toBe(false)
  expect(canWin(moved)).toBe(false)
  const dir = Math.sign(c.mooring.x - c.launch.x)
  for (const tile of ['r', 'b']) {
    const cells = [...game.map.tiles]
    const i = c.launch.y * game.map.width + c.launch.x
    if (tile === 'r') {
      for (const delta of [dir, game.map.width, -game.map.width]) cells[i + delta] = tile
    } else {
      for (let dx = -1; dx <= 4; dx++) cells[i + game.map.width + dir * dx] = tile
    }
    const broken = { ...game, map: { ...game.map, tiles: cells.join('') } }
    expect(GameV3Schema.safeParse(broken).success).toBe(false)
    if (tile === 'r') expect(canWin(broken)).toBe(false)
  }
  const q = game.quests[2]
  expect(GameV3Schema.safeParse({ ...game, quests: [...game.quests.slice(0, 2), { ...q, raftId: 'chest' }] }).success).toBe(false)
})

it.each(['west', 'east', 'bay'])('управление плотом, возврат, сброс и награда · %s', seed => {
  const game = buildWorld(raftIdea, seed)
  const c = game.map.crossing
  if (!c) throw Error('Нет причалов')
  const first = initial(game)
  let state = first
  function approach() {
    const path = route(game, state)
    if (!path) throw Error('Нет пути')
    for (const dir of path) state = step(game, state, { type: 'move', dir })
  }
  function interact() { state = step(game, state, { type: 'interact' }) }
  for (let i = 0; i < 3; i++) { approach(); interact() }
  approach()
  expect(state.hero).toMatchObject(c.pier)
  const forward = c.launch.x > c.pier.x ? 'right' : 'left'
  const back = forward === 'right' ? 'left' : 'right'
  expect(step(game, state, { type: 'move', dir: forward })).toBe(state)
  interact()
  expect(state).toMatchObject({ stars: 2, inventory: [], flags: { raft: true } })
  expect(step(game, state, { type: 'move', dir: forward })).toBe(state)
  const built = state
  interact()
  expect(state.hero).toMatchObject(c.launch)
  expect(step(game, state, { type: 'move', dir: back })).toBe(state)
  expect(step(game, state, { type: 'interact' })).toBe(state)
  state = step(game, state, { type: 'move', dir: 'up' })
  expect(state.hero.y).toBe(c.launch.y - 1)
  expect(step(game, state, { type: 'reset' })).toEqual(first)
  state = step(game, state, { type: 'returnToPier' })
  expect(state).toMatchObject({ stars: 2, hero: c.pier, flags: built.flags })
  interact()
  approach()
  expect(state.hero).toMatchObject(c.mooring)
  expect(step(game, state, { type: 'move', dir: forward })).toBe(state)
  interact()
  expect(state).toMatchObject({ hero: c.landing, raft: 'landed', stars: 2 })
  expect(step(game, state, { type: 'move', dir: back })).toBe(state)
  approach()
  interact()
  expect(state).toMatchObject({ stars: 3, result: 'win', flags: { chest: true } })
  expect(step(game, state, { type: 'interact' })).toBe(state)
  expect(step(game, state, { type: 'reset' })).toEqual(first)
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
