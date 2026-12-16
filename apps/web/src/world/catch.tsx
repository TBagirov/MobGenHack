import type { Direction, WorldQuest } from '@iskra/contracts'
import { CATCH_BOARD_SIZE, type CatchState } from '@iskra/engine'
import { Button, Title } from '../ui'

const controls: readonly [Direction, string, string][] = [
  ['up', '↑', 'Вверх'],
  ['left', '←', 'Влево'],
  ['down', '↓', 'Вниз'],
  ['right', '→', 'Вправо'],
]

type Props = {
  quest: Extract<WorldQuest, { type: 'catch' }>
  state: CatchState
  onMove: (dir: Direction) => void
  onClose: () => void
}

export function CatchChallenge({ quest, state, onMove, onClose }: Props) {
  const position = `Герой: (${state.hero.x + 1}, ${state.hero.y + 1}). Искра: (${state.spark.x + 1}, ${state.spark.y + 1}).`
  const status = state.escaped
    ? `Искра ускользнула — попробуй ещё. ${position} Осталось ходов: ${state.left}.`
    : `Осталось ходов: ${state.left}. ${position}`
  const cells = Array.from({ length: CATCH_BOARD_SIZE * CATCH_BOARD_SIZE }, (_, index) => ({
    index,
    x: index % CATCH_BOARD_SIZE,
    y: Math.floor(index / CATCH_BOARD_SIZE),
  }))
  return (
    <section className="forest-panel catch-panel stack" aria-label={quest.text}>
      <Title>Поймай искру</Title>
      <p className="catch-status" role="status">{status}</p>
      <div className="catch-board" role="img" aria-label={`Поле погони ${CATCH_BOARD_SIZE} на ${CATCH_BOARD_SIZE}`}>
        {cells.map(({ index, x, y }) => (
          <span key={index} className="catch-cell" aria-hidden="true">
            {x === state.hero.x && y === state.hero.y && <span className="catch-hero" />}
            {x === state.spark.x && y === state.spark.y && <span className="catch-spark">✦</span>}
          </span>
        ))}
      </div>
      <div className="catch-controls">
        {controls.map(([dir, arrow, label]) => (
          <Button key={dir} aria-label={label} onClick={() => onMove(dir)}>
            <span aria-hidden="true">{arrow}</span>
          </Button>
        ))}
      </div>
      <Button className="plain" onClick={onClose}>Вернуться на карту</Button>
    </section>
  )
}
