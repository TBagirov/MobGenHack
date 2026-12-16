import type { BookGame, Game, GameAction, GameStep, GameV3 } from '@iskra/contracts'
import { initialWorld, stepWorld, type WorldAction, type WorldState } from './world'
export {
  CATCH_BOARD_SIZE, targets, route,
  initialWorld, stepWorld,
  type CatchState, type PatternState, type WorldState, type WorldAction,
} from './world'
export {
  soloJourney,
  coopJourney,
  applyJourney,
  confirmJourney,
  restartJourney,
  type JourneyMode,
  type JourneyRole,
  type JourneySession,
} from './journey'

function firstKind(game: BookGame): 'search' | 'build' | 'choice' {
  const scene = game.scenes[0]
  if ('items' in scene) return 'search'
  if ('pieces' in scene) return 'build'
  return 'choice'
}
export function initial(game: GameV3): WorldState
export function initial(game: BookGame): GameStep
export function initial(game: Game): GameStep | WorldState
export function initial(game: Game): GameStep | WorldState {
  if (game.schemaVersion === 3) return initialWorld(game)
  const kind = firstKind(game)
  if (kind === 'search') return { phase: 'search', index: 0, stars: 0, found: [] }
  if (kind === 'build') return { phase: 'build', index: 0, stars: 0, filled: [] }
  return { phase: 'choice', index: 0, stars: 0 }
}
export function step(game: GameV3, state: WorldState, action: WorldAction): WorldState
export function step(game: BookGame, state: GameStep, action: GameAction): GameStep
export function step(game: Game, state: GameStep | WorldState, action: GameAction | WorldAction) {
  if ('hero' in state) return game.schemaVersion === 3 ? stepWorld(game, state, action) : state
  if (game.schemaVersion === 3) return state
  if (action.type === 'reset') return initial(game)
  if (state.phase === 'search') {
    const scene = game.scenes[state.index]
    if (!('items' in scene)) return state
    if (action.type === 'find') {
      const { item } = action
      if (!Number.isInteger(item) || item < 0 || item >= scene.items.length) return state
      if (state.found.includes(item)) return state
      const found = [...state.found, item]
      const stars = found.length === scene.items.length ? state.stars + 1 : state.stars
      return { phase: 'search', index: state.index, stars, found }
    }
    if (action.type === 'skip')
      return state.found.length === scene.items.length
        ? state
        : { phase: 'searchSkip', index: state.index, stars: state.stars }
    if (action.type === 'next' && state.found.length === scene.items.length)
      return advance(game, state)
    return state
  }
  if (state.phase === 'build') {
    const scene = game.scenes[state.index]
    if (!('pieces' in scene)) return state
    if (action.type === 'place') {
      const { piece, place } = action
      if (!Number.isInteger(piece) || !Number.isInteger(place)) return state
      if (piece < 0 || piece >= scene.pieces.length) return state
      if (place < 0 || place >= scene.places.length) return state
      if (state.filled.includes(place)) return state
      if (scene.pieces[piece].id !== scene.places[place].accepts) return state
      const filled = [...state.filled, place]
      const stars = filled.length === scene.places.length ? state.stars + 1 : state.stars
      return { phase: 'build', index: state.index, stars, filled }
    }
    if (action.type === 'skip')
      return state.filled.length === scene.places.length
        ? state
        : { phase: 'buildSkip', index: state.index, stars: state.stars }
    if (action.type === 'next' && state.filled.length === scene.places.length)
      return advance(game, state)
    return state
  }
  if (state.phase === 'searchSkip' || state.phase === 'buildSkip') {
    if (action.type === 'next') return advance(game, state)
    return state
  }
  if (state.phase === 'choice' && action.type === 'pick') {
    if (action.choice !== 0 && action.choice !== 1) return state
    const { index, stars } = state
    const scene = game.scenes[index]
    if (!('choices' in scene)) return state
    return {
      phase: 'feedback',
      index,
      picked: action.choice,
      stars: stars + scene.choices[action.choice].stars,
    }
  }
  if (state.phase === 'feedback' && action.type === 'next') return advance(game, state)
  return state
}
function advance(game: BookGame, state: { index: number; stars: number }): GameStep {
  const { index, stars } = state
  if (index === 2) return { phase: 'end', stars, result: stars >= 2 ? 'win' : 'retry' }
  const next = index === 0 ? 1 : 2
  const scene = game.scenes[next]
  if ('items' in scene) return { phase: 'search', index: next, stars, found: [] }
  if ('pieces' in scene) return { phase: 'build', index: next, stars, filled: [] }
  return { phase: 'choice', index: next, stars }
}
