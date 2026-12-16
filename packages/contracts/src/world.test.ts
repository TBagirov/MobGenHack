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
