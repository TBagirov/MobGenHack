import type { Game, GameAction, GameStep, SearchScene } from '@iskra/contracts'
function isSearch(game: Game, index: number): boolean {
  return game.schemaVersion === 2 && index === 0 && 'items' in game.scenes[0]
}
export function initial(game: Game): GameStep {
  return isSearch(game, 0)
    ? { phase: 'search', index: 0, stars: 0, found: [] }
    : { phase: 'choice', index: 0, stars: 0 }
}
export function step(game: Game, state: GameStep, action: GameAction): GameStep {
  if (action.type === 'reset') return initial(game)
  if (state.phase === 'search') {
    const scene = game.scenes[state.index] as SearchScene
    if (action.type === 'find') {
      const { item } = action
      if (!Number.isInteger(item) || item < 0 || item >= scene.items.length) return state
      if (state.found.includes(item)) return state
      const found = [...state.found, item]
      const stars = found.length === scene.items.length ? state.stars + 1 : state.stars
      return { phase: 'search', index: state.index, stars, found }
    }
    if (action.type === 'skip') return { phase: 'searchSkip', index: state.index, stars: state.stars }
    if (action.type === 'next' && state.found.length === scene.items.length)
      return advance(game, state)
    return state
  }
  if (state.phase === 'searchSkip') {
    if (action.type === 'next') return advance(game, state)
    return state
  }
  if (state.phase === 'choice' && action.type === 'pick') {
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
function advance(game: Game, state: { index: number; stars: number }): GameStep {
  const { index, stars } = state
  if (index === 2) return { phase: 'end', stars, result: stars >= 2 ? 'win' : 'retry' }
  const next = index === 0 ? 1 : 2
  return isSearch(game, next)
    ? { phase: 'search', index: next, stars, found: [] }
    : { phase: 'choice', index: next, stars }
}