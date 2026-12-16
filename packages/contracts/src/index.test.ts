import { it, expect } from 'vitest'
import { GameSchema, LibraryGameSchema, LibrarySchema, RestoreRequestSchema } from './index'

const idea = {
  themeId: 'forest',
  world: 'Лес',
  hero: 'owl' as const,
  heroName: 'Сова',
  goal: 'find' as const,
  mission: 'Найти волшебный орех',
}
const base = {
  schemaVersion: 2,
  idea,
  art: 'forest' as const,
  title: 'Дорога к гнезду',
  endings: { win: 'Победа в лесу!', retry: 'Ещё немного!' },
  scenes: [
    {
      text: 'Совёнок растерялся: три его пера замешались в листьях и ветках у тропы.',
      hint: 'Перья лежат на листьях.',
      items: [
        { id: 'feather' as const, label: 'Перо у тропы', x: 18, y: 28 },
        { id: 'feather' as const, label: 'Перо среди листьев', x: 52, y: 55 },
        { id: 'feather' as const, label: 'Перо у ветки', x: 80, y: 30 },
      ],
      complete: 'Все три пера найдены!',
      skip: 'Пойдём дальше без перьев.',
    },
  ],
}
const choice = {
  text: 'Сцена выбора вторая.',
  hint: 'Подсказка',
  choices: [
    { label: 'Верный ответ', feedback: 'Правильно!', stars: 1 as const },
    { label: 'Неверный ответ', feedback: 'Почти.', stars: 0 as const },
  ],
}
const game = { ...base, scenes: [base.scenes[0], choice, { ...choice, text: 'Сцена выбора третья.' }] }

it('принимает корректную v2-поисковую игру', () => {
  expect(GameSchema.safeParse(game).success).toBe(true)
})

it('отклоняет близкие цели, которые перекрылись бы на 320 px', () => {
  const close = structuredClone(game)
  const items = base.scenes[0].items.map((item, i) => (i === 1 ? { ...item, x: 19, y: 28 } : item))
  close.scenes[0] = { ...base.scenes[0], items }
  expect(GameSchema.safeParse(close).success).toBe(false)
})

it('отклоняет координаты у края (обрезка кнопки 48 px)', () => {
  const edge = structuredClone(game)
  const items = base.scenes[0].items.map((item, i) => (i === 0 ? { ...item, x: 0, y: 0 } : item))
  edge.scenes[0] = { ...base.scenes[0], items }
  expect(GameSchema.safeParse(edge).success).toBe(false)
})

it('принимает строгие контракты библиотеки и отклоняет лишние поля', () => {
  const summary = {
    gameId: '4f97a028-4d48-4bc5-a799-1af5f13b0770',
    title: 'Дорога к гнезду',
    art: 'forest',
    hero: 'owl',
    latestRevision: 3,
    revisionCount: 3,
  }
  expect(LibrarySchema.safeParse({ items: [summary] }).success).toBe(true)
  expect(LibrarySchema.safeParse({ items: [summary], extra: true }).success).toBe(false)
  expect(
    LibraryGameSchema.safeParse({
      ...summary,
      revisions: [1, 2, 3].map((schemaVersion) => ({
        versionId: `00000000-0000-4000-8000-00000000000${schemaVersion}`,
        revision: schemaVersion,
        title: 'Дорога к гнезду',
        schemaVersion,
        source: 'rules',
        publication: null,
      })),
    }).success,
  ).toBe(true)
  expect(RestoreRequestSchema.safeParse({
    requestId: 'b0d0a22a-3a66-41a4-940d-c1ff03c9ce64',
    expectedLatestRevision: 2,
  }).success).toBe(true)
  expect(RestoreRequestSchema.safeParse({
    requestId: 'b0d0a22a-3a66-41a4-940d-c1ff03c9ce64',
    expectedLatestRevision: 0,
  }).success).toBe(false)
})
