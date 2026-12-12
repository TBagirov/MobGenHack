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
