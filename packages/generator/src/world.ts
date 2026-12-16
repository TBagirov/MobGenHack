import {
  compass,
  coralGarden,
  forestCatch,
  forestLight,
  forestTracks,
  GameV3Schema,
  reachable,
  supportsWorld,
  worldMission,
  type GameV3,
  type Idea,
  type Point,
  type WorldMap,
  type WorldQuest,
} from '@iskra/contracts'
import { canWin } from './pilot'
import { lightPlan } from './light'
export { canWin } from './pilot'
import { tracksMission } from './tracks'
import ocean from '../worlds/ocean.json' with { type: 'json' }

function seededRandom(seed: string) {
  let hash = 2166136261
  for (const char of seed) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619)
  return function random(n: number) {
    hash = (Math.imul(hash, 1664525) + 1013904223) >>> 0
    return Math.floor((hash / 4294967296) * n)
  }
}

function patternSequence(random: (n: number) => number) {
  const first = random(4)
  return [first, (first + 1 + random(3)) % 4, random(4), random(4)]
}

function forest(seed: string) {
  const random = seededRandom(seed)
  const width = 48
  const height = 48
  const cx = 20 + random(8)
  const cy = 19 + random(10)
  const mirror = random(2) ? 1 : -1
  const point = (dx: number, dy: number) => ({ x: cx + mirror * dx, y: cy + dy })
  const tiles: string[] = []
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const dx = (x - cx) * mirror
      const dy = y - cy
      const river = 3 + Math.round(Math.sin(dy / 3))
      const road = (Math.abs(dx) <= 11 && (dy === 0 || Math.abs(dy) === 7))
        || (Math.abs(dy) <= 7 && [-7, 0, 7].includes(dx))
      const edge = x === 0 || y === 0 || x === width - 1 || y === height - 1
      // Препятствия на разреженной сетке не перекрывают подходы к тропам и мостам.
      const obstacle = x % 2 === 0 && y % 2 === 0 && Math.abs(dx - river) > 2
      if (edge) tiles.push('t')
      else if (dx === river || dx === river + 1) tiles.push(road ? 'b' : 'w')
      else if (road) tiles.push('p')
      else if (obstacle && random(5)) tiles.push(random(5) ? 't' : 'r')
      else tiles.push(random(9) ? 'g' : 'f')
    }
  }
  return { map: { width, height, tiles: tiles.join('') }, point, random }
}

