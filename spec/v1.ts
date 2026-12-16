import type { ArchitectureGenerationRequest, ArchitectureView } from './architecture'

/** Искра. Согласованный формат v1. Независим от React, Node, Zod и БД.
 * Типы экспортируются из @iskra/contracts. JSON проверять и во время исполнения. */
export type Id = string // UUID v4
export type Hero = 'robot' | 'fox' | 'cat' | 'owl'
export type Goal = 'find' | 'rescue' | 'build'
export type Art = 'space' | 'forest' | 'ocean' | 'sky' | 'book'
export type Theme = {
  id: string
  title: string
  art: Art
  goals: { id: Goal, label: string }[]
}
export type Catalog = {
  themes: Theme[]
  heroes: { id: Hero, label: string }[]
  nicknames: string[]
  voiceEnabled: boolean
}
export type Idea = {
  themeId: string
  world: string
  hero: Hero
  heroName: string
  goal: Goal
  mission: string
}
export type ParseRequest = { text: string }
export type Interpretation = { idea: Idea, needsReview: boolean }
export type RouteModuleId = 'pattern' | 'gift' | 'workshop'
export type RouteEdit = { type: 'route', moduleId: RouteModuleId }
export const moodIds = ['quiet', 'brave', 'mysterious'] as const
export type MoodId = (typeof moodIds)[number]
export type MoodEdit = { type: 'mood', moodId: MoodId }
export type GenerationRequest = {
  idea: Idea
  edit?: 'addCache' | RouteEdit | MoodEdit
  baseVersionId?: Id
  mode: 'auto' | 'rules'
  requestId: Id
  format?: 'world' | 'book'
}
export type Choice = { label: string, feedback: string, stars: 0 | 1 }
export type Scene = {
  text: string
  hint: string
  choices: [Choice, Choice]
}
/** Поисковая сцена (формат v2): ребёнок находит предметы среди локальных изображений. */
export type SearchItemId = 'feather'
export type SearchItem = { id: SearchItemId, label: string, x: number, y: number }
export type SearchScene = {
  text: string
  hint: string
  items: SearchItem[]
  complete: string
  skip: string
}
export type Story = {
  title: string
  scenes: [Scene, Scene, Scene]
  endings: { win: string, retry: string }
}
/** Сборочная сцена (формат v2): ребёнок собирает мостик из деталей. */
export type AssemblyPieceId = 'plank' | 'log' | 'peg'
export type AssemblyPiece = { id: AssemblyPieceId, label: string }
export type AssemblyPlace = { label: string, accepts: AssemblyPieceId, x: number, y: number }
export type BuildScene = {
  text: string
  hint: string
  pieces: AssemblyPiece[]
  places: AssemblyPlace[]
  complete: string
  skip: string
}
/** Формат v2: интерактивная сцена (поиск или сборка) только первой, затем две сцены выбора. */
export type StoryV2 = {
  title: string
  scenes: [SearchScene | BuildScene, Scene, Scene]
  endings: { win: string, retry: string }
}
export type GameV1 = Story & { schemaVersion: 1, idea: Idea, art: Art, mood?: MoodId }
export type GameV2 = StoryV2 & { schemaVersion: 2, idea: Idea, art: Art, mood?: MoodId }
export type BookGame = GameV1 | GameV2
export type Game = BookGame | import('./v3').GameV3
export type Draft = {
  gameId: Id
  versionId: Id
  revision: number
  source: 'rules' | 'ollama'
  game: Game
}
export type ArchitectureGenerationResult = { draft: Draft, architecture: ArchitectureView }
export type Author = { id: Id, nickname: string }
export type Card = {
  publicationId: Id
  title: string
  nickname: string
  art: Art
  hero: Hero
  revision: number
  publishedAt: string // UTC ISO 8601
}
export type Publication = Card & { game: Game }
export type Feed = { items: Card[], nextCursor: string | null }
export type LibraryGameSummary = {
  gameId: Id
  title: string
  art: Art
  hero: Hero
  latestRevision: number
  revisionCount: number
}
export type LibraryRevision = {
  versionId: Id
  revision: number
  title: string
  schemaVersion: Game['schemaVersion']
  source: Draft['source']
  publication: { publicationId: Id, publishedAt: string } | null
}
export type LibraryGame = LibraryGameSummary & { revisions: LibraryRevision[] }
export type Library = { items: LibraryGameSummary[] }
export type RestoreRequest = { requestId: Id, expectedLatestRevision: number }
export type ErrorCode =
  | 'INVALID' | 'CONTENT' | 'NO_SESSION' | 'NOT_FOUND' | 'CONFLICT'
  | 'TOO_LARGE' | 'BAD_AUDIO' | 'NO_SPEECH' | 'LIMIT'
  | 'GEN_INVALID' | 'GEN_TIMEOUT' | 'GEN_DOWN' | 'VOICE_DOWN' | 'INTERNAL'
