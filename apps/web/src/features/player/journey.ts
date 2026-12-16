import { useCallback, useEffect, useRef, useState } from 'react'
import type { BookGame, Game, GameAction, GameStep, GameV3 } from '@iskra/contracts'
import {
  applyJourney,
  confirmJourney,
  coopJourney,
  initial,
  restartJourney,
  soloJourney,
  step,
  type JourneySession,
  type WorldAction,
  type WorldState,
} from '@iskra/engine'

type GameState = GameStep | WorldState
type AnyAction = GameAction | WorldAction

export type JourneyController<S, A> = {
  readonly session: JourneySession<S>
  act(action: A): void
  confirm(): void
  startCoop(): void
  restart(): void
}

export function useJourney(game: GameV3): JourneyController<WorldState, WorldAction>
export function useJourney(game: BookGame): JourneyController<GameStep, GameAction>
export function useJourney(game: Game): JourneyController<GameState, AnyAction>
export function useJourney(game: Game): JourneyController<GameState, AnyAction> {
  const [session, setSession] = useState<JourneySession<GameState>>(() =>
    soloJourney(initial(game)),
  )
  const currentGame = useRef(game)

  useEffect(() => {
    if (currentGame.current === game) return
    currentGame.current = game
    setSession(soloJourney(initial(game)))
  }, [game])

  const act = useCallback((action: AnyAction) => {
    if (action.type === 'reset') return
    setSession((current) =>
      applyJourney(current, current.actor, (state) => advance(game, state, action)),
    )
  }, [game])

  const confirm = useCallback(() => {
    setSession((current) => confirmJourney(current, current.actor))
  }, [])

  const startCoop = useCallback(() => {
    setSession(coopJourney(initial(game)))
  }, [game])

  const restart = useCallback(() => {
    setSession((current) => restartJourney(initial(game), current.mode))
  }, [game])

  return { session, act, confirm, startCoop, restart }
}

function advance(game: Game, state: GameState, action: AnyAction): GameState {
  if ('hero' in state) {
    if (game.schemaVersion !== 3) return state
    return step(game, state, action as WorldAction)
  }
  if (game.schemaVersion === 3) return state
  return step(game, state, action as GameAction)
}
