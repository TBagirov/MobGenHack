import { expect, it } from 'vitest'
import type { GameV3, WorldQuest } from '@iskra/contracts'
import { CATCH_BOARD_SIZE, initial, step, targets, type WorldState } from './index'

const catchQuest = (attempts = 4): Extract<WorldQuest, { type: 'catch' }> => ({
  type: 'catch', objectId: 'spark', attempts, star: 1,
  text: 'Догони лесную искру', hint: 'Подойди к искре и нажми «Поймать».',
})

function game(attempts = 4): GameV3 {
  return {
    schemaVersion: 3,
    idea: {
      themeId: 'forest', world: 'Лес', hero: 'fox', heroName: 'Лисёнок',
      goal: 'find', mission: 'Поймай искру',
    },
    art: 'forest',
    title: 'Поймай искру',
    intro: 'Лисёнок идёт за искрой.',
    winText: 'Искра поймана!',
    map: { width: 24, height: 24, tiles: 'g'.repeat(24 * 24) },
    start: { x: 0, y: 0 },
    hero: { x: 0, y: 0 },
    npcs: [],
    objects: [{ id: 'spark', kind: 'sparkle', label: 'Лесная искра', x: 4, y: 10 }],
    quests: [catchQuest(attempts)],
  }
}

function nearSpark(game: GameV3): WorldState {
  return { ...initial(game), hero: { x: 5, y: 10, facing: 'left' } }
}

function enterCatch(game: GameV3) {
  const near = nearSpark(game)
  expect(step(game, initial(game), { type: 'interact' })).toEqual(initial(game))
  expect(targets(game, near)).toEqual(game.objects)
  const entered = step(game, near, { type: 'interact' })
  expect(entered).toMatchObject({
    phase: 'challenge',
    catch: {
      hero: { x: 0, y: CATCH_BOARD_SIZE - 1 }, spark: { x: 4, y: 0 }, left: game.quests[0].type === 'catch'
        ? game.quests[0].attempts : 0, pace: 0, escaped: false,
    },
  })
  return { near, entered }
}

it('входит в погоню только рядом с искрой, закрывает её и сбрасывает вместе с игрой', () => {
  const current = game()
  const { near, entered } = enterCatch(current)
  const closed = step(current, entered, { type: 'close' })
  expect(closed).toMatchObject({ phase: 'play', hero: near.hero })
  expect(closed.catch).toBeUndefined()
  expect(step(current, entered, { type: 'reset' })).toEqual(initial(current))
})

it('не тратит попытку о границу и двигает искру только на каждом втором валидном ходе', () => {
  const current = game()
  let state = enterCatch(current).entered
  expect(step(current, state, { type: 'pursuit', dir: 'down' })).toBe(state)
  state = step(current, state, { type: 'pursuit', dir: 'right' })
  expect(state.catch).toMatchObject({ hero: { x: 1, y: 4 }, spark: { x: 4, y: 0 }, left: 3, pace: 1 })
  state = step(current, state, { type: 'pursuit', dir: 'up' })
  expect(state.catch).toMatchObject({ hero: { x: 1, y: 3 }, spark: { x: 4, y: 1 }, left: 2, pace: 0 })
})

it('засчитывает захват ровно один раз и не двигает искру после победы', () => {
  const current = game()
  const state: WorldState = {
    ...enterCatch(current).near,
    phase: 'challenge',
    catch: { hero: { x: 3, y: 4 }, spark: { x: 4, y: 4 }, left: 2, pace: 1, escaped: false },
  }
  const won = step(current, state, { type: 'pursuit', dir: 'right' })
  expect(won).toMatchObject({ phase: 'end', result: 'win', stars: 1 })
  expect(won.catch).toBeUndefined()
  expect(step(current, won, { type: 'pursuit', dir: 'left' })).toBe(won)
})

it('после исчерпания ходов перезапускает только погоню и помечает попытку', () => {
  const current = game(2)
  let state = enterCatch(current).entered
  state = step(current, state, { type: 'pursuit', dir: 'right' })
  state = step(current, state, { type: 'pursuit', dir: 'up' })
  expect(state).toMatchObject({
    phase: 'challenge', stars: 0,
    catch: { hero: { x: 0, y: 4 }, spark: { x: 4, y: 0 }, left: 2, pace: 0, escaped: true },
  })
  state = step(current, state, { type: 'pursuit', dir: 'right' })
  expect(state.catch).toMatchObject({ hero: { x: 1, y: 4 }, left: 1, escaped: false })
})
