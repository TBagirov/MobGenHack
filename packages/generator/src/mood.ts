import { MoodIdSchema, type Game, type GameV1, type GameV2, type GameV3, type MoodId } from '@iskra/contracts'

export function applyMood<T extends Game>(game: T, moodId: MoodId): T {
  const mood = MoodIdSchema.parse(moodId)
  return structuredClone({ ...game, mood })
}

export function inheritMood<T extends Game>(base: GameV1 | GameV2 | GameV3 | undefined, next: T): T {
  if (!base?.mood || next.mood) return next
  return { ...next, mood: MoodIdSchema.parse(base.mood) }
}
