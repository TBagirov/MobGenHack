import { useEffect, useRef, useState } from 'react'
import { Star, Lightbulb, ArrowRight, Check } from 'lucide-react'
import type { BookGame, GameAction, GameStep, GameV3, PlayerProps } from '@iskra/contracts'
import { WorldPlayer } from '../../world'
import { message } from '../../api/client'
import { Illustration, SearchItemArt, SearchSceneBackdrop, AssemblyPieceArt, BridgeBackdrop } from '../../art'
import { MoodNarrator, moodRootProps } from '../../mood'
import { Button, Title, ErrorNote } from '../../ui'
import { CoopBar, CoopHandoff, CoopOutcome } from './coop'
import { type JourneyController, useJourney } from './journey'

export function Player(props: PlayerProps) {
  const { game } = props
  return game.schemaVersion === 3 ? (
    <WorldJourney {...props} game={game} />
  ) : (
    <BookJourney {...props} game={game} />
  )
}

function WorldJourney(props: PlayerProps & { game: GameV3 }) {
  const journey = useJourney(props.game)
  return <WorldPlayer {...props} journey={journey} />
}

function BookJourney(props: PlayerProps & { game: BookGame }) {
  const journey = useJourney(props.game)
  return <BookPlayer {...props} journey={journey} />
}

