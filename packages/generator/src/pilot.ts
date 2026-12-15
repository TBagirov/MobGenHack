import type { GameV3 } from '@iskra/contracts'
import { initial, route, step } from '@iskra/engine'

export function canWin(game: GameV3) {
  return play(game, 0) && (!game.quests.some(q => q.type === 'fork') || play(game, 1))
}

function play(game: GameV3, choice: 0 | 1) {
  let state = initial(game)
  let budget = game.quests.length
  for (const q of game.quests) {
    if (q.type === 'collect') budget += q.objectIds.length - 1
    if (q.type === 'build') budget += q.placeIds.length - 1
    if (q.type === 'voyage' || q.type === 'fork') budget += 2
    if (q.type === 'talk') budget += game.npcs.find(n => n.id === q.npcId)?.lines.length ?? 0
    if (q.type === 'pattern') budget += q.sequence.length
  }
  while (budget-- > 0 && state.phase !== 'end') {
    const q = game.quests[state.questIndex]
    if (state.phase === 'dialogue') {
      state = step(game, state, { type: 'choose', i: q.type === 'fork' ? choice : 0 })
      continue
    }
    if (state.phase === 'challenge') {
      if (q.type !== 'pattern' || !state.challenge) return false
      state = step(game, state, { type: 'challenge', input: q.sequence[state.challenge.position] })
      continue
    }
    const path = route(game, state)
    if (!path) return false
    for (const dir of path) {
      const moved = step(game, state, { type: 'move', dir })
      if (moved === state) return false
      state = moved
    }
    const next = step(game, state, { type: 'interact' })
    if (next === state) return false
    state = next
  }
  return state.result === 'win'
}
