export type JourneyMode = 'solo' | 'coop'
export type JourneyRole = 'guide' | 'keeper'

/** `actor` is the current player, or the expected recipient while `ready` is false. */
export type JourneySession<S> = {
  readonly mode: JourneyMode
  readonly state: S
  readonly actor: JourneyRole
  readonly ready: boolean
  readonly moves: number
}

const nextRole = (role: JourneyRole): JourneyRole => (role === 'guide' ? 'keeper' : 'guide')

export function soloJourney<S>(state: S): JourneySession<S> {
  return { mode: 'solo', state, actor: 'guide', ready: true, moves: 0 }
}

export function coopJourney<S>(state: S): JourneySession<S> {
  return { mode: 'coop', state, actor: 'guide', ready: true, moves: 0 }
}

/** Applies one turn only for the active participant while the device is ready. */
export function applyJourney<S>(
  session: JourneySession<S>,
  actor: JourneyRole,
  transition: (state: S) => S,
): JourneySession<S> {
  if (!session.ready || actor !== session.actor) return session
  const state = transition(session.state)
  if (state === session.state) return session
  const next = { state, moves: session.moves + 1 }
  if (session.mode === 'solo') return { ...session, ...next }
  return { ...session, ...next, actor: nextRole(session.actor), ready: false }
}

/** Accepts a handoff only from the participant named in the pending card. */
export function confirmJourney<S>(
  session: JourneySession<S>,
  actor: JourneyRole,
): JourneySession<S> {
  if (session.mode !== 'coop' || session.ready || actor !== session.actor) return session
  return { ...session, ready: true }
}

export function restartJourney<S>(state: S, mode: JourneyMode): JourneySession<S> {
  return mode === 'coop' ? coopJourney(state) : soloJourney(state)
}
