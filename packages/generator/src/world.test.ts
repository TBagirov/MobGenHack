import { expect, it } from 'vitest'
import type { Idea } from '@iskra/contracts'
import { initial, route, step } from '@iskra/engine'
import { buildWorld } from './world'

const idea: Idea = {
  themeId: 'forest', world: 'Лес', hero: 'fox', heroName: 'Лисёнок',
  goal: 'find', mission: 'Найти искры',
}

it('20 разных Лесов: смена цели сохраняет карту и меняет порядок прохождения', () => {
  const maps = new Set<string>()
  for (let i = 0; i < 20; i++) {
    const seed = `seed-${i}`
    const find = buildWorld(idea, seed)
    const build = buildWorld({ ...idea, goal: 'build', mission: 'Зажечь маяк' }, seed)
    expect(build.map).toEqual(find.map)
    expect(build.start).toEqual(find.start)
    expect(find.quests.map((q) => q.type)).toEqual(['talk', 'collect', 'build'])
    expect(build.quests.map((q) => q.type)).toEqual(['collect', 'talk', 'build'])
    maps.add(find.map.tiles)
  }
  expect(maps.size).toBe(20)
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
