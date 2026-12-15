import { GameV3Schema, type Idea } from '@iskra/contracts'
import { initial, route, step, targets, type WorldState } from '@iskra/engine'
import { expect, it } from 'vitest'
import { buildWorld, canWin } from './world'

const idea: Idea = {
  themeId: 'forest', world: 'Лес', hero: 'cat', heroName: 'Кот',
  goal: 'find', mission: 'Найти лесной огонёк',
}

it('выбор расходует один огонёк, открывает мост или ведёт спутника к гнезду', () => {
  const game = buildWorld(idea, 'fork')
  const first = initial(game)
  const interact = (s: WorldState) => step(game, s, { type: 'interact' })
  function walk(s: WorldState) {
    const path = route(game, s)
    if (!path) throw Error('Нет маршрута')
    return path.reduce((current, dir) => step(game, current, { type: 'move', dir }), s)
  }
  const collected = interact(walk(first))
  const dialogue = interact(walk(collected))
  expect(dialogue).toMatchObject({ phase: 'dialogue', inventory: ['light'], stars: 1 })
  expect(step(game, dialogue, { type: 'choose', i: 2 })).toBe(dialogue)
  expect(interact(step(game, dialogue, { type: 'close' }))).toEqual(dialogue)
  const endings = new Set<string | undefined>()
  for (const i of [0, 1]) {
    const chosen = step(game, dialogue, { type: 'choose', i })
    expect(chosen.stars).toBe(1)
    expect(step(game, chosen, { type: 'choose', i: 1 - i })).toBe(chosen)
    expect(targets(game, chosen)[0].id).toBe(i ? 'owlet' : 'beacon')
    const lit = interact(walk(chosen))
    expect(lit).toMatchObject({ inventory: [], stars: 2 })
    expect(interact(lit)).toBe(lit)
    expect(targets(game, lit)[0].id).toBe(i ? 'nest' : 'bridge')
    const arrived = walk(lit)
    if (i) {
      expect(lit.flags.bridge).toBeUndefined()
      expect(arrived.follower).not.toEqual(lit.follower)
      const owl = arrived.follower
      if (!owl) throw Error('Совёнок потерялся')
      expect(Math.abs(owl.x - arrived.hero.x) + Math.abs(owl.y - arrived.hero.y)).toBe(1)
    } else {
      expect(lit.flags).toMatchObject({ bridge: true, beacon: true })
      expect(lit.follower).toBeUndefined()
      const gate = targets(game, lit)[0]
      expect(arrived.hero).toMatchObject({ x: gate.x, y: gate.y })
      const closed = { ...lit, flags: { ...lit.flags, bridge: false } }
      const path = route(game, lit)
      if (!path) throw Error('Нет пути к воротам')
      const blocked = path.reduce((s: WorldState, dir) => step(game, s, { type: 'move', dir }), closed)
      expect(blocked.hero).not.toEqual(arrived.hero)
    }
    const win = interact(arrived)
    expect(win).toMatchObject({ result: 'win', stars: 3 })
    expect(win.ending).toBeTruthy()
    endings.add(win.ending)
    expect(interact(win)).toBe(win)
    expect(step(game, win, { type: 'reset' })).toEqual(first)
  }
  expect(endings.size).toBe(2)
})

it('автопилот не принимает победу у маяка за доказательство пути к гнезду', () => {
  for (let i = 0; i < 20; i++) {
    const seed = `fork-${i}`
    const game = buildWorld(idea, seed)
    expect(game.map).toEqual(buildWorld({ ...idea, mission: 'Найти искры' }, seed).map)
    expect(canWin(game)).toBe(true)
    const nest = game.objects.find(o => o.id === 'nest')
    if (!nest) throw Error('Нет гнезда')
    const cells = [...game.map.tiles]
    for (const delta of [1, -1, game.map.width, -game.map.width])
      cells[nest.y * game.map.width + nest.x + delta] = 'w'
    const broken = { ...game, map: { ...game.map, tiles: cells.join('') } }
    expect(GameV3Schema.safeParse(broken).success).toBe(false)
    expect(canWin(broken)).toBe(false)
  }
})
