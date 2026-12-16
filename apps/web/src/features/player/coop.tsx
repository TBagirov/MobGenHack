import { useEffect, useRef } from 'react'
import type { JourneyRole, JourneySession } from '@iskra/engine'
import { Button } from '../../ui'
import './coop.css'

const roles: readonly JourneyRole[] = ['guide', 'keeper']
const labels: Record<JourneyRole, string> = {
  guide: 'Проводник',
  keeper: 'Хранитель',
}

export function CoopBar<S>({
  session,
  onStart,
  finished = false,
}: {
  session: JourneySession<S>
  onStart: () => void
  finished?: boolean
}) {
  if (session.mode === 'solo') {
    if (session.moves > 0) return null
    return (
      <div className="coop-entry">
        <p>Эту игру можно пройти вдвоём за одним устройством.</p>
        <Button data-coop-control onClick={onStart}>
          Играть вдвоём
        </Button>
      </div>
    )
  }

  const active = labels[session.actor]
  const state = finished
    ? 'Игра завершена'
    : session.ready
      ? `Ходит: ${active}`
      : `Передача хода: ${active}`
  return (
    <div
      className="coop-roles"
      role="status"
      aria-live="polite"
      data-ready={finished || session.ready}
      data-actor={session.actor}
    >
      <strong>{state}</strong>
      <span className="coop-role-list">
        {roles.map((role) => (
          <span
            className="coop-role"
            key={role}
            data-active={!finished && session.ready && session.actor === role ? true : undefined}
          >
            {labels[role]}
          </span>
        ))}
      </span>
    </div>
  )
}

export function CoopHandoff<S>({
  session,
  onConfirm,
}: {
  session: JourneySession<S>
  onConfirm: () => void
}) {
  const button = useRef<HTMLButtonElement>(null)
  const visible = session.mode === 'coop' && !session.ready

  useEffect(() => {
    if (!visible) return
    button.current?.focus({ preventScroll: true })
    const frame = requestAnimationFrame(() => button.current?.focus({ preventScroll: true }))
    return () => cancelAnimationFrame(frame)
  }, [visible])

  if (!visible) return null
  const recipient = labels[session.actor]
  return (
    <section className="coop-handoff stack" aria-labelledby="coop-handoff-title">
      <h2 id="coop-handoff-title">Ход передан: {recipient}</h2>
      <p>Передайте устройство участнику «{recipient}» и подтвердите, когда он будет готов.</p>
      <Button ref={button} className="primary" data-coop-control onClick={onConfirm}>
        Продолжить как {recipient}
      </Button>
    </section>
  )
}

export function CoopOutcome<S>({
  session,
  result,
}: {
  session: JourneySession<S>
  result: 'win' | 'retry'
}) {
  if (session.mode !== 'coop') return null
  return (
    <p className="coop-outcome" role="status">
      {result === 'win'
        ? 'Общий результат: победа! Проводник и Хранитель прошли игру вместе.'
        : 'Общий результат: пока не победа. Проводник и Хранитель могут попробовать ещё раз.'}
    </p>
  )
}
