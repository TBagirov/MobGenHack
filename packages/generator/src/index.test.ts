import { it, expect } from 'vitest'
import { createGenerator } from './index'
const gen = createGenerator()
it('собирает все планы из файлов тем', async () => {
  const titles = new Set()
  for (const theme of gen.themes())
    for (const goal of theme.goals) {
      const { game } = await gen.build(
        {
          themeId: theme.id,
          world: theme.title,
          hero: 'fox',
          heroName: 'Лисёнок',
          goal: goal.id,
          mission: goal.label,
        },
        'rules',
        'a',
        new AbortController().signal,
      )
      titles.add(game.title)
    }
  expect(titles.size).toBeGreaterThanOrEqual(12)
})
it('распознаёт мир, героя и цель', () => {
  expect(gen.parse('В космосе робот строит лунный маяк').idea).toMatchObject({
    hero: 'robot',
    themeId: 'space',
    goal: 'build',
    mission: 'Построить лунный маяк',
  })
})

it.each([
  'Лисёнок ищет жемчуг в лесу',
  'Кот строит мост из нот',
  'Сова ищет лёд',
  'Кот ищет колокол в облаках',
])('принимает свободную цель %s', async (phrase) => {
  const { idea } = gen.parse(phrase)
  const { game } = await gen.build(idea, 'rules', 'a', new AbortController().signal)
  expect(game.idea).toEqual(idea)
  expect(game.scenes).toHaveLength(3)
})

it('сохраняет свободное имя, материал и задачу', async () => {
  const { idea, needsReview } = gen.parse('Пусть барсук соберёт мост из нот')
  expect(needsReview).toBe(true)
  expect(idea).toMatchObject({ heroName: 'Барсук', goal: 'build', mission: 'Собрать мост из нот' })
  const { game } = await gen.build(idea, 'rules', 'a', new AbortController().signal)
  expect(game.scenes[0].text).toContain('ноты')
  expect(game.scenes[2].text).toContain('берегами')
})
it('учитывает букву ё и не путает совёнка с героем', () => {
  expect(gen.parse('В лесу лисенок помогает совенку вернуться в гнездо.').idea).toMatchObject({
    hero: 'fox',
    themeId: 'forest',
    mission: 'Помочь совёнку вернуться в гнездо',
  })
})
it('для поиска и постройки меняются хотя бы две задачи при том же герое', async () => {
  const make = async (phrase: string) =>
    (await gen.build(gen.parse(phrase).idea, 'rules', 'a', new AbortController().signal)).game
  const a = await make('Робот ищет звёздную карту в космосе')
  const b = await make('Робот строит лунный маяк в космосе')
  expect(
    a.scenes.filter(
      (s, i) => s.text !== b.scenes[i].text && s.choices[0].label !== b.scenes[i].choices[0].label,
    ).length,
  ).toBeGreaterThanOrEqual(2)
})

it('предлагает исправление падежа только для известной цели и просит его проверить', () => {
  const result = gen.parse('Сова ищет, жемчужина, в океане.')
  expect(result.idea.mission).toBe('Найти жемчужину')
  expect(result.needsReview).toBe(true)
  expect(gen.parse('Кот ищет жемчужная корона в океане').idea.mission).toBe(
    'Найти жемчужная корона',
  )
})
