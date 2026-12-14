import { it, expect } from 'vitest'
import { GameSchema } from '@iskra/contracts'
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
  if (game.schemaVersion === 3) throw Error('Ожидалась Книга')
  expect(game.scenes).toHaveLength(3)
})

it('сохраняет свободное имя, материал и задачу', async () => {
  const { idea, needsReview } = gen.parse('Пусть барсук соберёт мост из нот')
  expect(needsReview).toBe(true)
  expect(idea).toMatchObject({ heroName: 'Барсук', goal: 'build', mission: 'Собрать мост из нот' })
  const { game } = await gen.build(idea, 'rules', 'a', new AbortController().signal)
  if (game.schemaVersion === 3) throw Error('Ожидалась Книга')
  expect(game.scenes[0].text).toContain('мост из нот') // материал процитирован в первой сцене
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
  if (a.schemaVersion === 3 || b.schemaVersion === 3) throw Error('Ожидалась Книга')
  expect(
    a.scenes.filter(
      (s, i) =>
        s.text !== b.scenes[i].text &&
        'choices' in s &&
        'choices' in b.scenes[i] &&
        s.choices[0].label !== (b.scenes[i] as { choices: { label: string }[] }).choices[0].label,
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

it('история про совёнка — формат v2 с поисковой сценой первой', async () => {
  const idea = gen.parse('Лисёнок помогает совёнку вернуться в гнездо в лесу').idea
  const { game } = await gen.build(idea, 'rules', 'a', new AbortController().signal)
  expect(game.schemaVersion).toBe(2)
  if (game.schemaVersion !== 2) throw Error('Ожидался поиск')
  const first = game.scenes[0]
  expect('items' in first).toBe(true)
  if ('items' in first) {
    expect(first.items).toHaveLength(3)
    expect(first.items.every((i) => i.id === 'feather')).toBe(true)
    expect(first.items.every((i) => i.x >= 0 && i.x <= 100 && i.y >= 0 && i.y <= 100)).toBe(true)
    expect(first.complete.length).toBeGreaterThanOrEqual(3)
    expect(first.skip.length).toBeGreaterThanOrEqual(3)
  }
  expect('choices' in game.scenes[1]).toBe(true)
  expect('choices' in game.scenes[2]).toBe(true)
})

it('остальные планы — без поисковых сцен (schemaVersion 1)', async () => {
  const cases = [
    'Белка ищет волшебный орех в лесу',
    'Робот строит лунный маяк в космосе',
    'Кот ищет звёздную карту в космосе',
  ]
  for (const phrase of cases) {
    const idea = gen.parse(phrase).idea
    const { game } = await gen.build(idea, 'rules', 'a', new AbortController().signal)
    expect(game.schemaVersion).toBe(1)
    if (game.schemaVersion !== 1) throw Error('Ожидалась история')
    expect(game.scenes.every((s) => 'choices' in s)).toBe(true)
  }
})

it('схема поисковой сцены строгая: id из списка, координаты в границах, лишние ключи', () => {
  const source = async () =>
    (await gen.build(gen.parse('Лисёнок помогает совёнку вернуться в гнездо в лесу').idea, 'rules', 'a', new AbortController().signal)).game
  return source().then((game) => {
    if (game.schemaVersion !== 2 || !('items' in game.scenes[0])) throw Error('нужна поисковая сцена')
    const valid = structuredClone(game)
    expect(GameSchema.safeParse(valid).success).toBe(true)
    const badId = structuredClone(game)
    ;(badId.scenes[0] as { items: { id: string }[] }).items[0].id = 'external-image'
    expect(GameSchema.safeParse(badId).success).toBe(false)
    const badXY = structuredClone(game)
    ;(badXY.scenes[0] as { items: { x: number }[] }).items[0].x = 101
    expect(GameSchema.safeParse(badXY).success).toBe(false)
    const extra = structuredClone(game) as { scenes: { items: object[] }[] } & Record<string, unknown>
    Object.assign(extra.scenes[0].items[0], { url: 'https://example.invalid/p.png' })
    expect(GameSchema.safeParse(extra).success).toBe(false)
  })
})

it('план «Построить мостик» — v2 со сборочной сценой первой', async () => {
  const idea = gen.parse('Лисёнок строит мостик в лесу').idea
  const { game } = await gen.build(idea, 'rules', 'a', new AbortController().signal)
  expect(game.schemaVersion).toBe(2)
  if (game.schemaVersion !== 2) throw Error('Ожидалась сборка')
  const first = game.scenes[0]
  expect('pieces' in first).toBe(true)
  if ('pieces' in first) {
    expect(first.pieces.length).toBeGreaterThanOrEqual(2)
    expect(first.places.length).toBeGreaterThanOrEqual(2)
    for (const place of first.places) {
      expect(place.x).toBeGreaterThanOrEqual(0)
      expect(place.x).toBeLessThanOrEqual(100)
      expect(first.pieces.some((piece) => piece.id === place.accepts)).toBe(true)
    }
    expect(first.complete.length).toBeGreaterThanOrEqual(3)
    expect(first.skip.length).toBeGreaterThanOrEqual(3)
  }
  expect('choices' in game.scenes[1]).toBe(true)
})

it('смена только мира меняет минимум два задания для разных пар миров и целей', async () => {
  const base = gen.parse('Кот ищет жемчужину в океане').idea
  const pairs = [
    ['Лес', 'Космос'],
    ['Луг', 'Лёд'],
    ['АБВ', 'ВБА'],
    ['Мир?', 'Мир!'],
    ['?Мир', '!Мир'],
    ['Небесный город', 'Долина волшебных фонарей'],
  ]
  const goals = ['find', 'rescue', 'build'] as const
  const missions = { find: 'Найти жемчужину', rescue: 'Спасти котёнка', build: 'Построить мостик' }
  const make = async (world: string, goal: (typeof goals)[number]) =>
    (
      await gen.build(
        { ...base, themeId: 'custom', world, goal, mission: missions[goal] },
        'rules',
        'a',
        new AbortController().signal,
      )
    ).game
  for (const goal of goals)
    for (const [a, b] of pairs) {
      const ga = await make(a, goal)
      const gb = await make(b, goal)
      if (ga.schemaVersion === 3 || gb.schemaVersion === 3) throw Error('Ожидалась Книга')
      const diff = ga.scenes.filter((scene, i) => {
        const other = gb.scenes[i]
        const answers = (s: typeof scene) =>
          'choices' in s ? s.choices.map((c) => c.label).sort().join('|') : s.text
        return scene.text !== other.text && answers(scene) !== answers(other)
      }).length
      expect(diff, `${goal}: ${a} vs ${b}`).toBeGreaterThanOrEqual(2)
    }
})
it('собственный мир и предмет отражены в действиях и итоге', async () => {
  const base = gen.parse('Кот ищет звёздный ключ').idea
  const idea = { ...base, themeId: 'custom', world: 'Мастерская облаков', mission: 'Найти звёздный ключ' }
  const { game } = await gen.build(idea, 'rules', 'a', new AbortController().signal)
  if (game.schemaVersion === 3) throw Error('Ожидалась Книга')
  const texts = JSON.stringify(game.scenes)
  expect(texts).toContain('Мастерская облаков')
  expect(texts).toContain('ключ')
  expect(game.endings.win).toContain('ключ')
})