function forestGame(idea: Idea, { map, point, random }: ReturnType<typeof forest>): GameV3 {
  const start = point(0, 0)
  const world = {
    schemaVersion: 3 as const, idea, art: 'forest' as const, map, start, hero: start,
    intro: `${idea.heroName} выходит на поляну. Задача: ${idea.mission}`,
  }
  const owl = { ...point(0, 7), id: 'owl', name: 'Сова Луна', facing: 'up' as const }
  if (worldMission(idea.themeId, idea.mission)?.label === forestLight.label)
    return { ...world, ...lightPlan(point) }
  if (worldMission(idea.themeId, idea.mission)?.label === forestTracks.label)
    return { ...world, ...tracksMission(idea, point, random) }
  if (worldMission(idea.themeId, idea.mission)?.label === forestCatch.label) {
    const flowers = [point(-7, 0), point(-7, -7), point(7, -7)].map<GameV3['objects'][number]>((pos, i) => ({
      ...pos, id: `flower-${i}`, kind: 'sparkle', label: 'Светящийся цветок',
    }))
    const spark = { ...point(7, 0), id: 'spark', kind: 'sparkle' as const, label: 'Лесная искра' }
    return {
      ...world,
      title: 'Поймай искру',
      winText: 'Искра поймана! Лес снова наполнен тёплым светом.',
      npcs: [{ ...owl, lines: [
        `${idea.heroName}, искра вырвалась из фонаря и спряталась в роще.`,
        'Три светящихся цветка покажут след. Затем догони искру!',
      ] }],
      objects: [...flowers, spark],
      quests: [
        {
          type: 'talk', npcId: owl.id, star: 1, text: 'Узнай, где спряталась искра',
          hint: 'Подойди к сове у тропинки и нажми «Действие».',
        },
        {
          type: 'collect', objectIds: flowers.map((flower) => flower.id), star: 1,
          text: 'Собери три светящихся цветка',
          hint: 'Ищи след искры на тропинках. Перейди ручей по мосту.',
        },
        {
          type: 'catch', objectId: spark.id, attempts: 12, star: 1,
          text: 'Догони лесную искру', hint: 'Подойди к искре и нажми «Поймать».',
        },
      ],
    }
  }
  const talk: WorldQuest = {
    type: 'talk', npcId: owl.id, star: 1, text: 'Поговори с совой',
    hint: 'Подойди к сове у тропинки и нажми «Действие».',
  }
  if (idea.goal === 'rescue') {
    const lantern = { ...point(7, -7), id: 'lantern', kind: 'item' as const, label: 'Фонарик' }
    return {
      ...world,
      title: 'Фонарик для совёнка',
      winText: 'Фонарик осветил тропу. Совёнок вернулся в гнездо!',
      npcs: [{ ...owl, lines: [
        'Спасибо за фонарик! Теперь совёнок видит тропу.',
        'Смотри, он уже у гнезда!',
      ] }],
      objects: [lantern],
      quests: [
        { type: 'collect', objectIds: [lantern.id], star: 1, text: 'Найди фонарик',
          hint: 'Ищи фонарик на тропинке за ручьём.' },
        { type: 'deliver', npcId: owl.id, objectId: lantern.id, star: 1, text: 'Отнеси фонарик сове',
          hint: 'Подойди к сове с фонариком и нажми «Передать».' },
        talk,
      ],
    }
  }
  const find = idea.goal === 'find'
  const positions = find
    ? [point(-7, 0), point(-7, -7), point(7, -7)]
    : [point(-7, 7), point(-7, -7), point(7, 7)]
  const objects = positions.map<GameV3['objects'][number]>((pos, i) => ({
    ...pos, id: `part-${i}`, kind: find ? 'item' : 'resource', label: find ? 'Искра' : 'Ветка',
  }))
  const objectIds = objects.map((o) => o.id)
  const collect: WorldQuest = {
    type: 'collect', objectIds, star: 1, text: find ? 'Собери три искры' : 'Собери три ветки',
    hint: 'Ищи сияние на тропинках. Перейди ручей по мосту.',
  }
  const build: WorldQuest = {
    type: 'build', placeIds: ['beacon'], needs: objectIds.map((objectId) => ({ objectId, count: 1 })),
    star: 1, text: find ? 'Верни свет фонарю' : 'Построй лесной маяк',
    hint: 'Встань рядом с основанием и нажми «Действие».',
  }
  const pattern: WorldQuest = {
    type: 'pattern',
    sequence: patternSequence(random),
    star: 1,
    text: 'Повтори узор светлячков',
    hint: 'Нажми «Действие», посмотри на узор и повтори его по порядку.',
  }
  return {
    ...world,
    title: find ? 'Лес потерянных искр' : 'Маяк на опушке',
    winText: find ? 'Фонарь снова сияет! Теперь светлячки найдут путь домой.' : 'Маяк зажёгся! Сова видит дорогу через лес.',
    npcs: [{
      ...owl,
      lines: [
        `${idea.heroName}, как хорошо, что ты здесь!`,
        find ? 'Ветер раскидал искры. Собери их и зажги фонарь за ручьём!' : 'Из этих веток получится отличный маяк. Основание за ручьём!',
      ],
    }],
    objects: [...objects, { ...point(7, 0), id: 'beacon', kind: 'target', label: find ? 'Фонарь' : 'Маяк' }],
    quests: find ? [talk, collect, build] : [collect, pattern, build],
  }
}

