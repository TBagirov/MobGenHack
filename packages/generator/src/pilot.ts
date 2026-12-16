import type { Direction, GameV3 } from '@iskra/contracts'
import { initial, route, step } from '@iskra/engine'
import type { WorldState } from '@iskra/engine'

const directions: readonly Direction[] = ['up', 'right', 'down', 'left']

function challengeKey(state: WorldState) {
  const challenge = state.catch
  if (!challenge) return
  return `${challenge.hero.x},${challenge.hero.y}|${challenge.spark.x},${challenge.spark.y}|${challenge.left}|${challenge.pace}|${challenge.escaped ? 1 : 0}`
}

function solveCatch(game: GameV3, start: WorldState) {
  const startKey = challengeKey(start)
  if (!startKey) return
  const queue = [start]
  const seen = new Set([startKey])
  for (let index = 0; index < queue.length; index++) {
    const state = queue[index]
    if (state.phase !== 'challenge') return state
    for (const dir of directions) {
      const next = step(game, state, { type: 'pursuit', dir })
      if (next === state) continue
      if (next.phase !== 'challenge' || next.questIndex !== state.questIndex) return next
      const key = challengeKey(next)
      if (!key || seen.has(key)) continue
      seen.add(key)
      queue.push(next)
    }
  }
}

export function canWin(game: GameV3) {
  return play(game, 0) && (!game.quests.some(q => q.type === 'fork') || play(game, 1))
}

function play(game: GameV3, choice: 0 | 1) {
  let state = initial(game)
  let budget = game.quests.length
  for (const q of game.quests) {
    if (q.type === 'collect') budget += q.objectIds.length - 1
    if (q.type === 'build') budget += q.placeIds.length - 1
    if (q.type === 'garden') budget += q.placeIds.length - 1
    if (q.type === 'voyage' || q.type === 'fork') budget += 2
    if (q.type === 'talk') budget += game.npcs.find(n => n.id === q.npcId)?.lines.length ?? 0
    if (q.type === 'pattern') budget += q.sequence.length
    if (q.type === 'catch') budget += 1
    if (q.type === 'investigate') budget += q.clues.length - 1
    if (q.type === 'identify') budget += 1
  }
  while (budget-- > 0 && state.phase !== 'end') {
    const q = game.quests[state.questIndex]
    if (state.phase === 'dialogue') {
      state = step(game, state, { type: 'choose', i: q.type === 'fork' ? choice : 0 })
      continue
    }
    if (state.phase === 'challenge') {
      if (q.type === 'catch') {
        const next = solveCatch(game, state)
        if (!next) return false
        state = next
        continue
      }
      if (q.type !== 'pattern' || !state.challenge) return false
      state = step(game, state, { type: 'challenge', input: q.sequence[state.challenge.position] })
      continue
    }
    if (state.phase === 'field') {
      if (q.type !== 'identify') return false
      const answer = q.variants.findIndex(({ id }) => id === q.correctId)
      if (answer < 0) return false
      state = step(game, state, { type: 'choose', i: answer })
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
