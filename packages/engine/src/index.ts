import type { Game, GameAction, GameStep } from '@iskra/contracts'
export function initial(): GameStep {
  return { phase: 'choice', index: 0, stars: 0 }
}
export function step(game: Game, state: GameStep, action: GameAction): GameStep {
  if (action.type === 'reset') return initial()
  if (state.phase === 'choice' && action.type === 'pick') {
    const { index, stars } = state
    return {
      phase: 'feedback',
      index,
      picked: action.choice,
      stars: stars + game.scenes[index].choices[action.choice].stars,
    }
  }
  if (state.phase === 'feedback' && action.type === 'next') {
    const { index, stars } = state
    if (index === 2) return { phase: 'end', stars, result: stars >= 2 ? 'win' : 'retry' }
    return { phase: 'choice', stars, index: index === 0 ? 1 : 2 }
  }
  return state
}
