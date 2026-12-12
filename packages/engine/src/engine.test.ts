import { describe, it, expect } from 'vitest'
import games from '../../../spec/games.json'
import { GameSchema, type GameStep } from '@iskra/contracts'
import { step, initial } from './index'
describe.each(games)('$title', (raw) => {
  const game = GameSchema.parse(raw)
  it('отклоняет одинаковые награды и посторонние ключи', () => {
    const copy = structuredClone(game)
    if (copy.schemaVersion !== 1) throw Error('games.json — формат v1')
    const [a, b] = copy.scenes[0].choices
    b.stars = a.stars
    expect(GameSchema.safeParse(copy).success).toBe(false)
    expect(GameSchema.safeParse({ ...game, script: 'x' }).success).toBe(false)
  })
  it('проверяет все восемь маршрутов и повторы нажатий', () => {
    let wins = 0
    for (let path = 0; path < 8; path++) {
      let state: GameStep = initial(game)
      for (let i = 0; i < 3; i++) {
        expect(step(game, state, { type: 'next' })).toBe(state)
        const choice = path & (1 << i) ? 1 : 0
        state = step(game, state, { type: 'pick', choice })
        expect(step(game, state, { type: 'pick', choice })).toBe(state)
        state = step(game, state, { type: 'next' })
      }
      expect(state.phase).toBe('end')
      if (state.phase === 'end' && state.result === 'win') wins++
      expect(step(game, state, { type: 'reset' })).toEqual(initial(game))
    }
    expect(wins).toBe(4)
  })
})

describe('поисковая сцена (формат v2)', () => {
  const game = {
    schemaVersion: 2,
    idea: { themeId: 'forest', world: 'Лес', hero: 'owl', heroName: 'Сова', goal: 'rescue', mission: 'Помочь совёнку вернуться в гнездо' },
    art: 'forest',
    title: 'Дорога к гнезду',
    scenes: [
      {
        text: 'Совёнок растерялся: три его пера замешались в листьях и ветках у тропы. Найди их все.',
        hint: 'Перья лежат на листьях и у веток — осматривай кусты.',
        items: [
          { id: 'feather', label: 'Перо у края тропы', x: 18, y: 28 },
          { id: 'feather', label: 'Перо среди листьев', x: 52, y: 55 },
          { id: 'feather', label: 'Перо у ветки', x: 80, y: 30 },
        ],
        complete: 'Все три пера найдены! Открылся след к гнезду совёнка.',
        skip: 'Ладно, пойдём дальше без перьев — белка всё подсказывает.',
      },
      {
        text: 'Сцена выбора вторая.',
        hint: 'Подсказка вторая.',
        choices: [
          { label: 'Верный ответ', feedback: 'Правильно!', stars: 1 },
          { label: 'Неверный ответ', feedback: 'Почти.', stars: 0 },
        ],
      },
      {
        text: 'Сцена выбора третья.',
        hint: 'Подсказка третья.',
        choices: [
          { label: 'Верный ответ', feedback: 'Правильно!', stars: 1 },
          { label: 'Неверный ответ', feedback: 'Почти.', stars: 0 },
        ],
      },
    ],
    endings: { win: 'Победа.', retry: 'Ещё немного!' },
  } satisfies import('@iskra/contracts').GameV2

  it('стартует в фазе поиска с пустым прогрессом', () => {
    expect(initial(game)).toEqual({ phase: 'search', index: 0, stars: 0, found: [] })
  })

  it('находит предметы, повтор не засчитывается, награда один раз', () => {
    let state: GameStep = initial(game)
    state = step(game, state, { type: 'find', item: 0 })
    expect(state).toEqual({ phase: 'search', index: 0, stars: 0, found: [0] })
    expect(step(game, state, { type: 'find', item: 0 })).toBe(state) // повтор
    expect(step(game, state, { type: 'find', item: -1 })).toBe(state) // граница
    expect(step(game, state, { type: 'find', item: 3 })).toBe(state) // граница
    state = step(game, state, { type: 'find', item: 1 })
    expect(state).toEqual({ phase: 'search', index: 0, stars: 0, found: [0, 1] })
    state = step(game, state, { type: 'find', item: 2 })
    expect(state).toEqual({ phase: 'search', index: 0, stars: 1, found: [0, 1, 2] })
    expect(step(game, state, { type: 'find', item: 0 })).toBe(state) // двойная награда невозможна
  })

  it('next до завершения поиска не меняет состояние', () => {
    const state: GameStep = { phase: 'search', index: 0, stars: 0, found: [0] }
    expect(step(game, state, { type: 'next' })).toBe(state)
  })

  it('пропуск даёт 0 звёзд и не блокирует сюжет', () => {
    let state: GameStep = initial(game)
    state = step(game, state, { type: 'find', item: 0 })
    state = step(game, state, { type: 'skip' })
    expect(state).toEqual({ phase: 'searchSkip', index: 0, stars: 0 })
    expect(step(game, state, { type: 'find', item: 1 })).toBe(state) // после skip — без изменений
    expect(step(game, state, { type: 'skip' })).toBe(state)
    state = step(game, state, { type: 'next' })
    expect(state).toEqual({ phase: 'choice', index: 1, stars: 0 })
  })

  it('после завершения поиска «Дальше» ведёт к следующей сцене, итог при index=2', () => {
    let state: GameStep = initial(game)
    state = step(game, state, { type: 'find', item: 0 })
    state = step(game, state, { type: 'find', item: 1 })
    state = step(game, state, { type: 'find', item: 2 })
    state = step(game, state, { type: 'next' })
    expect(state).toEqual({ phase: 'choice', index: 1, stars: 1 })
    // все 8 маршрутов после полного поиска (+1 звезда): win при ≥1 верном выборе из 2 → 6 win / 2 retry
    let wins = 0
    for (let path = 0; path < 8; path++) {
      let s: GameStep = { phase: 'search', index: 0, stars: 1, found: [0, 1, 2] }
      s = step(game, s, { type: 'next' })
      for (let i = 0; i < 2; i++) {
        const choice = path & (1 << i) ? 1 : 0
        s = step(game, s, { type: 'pick', choice: choice as 0 | 1 })
        s = step(game, s, { type: 'next' })
      }
      expect(s.phase).toBe('end')
      if (s.phase === 'end' && s.result === 'win') wins++
    }
    expect(wins).toBe(6)
  })

  it('reset возвращает initial(game)', () => {
    const state: GameStep = { phase: 'search', index: 0, stars: 1, found: [0, 1, 2] }
    expect(step(game, state, { type: 'reset' })).toEqual(initial(game))
  })
})
