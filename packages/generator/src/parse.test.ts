import { expect, it } from 'vitest'
import { createGenerator } from './index'

const gen = createGenerator()

it.each([
  ['В долине туманов кот ищет звёздный ключ', 'Долина туманов', 'Найти звёздный ключ'],
  ['Кот ищет лунный камень в саду', 'Сад', 'Найти лунный камень'],
  ['Кот ищет колокол в городе облаков', 'Город облаков', 'Найти колокол'],
])('сохраняет явно названный авторский мир: %s', (phrase, world, mission) => {
  const parsed = gen.parse(phrase)
  expect(parsed.idea).toMatchObject({ themeId: 'custom', world, mission, hero: 'cat' })
  expect(parsed.needsReview).toBe(true)
})

it('канонизирует распознанную фразу о следах без лишнего подтверждения', () => {
  expect(gen.parse('Кот распутывает следы в лесу')).toEqual({
    idea: {
      themeId: 'forest', world: 'Лес', hero: 'cat', heroName: 'Кот',
      goal: 'find', mission: 'Чей это след?',
    },
    needsReview: false,
  })
})

it('не подменяет неизвестную цель расследованием', () => {
  const parsed = gen.parse('Кот ищет летающий замок в лесу')
  expect(parsed.idea.mission).toBe('Найти летающий замок')
  expect(parsed.needsReview).toBe(true)
})

it.each([
  ['Робот чинит заевшую дверцу в мастерской', 'workshop', 'rescue', 'Починить заевшую дверцу'],
  ['Кот ищет жемчужину на рифе', 'ocean', 'find', 'Найти жемчужину'],
  ['В океане кот ищет жемчужину', 'ocean', 'find', 'Найти жемчужину'],
  ['Кот собирает плот в океане', 'ocean', 'build', 'Собрать плот'],
  [
    'Лисёнок помогает совёнку вернуться в гнездо в лесу',
    'forest',
    'rescue',
    'Помочь совёнку вернуться в гнездо',
  ],
])('отделяет место от цели: %s', (phrase, themeId, goal, mission) => {
  expect(gen.parse(phrase)).toMatchObject({
    idea: { themeId, goal, mission },
    needsReview: false,
  })
})

it('узнаёт короткие цели Океана и сохраняет явно заданный мир', () => {
  expect(gen.parse('Найти жемчужину').idea).toMatchObject({ themeId: 'ocean', goal: 'find' })
  expect(gen.parse('Собрать плот').idea).toMatchObject({ themeId: 'ocean', goal: 'build' })
  expect(gen.parse('Кот ищет жемчужину в лесу').idea.themeId).toBe('forest')
  expect(gen.parse('Кот собирает плот в лесу').idea.themeId).toBe('forest')
})

it('не принимает название места за имя героя при отсутствии героя', () => {
  const parsed = gen.parse('В мастерской облаков найти звёздный ключ')
  expect(parsed.idea).toMatchObject({ world: 'Мастерская облаков', heroName: 'Кот' })
  expect(parsed.needsReview).toBe(true)
})

it.each([
  'Кот хочет поймать искру в лесу',
  'Кот, поймай искру в лесу',
  'Кот хочет догнать искру в лесу',
])('канонизирует погоню за искрой: %s', (phrase) => {
  expect(gen.parse(phrase)).toMatchObject({
    idea: { themeId: 'forest', goal: 'find', mission: 'Поймай искру' },
    needsReview: false,
  })
})

it.each([
  'Кот оживляет кораллы в океане',
  'Кот хочет оживить кораллы в океане',
  'Кот, оживи кораллы в океане',
])('канонизирует океанский сад: %s', (phrase) => {
  expect(gen.parse(phrase)).toMatchObject({
    idea: { themeId: 'ocean', goal: 'rescue', mission: 'Оживи кораллы' },
    needsReview: false,
  })
})

it('не превращает оживление неизвестного объекта или кораллы в лесу в готовую миссию', () => {
  expect(gen.parse('Кот оживляет цветы в океане')).toMatchObject({
    idea: { themeId: 'ocean', mission: 'Оживить цветы' },
    needsReview: true,
  })
  expect(gen.parse('Кот оживляет кораллы в лесу')).toMatchObject({
    idea: { themeId: 'forest' },
    needsReview: true,
  })
})
