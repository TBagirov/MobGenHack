import { z } from 'zod'
export const text = (min: number, max: number) =>
  z
    .string()
    .trim()
    .refine((s) => [...s].length >= min && [...s].length <= max)
export const hero = z.enum(['fox', 'robot', 'cat', 'owl'])
export const art = z.enum(['forest', 'space', 'ocean', 'sky', 'book'])
export const goal = z.enum(['find', 'rescue', 'build'])
export const theme = z.string().regex(/^[a-z0-9-]{1,32}$/)
export const IdeaSchema = z.strictObject({
  themeId: theme,
  world: text(2, 40),
  hero,
  heroName: text(2, 24),
  goal,
  mission: text(3, 80),
})
