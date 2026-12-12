import { describe, it, expect } from 'vitest'
import games from '../../../spec/games.json'
import { GameSchema, type GameStep } from '@iskra/contracts'
import { step, initial } from './index'
describe.each(games)('$title', (raw) => {
  const game = GameSchema.parse(raw)
  it('отклоняет одинаковые награды и посторонние ключи', () => {
    const copy = structuredClone(game)
    const [a, b] = copy.scenes[0].choices
    b.stars = a.stars
    expect(GameSchema.safeParse(copy).success).toBe(false)
    expect(GameSchema.safeParse({ ...game, script: 'x' }).success).toBe(false)
  })
  it('проверяет все восемь маршрутов и повторы нажатий', () => {
    let wins = 0
    for (let path = 0; path < 8; path++) {
      let state: GameStep = initial()
      for (let i = 0; i < 3; i++) {
        expect(step(game, state, { type: 'next' })).toBe(state)
        const choice = path & (1 << i) ? 1 : 0
        state = step(game, state, { type: 'pick', choice })
        expect(step(game, state, { type: 'pick', choice })).toBe(state)
        state = step(game, state, { type: 'next' })
      }
      expect(state.phase).toBe('end')
      if (state.phase === 'end' && state.result === 'win') wins++
      expect(step(game, state, { type: 'reset' })).toEqual(initial())
    }
    expect(wins).toBe(4)
  })
})
