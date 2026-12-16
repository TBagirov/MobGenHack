import { type Direction, type GameAction, type GameV3, isWalkable, isWater, type Point } from '@iskra/contracts'

export type PatternState = {
  readonly position: number
  readonly mistake: boolean
}

export const CATCH_BOARD_SIZE = 5

export type CatchState = {
  readonly hero: Point
  readonly spark: Point
  readonly left: number
  readonly pace: number
  readonly escaped: boolean
}

export type WorldState = {
  readonly hero: Point & { facing: Direction }
  readonly phase: 'play' | 'dialogue' | 'challenge' | 'field' | 'end'
  readonly questIndex: number
  readonly progress: number
  readonly stars: number
  readonly inventory: readonly string[]
  readonly flags: Readonly<Record<string, boolean>>
  readonly raft?: 'sailing' | 'landed'
  readonly choice?: 'beacon' | 'owl'
  readonly follower?: Point & { readonly id: string }
  readonly ending?: string
  readonly challenge?: PatternState
  readonly catch?: CatchState
  readonly fieldMistake?: string
  readonly confirmedClueId?: string
  readonly result?: 'win'
}

export type WorldAction =
  | { type: 'move'; dir: Direction }
  | { type: 'interact' }
  | { type: 'returnToPier' }
  | { type: 'choose'; i: number }
  | { type: 'challenge'; input: number }
  | { type: 'pursuit'; dir: Direction }
  | { type: 'close' }
  | { type: 'reset' }

export function initialWorld(game: GameV3): WorldState {
  return {
    hero: { ...game.hero, facing: 'down' },
    phase: 'play',
    questIndex: 0,
    progress: 0,
    stars: 0,
    inventory: [],
    flags: {},
  }
}

const directions = ['up', 'right', 'down', 'left'] as const
const delta = { up: [0, -1], right: [1, 0], down: [0, 1], left: [-1, 0] }
const distance = (a: Point, b: Point) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y)

function nextCell(game: GameV3, state: WorldState, from: Point, dir: Direction) {
  const [dx, dy] = delta[dir]
  const x = from.x + dx
  const y = from.y + dy
  const { width, height, tiles } = game.map
  const passable = state.raft === 'sailing' ? isWater : isWalkable
  if (x < 0 || y < 0 || x >= width || y >= height || !passable(tiles[y * width + x])) return
  const q = game.quests[state.questIndex]
  if (q.type === 'voyage' && game.objects.some(o => o.id === q.targetId && o.x === x && o.y === y)) return
  if (game.npcs.some((npc) => npc.id !== state.follower?.id && npc.x === x && npc.y === y)) return
  if (game.objects.some((o) => o.kind === 'gate' && o.x === x && o.y === y && !state.flags[o.id]))
    return
  return { x, y, facing: dir }
}

export function targets(game: GameV3, state: WorldState) {
  const q = game.quests[state.questIndex]
  if (state.phase === 'end') return []
  if (q.type === 'cache') return game.objects.filter(o => o.id === q.targetId)
  if (q.type === 'fork') {
    if (!state.inventory.includes(q.objectId)) return []
    return state.choice === 'beacon' ? game.objects.filter(o => o.id === q.beaconId)
      : game.npcs.filter(n => n.id === q.npcId)
  }
  if (q.type === 'trail') {
    if (state.choice === 'beacon' && state.flags[q.gateId])
      return game.objects.filter(o => o.id === q.gateId)
    if (state.choice === 'owl' && state.follower)
      return game.objects.filter(o => o.id === q.targetId)
    return []
  }
  if (q.type === 'voyage') {
    const crossing = game.map.crossing
    if (!crossing || state.flags[q.raftId] !== true) return []
    if (state.raft === 'landed') return game.objects.filter(o => o.id === q.targetId)
    const dock = state.raft === 'sailing' ? crossing.mooring : crossing.pier
    return [{ ...dock, id: q.raftId, kind: 'dock' as const }]
  }
  if (q.type === 'talk' || q.type === 'deliver')
    return game.npcs.filter((npc) => npc.id === q.npcId)
  if (q.type === 'catch')
    return game.objects.filter((o) => o.id === q.objectId && state.flags[o.id] !== true)
  if (q.type === 'investigate')
    return game.objects.filter((o) =>
      q.clues.some(({ objectId }) => objectId === o.id) && state.flags[o.id] !== true)
  if (q.type === 'identify') return []
  const ids =
    q.type === 'collect' ? q.objectIds
      : q.type === 'build' || q.type === 'garden' ? q.placeIds
        : []
  return game.objects.filter((o) => ids.includes(o.id) && state.flags[o.id] !== true)
}

function inRange(from: Point, target: Point & { kind?: string }) {
  const d = distance(from, target)
  if (target.kind === 'dock' || target.kind === 'gate') return d === 0
  return d === 1 || (d === 0 && (target.kind === 'item' || target.kind === 'resource' || target.kind === 'sign'))
}

