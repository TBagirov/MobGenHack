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
export type GenerationRequest = {
  idea: Idea
  baseVersionId?: Id
  mode: 'auto' | 'rules'
  requestId: Id
}
export type Choice = { label: string, feedback: string, stars: 0 | 1 }
export type Scene = {
  text: string
  hint: string
  choices: [Choice, Choice]
}
export type Story = {
  title: string
  scenes: [Scene, Scene, Scene]
  endings: { win: string, retry: string }
}
export type Game = Story & { schemaVersion: 1, idea: Idea, art: Art }
export type Draft = {
  gameId: Id
  versionId: Id
  revision: number
  source: 'rules' | 'ollama'
  game: Game
}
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
  publish(versionId: Id): Promise<Publication>
  feed(cursor?: string): Promise<Feed>
  publication(publicationId: Id): Promise<Publication>
}
export type GameStep =
  | { phase: 'choice', index: 0 | 1 | 2, stars: number }
  | { phase: 'feedback', index: 0 | 1 | 2, stars: number, picked: 0 | 1 }
  | { phase: 'end', stars: number, result: 'win' | 'retry' }
export type GameAction = {type:'pick', choice:0|1} | {type:'next'} | {type:'reset'}
export type StudioProps = {
  api: Api
  catalog: Catalog
  base?: Draft
  initial?: Idea
  onReady: (draft: Draft) => void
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
  build(idea: Idea, mode: GenerationRequest['mode'], seed: string, signal: AbortSignal):
    Promise<{ game: Game, source: Draft['source'] }>
}
