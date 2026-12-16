import { expect, it } from 'vitest'
import {
  extraGoals,
  GameSchema,
  GameV3Schema,
  routeModules,
  worldThemes,
  type Game,
  type Idea,
  type MoodId,
} from '@iskra/contracts'
import { addCache } from './cache'
import { createGenerator } from './index'
import { applyMood, inheritMood } from './mood'
import { canWin } from './pilot'
import { buildRoute } from './route'
import { buildWorld } from './world'

const signal = new AbortController().signal
const v1Idea: Idea = {
  themeId: 'space',
  world: 'Космос',
  hero: 'robot',
  heroName: 'Робот',
  goal: 'find',
  mission: 'Найти звёздную карту',
}
const v2Idea: Idea = {
  themeId: 'forest',
  world: 'Лес',
  hero: 'fox',
  heroName: 'Лисёнок',
  goal: 'rescue',
  mission: 'Помочь совёнку вернуться в гнездо',
}
const v3Idea: Idea = {
  themeId: 'forest',
  world: 'Лес',
  hero: 'fox',
  heroName: 'Лисёнок',
  goal: 'find',
  mission: 'Найти искры',
}

async function gameFixtures(): Promise<Game[]> {
  const generator = createGenerator()
  const v1 = (await generator.build(v1Idea, 'rules', 'mood-v1', signal)).game
  const v2 = (await generator.build(v2Idea, 'rules', 'mood-v2', signal)).game
  const v3 = buildWorld(v3Idea, 'mood-v3')
  return [v1, v2, v3]
}

function withoutMood(game: Game) {
  const { mood: _mood, ...rest } = game
  return rest
}

function expectIndependentCopy(source: unknown, result: unknown, path = 'root') {
  if (source === null || typeof source !== 'object') return
  expect(result, `${path} must be copied`).not.toBe(source)
  expect(typeof result).toBe('object')
  if (Array.isArray(source)) {
    expect(Array.isArray(result)).toBe(true)
    for (const [index, value] of source.entries()) {
      expectIndependentCopy(value, (result as unknown[])[index], `${path}[${index}]`)
    }
    return
  }
  for (const [key, value] of Object.entries(source)) {
    if (key === 'mood') continue
    expectIndependentCopy(value, (result as Record<string, unknown>)[key], `${path}.${key}`)
  }
}

function worldMissions() {
  return worldThemes.flatMap((theme) =>
    [...theme.goals, ...extraGoals(theme.id)].map((goal) => ({
      ...v3Idea,
      themeId: theme.id,
      world: theme.title,
      goal: goal.id,
      mission: goal.label,
    })),
  )
}

it('applyMood меняет только mood в v1, v2 и v3 и возвращает глубоко независимую копию', async () => {
  for (const game of await gameFixtures()) {
    const source = structuredClone(game)
    const result = applyMood(game, 'brave')
    expect(game).toEqual(source)
    expect(result.mood).toBe('brave')
    expect(withoutMood(result)).toEqual(source)
    expectIndependentCopy(game, result)
    expect(GameSchema.parse(result)).toEqual(result)
  }
  expect(() => applyMood(buildWorld(v3Idea, 'invalid-mood'), 'storm' as MoodId)).toThrow()
})

it('inheritMood переносит настроение базы, но не перекрывает явный выбор', async () => {
  const [v1, v2] = await gameFixtures()
  const base = applyMood(v1, 'quiet')
  const inherited = inheritMood(base, v2)
  expect(inherited.mood).toBe('quiet')
  expect(v2.mood).toBeUndefined()

  const explicit = applyMood(v2, 'brave')
  expect(inheritMood(base, explicit).mood).toBe('brave')
  const plainBase = inheritMood(undefined, v2)
  expect('mood' in plainBase).toBe(false)
})

it('сохраняет настроение во всех 11 маршрутах v3, включая следы и кораллы', () => {
  const worlds = worldMissions()
  expect(worlds).toHaveLength(11)
  expect(worlds.map(({ mission }) => mission)).toEqual(
    expect.arrayContaining(['Чей это след?', 'Оживи кораллы']),
  )
  for (const idea of worlds) {
    const original = buildWorld(idea, `mood-${idea.themeId}-${idea.mission}`)
    const mooded = applyMood(original, 'mysterious')
    expect(GameV3Schema.parse(mooded)).toEqual(mooded)
    expect(canWin(mooded)).toBe(true)
    expect(withoutMood(mooded)).toEqual(original)
  }
})

it('routeGame и addCache переносят mood без изменения остальных полей', () => {
  const base = buildWorld(v3Idea, 'mood-route-base')
  const mooded = applyMood(base, 'quiet')
  for (const module of routeModules) {
    const expected = buildRoute(base, module.id)
    const route = buildRoute(mooded, module.id)
    expect(route.mood).toBe('quiet')
    expect(withoutMood(route)).toEqual(withoutMood(expected))
    expect(GameV3Schema.parse(route)).toEqual(route)
    expect(canWin(route)).toBe(true)
  }
  const cached = addCache(mooded)
  expect(cached.mood).toBe('quiet')
  expect(cached.quests[0].type).toBe('cache')
  expect(canWin(GameV3Schema.parse(cached))).toBe(true)
})
