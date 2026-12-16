import { z } from 'zod'
import type { GameV3, Point, WorldMap } from '../../../spec/v3'
import type { Idea, Theme } from '../../../spec/v1'
import { IdeaSchema, art, text } from './idea'
import { MoodIdSchema } from './mood'

// Доступные маршруты v3. Каталог «Книги» содержит также цели без игровой карты.
export const worldThemes: readonly Theme[] = [
  { id: 'forest', title: 'Лес', art: 'forest', goals: [
    { id: 'find', label: 'Найти искры' },
    { id: 'build', label: 'Зажечь маяк' },
    { id: 'rescue', label: 'Помочь совёнку вернуться в гнездо' },
  ] },
  { id: 'ocean', title: 'Океан', art: 'ocean', goals: [
    { id: 'rescue', label: 'Помочь китёнку' },
    { id: 'find', label: 'Найти жемчужину' },
    { id: 'build', label: 'Собрать плот' },
  ] },
]

export const compass = { id: 'find', label: 'Найти компас' } as const
export const forestLight = { id: 'find', label: 'Найти лесной огонёк' } as const
export const forestCatch = { id: 'find', label: 'Поймай искру' } as const
export const forestTracks = { id: 'find', label: 'Чей это след?' } as const
export const coralGarden = { id: 'rescue', label: 'Оживи кораллы' } as const
export function extraGoals(themeId: string): Theme['goals'] {
  if (themeId === 'forest') return [forestLight, forestCatch, forestTracks]
  return themeId === 'ocean' ? [coralGarden, compass] : []
}

const aliases: Record<string, readonly string[]> = {
  'Помочь китёнку': ['помочь киту', 'помочь киту вернуться к стае', 'спасти китенка', 'спасти кита'],
  'Помочь совёнку вернуться в гнездо': ['помочь совенку', 'спасти совенка'],
  'Зажечь маяк': ['построить маяк', 'построить лесной маяк'],
  'Собрать плот': ['построить плот'],
  'Найти искры': ['найти три искры', 'собрать искры'],
  [coralGarden.label]: ['оживить кораллы', 'оживляет кораллы', 'оживи кораллы'],
  [compass.label]: ['найти потерянный компас'],
  [forestCatch.label]: ['поймать искру', 'поймай искру', 'догнать искру'],
  [forestTracks.label]: [
    'найти следы',
    'расследовать следы',
    'распутать следы',
    'разгадать следы',
    'выяснить, чей это след',
    'выяснить чей это след',
  ],
}

export function worldMission(themeId: string, mission: string) {
  const theme = worldThemes.find(t => t.id === themeId)
  if (!theme) return
  const fold = (s: string) => s.trim().toLowerCase().replaceAll('ё', 'е')
  const name = fold(mission)
  return [...theme.goals, ...extraGoals(themeId)].find(g =>
    fold(g.label) === name || aliases[g.label]?.includes(name))
}

export function supportsWorld({ themeId, goal, mission }: Idea) {
  return worldMission(themeId, mission)?.id === goal
}

export function supportsArchitecture(idea: Idea) {
  const forest = worldThemes.find((world) => world.id === 'forest')
  return forest !== undefined && idea.themeId === forest.id && idea.world === forest.title &&
    forest.goals.some(({ id, label }) => id === idea.goal && label === idea.mission)
}