function BookPlayer({
  game,
  revision,
  onEdit,
  onExit,
  onPublish,
  onRemix,
  nickname,
  journey,
}: PlayerProps & {
  game: BookGame
  journey: JourneyController<GameStep, GameAction>
}) {
  const { session, act, confirm, startCoop, restart } = journey
  const state = session.state
  const [publish, setPublish] = useState<'ready' | 'confirm' | 'pending' | 'done'>('ready')
  const [error, setError] = useState('')
  // сборка: выбранная деталь и подсказка живут в рамках сцены (index)
  const [sel, setSel] = useState<{ index: number; picked: number | null; notice: string }>({
    index: -1,
    picked: null,
    notice: '',
  })
  const [ghost, setGhost] = useState<{ x: number; y: number } | null>(null)
  const drag = useRef<{ piece: number; moved: boolean } | null>(null)
  const page = useRef<HTMLElement>(null)
  const index = state.phase === 'end' ? -1 : state.index
  const waiting = session.mode === 'coop' && !session.ready && state.phase !== 'end'
  const wasWaiting = useRef(waiting)
  const position = `${state.phase}:${index}:${session.mode}:${session.moves}:${session.ready}`
  const lastPosition = useRef(position)
  if (lastPosition.current !== position) {
    // смена сцены/фазы (в т.ч. «Сыграть ещё») не должна сохранять выбор детали и подсказку
    lastPosition.current = position
    if (sel.picked !== null || sel.notice) setSel({ index, picked: null, notice: '' })
    if (ghost) setGhost(null)
    drag.current = null
  }
  const picked = sel.index === index ? sel.picked : null
  const notice = sel.index === index ? sel.notice : ''
  useEffect(() => {
    if (wasWaiting.current && !waiting && session.ready && state.phase !== 'end') {
      page.current
        ?.querySelector<HTMLElement>('button:not([data-coop-control]):not(:disabled)')
        ?.focus({ preventScroll: true })
    }
    wasWaiting.current = waiting
  }, [waiting, session.ready, state.phase])
  async function send() {
    if (!onPublish) return
    setPublish('pending')
    setError('')
    try {
      await onPublish()
      setPublish('done')
    } catch (e) {
      setPublish('confirm')
      setError(message(e))
    }
  }
  function pick(piece: number) {
    if (!session.ready) return
    setSel((v) => ({ index, picked: v.picked === piece ? null : piece, notice: '' }))
  }
  function place(piece: number, placeIndex: number) {
    if (!session.ready || state.phase !== 'build') return
    const scene = game.scenes[state.index]
    if (!('pieces' in scene)) return
    if (state.filled.includes(placeIndex)) {
      setSel({ index, picked: piece, notice: 'Это место уже занято.' })
      act({ type: 'place', piece, place: placeIndex })
      return
    }
    if (scene.places[placeIndex].accepts !== scene.pieces[piece].id) {
      setSel({ index, picked: piece, notice: 'Эта деталь сюда не подходит.' })
      act({ type: 'place', piece, place: placeIndex })
      return
    }
    setSel({ index, picked: null, notice: '' })
    act({ type: 'place', piece, place: placeIndex })
  }
  const scene = state.phase === 'end' ? null : game.scenes[state.index]
  return (
    <div className="book player" {...moodRootProps(game.mood)}>
      <div className="art">
        <Illustration art={game.art} hero={game.idea.hero} heroName={game.idea.heroName} />
      </div>
      <section ref={page} className="page stack">
        <CoopBar session={session} onStart={startCoop} finished={state.phase === 'end'} />
        <div className="row status">
          <span>
            {state.phase === 'end' ? 'Итог' : `Шаг ${state.index + 1} из 3`} · v{revision}
          </span>
          <strong>
            <span className="sr">Звёзд</span>
            <Star fill="#ffcf66" />
            {state.stars} / 3
          </strong>
        </div>
        <MoodNarrator mood={game.mood} />
        <Title key={state.phase === 'end' ? 'end' : state.index}>
          {state.phase === 'end'
            ? state.result === 'win'
              ? 'Победа!'
              : 'Почти получилось!'
            : game.title}
        </Title>
        {state.phase === 'end' ? (
          <>
            <p>{game.endings[state.result]}</p>
            <CoopOutcome session={session} result={state.result} />
            {publish === 'done' ? (
              <>
                <p role="status">Игра в ленте! Версия {revision}</p>
                <Button className="primary" onClick={onExit}>
                  Открыть ленту
                </Button>
              </>
            ) : publish !== 'ready' ? (
              <>
                <p>
                  Другие увидят игру «{game.title}» и твой ник «{nickname}».
                </p>
                <ErrorNote error={error} />
                <Button className="primary" disabled={publish === 'pending'} onClick={send}>
                  Подтвердить публикацию
                </Button>
                <Button disabled={publish === 'pending'} onClick={() => setPublish('ready')}>
                  Отменить
                </Button>
              </>
            ) : (
              <>
                {onEdit && <Button onClick={onEdit}>Изменить</Button>}
                {onPublish && (
                  <Button className="primary" onClick={() => setPublish('confirm')}>
                    Опубликовать
                  </Button>
                )}
                {onRemix && <Button onClick={onRemix}>Сделать свою версию</Button>}
                <Button onClick={restart}>Сыграть ещё</Button>
              </>
            )}
          </>
        ) : waiting ? (
          <CoopHandoff session={session} onConfirm={confirm} />
        ) : (
          scene && (
            <>
              <small>{game.idea.mission} · Собери хотя бы 2 звезды</small>
              <p>{scene.text}</p>
              {state.phase === 'build' && 'pieces' in scene ? (
                <>
                  <div className="build-scene">
                    <BridgeBackdrop />
                    {scene.places.map((target, index) => {
                      const filled = state.filled.includes(index)
                      return (
                        <button
                          type="button"
                          key={`${target.x}-${target.y}`}
                          className="build-place"
                          data-accepts={target.accepts}
                          data-filled={filled || undefined}
                          style={{ left: `${target.x}%`, top: `${target.y}%` }}
                          onClick={() => picked !== null && place(picked, index)}
                        >
                          <span className="sr">
                            {target.label}
                            {filled ? ', собрано' : ''}
                          </span>
                          {filled ? <Check /> : <span aria-hidden="true">?</span>}
                        </button>
                      )
                    })}
                  </div>
                  <fieldset className="build-tray" aria-label="Детали мостика">
                    {scene.pieces.map((piece, index) => {
                      const used = state.filled.some(
                        (placeIndex) => scene.places[placeIndex].accepts === piece.id,
                      )
                      return (
                        <button
                          type="button"
                          key={piece.id}
                          className="build-piece"
                          data-piece-id={piece.id}
                          data-picked={picked === index || undefined}
                          aria-pressed={picked === index}
                          aria-label={used ? `${piece.label}, использована` : piece.label}
                          onPointerDown={(event) => {
                            if (used) return
                            event.currentTarget.setPointerCapture?.(event.pointerId)
                            drag.current = { piece: index, moved: false }
                          }}
                          onPointerMove={(event) => {
                            if (!drag.current || drag.current.piece !== index) return
                            drag.current.moved = true
                            setGhost({ x: event.clientX, y: event.clientY })
                          }}
                          onPointerCancel={() => {
                            drag.current = null
                            setGhost(null)
                          }}
                          onPointerUp={(event) => {
                            const current = drag.current
                            drag.current = null
                            setGhost(null)
                            if (!current?.moved || current.piece !== index) return
                            const under = document
                              .elementFromPoint(event.clientX, event.clientY)
                              ?.closest('.build-place')
                            if (under) {
                              const placeIndex = [...document.querySelectorAll('.build-place')].indexOf(under)
                              if (placeIndex >= 0) place(index, placeIndex)
                            }
                          }}
                          onClick={() => {
                            if (drag.current) return
                            if (!used) pick(index)
                          }}
                        >
                          <AssemblyPieceArt id={piece.id} />
                          <span>{piece.label}</span>
                          {used && <Check />}
                        </button>
                      )
                    })}
                  </fieldset>
                  {ghost && (
                    <div className="build-ghost" style={{ left: ghost.x, top: ghost.y }} aria-hidden="true" />
                  )}
                  <p role="status">
                    Собрано {state.filled.length} из {scene.places.length}
                  </p>
                  {notice && (
                    <p role="status" className="feedback">
                      {notice}
                    </p>
                  )}
                  {state.filled.length === scene.places.length ? (
                    <>
                      <p role="status" className="feedback">
                        {scene.complete}
                      </p>
                      <Button className="primary" onClick={() => act({ type: 'next' })}>
                        {state.index === 2 ? 'Узнать итог' : 'Дальше'}
                        <ArrowRight />
                      </Button>
                    </>
                  ) : (
                    <Button className="plain" onClick={() => act({ type: 'skip' })}>
                      Продолжить без звезды
                    </Button>
                  )}
                  <details>
                    <summary>
                      <Lightbulb />
                      Подсказка
                    </summary>
                    {scene.hint}
                  </details>
                </>
              ) : state.phase === 'buildSkip' && 'skip' in scene ? (
                <>
                  <p role="status" className="feedback">
                    {scene.skip}
                  </p>
                  <Button className="primary" onClick={() => act({ type: 'next' })}>
                    {state.index === 2 ? 'Узнать итог' : 'Дальше'}
                    <ArrowRight />
                  </Button>
                </>
              ) : state.phase === 'search' && 'items' in scene ? (
                <>
                  <div className="search-scene">
                    <SearchSceneBackdrop />
                    {scene.items.map((item, i) => {
                      const found = state.found.includes(i)
                      return (
                        <button
                          type="button"
                          key={`${item.x}-${item.y}`}
                          className="search-item"
                          data-found={found || undefined}
                          style={{ left: `${item.x}%`, top: `${item.y}%` }}
                          onClick={() => act({ type: 'find', item: i })}
                        >
                          <span className="sr">
                            {item.label}
                            {found ? ', найдено' : ''}
                          </span>
                          {found ? <Check /> : <SearchItemArt id={item.id} />}
                        </button>
                      )
                    })}
                  </div>
                  <p role="status">
                    Найдено {state.found.length} из {scene.items.length}
                  </p>
                  {state.found.length === scene.items.length ? (
                    <p role="status" className="feedback">
                      {scene.complete}
                    </p>
                  ) : (
                    <Button className="plain" onClick={() => act({ type: 'skip' })}>
                      Продолжить без звезды
                    </Button>
                  )}
                  <details>
                    <summary>
                      <Lightbulb />
                      Подсказка
                    </summary>
                    {scene.hint}
                  </details>
                  {state.found.length === scene.items.length && (
                    <Button className="primary" onClick={() => act({ type: 'next' })}>
                      {state.index === 2 ? 'Узнать итог' : 'Дальше'}
                      <ArrowRight />
                    </Button>
                  )}
                </>
              ) : state.phase === 'searchSkip' && 'skip' in scene ? (
                <>
                  <p role="status" className="feedback">
                    {scene.skip}
                  </p>
                  <Button className="primary" onClick={() => act({ type: 'next' })}>
                    {state.index === 2 ? 'Узнать итог' : 'Дальше'}
                    <ArrowRight />
                  </Button>
                </>
              ) : state.phase === 'choice' && 'choices' in scene ? (
                <>
                  {scene.choices.map((choice, i) => (
                    <Button
                      className="choice"
                      key={choice.label}
                      onClick={() => act({ type: 'pick', choice: i === 0 ? 0 : 1 })}
                    >
                      {choice.label}
                      <ArrowRight />
                    </Button>
                  ))}
                  <details>
                    <summary>
                      <Lightbulb />
                      Подсказка
                    </summary>
                    {scene.hint}
                  </details>
                </>
              ) : state.phase === 'feedback' && 'choices' in scene ? (
                <>
                  <p role="status" className="feedback">
                    {scene.choices[state.picked].feedback}
                  </p>
                  <Button className="primary" onClick={() => act({ type: 'next' })}>
                    {state.index === 2 ? 'Узнать итог' : 'Дальше'}
                    <ArrowRight />
                  </Button>
                </>
              ) : null}
            </>
          )
        )}
        {publish === 'ready' && (
          <Button
            className="plain"
            onClick={() => {
              if (state.phase === 'end' || window.confirm('Выйти из игры? Ходы начнутся заново.'))
                onExit()
            }}
          >
            Выйти из игры
          </Button>
        )}
      </section>
    </div>
  )
}
