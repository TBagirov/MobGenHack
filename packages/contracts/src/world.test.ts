import { expect, it } from 'vitest'
import examples from '../../../spec/worlds.json'
import {
  canAddCache,
  coralGarden,
  extraGoals,
  GameV3Schema,
  reachable,
  worldMission,
  WorldQuestSchema,
} from './index'

const sample = () => GameV3Schema.parse(examples[0])

function tracksSample() {
  const game = sample()
  const [first, second, third] = game.objects
  if (!first || !second || !third) throw Error('Нужны три объекта')
  game.objects = [
    { ...first, id: 'track-footprint', kind: 'clue', label: 'След на тропе' },
    { ...second, id: 'track-tuft', kind: 'clue', label: 'Клочок на ветке' },
    { ...third, id: 'track-tail', kind: 'clue', label: 'Отметка у травы' },
  ]
  game.quests = [
    {
      type: 'talk', npcId: 'owl', star: 1, text: 'Поговори с совой',
      hint: 'Подойди к сове и нажми «Поговорить».',
    },
    {
      type: 'investigate', star: 1, text: 'Осмотри три улики', hint: 'Ищи три разные улики.',
      clues: [
        { objectId: 'track-footprint', mark: 'footprint', observation: 'На тропе видны отпечатки лап.' },
        { objectId: 'track-tuft', mark: 'tuft', observation: 'На ветке застрял клочок шерсти.' },
        { objectId: 'track-tail', mark: 'tail', observation: 'В траве остался след хвоста.' },
      ],
    },
    {
      type: 'identify', star: 1, text: 'Выясни владельца следа', hint: 'Открой полевой блокнот.',
      correctId: 'track-fox', explanation: 'Это был лис.',
      variants: [
        { id: 'track-fox', label: 'Лис', figure: 'fox', basedOn: 'track-tail' },
        { id: 'track-cat', label: 'Кот', figure: 'cat', basedOn: 'track-footprint',
          hint: 'У кота круглые отпечатки без когтей.' },
        { id: 'track-owl', label: 'Сова', figure: 'owl', basedOn: 'track-tuft',
          hint: 'У совы перья в пестринках.' },
      ],
    },
  ]
  return game
}

it('принимает предмет у берега и отклоняет тот же предмет в кольце воды', () => {
  const game = sample()
  const { x, y } = game.objects[0]
  const cells = [...game.map.tiles]
  const index = y * game.map.width + x
  cells[index + 1] = 'w'
  game.map.tiles = cells.join('')
  expect(GameV3Schema.safeParse(game).success).toBe(true)
  for (const offset of [-1, game.map.width, -game.map.width]) cells[index + offset] = 'w'
  game.map.tiles = cells.join('')
  expect(GameV3Schema.safeParse(game).success).toBe(false)
})

it('требует три разных существующих предмета и не разрешает строить до сбора', () => {
  const game = sample()
  const collect = game.quests.find((q) => q.type === 'collect')
  if (!collect) throw Error('В примере нужен сбор')
  const original = collect.objectIds
  for (const id of ['absent', original[0]]) {
    collect.objectIds = [original[0], original[1], id]
    expect(GameV3Schema.safeParse(game).success).toBe(false)
  }
  collect.objectIds = original
  game.quests.reverse()
  expect(GameV3Schema.safeParse(game).success).toBe(false)
})

it('отклоняет занятый старт, повтор ID и наложение персонажей', () => {
  const game = sample()
  const npc = game.npcs[0]
  expect(GameV3Schema.safeParse({ ...game, start: { x: npc.x, y: npc.y } }).success).toBe(false)
  expect(GameV3Schema.safeParse({ ...game, npcs: [npc, { ...npc, id: 'guest' }] }).success).toBe(false)
  game.objects[1].id = game.objects[0].id
  expect(GameV3Schema.safeParse(game).success).toBe(false)
})

it('доставка требует сбор раньше и расходует предмет только один раз', () => {
  const game = sample()
  const deliver = {
    type: 'deliver', objectId: game.objects[0].id, npcId: game.npcs[0].id,
    text: 'Передай ветку сове', hint: 'Подойди к сове', star: 1,
  } as const
  const collect = game.quests[1]
  expect(GameV3Schema.safeParse({ ...game, quests: [collect, deliver] }).success).toBe(true)
  expect(GameV3Schema.safeParse({ ...game, quests: [deliver, collect] }).success).toBe(false)
  expect(GameV3Schema.safeParse({ ...game, quests: [collect, deliver, deliver] }).success).toBe(false)
  expect(GameV3Schema.safeParse({ ...game, quests: [collect, deliver, game.quests[2]] }).success).toBe(false)
})

it('обход не перепрыгивает на другую строку или по диагонали, мост проходим', () => {
  const map = { width: 3, height: 2, tiles: 'gbfgww' }
  expect(reachable(map, { x: 2, y: 0 }).size).toBe(4)
  expect(reachable({ ...map, tiles: 'gwfgww' }, { x: 2, y: 0 })).toEqual(new Set(['2,0']))
})

it('регистрирует «Поймай искру» среди лесных целей и узнаёт её формулировки', () => {
  expect(extraGoals('forest')).toContainEqual({ id: 'find', label: 'Поймай искру' })
  for (const phrase of ['Поймай искру', 'поймать искру', 'догнать искру'])
    expect(worldMission('forest', phrase)).toEqual({ id: 'find', label: 'Поймай искру' })
  expect(worldMission('ocean', 'Поймай искру')).toBeUndefined()
})