const direction = z.enum(['up', 'down', 'left', 'right'])
const worldPoint = z.strictObject({ x: z.int().nonnegative(), y: z.int().nonnegative() })
export const WorldMapSchema = z.strictObject({
  width: z.int().min(24).max(48),
  height: z.int().min(24).max(48),
  tiles: z.string().regex(/^[gpwtrhbf]+$/),
  crossing: z.strictObject({
    pier: worldPoint, launch: worldPoint, mooring: worldPoint, landing: worldPoint,
  }).optional(),
}).refine((map) => map.tiles.length === map.width * map.height)
export const WorldObjectSchema = z.strictObject({
  id: z.string().regex(/^[a-zA-Z0-9_-]{1,48}$/),
  kind: z.enum(['item', 'resource', 'gate', 'sign', 'target', 'sparkle', 'clue']),
  label: text(2, 44),
  x: z.int().nonnegative(),
  y: z.int().nonnegative(),
})
export const WorldNpcSchema = z.strictObject({
  id: z.string().regex(/^[a-zA-Z0-9_-]{1,48}$/),
  name: text(2, 32),
  x: z.int().nonnegative(),
  y: z.int().nonnegative(),
  facing: direction,
  lines: z.array(text(1, 120)).min(1).max(8),
})
const questText = { star: z.union([z.literal(0), z.literal(1)]), text: text(6, 160), hint: text(3, 90) }
const clueMark = z.enum(['footprint', 'tuft', 'tail'])
const investigationClue = z.strictObject({
  objectId: z.string().min(1),
  observation: text(8, 160),
  mark: clueMark,
})
const identificationVariant = z.strictObject({
  id: z.string().regex(/^[a-zA-Z0-9_-]{1,48}$/),
  label: text(2, 44),
  figure: z.enum(['fox', 'cat', 'owl']),
  basedOn: z.string().min(1),
  hint: text(3, 120).optional(),
})
export const WorldQuestSchema = z.discriminatedUnion('type', [
  z.strictObject({ ...questText, type: z.literal('cache'), targetId: z.string().min(1), star: z.literal(0) }),
  z.strictObject({
    ...questText, type: z.literal('fork'), star: z.literal(1),
    npcId: z.string().min(1), objectId: z.string().min(1), beaconId: z.string().min(1),
  }),
  z.strictObject({
    ...questText, type: z.literal('trail'), star: z.literal(1),
    gateId: z.string().min(1), targetId: z.string().min(1),
    beaconEnd: text(4, 130), owlEnd: text(4, 130),
  }),
  z.strictObject({ type: z.literal('voyage'), raftId: z.string().min(1), targetId: z.string().min(1), ...questText }),
  z.strictObject({ type: z.literal('collect'), objectIds: z.array(z.string().min(1)).min(1), ...questText }),
  z.strictObject({ type: z.literal('talk'), npcId: z.string().min(1), ...questText }),
  z.strictObject({ type: z.literal('build'), placeIds: z.array(z.string().min(1)).min(1), needs: z.array(z.strictObject({ objectId: z.string().min(1), count: z.int().positive() })).min(1), ...questText }),
  z.strictObject({ type: z.literal('pattern'), sequence: z.array(z.int().min(0).max(3)).min(3).max(6), ...questText }),
  z.strictObject({ type: z.literal('deliver'), npcId: z.string().min(1), objectId: z.string().min(1), ...questText }),
  z.strictObject({ type: z.literal('escort'), npcId: z.string().min(1), targetId: z.string().min(1), ...questText }),
  z.strictObject({ type: z.literal('maze'), gateIds: z.array(z.string().min(1)).min(1), targetId: z.string().min(1), ...questText }),
  z.strictObject({ type: z.literal('catch'), objectId: z.string().min(1), attempts: z.int().positive(), ...questText }),
  z.strictObject({
    type: z.literal('garden'),
    objectIds: z.array(z.string().min(1)).min(1),
    placeIds: z.array(z.string().min(1)).min(1),
    ...questText,
  }).refine((quest) => quest.objectIds.length === quest.placeIds.length, {
    message: 'Для посадки нужны ресурс и место',
  }),
  z.strictObject({
    type: z.literal('investigate'), star: z.literal(1),
    text: text(6, 160), hint: text(3, 90),
    clues: z.array(investigationClue).length(3).refine((clues) =>
      new Set(clues.map(({ objectId }) => objectId)).size === 3 &&
      new Set(clues.map(({ observation }) => observation)).size === 3 &&
      new Set(clues.map(({ mark }) => mark)).size === 3),
  }),
  z.strictObject({
    type: z.literal('identify'), star: z.literal(1),
    text: text(6, 160), hint: text(3, 90),
    variants: z.array(identificationVariant).min(2).max(4).refine((variants) =>
      new Set(variants.map(({ id }) => id)).size === variants.length &&
      new Set(variants.map(({ label }) => label)).size === variants.length),
    correctId: z.string().min(1),
    explanation: text(8, 160),
  }),
])
export const isWalkable = (tile: string): boolean => ['g', 'p', 'b', 'f'].includes(tile)
export const isWater = (tile: string) => tile === 'w'
export const reachable = (map: WorldMap, from: Point, passable = isWalkable): Set<string> => {
  const found = new Set<string>()
  if (from.x < 0 || from.x >= map.width || from.y < 0 || from.y >= map.height ||
    !passable(map.tiles[from.y * map.width + from.x] ?? '')) return found
  const queue = [from]
  found.add(`${from.x},${from.y}`)
  for (let i = 0; i < queue.length; i++) {
    const point = queue[i]
    for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
      const x = point.x + dx
      const y = point.y + dy
      const key = `${x},${y}`
      if (x >= 0 && x < map.width && y >= 0 && y < map.height &&
        !found.has(key) && passable(map.tiles[y * map.width + x] ?? '')) {
        found.add(key)
        queue.push({ x, y })
      }
    }
  }
  return found
}
export function canAddCache(game: GameV3) {
  return game.quests.length < 8 && game.objects.length < 40 &&
    !game.quests.some(q => q.type === 'cache' || q.type === 'voyage' ||
      q.type === 'garden' || q.type === 'investigate' || q.type === 'identify')
}

