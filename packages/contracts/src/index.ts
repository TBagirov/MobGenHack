import { z } from 'zod'
import { IdeaSchema, art, text, hero, goal, theme } from './idea'
import { GameV3Schema } from './world'
import { ArchitectureViewSchema } from './architecture'
import { RouteEditSchema } from './route'
import { MoodEditSchema, MoodIdSchema } from './mood'
export * from './world'
export * from './route'
export * from './mood'
export * from './architecture'
export { contentAllowed, contentIssue, type ContentIssue } from './content'
export { publicationShare, type PublicationShare, type PublicationShareSource } from './share'
export { IdeaSchema, sameIdea } from './idea'
export type * from '../../../spec/v1'
export type * from '../../../spec/v3'

const id = z.uuidv4()
// Координаты целей: внутри безопасных границ и разнесены так, чтобы кнопки 48 px не перекрывались на 320 px
const point = z.number().finite().min(10).max(90)
const spread = (points: { x: number; y: number }[]) =>
  points.every((a, i) =>
    points.every((b, j) => i === j || Math.abs(a.x - b.x) >= 20 || Math.abs(a.y - b.y) >= 20),
  )
const choice = z.strictObject({
  label: text(2, 44),
  feedback: text(3, 100),
  stars: z.union([z.literal(0), z.literal(1)]),
})
const scene = z
  .strictObject({ text: text(8, 160), hint: text(3, 90), choices: z.tuple([choice, choice]) })
  .refine(({ choices: [a, b] }) => a.label !== b.label && a.stars !== b.stars)
export const StorySchema = z.strictObject({
  title: text(3, 48),
  scenes: z
    .tuple([scene, scene, scene])
    .refine(
      (s) =>
        new Set(s.map((v) => v.text)).size === 3 &&
        new Set(s.map((v) => v.choices[0].stars)).size === 2,
    ),
  endings: z
    .strictObject({ win: text(4, 130), retry: text(4, 130) })
    .refine((e) => e.win !== e.retry),
})
/** Поисковая сцена (v2): предметы из разрешённых локальных изображений, координаты 0–100. */
const searchItem = z.strictObject({
  id: z.enum(['feather']),
  label: text(2, 44),
  x: point,
  y: point,
})
const searchScene = z
  .strictObject({
    text: text(8, 160),
    hint: text(3, 90),
    items: z.array(searchItem).min(2).max(5),
    complete: text(3, 100),
    skip: text(3, 100),
  })
  .refine((s) => spread(s.items))
/** Сборочная сцена (v2): детали и места из разрешённых локальных изображений, уникальные id/координаты. */
const assemblyId = z.enum(['plank', 'log', 'peg'])
const assemblyPiece = z.strictObject({ id: assemblyId, label: text(2, 44) })
const assemblyPlace = z.strictObject({
  label: text(2, 44),
  accepts: assemblyId,
  x: point,
  y: point,
})
const buildScene = z
  .strictObject({
    text: text(8, 160),
    hint: text(3, 90),
    pieces: z.array(assemblyPiece).min(2).max(5),
    places: z.array(assemblyPlace).min(2).max(5),
    complete: text(3, 100),
    skip: text(3, 100),
  })
  .refine(
    (s) =>
      new Set(s.pieces.map((piece) => piece.id)).size === s.pieces.length &&
      new Set(s.places.map((place) => place.accepts)).size === s.places.length &&
      s.places.every((place) => s.pieces.some((piece) => piece.id === place.accepts)) &&
      spread(s.places),
  )
/** Формат v2: интерактивная сцена (поиск или сборка) только первой, затем две сцены выбора. */
const storyV2 = z.strictObject({
  title: text(3, 48),
  scenes: z
    .tuple([z.union([searchScene, buildScene]), scene, scene])
    .refine((s) => new Set(s.map((v) => v.text)).size === 3),
  endings: z
    .strictObject({ win: text(4, 130), retry: text(4, 130) })
    .refine((e) => e.win !== e.retry),
})
export const GameV1Schema = StorySchema.extend({
  schemaVersion: z.literal(1),
  idea: IdeaSchema,
  art,
  mood: MoodIdSchema.optional(),
})
export const GameV2Schema = storyV2.extend({
  schemaVersion: z.literal(2),
  idea: IdeaSchema,
  art,
  mood: MoodIdSchema.optional(),
})
export const BookSchema = z.discriminatedUnion('schemaVersion', [GameV1Schema, GameV2Schema])
export const GameSchema = z.discriminatedUnion('schemaVersion', [GameV1Schema, GameV2Schema, GameV3Schema])
export const GenerationRequestSchema = z.strictObject({
  idea: IdeaSchema,
  edit: z.union([z.literal('addCache'), RouteEditSchema, MoodEditSchema]).optional(),
  baseVersionId: id.optional(),
  requestId: id,
  mode: z.enum(['auto', 'rules']),
  format: z.enum(['world', 'book']).optional(),
})
export const DraftSchema = z.strictObject({
  gameId: id,
  versionId: id,
  revision: z.int().positive(),
  source: z.enum(['rules', 'ollama']),
  game: GameSchema,
})
export const ArchitectureGenerationResultSchema = z.strictObject({
  draft: DraftSchema,
  architecture: ArchitectureViewSchema,
}).refine(({ draft, architecture }) => draft.game.schemaVersion === 3 &&
  draft.versionId === architecture.versionId && draft.revision === architecture.revision)