function oceanLayout(seed: string) {
  const random = seededRandom(seed)
  const width = 48
  const height = 48
  const tiles = Array<string>(width * height).fill('w')
  // С обеих сторон оставляем место для пролёта в 13 клеток, радиуса 4 и полосы воды.
  const start = { x: 18 + random(12), y: 12 + random(14) }
  const direction = random(2) ? 1 : -1
  const across = 10 + random(4)
  const down = 10 + random(4)
  const point = (dx: number, dy: number) => ({ x: start.x + direction * dx, y: start.y + dy })
  function set(dx: number, dy: number, tile: string) {
    const { x, y } = point(dx, dy)
    tiles[y * width + x] = tile
  }
  // Два настила соединяют центры островов. Песок перекрывает их концы.
  for (let x = 0; x <= across; x++) set(x, 0, 'b')
  for (let y = 0; y <= down; y++) set(across, y, 'b')
  function island(cx: number, cy: number, radius: number) {
    for (let y = -radius; y <= radius; y++) {
      for (let x = -radius; x <= radius; x++) {
        if (x * x + y * y <= radius * radius + 1)
          set(cx + x, cy + y, x === 0 || y === 0 ? 'p' : 'g')
      }
    }
  }
  island(0, 0, 3)
  island(across, 0, 3 + random(2))
  island(across, down, 3)
  set(-2, -1, 't')
  set(1, 2, 't')
  set(across - 1, -2, 'r')
  set(across + 2, 1, 'r')
  set(across - 2, down + 1, 't')
  for (let y = -1; y <= 1; y++) set(across + 3, down + y, 'f')

  // Четвёртый остров и оба причала входят в геометрию всех новых целей.
  island(across - 10, down, 2)
  set(across - 3, down, 'b')
  set(across - 8, down, 'b')
  const crossing = {
    pier: point(across - 3, down), launch: point(across - 4, down),
    mooring: point(across - 7, down), landing: point(across - 8, down),
  }

  return {
    map: { width, height, tiles: tiles.join(''), crossing }, start,
    crossroads: point(across, 0), reef: point(across, -2),
    shallows: point(across + 3, down), facing: direction === 1 ? 'left' as const : 'right' as const,
    raftSites: { planks: point(-2, 1), rope: point(across, -2), sail: point(across, down - 2),
      launch: point(across, down + 4) },
    gardenSites: {
      sprouts: [point(-1, 1), point(across, -2), point(across, down - 2)],
      beds: [point(2, 0), point(across + 1, -1), point(across + 1, down + 1)],
    },
  }
}

const pointKey = (point: Point) => `${point.x},${point.y}`
const distance = (a: Point, b: Point) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y)

function gardenSitesFromMap(map: WorldMap, start: Point, seed: string, blocked: Point[]) {
  const walks = reachable(map, start)
  const blockedKeys = new Set(blocked.map(pointKey))
  const neighbors = [[0, -1], [1, 0], [0, 1], [-1, 0]]
  const candidates = [...walks]
    .map((cell) => {
      const [x, y] = cell.split(',').map(Number)
      return { x, y }
    })
    .filter((point) => {
      const index = point.y * map.width + point.x
      return !blockedKeys.has(pointKey(point)) && ['g', 'p'].includes(map.tiles[index] ?? '') &&
        neighbors.some(([dx, dy]) => walks.has(`${point.x + dx},${point.y + dy}`))
    })
  const random = seededRandom(`garden-${seed}`)
  for (let index = candidates.length - 1; index > 0; index--) {
    const swap = random(index + 1)
    const temporary = candidates[index]
    candidates[index] = candidates[swap]
    candidates[swap] = temporary
  }
  const spaced: Point[] = []
  for (const candidate of candidates) {
    if (spaced.every((point) => distance(point, candidate) > 2)) spaced.push(candidate)
  }
  const selected = [...spaced, ...candidates.filter((point) => !spaced.includes(point))].slice(0, 6)
  if (selected.length < 6) throw Error('GEN_INVALID')
  return { sprouts: selected.slice(0, 3), beds: selected.slice(3) }
}

