import { useEffect, useRef, useState } from 'react'
import { Fish, Shell, Star, Waves } from 'lucide-react'
import type { Art, WorldQuest } from '@iskra/contracts'
import type { WorldState } from '@iskra/engine'
import { Button } from '../ui'

const fireflies = [
  { shape: '●', name: 'Круг', color: 'amber' },
  { shape: '▲', name: 'Треугольник', color: 'mint' },
  { shape: '◆', name: 'Ромб', color: 'sky' },
  { shape: '✦', name: 'Звезда', color: 'rose' },
]

const seaSigns = [
  { shape: <Shell />, name: 'Ракушка', color: 'rose' },
  { shape: <Waves />, name: 'Волна', color: 'sky' },
  { shape: <Fish />, name: 'Рыбка', color: 'mint' },
  { shape: <Star />, name: 'Звезда', color: 'amber' },
]

type Props = {
  art: Art
  quest: Extract<WorldQuest, { type: 'pattern' }>
  attempt: NonNullable<WorldState['challenge']>
  onInput: (input: number) => void
  onClose: () => void
}

export function PatternChallenge({ art, quest, attempt, onInput, onClose }: Props) {
  const ocean = art === 'ocean'
  const lights = ocean ? seaSigns : fireflies
  const [preview, setPreview] = useState(true)
  const heading = useRef<HTMLHeadingElement>(null)
  const firstLight = useRef<HTMLButtonElement>(null)
  const { sequence } = quest

  useEffect(() => {
    if (preview) heading.current?.focus()
    else firstLight.current?.focus()
  }, [preview])

  useEffect(() => {
    if (preview) return
    function onKey(event: KeyboardEvent) {
      if (event.altKey || event.ctrlKey || event.metaKey || document.hidden) return
      if (!/^[1-4]$/.test(event.key)) return
      event.preventDefault()
      if (!event.repeat) onInput(Number(event.key) - 1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onInput, preview])

  return (
    <section className="forest-panel forest-pattern stack" aria-labelledby="pattern-title">
      <h2 id="pattern-title" tabIndex={-1} ref={heading}>Повтори узор</h2>
      {preview ? (
        <>
          <p>{ocean ? 'Запомни морские знаки слева направо.' : 'Запомни светлячков слева направо.'}</p>
          <ol className="pattern-sequence" aria-label="Узор">
            {sequence.map((symbol, index) => {
              const light = lights[symbol]
              return (
                // biome-ignore lint/suspicious/noArrayIndexKey: The fixed sequence can repeat symbols and each cell has a distinct position.
                <li key={index} data-color={light.color}>
                  <span aria-hidden="true">{light.shape}</span>
                  <span className="sr">{light.name}</span>
                </li>
              )
            })}
          </ol>
          <Button className="primary" onClick={() => setPreview(false)}>Начать повтор</Button>
        </>
      ) : (
        <>
          <p className="pattern-progress" role="status">
            {attempt.mistake ? 'Почти! Попробуй с начала. ' : ''}
            {attempt.position} из {sequence.length}
          </p>
          <div className="pattern-buttons">
            {lights.map((light, index) => (
              <Button
                key={light.name}
                className="pattern-light"
                ref={index === 0 ? firstLight : undefined}
                data-color={light.color}
                aria-keyshortcuts={String(index + 1)}
                onClick={() => onInput(index)}
              >
                <span aria-hidden="true">{light.shape}</span>
                <span>{light.name}</span>
                <span className="pattern-key" aria-hidden="true">{index + 1}</span>
              </Button>
            ))}
          </div>
          <Button onClick={() => setPreview(true)}>Показать узор</Button>
        </>
      )}
      <Button className="plain" onClick={onClose}>{ocean ? 'Вернуться на остров' : 'Вернуться в лес'}</Button>
    </section>
  )
}
