import { describe, it, expect } from 'vitest'
import games from '../../../spec/games.json'
import { GameSchema, type GameStep } from '@iskra/contracts'
import { step, initial } from './index'
describe.each(games)('$title', (raw) => {
  const game = GameSchema.parse(raw)
  if (game.schemaVersion === 3) throw Error('games.json — только Книга')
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
    // 4 маршрута после полного поиска (+1 звезда): win при ≥1 верном выборе из 2 → 3 win / 1 retry
    let wins = 0
    for (let path = 0; path < 4; path++) {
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
    expect(wins).toBe(3)
    // пропуск поиска (0 звёзд): win только при обоих верных выборах → 1 win / 3 retry
    wins = 0
    for (let path = 0; path < 4; path++) {
      let s: GameStep = step(game, initial(game), { type: 'skip' })
      s = step(game, s, { type: 'next' })
      for (let i = 0; i < 2; i++) {
        const choice = path & (1 << i) ? 1 : 0
        s = step(game, s, { type: 'pick', choice: choice as 0 | 1 })
        s = step(game, s, { type: 'next' })
      }
      expect(s.phase).toBe('end')
      if (s.phase === 'end' && s.result === 'win') wins++
    }
    expect(wins).toBe(1)
  })

  it('reset возвращает initial(game)', () => {
    const state: GameStep = { phase: 'search', index: 0, stars: 1, found: [0, 1, 2] }
    expect(step(game, state, { type: 'reset' })).toEqual(initial(game))
  })
})

describe('сборочная сцена (формат v2)', () => {
  const game = {
    schemaVersion: 2,
    idea: { themeId: 'forest', world: 'Лес', hero: 'fox', heroName: 'Лисёнок', goal: 'build', mission: 'Построить мостик' },
    art: 'forest',
    title: 'Мост над ручьём',
    scenes: [
      {
        text: 'У ручья лежат доски и бревно. Собери мостик: уложи каждую деталь на своё место.',
        hint: 'Длинная доска ложится на пролёт.',
        pieces: [
          { id: 'plank', label: 'Длинная доска' },
          { id: 'log', label: 'Бревно-опора' },
        ],
        places: [
          { label: 'Пролёт над водой', accepts: 'plank', x: 50, y: 42 },
          { label: 'Опора у берега', accepts: 'log', x: 20, y: 68 },
        ],
        complete: 'Мостик готов! Можно идти дальше.',
        skip: 'Пока без мостика: зверята перейдут по камням.',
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
    endings: { win: 'Мост готов!', retry: 'Ещё немного!' },
  } satisfies import('@iskra/contracts').GameV2

  it('стартует в фазе сборки', () => {
    expect(initial(game)).toEqual({ phase: 'build', index: 0, stars: 0, filled: [] })
  })

  it('верная укладка, неверная/повторная/вне диапазона не меняют состояние', () => {
    let state: GameStep = initial(game)
    expect(step(game, state, { type: 'place', piece: 0, place: 1 })).toBe(state) // неверная пара
    expect(step(game, state, { type: 'place', piece: 5, place: 0 })).toBe(state) // граница
    expect(step(game, state, { type: 'place', piece: 0, place: 5 })).toBe(state) // граница
    state = step(game, state, { type: 'place', piece: 0, place: 0 })
    expect(state).toEqual({ phase: 'build', index: 0, stars: 0, filled: [0] })
    expect(step(game, state, { type: 'place', piece: 0, place: 0 })).toBe(state) // повтор места
    state = step(game, state, { type: 'place', piece: 1, place: 1 })
    expect(state).toEqual({ phase: 'build', index: 0, stars: 1, filled: [0, 1] }) // звезда один раз
    expect(step(game, state, { type: 'place', piece: 0, place: 1 })).toBe(state) // двойная награда невозможна
  })

  it('next до завершения без изменений; после завершения ведёт дальше', () => {
    const partial: GameStep = { phase: 'build', index: 0, stars: 0, filled: [0] }
    expect(step(game, partial, { type: 'next' })).toBe(partial)
    const done: GameStep = { phase: 'build', index: 0, stars: 1, filled: [0, 1] }
    expect(step(game, done, { type: 'next' })).toEqual({ phase: 'choice', index: 1, stars: 1 })
  })

  it('пропуск даёт 0 звёзд, после пропуска place инертен', () => {
    let state: GameStep = initial(game)
    state = step(game, state, { type: 'skip' })
    expect(state).toEqual({ phase: 'buildSkip', index: 0, stars: 0 })
    expect(step(game, state, { type: 'place', piece: 0, place: 0 })).toBe(state)
    expect(step(game, state, { type: 'skip' })).toBe(state)
    expect(step(game, state, { type: 'next' })).toEqual({ phase: 'choice', index: 1, stars: 0 })
  })

  it('маршруты: полная сборка → 3 win / 1 retry, пропуск → 1 win / 3 retry', () => {
    for (const skipped of [false, true]) {
      let wins = 0
      for (let path = 0; path < 4; path++) {
        let s: GameStep = initial(game)
        s = skipped
          ? step(game, s, { type: 'skip' })
          : step(game, step(game, s, { type: 'place', piece: 0, place: 0 }), { type: 'place', piece: 1, place: 1 })
        s = step(game, s, { type: 'next' })
        for (let i = 0; i < 2; i++) {
          const choice = path & (1 << i) ? 1 : 0
          s = step(game, s, { type: 'pick', choice: choice as 0 | 1 })
          s = step(game, s, { type: 'next' })
        }
        expect(s.phase).toBe('end')
        if (s.phase === 'end' && s.result === 'win') wins++
      }
      expect(wins).toBe(skipped ? 1 : 3)
    }
  })

  it('reset из build и buildSkip возвращает initial(game)', () => {
    expect(step(game, { phase: 'build', index: 0, stars: 1, filled: [0, 1] }, { type: 'reset' })).toEqual(initial(game))
    expect(step(game, { phase: 'buildSkip', index: 0, stars: 0 }, { type: 'reset' })).toEqual(initial(game))
  })
})

it('пропуск после завершения интерактива не меняет состояние', () => {
  const searchGame = {
    schemaVersion: 2,
    scenes: [{ items: [{}, {}, {}] }, {}, {}],
  } as unknown as Parameters<typeof step>[0]
  const searchDone: GameStep = { phase: 'search', index: 0, stars: 1, found: [0, 1, 2] }
  expect(step(searchGame, searchDone, { type: 'skip' })).toBe(searchDone)
  const buildGame = {
    schemaVersion: 2,
    scenes: [{ places: [{}, {}] }, {}, {}],
  } as unknown as Parameters<typeof step>[0]
  const buildDone: GameStep = { phase: 'build', index: 0, stars: 1, filled: [0, 1] }
  expect(step(buildGame, buildDone, { type: 'skip' })).toBe(buildDone)
})