export const CardSchema = z.strictObject({
  publicationId: id,
  title: text(3, 48),
  nickname: text(2, 32),
  art,
  hero,
  revision: z.int().positive(),
  publishedAt: z.iso.datetime(),
})
export const PublicationSchema = CardSchema.extend({ game: GameSchema })
export const FeedSchema = z.strictObject({
  items: z.array(CardSchema),
  nextCursor: z.string().nullable(),
})
export const LibraryGameSummarySchema = z.strictObject({
  gameId: id,
  title: text(3, 48),
  art,
  hero,
  latestRevision: z.int().positive(),
  revisionCount: z.int().positive(),
})
export const LibrarySchema = z.strictObject({ items: z.array(LibraryGameSummarySchema) })
export const LibraryRevisionSchema = z.strictObject({
  versionId: id,
  revision: z.int().positive(),
  title: text(3, 48),
  schemaVersion: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  source: z.enum(['rules', 'ollama']),
  publication: z
    .strictObject({ publicationId: id, publishedAt: z.iso.datetime() })
    .nullable(),
})
export const LibraryGameSchema = LibraryGameSummarySchema.extend({
  revisions: z.array(LibraryRevisionSchema),
})
export const RestoreRequestSchema = z.strictObject({
  requestId: id,
  expectedLatestRevision: z.int().positive(),
})
export const AuthorSchema = z.strictObject({ id, nickname: text(2, 32) })
export const InterpretationSchema = z.strictObject({ idea: IdeaSchema, needsReview: z.boolean() })
export const CatalogSchema = z.strictObject({
  themes: z
    .array(
      z.strictObject({
        id: theme,
        title: text(2, 40),
        art,
        goals: z.array(z.strictObject({ id: goal, label: text(3, 80) })).length(3),
      }),
    )
    .min(1),
  heroes: z.array(z.strictObject({ id: hero, label: text(2, 24) })).min(1),
  nicknames: z.array(text(2, 32)).min(2),
  voiceEnabled: z.boolean(),
})
export const ApiErrorSchema = z.strictObject({
  code: z.enum([
    'INVALID',
    'CONTENT',
    'NO_SESSION',
    'NOT_FOUND',
    'CONFLICT',
    'TOO_LARGE',
    'BAD_AUDIO',
    'NO_SPEECH',
    'LIMIT',
    'GEN_INVALID',
    'GEN_TIMEOUT',
    'GEN_DOWN',
    'VOICE_DOWN',
    'INTERNAL',
  ]),
  requestId: id,
  retryAfterSec: z.int().positive().optional(),
})

export const TranscriptSchema = z.strictObject({ text: text(3, 160) })
/** Шаблон поисковой сцены темы (v2): предметы, complete и skip вместо yes/no/good/bad. */
const searchTemplate = z.strictObject({
  text: text(8, 120),
  hint: text(3, 90),
  items: z
    .array(
      z.strictObject({
        id: z.enum(['feather']),
        label: text(2, 44),
        x: point,
        y: point,
      }),
    )
    .min(2)
    .max(5)
    .refine((items) => spread(items)),
  complete: text(3, 100),
  skip: text(3, 100),
})
/** Шаблон сборочной сцены темы (v2): детали, места, complete и skip. */
const buildTemplate = z
  .strictObject({
    text: text(8, 120),
    hint: text(3, 90),
    pieces: z.array(z.strictObject({ id: assemblyId, label: text(2, 44) })).min(2).max(5),
    places: z
      .array(
        z.strictObject({
          label: text(2, 44),
          accepts: assemblyId,
          x: point,
          y: point,
        }),
      )
      .min(2)
      .max(5)
      .refine((places) => spread(places)),
    complete: text(3, 100),
    skip: text(3, 100),
  })
const sceneTemplate = z
  .strictObject({
    text: text(8, 120),
    hint: text(3, 90),
    yes: text(2, 44),
    no: text(2, 44),
    good: text(3, 100),
    bad: text(3, 100),
  })
  .refine((v) => v.yes !== v.no)
const planSchema = z.strictObject({
  id: goal,
  label: text(3, 80),
  title: text(3, 48),
  win: text(4, 130),
  scenes: z
    .array(z.union([sceneTemplate, searchTemplate, buildTemplate]))
    .length(3)
    .refine((rows) => new Set(rows.map((s) => s.text)).size === 3),
})
export const ThemePackSchema = z.strictObject({
  id: theme.refine((v) => v !== 'custom'),
  title: text(2, 40),
  art,
  aliases: z.array(text(2, 40)).min(1),
  plans: z
    .array(planSchema)
    .length(3)
    .refine((rows) => new Set(rows.map((p) => p.id)).size === 3),
})
export type ThemePack = z.infer<typeof ThemePackSchema>