it('регистрирует расследование только в Лесу и распознаёт его формулировки', () => {
  expect(extraGoals('forest')).toContainEqual({ id: 'find', label: 'Чей это след?' })
  for (const phrase of [
    'Чей это след?', 'найти следы', 'расследовать следы', 'распутать следы',
    'разгадать следы', 'выяснить, чей это след',
  ])
    expect(worldMission('forest', phrase)).toEqual({ id: 'find', label: 'Чей это след?' })
  expect(worldMission('ocean', 'Чей это след?')).toBeUndefined()
})

it('принимает полную цепочку расследования и не меняет прежние снимки', () => {
  const game = tracksSample()
  expect(GameV3Schema.safeParse(game).success).toBe(true)
  expect(GameV3Schema.parse(examples[0]).quests.map(({ type }) => type)).toEqual([
    'talk', 'collect', 'build',
  ])
  expect(canAddCache(game)).toBe(false)
})

it('отклоняет неполную цепочку, неверные ссылки и неверные версии без подсказки', () => {
  const game = tracksSample()
  const identify = game.quests[2]
  const investigate = game.quests[1]
  if (identify?.type !== 'identify' || investigate?.type !== 'investigate') throw Error('Нужна цепочка')
  expect(GameV3Schema.safeParse({ ...game, quests: game.quests.slice(0, 2) }).success).toBe(false)
  expect(GameV3Schema.safeParse({ ...game, quests: [game.quests[0], investigate, {
    ...identify, star: 0,
  }] }).success).toBe(false)
  expect(GameV3Schema.safeParse({ ...game, quests: [game.quests[0], {
    ...investigate,
    clues: [investigate.clues[0], investigate.clues[0], investigate.clues[2]],
  }, identify] }).success).toBe(false)
  expect(GameV3Schema.safeParse({ ...game, objects: game.objects.map((object, index) =>
    index === 0 ? { ...object, kind: 'item' as const } : object) }).success).toBe(false)
  expect(GameV3Schema.safeParse({ ...game, quests: [game.quests[0], investigate, {
    ...identify, variants: identify.variants.map((variant) =>
      variant.id === 'track-cat' ? { ...variant, hint: undefined } : variant),
  }] }).success).toBe(false)
  expect(GameV3Schema.safeParse({ ...game, quests: [game.quests[0], investigate, {
    ...identify, correctId: 'missing',
  }] }).success).toBe(false)
})

function gardenSample() {
  const objects = [
    ...[2, 4, 6].map((x, index) => ({
      id: `coral-sprout-${index}`,
      kind: 'resource' as const,
      label: 'Коралловый росток',
      x,
      y: 2,
    })),
    ...[2, 4, 6].map((x, index) => ({
      id: `coral-bed-${index}`,
      kind: 'target' as const,
      label: 'Коралловая грядка',
      x,
      y: 4,
    })),
  ]
  return GameV3Schema.parse({
    schemaVersion: 3,
    idea: {
      themeId: 'ocean',
      world: 'Океан',
      hero: 'cat',
      heroName: 'Кот',
      goal: 'rescue',
      mission: coralGarden.label,
    },
    art: 'ocean',
    title: coralGarden.label,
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
        text: coralGarden.label,
        hint: 'Посади ростки в пустые грядки.',
      },
    ],
  })
}

it('принимает посадку трёх собранных ростков и запрещает тайник поверх сада', () => {
  const game = gardenSample()
  expect(WorldQuestSchema.safeParse(game.quests[1]).success).toBe(true)
  expect(GameV3Schema.safeParse(game).success).toBe(true)
  expect(canAddCache(game)).toBe(false)
})

it('отклоняет неполные, повторные и недособранные наборы для посадки', () => {
  const mismatch = gardenSample()
  const mismatchGarden = mismatch.quests[1]
  if (mismatchGarden.type !== 'garden') throw Error('Нужна посадка')
  mismatchGarden.placeIds = mismatchGarden.placeIds.slice(0, 2)
  expect(WorldQuestSchema.safeParse(mismatchGarden).success).toBe(false)
  expect(GameV3Schema.safeParse(mismatch).success).toBe(false)

  const duplicate = gardenSample()
  const duplicateGarden = duplicate.quests[1]
  if (duplicateGarden.type !== 'garden') throw Error('Нужна посадка')
  duplicateGarden.objectIds[1] = duplicateGarden.objectIds[0]
  expect(GameV3Schema.safeParse(duplicate).success).toBe(false)

  const wrongPlace = gardenSample()
  wrongPlace.objects[3].kind = 'resource'
  expect(GameV3Schema.safeParse(wrongPlace).success).toBe(false)

  const early = gardenSample()
  early.quests.reverse()
  expect(GameV3Schema.safeParse(early).success).toBe(false)
})

it('регистрирует «Оживи кораллы» среди океанских целей и узнаёт её формулировки', () => {
  expect(extraGoals('ocean')).toContainEqual(coralGarden)
  for (const phrase of ['Оживи кораллы', 'Оживить кораллы', 'Оживляет кораллы'])
    expect(worldMission('ocean', phrase)).toEqual(coralGarden)
  expect(worldMission('forest', 'Оживи кораллы')).toBeUndefined()
})
