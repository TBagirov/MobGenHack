import { expect, it } from 'vitest'
import games from '../../../spec/games.json'
import worlds from '../../../spec/worlds.json'
import {
  GameSchema,
  GenerationRequestSchema,
  MoodEditSchema,
  MoodIdSchema,
  moodPresets,
} from './index'
import type { MoodId } from '../../../spec/v1'

const v1 = games[0]
const v2 = {
  ...v1,
  schemaVersion: 2,
  art: 'forest',
  idea: {
    themeId: 'forest',
    world: 'Лес',
    hero: 'fox',
    heroName: 'Лисёнок',
    goal: 'rescue',
    mission: 'Помочь совёнку вернуться в гнездо',
  },
  scenes: [
    {
      text: 'На поляне рассыпаны детали мостика.',
      hint: 'Возьми деталь и выбери подходящее место.',
      pieces: [
        { id: 'plank', label: 'Доска' },
        { id: 'log', label: 'Бревно' },
      ],
      places: [
        { label: 'Левый берег', accepts: 'plank', x: 20, y: 30 },
        { label: 'Правый берег', accepts: 'log', x: 70, y: 70 },
      ],
      complete: 'Мостик готов.',
      skip: 'Можно продолжить и без мостика.',
    },
    v1.scenes[1],
    v1.scenes[2],
  ],
}
const v3 = worlds[0]
const requestId = '00000000-0000-4000-8000-000000000001'
const baseVersionId = '00000000-0000-4000-8000-000000000002'

it.each([
  ['v1', v1],
  ['v2', v2],
  ['v3', v3],
] as const)('оставляет прежний снимок %s без поля mood', (_name, fixture) => {
  const parsed = GameSchema.parse(fixture)
  expect('mood' in parsed).toBe(false)
})

it.each([
  ['v1', v1],
  ['v2', v2],
  ['v3', v3],
] as const)('принимает все закрытые настроения в снимке %s', (_name, fixture) => {
  for (const preset of moodPresets) {
    expect(GameSchema.parse({ ...fixture, mood: preset.id }).mood).toBe(preset.id)
  }
  expect(GameSchema.safeParse({ ...fixture, mood: 'storm' }).success).toBe(false)
})

it('держит единый закрытый каталог подач и схемы', () => {
  expect(MoodIdSchema.options).toEqual(['quiet', 'brave', 'mysterious'])
  expect(moodPresets.map(({ id }) => id)).toEqual(MoodIdSchema.options)
  expect(new Set(moodPresets.map(({ title }) => title)).size).toBe(moodPresets.length)
  expect(new Set(moodPresets.map(({ narrator }) => narrator)).size).toBe(moodPresets.length)
  for (const preset of moodPresets) {
    expect(preset.title).not.toBe('')
    expect(preset.description).not.toBe('')
    expect(preset.narrator).not.toBe('')
    expect(preset.cssKey).toBe(preset.id)
  }
})

it('валидирует mood-правку как закрытый объект и не ослабляет общий запрос', () => {
  const common = {
    idea: v1.idea,
    baseVersionId,
    requestId,
    mode: 'rules',
    format: 'book',
  }
  expect(GenerationRequestSchema.parse({
    ...common,
    edit: { type: 'mood', moodId: 'quiet' satisfies MoodId },
  }).edit).toEqual({ type: 'mood', moodId: 'quiet' })
  expect(MoodEditSchema.safeParse({ type: 'mood', moodId: 'unknown' }).success).toBe(false)
  expect(MoodEditSchema.safeParse({ type: 'mood', moodId: 'quiet', extra: true }).success).toBe(
    false,
  )
  expect(GenerationRequestSchema.safeParse({ ...common, surprise: true }).success).toBe(false)
})
