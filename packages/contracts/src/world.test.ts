import { expect, it } from 'vitest'
import examples from '../../../spec/worlds.json'
import { extraGoals, GameV3Schema, reachable, worldMission } from './index'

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