export type ApiError = { code: ErrorCode, requestId: Id, retryAfterSec?: number }
export interface Api {
  catalog(): Promise<Catalog>
  me(): Promise<Author>
  login(nickname: string): Promise<Author>
  logout(): Promise<void>
  parse(input: ParseRequest): Promise<Interpretation>
  transcribe(audio: Blob, signal: AbortSignal): Promise<{text: string}>
  generate(input: GenerationRequest, signal: AbortSignal): Promise<Draft>
  draft(versionId: Id): Promise<Draft>
  latestDraft(gameId: Id): Promise<Draft>
  publish(versionId: Id): Promise<Publication>
  feed(cursor?: string): Promise<Feed>
  publication(publicationId: Id): Promise<Publication>
  library(): Promise<Library>
  libraryGame(gameId: Id): Promise<LibraryGame>
  restore(versionId: Id, input: RestoreRequest): Promise<Draft>
  architectureGenerate?(input: ArchitectureGenerationRequest, signal: AbortSignal): Promise<ArchitectureGenerationResult>
  architectureView?(versionId: Id): Promise<ArchitectureView>
}
export type GameStep =
  | { phase: 'choice', index: 0 | 1 | 2, stars: number }
  | { phase: 'feedback', index: 0 | 1 | 2, stars: number, picked: 0 | 1 }
  | { phase: 'search', index: 0 | 1 | 2, stars: number, found: number[] }
  | { phase: 'searchSkip', index: 0 | 1 | 2, stars: number }
  | { phase: 'build', index: 0 | 1 | 2, stars: number, filled: number[] }
  | { phase: 'buildSkip', index: 0 | 1 | 2, stars: number }
  | { phase: 'end', stars: number, result: 'win' | 'retry' }
export type GameAction =
  | {type:'pick', choice:0|1}
  | {type:'find', item: number}
  | {type:'place', piece: number, place: number}
  | {type:'skip'}
  | {type:'next'}
  | {type:'reset'}
export type StudioProps = {
  api: Api
  catalog: Catalog
  base?: Draft
  initial?: Idea
  onReady: (draft: Draft) => void
  onOpenDraft?: (versionId: Id) => void
}
export type PlayerProps = {
  game: Game
  revision: number
  onExit: () => void
  nickname?: string // передать для подтверждения публикации автором
  onEdit?: () => void
  onPublish?: () => Promise<Publication>
  onRemix?: () => void
}
export type GalleryProps = {
  api: Api
  onPlay: (id: Id) => void
  onCreate: () => void
}
export type VoiceProps = {
  api: Api
  enabled: boolean
  onText: (text: string) => void
}
export interface Generator {
  themes(): Theme[]
  parse(text: string): Interpretation
  build(idea: Idea, mode: GenerationRequest['mode'], seed: string, signal: AbortSignal,
    format?: GenerationRequest['format'], baseMap?: import('./v3').WorldMap): Promise<{ game: Game, source: Draft['source'] }>
}