// И подсказка, и проверка генератора ищут путь до места действия, не до клетки NPC.
export function route(game: GameV3, state: WorldState): Direction[] | undefined {
  if (state.phase === 'play' && ['pattern', 'identify'].includes(game.quests[state.questIndex].type)) return []
  const goals = targets(game, state)
  if (!goals.length) return
  const queue: Point[] = [state.hero]
  const links = new Map<Point, { from: Point; dir: Direction }>()
  const key = (p: Point) => p.y * game.map.width + p.x
  const seen = new Set([key(state.hero)])
  for (const point of queue) {
    if (goals.some((goal) => inRange(point, goal))) {
      const path: Direction[] = []
      for (let link = links.get(point); link; link = links.get(link.from)) path.push(link.dir)
      return path.reverse()
    }
    for (const dir of directions) {
      const next = nextCell(game, state, point, dir)
      if (!next || seen.has(key(next))) continue
      seen.add(key(next))
      links.set(next, { from: point, dir })
      queue.push(next)
    }
  }
}

function finish(game: GameV3, state: WorldState): WorldState {
  const stars = state.stars + game.quests[state.questIndex].star
  if (state.questIndex + 1 === game.quests.length)
    return { ...state, stars, phase: 'end', result: 'win' }
  return { ...state, stars, phase: 'play', progress: 0, questIndex: state.questIndex + 1 }
}

function moveSpark(spark: Point, hero: Point): Point {
  let best = spark
  let bestDistance = -1
  for (const dir of directions) {
    const [dx, dy] = delta[dir]
    const x = spark.x + dx
    const y = spark.y + dy
    if (x < 0 || y < 0 || x >= CATCH_BOARD_SIZE || y >= CATCH_BOARD_SIZE || (x === hero.x && y === hero.y))
      continue
    const candidate = { x, y }
    const candidateDistance = distance(candidate, hero)
    if (candidateDistance > bestDistance) {
      best = candidate
      bestDistance = candidateDistance
    }
  }
  return best
}

function startCatch(attempts: number): CatchState {
  return {
    hero: { x: 0, y: CATCH_BOARD_SIZE - 1 },
    spark: { x: CATCH_BOARD_SIZE - 1, y: 0 },
    left: attempts,
    pace: 0,
    escaped: false,
  }
}

