import type { Art, Idea, MoodId } from './v1'

export type Point = { x: number, y: number }
export type Direction = 'up' | 'down' | 'left' | 'right'
export type Crossing = { pier: Point, launch: Point, mooring: Point, landing: Point }
export type WorldMap = { width: number, height: number, tiles: string, crossing?: Crossing }
export type WorldNpc = Point & { id: string, name: string, facing: Direction, lines: string[] }
export type WorldObjectKind = 'item' | 'resource' | 'gate' | 'sign' | 'target' | 'sparkle' | 'clue'
export type WorldObject = Point & { id: string, kind: WorldObjectKind, label: string }
export type ClueMark = 'footprint' | 'tuft' | 'tail'
export type InvestigationClue = {
  objectId: string
  observation: string
  mark: ClueMark
}
export type IdentificationVariant = {
  id: string
  label: string
  figure: 'fox' | 'cat' | 'owl'
  basedOn: string
  hint?: string
}
export type WorldQuest =
  | { type: 'cache', targetId: string, star: 0, text: string, hint: string }
  | { type: 'fork', npcId: string, objectId: string, beaconId: string, star: 1, text: string, hint: string }
  | { type: 'trail', gateId: string, targetId: string, beaconEnd: string, owlEnd: string, star: 1, text: string, hint: string }
  | { type: 'voyage', raftId: string, targetId: string, star: 0 | 1, text: string, hint: string }
  | { type: 'collect', objectIds: string[], star: 0 | 1, text: string, hint: string }
  | { type: 'talk', npcId: string, star: 0 | 1, text: string, hint: string }
  | { type: 'build', placeIds: string[], needs: { objectId: string, count: number }[], star: 0 | 1, text: string, hint: string }
  | { type: 'pattern', sequence: number[], star: 0 | 1, text: string, hint: string }
  | { type: 'deliver', npcId: string, objectId: string, star: 0 | 1, text: string, hint: string }
  | { type: 'escort', npcId: string, targetId: string, star: 0 | 1, text: string, hint: string }
  | { type: 'maze', gateIds: string[], targetId: string, star: 0 | 1, text: string, hint: string }
  | { type: 'catch', objectId: string, attempts: number, star: 0 | 1, text: string, hint: string }
  | { type: 'garden', objectIds: string[], placeIds: string[], star: 0 | 1, text: string, hint: string }
  | { type: 'investigate', clues: InvestigationClue[], star: 1, text: string, hint: string }
  | {
    type: 'identify'
    variants: IdentificationVariant[]
    correctId: string
    explanation: string
    star: 1
    text: string
    hint: string
  }
export type GameV3 = {
  schemaVersion: 3
  idea: Idea
  art: Art
  mood?: MoodId
  title: string
  intro: string
  winText: string
  map: WorldMap
  start: Point
  hero: Point
  npcs: WorldNpc[]
  objects: WorldObject[]
  quests: WorldQuest[]
}
