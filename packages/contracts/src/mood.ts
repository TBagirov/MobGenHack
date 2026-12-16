import { z } from 'zod'
import { moodIds, type MoodId } from '../../../spec/v1'

/** Закрытый набор подач и единый источник подписей для редактора и игроков. */
export const MoodIdSchema = z.enum(moodIds)
export const MoodEditSchema = z.strictObject({
  type: z.literal('mood'),
  moodId: MoodIdSchema,
})

export type MoodPreset = {
  readonly id: MoodId
  readonly title: string
  readonly description: string
  readonly narrator: string
  readonly cssKey: MoodId
}

export const moodPresets = [
  {
    id: 'quiet',
    title: 'Тихое',
    description: 'Мягкая зелень, тёплый свет и спокойный шаг.',
    narrator: 'Тихий лес бережно ведёт тебя по знакомой тропе.',
    cssKey: 'quiet',
  },
  {
    id: 'brave',
    title: 'Смелое',
    description: 'Ясный янтарь, солнечный свет и смелый шаг.',
    narrator: 'Впереди новый путь — и ты уверенно делаешь первый шаг.',
    cssKey: 'brave',
  },
  {
    id: 'mysterious',
    title: 'Таинственное',
    description: 'Глубокий синий, лунный свет и тихий секрет.',
    narrator: 'Лунный свет прячет подсказку, но тропа всё ещё слышна.',
    cssKey: 'mysterious',
  },
] as const satisfies readonly MoodPreset[]

export function moodPreset(id: MoodId | undefined): MoodPreset | undefined {
  return moodPresets.find((preset) => preset.id === id)
}