export function stepWorld(game: GameV3, state: WorldState, action: WorldAction | GameAction): WorldState {
  if (action.type === 'reset') return initialWorld(game)
  if (state.phase === 'end') return state
  const q = game.quests[state.questIndex]
  const progress = state.progress + 1
  if (state.phase === 'dialogue') {
    if (action.type === 'close') return { ...state, phase: 'play', progress: 0 }
    if (q.type === 'fork') {
      if (action.type !== 'choose' || (action.i !== 0 && action.i !== 1)) return state
      return { ...state, phase: 'play', choice: action.i === 0 ? 'beacon' : 'owl' }
    }
    if (action.type !== 'choose' || action.i !== 0 || q.type !== 'talk') return state
    const npc = game.npcs.find((n) => n.id === q.npcId)
    if (!npc) return state
    return progress === npc.lines.length ? finish(game, state) : { ...state, progress }
  }
  if (state.phase === 'challenge') {
    if (action.type === 'close')
      return { ...state, phase: 'play', challenge: undefined, catch: undefined }
    if (q.type === 'catch') {
      if (action.type !== 'pursuit' || !state.catch) return state
      const challenge = state.catch
      const [dx, dy] = delta[action.dir]
      const x = challenge.hero.x + dx
      const y = challenge.hero.y + dy
      if (x < 0 || y < 0 || x >= CATCH_BOARD_SIZE || y >= CATCH_BOARD_SIZE) return state
      const hero = { x, y }
      if (hero.x === challenge.spark.x && hero.y === challenge.spark.y)
        return finish(game, { ...state, catch: undefined })
      const left = challenge.left - 1
      if (left === 0)
        return { ...state, catch: { ...startCatch(q.attempts), escaped: true } }
      const pace = (challenge.pace + 1) % 2
      const spark = pace === 0 ? moveSpark(challenge.spark, hero) : challenge.spark
      return { ...state, catch: { hero, spark, left, pace, escaped: false } }
    }
    if (action.type !== 'challenge' || q.type !== 'pattern' || !state.challenge) return state
    const { input } = action
    if (!Number.isInteger(input) || input < 0 || input > 3) return state
    if (input !== q.sequence[state.challenge.position]) {
      if (state.challenge.mistake && state.challenge.position === 0) return state
      return { ...state, challenge: { position: 0, mistake: true } }
    }
    const position = state.challenge.position + 1
    return position === q.sequence.length
      ? finish(game, { ...state, challenge: undefined })
      : { ...state, challenge: { position, mistake: false } }
  }
  if (state.phase === 'field') {
    if (action.type === 'close') return { ...state, phase: 'play' }
    if (action.type !== 'choose' || q.type !== 'identify' || !Number.isInteger(action.i)) return state
    const variant = q.variants[action.i]
    if (!variant) return state
    if (variant.id !== q.correctId) return { ...state, fieldMistake: variant.id }
    const investigation = game.quests[state.questIndex - 1]
    const clue = investigation?.type === 'investigate'
      ? investigation.clues.find(({ objectId }) => objectId === variant.basedOn) : undefined
    const clueObject = clue ? game.objects.find(({ id }) => id === clue.objectId) : undefined
    if (!clue || !clueObject) return state
    const ending = `${q.explanation} Подтверждает улика «${clueObject.label}»: ${clue.observation}`
    return finish(game, { ...state, ending, confirmedClueId: variant.basedOn })
  }
  if (action.type === 'move') {
    const hero = nextCell(game, state, state.hero, action.dir)
    if (!hero) return state
    if (!state.follower) return { ...state, hero }
    return { ...state, hero, follower: { id: state.follower.id, x: state.hero.x, y: state.hero.y } }
  }
  const crossing = game.map.crossing
  if (action.type === 'returnToPier' && q.type === 'voyage' && crossing && state.raft)
    return { ...state, raft: undefined, hero: { ...crossing.pier, facing: state.hero.facing } }
  if (action.type !== 'interact') return state
  if (q.type === 'pattern')
    return { ...state, phase: 'challenge', challenge: { position: 0, mistake: false } }
  if (q.type === 'identify') return { ...state, phase: 'field' }
  const target = targets(game, state).find((t) => inRange(state.hero, t))
  if (!target) return state
  if (q.type === 'catch')
    return { ...state, phase: 'challenge', catch: startCatch(q.attempts) }
  if (q.type === 'cache')
    return finish(game, { ...state, flags: { ...state.flags, [q.targetId]: true } })
  if (q.type === 'fork') {
    if (!state.choice) return { ...state, phase: 'dialogue' }
    const trail = game.quests[state.questIndex + 1]
    if (trail?.type !== 'trail') return state
    const inventory = state.inventory.filter(id => id !== q.objectId)
    if (state.choice === 'owl')
      return finish(game, { ...state, inventory, follower: { id: q.npcId, x: target.x, y: target.y } })
    const flags = { ...state.flags, [q.beaconId]: true, [trail.gateId]: true }
    return finish(game, { ...state, inventory, flags })
  }
  if (q.type === 'trail') {
    const ending = state.choice === 'beacon' ? q.beaconEnd : q.owlEnd
    return finish(game, { ...state, ending })
  }
  if (q.type === 'voyage' && crossing) {
    if (state.raft === 'landed')
      return finish(game, { ...state, flags: { ...state.flags, [q.targetId]: true } })
    const sailing = state.raft === 'sailing'
    const destination = sailing ? crossing.landing : crossing.launch
    return {
      ...state, raft: sailing ? 'landed' : 'sailing',
      hero: { ...destination, facing: state.hero.facing },
    }
  }
  if (q.type === 'talk') return { ...state, phase: 'dialogue' }
  if (q.type === 'investigate') {
    if (!q.clues.some(({ objectId }) => objectId === target.id)) return state
    const flags = { ...state.flags, [target.id]: true }
    const next = { ...state, flags, progress }
    return progress === q.clues.length ? finish(game, next) : next
  }
  if (q.type === 'deliver') {
    const index = state.inventory.indexOf(q.objectId)
    if (index < 0) return state
    const inventory = [...state.inventory.slice(0, index), ...state.inventory.slice(index + 1)]
    return finish(game, { ...state, inventory })
  }
  const flags = { ...state.flags, [target.id]: true }
  if (q.type === 'collect') {
    const next = { ...state, flags, progress, inventory: [...state.inventory, target.id] }
    return progress === q.objectIds.length ? finish(game, next) : next
  }
  if (q.type === 'build') {
    const inventory = [...state.inventory]
    for (const { objectId, count } of q.needs) {
      for (let i = 0; i < count; i++) {
        const index = inventory.indexOf(objectId)
        if (index < 0) return state
        inventory.splice(index, 1)
      }
    }
    if (progress < q.placeIds.length) return { ...state, flags, progress }
    return finish(game, { ...state, flags, progress, inventory })
  }
  if (q.type === 'garden') {
    const objectId = q.objectIds.find((id) => state.inventory.includes(id))
    if (!objectId) return state
    const inventory = [...state.inventory]
    inventory.splice(inventory.indexOf(objectId), 1)
    const next = { ...state, flags, progress, inventory }
    return progress === q.placeIds.length ? finish(game, next) : next
  }
  return state
}