function oceanGame(idea: Idea, seed: string, baseMap?: WorldMap): GameV3 {
  const layout = oceanLayout(seed)
  const { start, crossroads, reef, shallows, facing, raftSites, gardenSites } = layout
  const map = baseMap ?? layout.map
  const world = {
    schemaVersion: 3 as const, idea, art: 'ocean' as const, start, hero: start, map,
    intro: `${idea.heroName} на островах. Задача: ${idea.mission}`,
  }
  const whale = { ...shallows, id: 'whale', name: ocean.name, facing }
  const mission = worldMission(idea.themeId, idea.mission)
  if (mission?.label === compass.label) {
    const plan = ocean.compass
    const item = { ...reef, id: 'compass', kind: 'item' as const, label: plan.item }
    return {
      ...world, title: plan.title, winText: plan.winText,
      objects: [item], npcs: [{ ...whale, lines: plan.lines }],
      quests: [
        { type: 'collect', objectIds: [item.id], star: 1, ...plan.collect },
        { type: 'deliver', objectId: item.id, npcId: whale.id, star: 1, ...plan.deliver },
        { type: 'talk', npcId: whale.id, star: 1, ...plan.talk },
      ],
    }
  }
  if (mission?.label === coralGarden.label) {
    const plan = ocean.garden
    const crossing = map.crossing
    const blocked = crossing
      ? [start, shallows, crossing.pier, crossing.launch, crossing.mooring, crossing.landing]
      : [start, shallows]
    const sites = baseMap === undefined
      ? gardenSites
      : gardenSitesFromMap(map, start, seed, blocked)
    const sprouts = sites.sprouts.map<GameV3['objects'][number]>((pos, index) => ({
      ...pos,
      id: `coral-sprout-${index}`,
      kind: 'resource',
      label: plan.sprout,
    }))
    const beds = sites.beds.map<GameV3['objects'][number]>((pos, index) => ({
      ...pos,
      id: `coral-bed-${index}`,
      kind: 'target',
      label: plan.bed,
    }))
    const objectIds = sprouts.map((object) => object.id)
    return {
      ...world,
      title: plan.title,
      winText: plan.winText,
      objects: [...sprouts, ...beds],
      npcs: [{ ...whale, lines: plan.lines }],
      quests: [
        { type: 'talk', npcId: whale.id, star: 1, ...plan.talk },
        { type: 'collect', objectIds, star: 1, ...plan.collect },
        {
          type: 'garden',
          objectIds,
          placeIds: beds.map((object) => object.id),
          star: 1,
          ...plan.garden,
        },
      ],
    }
  }
  if (idea.goal === 'build') {
    const build = ocean.build
    const materials = (['planks', 'rope', 'sail'] as const).map((part) => ({
      ...raftSites[part], id: `raft-${part}`, kind: 'resource' as const, label: build.materials[part],
    }))
    const crossing = map.crossing
    const raft = { ...(crossing?.launch ?? raftSites.launch), id: 'raft', kind: 'target' as const, label: build.place }
    const chest = crossing && {
      ...crossing.landing,
      x: crossing.landing.x + 2 * (crossing.landing.x - crossing.mooring.x),
      id: 'chest', kind: 'target' as const, label: 'Тайник',
    }
    return {
      ...world, title: build.title, winText: chest ? build.treasure : build.winText,
      objects: [...materials, raft, ...(chest ? [chest] : [])], npcs: [{ ...whale, lines: build.lines }],
      quests: [
        { type: 'collect', objectIds: materials.map((part) => part.id), star: 1, ...build.collect },
        { type: 'build', placeIds: [raft.id],
          needs: materials.map(({ id }) => ({ objectId: id, count: 1 })), star: 1, ...build.build },
        chest ? { type: 'voyage', raftId: raft.id, targetId: chest.id, star: 1, ...build.voyage }
          : { type: 'talk', npcId: whale.id, star: 1, ...build.talk },
      ],
    }
  }
  if (idea.goal === 'find') {
    const find = ocean.find
    const pearl = { ...reef, id: 'pearl', kind: 'item' as const, label: find.item }
    const sequence = patternSequence(seededRandom(`waves-${seed}`))
    return {
      ...world, title: find.title, winText: find.winText,
      objects: [pearl], npcs: [{ ...whale, lines: find.lines }],
      quests: [
        { type: 'talk', npcId: whale.id, star: 1, ...find.talk },
        { type: 'pattern', sequence, star: 1, ...find.pattern },
        { type: 'collect', objectIds: [pearl.id], star: 1, ...find.collect },
      ],
    }
  }
  const shell = { ...crossroads, id: 'shell', kind: 'item' as const, label: ocean.item }
  return {
    ...world,
    title: ocean.title, winText: ocean.winText, objects: [shell], npcs: [{ ...whale, lines: ocean.lines }],
    quests: [
      { type: 'collect', objectIds: [shell.id], star: 1, ...ocean.collect },
      { type: 'deliver', objectId: shell.id, npcId: whale.id, star: 1, ...ocean.deliver },
      { type: 'talk', npcId: whale.id, star: 1, ...ocean.talk },
    ],
  }
}

export function buildWorld(idea: Idea, seed: string, baseMap?: WorldMap): GameV3 {
  if (!supportsWorld(idea)) throw Error('GEN_INVALID')
  const game = GameV3Schema.parse(idea.themeId === 'ocean'
    ? oceanGame(idea, seed, baseMap) : forestGame(idea, forest(seed)))
  if (!canWin(game)) throw Error('GEN_INVALID')
  return game
}