export const GameV3Schema = z.strictObject({
  schemaVersion: z.literal(3),
  idea: IdeaSchema,
  art,
  mood: MoodIdSchema.optional(),
  title: text(3, 48),
  intro: text(6, 160),
  winText: text(4, 130),
  map: WorldMapSchema,
  start: worldPoint,
  hero: worldPoint,
  npcs: z.array(WorldNpcSchema).max(12),
  objects: z.array(WorldObjectSchema).min(1).max(40),
  quests: z.array(WorldQuestSchema).min(2).max(8),
}).superRefine((game, ctx) => {
  const { map, start, hero, npcs, objects } = game
  if (map.width > 48 || map.height > 48 || map.tiles.length !== map.width * map.height) return
  const walks = reachable(map, start)
  const key = (p: Point) => `${p.x},${p.y}`
  const unique = (ids: string[]) => ids.length === new Set(ids).size
  const invalid = (message: string) => ctx.addIssue({ code: 'custom', message })
  const entities = [...npcs, ...objects]
  if (!unique(entities.map((o) => o.id))) invalid('Повтор идентификатора')
  const occupied = new Set(entities.map(key))
  if (occupied.size !== entities.length || occupied.has(key(start)) || occupied.has(key(hero)))
    invalid('Клетка уже занята')
  if (!walks.has(key(hero)) || npcs.some((npc) => !walks.has(key(npc)))) invalid('Недоступная клетка героя или NPC')
  const crossing = map.crossing
  const voyage = game.quests.find(q => q.type === 'voyage')
  const island = crossing ? reachable(map, crossing.landing) : new Set<string>()
  if (crossing) {
    const { pier, launch, mooring, landing } = crossing
    const adjacent = (a: Point, b: Point) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y) === 1
    if (game.art !== 'ocean' || !walks.has(key(pier)) || !island.size || walks.has(key(landing))
      || !adjacent(pier, launch) || !adjacent(landing, mooring) || key(launch) === key(mooring)
      || [pier, mooring, landing].some(p => occupied.has(key(p)))
      || !reachable(map, launch, isWater).has(key(mooring)))
      invalid('Нужны два доступных причала на разных берегах и водный путь между ними')
  }
  if (voyage) {
    const [collect, build, last] = game.quests
    const raft = objects.find(o => o.id === voyage.raftId)
    if (!crossing || game.quests.length !== 3 || collect.type !== 'collect' || last !== voyage
      || build.type !== 'build' || build.placeIds.length !== 1 || build.placeIds[0] !== voyage.raftId
      || !raft || key(raft) !== key(crossing.launch) || voyage.raftId === voyage.targetId)
      invalid('Сначала собери плот у первого причала')
  }
  for (const {x,y,id} of objects) {
    const area = id === voyage?.targetId ? island : walks
    if (area === island && !island.has(key({ x, y }))) invalid('Тайник должен быть на острове')
    if (x >= map.width || y >= map.height || ![[0,-1],[0,1],[-1,0],[1,0]].some(([dx,dy]) => area.has(`${x+dx},${y+dy}`)))
      invalid('Нельзя подойти к объекту')
  }
  const kinds = new Map(objects.map((o) => [o.id, o.kind]))
  const cache = game.quests[0]?.type === 'cache' ? game.quests[0] : undefined
  if (game.quests.slice(1).some(q => q.type === 'cache') ||
    (cache && game.quests.some(q => (q.type === 'build' && q.placeIds.includes(cache.targetId)) ||
      (q.type === 'fork' && q.beaconId === cache.targetId) ||
      (q.type === 'trail' && q.targetId === cache.targetId))))
    invalid('Тайник должен быть отдельной целью в начале игры')
  const fork = game.quests.find(q => q.type === 'fork')
  const trail = game.quests.find(q => q.type === 'trail')
  if (fork || trail) {
    const light = game.quests.at(-3)
    const gate = objects.find(o => o.id === trail?.gateId)
    if (game.art !== 'forest' || !fork || !trail || game.quests.length !== (cache ? 4 : 3) ||
      game.quests.at(-2) !== fork || game.quests.at(-1) !== trail ||
      light?.type !== 'collect' || light.star !== 1 || light.objectIds.length !== 1 ||
      light.objectIds[0] !== fork.objectId || kinds.get(fork.beaconId) !== 'target' ||
      fork.beaconId === trail.targetId || !gate || gate.kind !== 'gate' ||
      !walks.has(key(gate)) || trail.beaconEnd === trail.owlEnd)
      invalid('Нужны огонёк, совёнок, маяк, проход и два разных финала')
  }
  const investigation = game.quests.find(q => q.type === 'investigate')
  const identification = game.quests.find(q => q.type === 'identify')
  if (investigation || identification) {
    const [talk, investigate, identify] = game.quests
    if (game.art !== 'forest' || game.quests.length !== 3 ||
      talk?.type !== 'talk' || investigate?.type !== 'investigate' || identify?.type !== 'identify' ||
      game.quests.some(q => q.star !== 1))
      invalid('Нужна лесная цепочка разговор → осмотр улик → выбор владельца')
    if (investigate?.type === 'investigate') {
      for (const clue of investigate.clues) {
        if (kinds.get(clue.objectId) !== 'clue') invalid('Улика должна ссылаться на объект clue')
      }
    }
    if (investigate?.type === 'investigate' && identify?.type === 'identify') {
      const clueIds = new Set(investigate.clues.map(({ objectId }) => objectId))
      const correct = identify.variants.find(({ id }) => id === identify.correctId)
      if (!correct || identify.variants.some(({ basedOn, id, hint }) =>
        !clueIds.has(basedOn) || (id !== identify.correctId && !hint)))
        invalid('Каждая версия должна опираться на улику, а неверная — давать подсказку')
    }
  }
  const gathered = new Set<string>()
  const inventory = new Set<string>()
  for (const q of game.quests) {
    if ('npcId' in q && !npcs.some((npc) => npc.id === q.npcId)) invalid('Нет такого персонажа')
    if ('targetId' in q && kinds.get(q.targetId) !== 'target') invalid('Нет такой цели')
    if ('objectId' in q && !kinds.has(q.objectId)) invalid('Нет такого предмета')
    if (q.type === 'maze' && (!unique(q.gateIds) || q.gateIds.some((id) => kinds.get(id) !== 'gate'))) invalid('Неверные ворота')
    if (q.type === 'collect') {
      for (const id of q.objectIds) {
        if (gathered.has(id) || !['item','resource','sparkle'].includes(kinds.get(id) ?? '')) invalid('Нужны разные предметы')
        gathered.add(id)
        inventory.add(id)
      }
    }
    if (q.type === 'deliver' && !inventory.delete(q.objectId))
      invalid('Собери предмет до доставки')
    if (q.type === 'build') {
      if (!unique(q.placeIds) || q.placeIds.some((id) => kinds.get(id) !== 'target')) invalid('Неверные места сборки')
      for (const need of q.needs) {
        if (need.count !== 1 || !inventory.delete(need.objectId)) invalid('Не хватает ресурсов для сборки')
      }
    }
    if (q.type === 'garden') {
      if (q.objectIds.length !== q.placeIds.length || !unique(q.objectIds) || !unique(q.placeIds))
        invalid('Неверный набор посадок')
      if (q.placeIds.some((id) => kinds.get(id) !== 'target')) invalid('Неверные места посадки')
      for (const id of q.objectIds) {
        if (kinds.get(id) === 'target' || !inventory.delete(id)) invalid('Собери ресурсы для посадки')
      }
    }
  }
})
