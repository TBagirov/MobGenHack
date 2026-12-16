import {
  canBuildRoute,
  GameV3Schema,
  isWalkable,
  reachable,
  ROUTE_WORKSHOP_TARGET_ID,
  routeModules,
  type GameV3,
  type Point,
  type RouteModule,
  type RouteModuleId,
  type WorldObject,
  type WorldQuest,
} from '@iskra/contracts'
import { canWin } from './pilot'

type RoutePositions = {
  readonly owl: Point
  readonly routeStar: Point
  readonly moduleObjects: readonly Point[]
}

const pointKey = ({ x, y }: Point) => `${x},${y}`
const samePoint = (a: Point, b: Point) => a.x === b.x && a.y === b.y

function moduleById(id: RouteModuleId): RouteModule {
  const module = routeModules.find((item) => item.id === id)
  if (!module) throw Error('GEN_INVALID')
  return module
}

function routeObjects(module: RouteModule, positions: RoutePositions): WorldObject[] {
  const routeStar: WorldObject = {
    ...positions.routeStar,
    id: 'route-star',
    kind: 'sparkle',
    label: 'Звезда маршрута',
  }
  if (module.id === 'pattern') return [routeStar]
  if (module.id === 'gift') {
    const [gift] = positions.moduleObjects
    if (!gift) throw Error('GEN_INVALID')
    return [routeStar, { ...gift, id: 'route-gift', kind: 'item', label: 'Подарок сове' }]
  }
  const [first, second, target] = positions.moduleObjects
  if (!first || !second || !target) throw Error('GEN_INVALID')
  return [
    routeStar,
    { ...first, id: 'route-branches', kind: 'resource', label: 'Ветка' },
    { ...second, id: 'route-leaves', kind: 'resource', label: 'Лист' },
    { ...target, id: ROUTE_WORKSHOP_TARGET_ID, kind: 'target', label: 'Лесной маяк' },
  ]
}

function routeQuests(module: RouteModule): WorldQuest[] {
  const opening: WorldQuest = {
    type: 'talk',
    npcId: 'route-owl',
    star: 1,
    text: 'Поговори с совой',
    hint: 'Подойди к сове на поляне и нажми «Действие».',
  }
  let middle: WorldQuest[]
  if (module.id === 'pattern') {
    middle = [{
      type: 'pattern',
      sequence: [0, 2, 1, 3],
      star: 1,
      text: module.actions[0] ?? 'Повтори узор светлячков',
      hint: 'Нажми «Действие», посмотри на узор и повтори его по порядку.',
    }]
  } else if (module.id === 'gift') {
    middle = [
      {
        type: 'collect',
        objectIds: ['route-gift'],
        star: 0,
        text: module.actions[0] ?? 'Найди подарок для совы',
        hint: 'Ищи подарок на лесной поляне. Перейди ручей по мосту.',
      },
      {
        type: 'deliver',
        npcId: 'route-owl',
        objectId: 'route-gift',
        star: 1,
        text: module.actions[1] ?? 'Отнеси подарок сове',
        hint: 'Подойди к сове с подарком и нажми «Передать».',
      },
    ]
  } else {
    middle = [
      {
        type: 'collect',
        objectIds: ['route-branches', 'route-leaves'],
        star: 0,
        text: module.actions[0] ?? 'Собери ветки и листья',
        hint: 'Ищи ветку и лист на тропинках. Перейди ручей по мосту.',
      },
      {
        type: 'build',
        placeIds: [ROUTE_WORKSHOP_TARGET_ID],
        needs: [
          { objectId: 'route-branches', count: 1 },
          { objectId: 'route-leaves', count: 1 },
        ],
        star: 1,
        text: module.actions[1] ?? 'Построй лесной маяк',
        hint: 'Встань рядом с местом сборки и нажми «Действие».',
      },
    ]
  }
  const finale: WorldQuest = {
    type: 'collect',
    objectIds: ['route-star'],
    star: 1,
    text: 'Собери звезду маршрута',
    hint: 'Найди звезду в конце выбранного маршрута.',
  }
  return [opening, ...middle, finale]
}

function routeGame(base: GameV3, module: RouteModule, positions: RoutePositions): GameV3 {
  return {
    schemaVersion: 3,
    idea: base.idea,
    art: base.art,
    ...(base.mood ? { mood: base.mood } : {}),
    title: `Маршрут: ${module.title}`,
    intro: `${base.idea.heroName} собирает новый путь через лес. Выбери свою середину маршрута.`,
    winText: 'Звезда маршрута найдена! Новый путь через лес открыт.',
    map: base.map,
    start: base.start,
    hero: base.hero,
    npcs: [{
      ...positions.owl,
      id: 'route-owl',
      name: 'Сова Луна',
      facing: 'down',
      lines: [
        `${base.idea.heroName}, карта останется прежней, а путь будет новым.`,
        'Начни с разговора, выбери середину и найди звезду маршрута.',
      ],
    }],
    objects: routeObjects(module, positions),
    quests: routeQuests(module),
  }
}

function reachableCandidates(base: GameV3): Point[] {
  const area = reachable(base.map, base.start)
  const neighbors = [[0, -1], [0, 1], [-1, 0], [1, 0]] as const
  const cells = [...area]
    .map((key) => {
      const [x, y] = key.split(',').map(Number)
      return { x, y }
    })
    .filter((point) => isWalkable(base.map.tiles[point.y * base.map.width + point.x] ?? ''))
    .filter((point) => !samePoint(point, base.start) && !samePoint(point, base.hero))
    .filter((point) => neighbors.some(([dx, dy]) => area.has(`${point.x + dx},${point.y + dy}`)))
    .sort((a, b) =>
      Math.abs(a.x - base.start.x) + Math.abs(a.y - base.start.y) -
        Math.abs(b.x - base.start.x) - Math.abs(b.y - base.start.y) ||
      a.y - b.y || a.x - b.x)
  return cells
}

export function buildRoute(base: GameV3, moduleId: RouteModuleId): GameV3 {
  if (!canBuildRoute(base)) throw Error('GEN_INVALID')
  const module = moduleById(moduleId)
  const cells = reachableCandidates(base)
  const moduleObjectCount = module.id === 'pattern' ? 0 : module.id === 'gift' ? 1 : 3
  if (cells.length < moduleObjectCount + 2) throw Error('GEN_INVALID')
  const routeStar = cells[0]
  const moduleObjects = Array.from(
    { length: moduleObjectCount },
    (_, index) => cells[cells.length - 1 - index],
  )
  const reserved = new Set([
    pointKey(routeStar),
    ...moduleObjects.map(pointKey),
  ])
  const owlOptions = cells.filter((point) => !reserved.has(pointKey(point)))
  for (const owl of owlOptions) {
    const parsed = GameV3Schema.safeParse(routeGame(base, module, {
      owl,
      routeStar,
      moduleObjects,
    }))
    if (parsed.success && canWin(parsed.data)) return parsed.data
  }
  throw Error('GEN_INVALID')
}

export function routeModuleIds() {
  return routeModules.map((module) => module.id)
}
