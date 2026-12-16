import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { Direction, GameV3, PlayerProps } from '@iskra/contracts'
import { route, targets, type WorldAction, type WorldState } from '@iskra/engine'
import { Button, ErrorNote, Title } from '../ui'
import { message } from '../api/client'
import { MoodNarrator, moodRootProps } from '../mood'
import { CatchChallenge } from './catch'
import { CoopBar, CoopHandoff, CoopOutcome } from '../features/player/coop'
import type { JourneyController } from '../features/player/journey'
import { FieldNotes } from './field-notes'
import { PatternChallenge } from './pattern'
import { drawWorld } from './render'
import { questAction } from './actions'
import './world.css'

const arrows = { up: '↑', left: '←', down: '↓', right: '→' }
const labels = { up: 'Вверх', left: 'Влево', down: 'Вниз', right: 'Вправо' }
const keys: Record<string, Direction> = {
  ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
  KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right',
}
type Props = PlayerProps & {
  game: GameV3
  journey: JourneyController<WorldState, WorldAction>
}

function Victory({ game, revision, nickname, onPublish, onEdit, onRemix, onExit, reset, ending, journey, confirmedClueId }:
  Props & { reset: () => void; ending?: string; confirmedClueId?: string }) {
  const [status, setStatus] = useState<'ready' | 'confirm' | 'pending' | 'done'>('ready')
  const [error, setError] = useState('')
  const investigation = game.quests.find(q => q.type === 'investigate')
  const confirmedClue = investigation?.type === 'investigate'
    ? investigation.clues.find(({ objectId }) => objectId === confirmedClueId) : undefined
  const confirmedObject = confirmedClue
    ? game.objects.find(({ id }) => id === confirmedClue.objectId) : undefined
  async function publish() {
    if (!onPublish) return
    setStatus('pending')
    setError('')
    try {
      await onPublish()
      setStatus('done')
    } catch (e) {
      setError(message(e))
      setStatus('confirm')
    }
  }
  return (
    <section className="forest-panel stack">
      <Title>Победа!</Title>
      {game.quests.some(q => q.type === 'voyage') && (
        <svg aria-hidden="true" width="90" height="76" viewBox="0 0 90 76" className="voyage-prize"
          stroke="#542f25" strokeWidth="3" strokeLinejoin="round">
          <path fill="#cd7940" d="M12 41V29Q12 17 24 17h42q12 0 12 12v12Z" />
          <path fill="#68352e" d="M17 38V28q0-5 8-5h40q8 0 8 5v10Z" />
          <path fill="#ffe063" d="m45 2 7 14 16 2-12 12 3 16-14-8-14 8 3-16-12-12 16-2Z" />
          <path fill="#e88e47" d="M9 39h72v30H9Z" />
          <path fill="#ffd04f" d="M18 39h7v30h-7ZM65 39h7v30h-7ZM38 39h14v14H38Z" />
        </svg>
      )}
      <p>{ending ?? game.winText}</p>
      {confirmedClue && confirmedObject && (
        <p className="field-confirmed" data-confirmed-clue={confirmedClue.objectId}>
          Подтверждено уликой «{confirmedObject.label}»: {confirmedClue.observation}
        </p>
      )}
      <CoopOutcome session={journey.session} result="win" />
      {status === 'ready' ? <>
        {onPublish && <Button className="primary" onClick={() => setStatus('confirm')}>Опубликовать</Button>}
        {onEdit && <Button onClick={onEdit}>Изменить</Button>}
        {onRemix && <Button onClick={onRemix}>Сделать свою версию</Button>}
        <Button onClick={reset}>Сыграть ещё</Button>
      </> : status === 'done' ? <>
        <p role="status">Игра в ленте! Версия {revision}</p>
        {onEdit && <Button onClick={onEdit}>Изменить игру</Button>}
      </> : <>
        <p>Другие увидят игру «{game.title}» и твой ник «{nickname}».</p>
        <ErrorNote error={error} />
        <Button className="primary" disabled={status === 'pending'} onClick={publish}>Подтвердить публикацию</Button>
        <Button disabled={status === 'pending'} onClick={() => setStatus('ready')}>Отменить</Button>
      </>}
      {status !== 'pending' && <Button onClick={onExit}>Открыть ленту</Button>}
    </section>
  )
}

export function WorldPlayer(props: Props) {
  const { game, onExit, journey } = props
  const { session, act, confirm, startCoop, restart } = journey
  const state = session.state
  const [panel, setPanel] = useState<'bag' | 'hint' | 'exit' | null>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const map = useRef<HTMLDivElement>(null)
  const actionButton = useRef<HTMLButtonElement>(null)
  const previousPhase = useRef(state.phase)
  const timer = useRef<number | undefined>(undefined)
  const waiting = session.mode === 'coop' && !session.ready && state.phase !== 'end'
  const wasWaiting = useRef(waiting)
  const playing = session.ready && state.phase === 'play' && panel !== 'exit'
  const path = useMemo(() => playing ? route(game, state) : undefined, [game, state, playing])
  const quest = game.quests[state.questIndex]
  const npc = quest.type === 'talk' || quest.type === 'fork'
    ? game.npcs.find(n => n.id === quest.npcId) : undefined
  const action = questAction(game, quest, state)
  const clueObjects = game.objects.filter(({ kind }) => kind === 'clue')
  const observedClues = clueObjects.filter(({ id }) => state.flags[id]).map(({ id }) => id)
  const voyage = quest.type === 'voyage'
  const gardenStatus = quest.type === 'garden'
    ? `${quest.text}: ${state.progress} из ${quest.placeIds.length}`
    : undefined
  const heading = quest.type === 'fork' && state.choice
    ? state.choice === 'beacon' ? 'Зажги маяк' : 'Передай огонёк совёнку'
    : quest.type === 'trail' && state.choice === 'beacon' ? 'Пройди через ворота на мосту'
    : gardenStatus ?? (!voyage ? quest.text : state.raft === 'landed' ? 'Открой тайник'
    : state.raft === 'sailing' ? 'Плыви к флажку' : 'Плот готов! Садись'
    )
  const hint = quest.type === 'fork' && state.choice
    ? state.choice === 'beacon' ? 'Иди к маяку у моста и зажги его.' : 'У Шуршика нажми «Передать».'
    : quest.type === 'trail' && state.choice === 'beacon' ? 'Маяк открыл ворота. Встань на светлый настил моста.'
    : voyage && state.raft === 'landed' ? 'Подойди к сундуку и нажми «Открыть тайник».'
    : voyage && state.raft === 'sailing' ? 'Подплыви к флажку и нажми «Высадиться».'
    : quest.hint.replace('«Действие»', `«${action?.label ?? 'Действие'}»`)
  const fieldMistake = state.phase === 'field' && quest.type === 'identify'
    ? quest.variants.find(({ id }) => id === state.fieldMistake) : undefined
  const announcement = state.phase === 'field'
    ? fieldMistake ? `Не сходится. ${fieldMistake.hint ?? ''}` : 'Полевой блокнот открыт.'
    : state.phase === 'end' && state.confirmedClueId
      ? `Ответ подтверждён. ${state.ending ?? game.winText}`
      : quest.type === 'investigate' ? `Осмотрено улик: ${state.progress} из ${quest.clues.length}.` : ''
  useEffect(() => {
    if ((previousPhase.current === 'challenge' || previousPhase.current === 'dialogue' ||
      previousPhase.current === 'field') && playing)
      actionButton.current?.focus({ preventScroll: true })
    previousPhase.current = state.phase
  }, [playing, state.phase])
  useEffect(() => {
    if (wasWaiting.current && !waiting && session.ready && state.phase !== 'end') {
      const controls = [
        map.current?.querySelector<HTMLElement>('.forest-panel button:not(:disabled)'),
        map.current?.querySelector<HTMLElement>('.forest-action:not(:disabled)'),
        map.current?.querySelector<HTMLElement>('.forest-pad button:not(:disabled)'),
      ]
      controls.find(Boolean)?.focus({ preventScroll: true })
    }
    wasWaiting.current = waiting
  }, [waiting, session.ready, state.phase])
  const stop = useCallback(() => {
    window.clearInterval(timer.current)
    timer.current = undefined
  }, [])
  const walk = useCallback((dir: Direction) => {
    stop()
    if (!session.ready) return
    const move = () => act({ type: 'move', dir })
    move()
    timer.current = window.setInterval(move, 160)
  }, [act, session.ready, stop])
  useLayoutEffect(() => {
    const view = canvas.current
    if (!view) return
    const ids = targets(game, state).map((o) => o.id)
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduced) {
      const render = () => drawWorld(view, game, state, 0, ids)
      render()
      const observer = new ResizeObserver(render)
      observer.observe(view)
      return () => observer.disconnect()
    }
    let frame = 0
    function paint(time: number) {
      if (view) drawWorld(view, game, state, time, ids)
      frame = requestAnimationFrame(paint)
    }
    frame = requestAnimationFrame(paint)
    return () => cancelAnimationFrame(frame)
  }, [game, state])
  useEffect(() => {
    function keydown(event: KeyboardEvent) {
      if (event.altKey || event.ctrlKey || event.metaKey) return
      if (event.key === 'Escape') {
        if (session.ready) {
          setPanel(null)
          act({ type: 'close' })
        }
        return
      }
      if (state.phase === 'challenge' && quest.type === 'catch') {
        if (!session.ready || document.hidden) return
        const dir = keys[event.code]
        if (!dir) return
        event.preventDefault()
        if (!event.repeat) {
          stop()
          act({ type: 'pursuit', dir })
        }
        return
      }
      if (!playing || document.hidden) return
      const dir = keys[event.code]
      if (dir) {
        event.preventDefault()
        if (!event.repeat) walk(dir)
      } else if (event.code === 'KeyE' || (event.code === 'Space' && !(event.target instanceof HTMLButtonElement))) {
        event.preventDefault()
        if (!event.repeat) {
          stop()
          act({ type: 'interact' })
        }
      }
    }
    function release(event: KeyboardEvent) {
      if (keys[event.code]) stop()
    }
    window.addEventListener('keydown', keydown)
    window.addEventListener('keyup', release)
    window.addEventListener('blur', stop)
    document.addEventListener('visibilitychange', stop)
    return () => {
      stop()
      window.removeEventListener('keydown', keydown)
      window.removeEventListener('keyup', release)
      window.removeEventListener('blur', stop)
      document.removeEventListener('visibilitychange', stop)
    }
  }, [act, playing, quest.type, session.ready, state.phase, stop, walk])
  return (
    <section className="forest-game" {...moodRootProps(game.mood)}>
      <CoopBar session={session} onStart={startCoop} finished={state.phase === 'end'} />
      <div className="forest-hud">
        <div>
          <small>{game.title} · v{props.revision} · {state.questIndex + 1} из {game.quests.length}</small>
          <Title>
            {heading}
            {quest.type === 'collect' && `: ${state.progress} из ${quest.objectIds.length}`}
            {quest.type === 'investigate' && `: ${state.progress} из ${quest.clues.length}`}
          </Title>
        </div>
        <strong aria-live="polite"><span className="sr">Звёзд: </span><span aria-hidden="true">★ </span>{state.stars}</strong>
      </div>
      <MoodNarrator mood={game.mood} />
      {clueObjects.length > 0 &&
        <p className="sr" role="status" aria-live="polite">{announcement}</p>}
      <div ref={map} className="forest-map">
        <canvas ref={canvas}
          aria-label={`Карта: ${game.intro}${clueObjects.length
            ? ` Осмотрено улик: ${observedClues.length} из ${clueObjects.length}.` : ''}`}
          data-cell={`${state.hero.x},${state.hero.y}`} data-raft={state.raft ?? 'ashore'}
          data-observed-clues={observedClues.join(',')} />
        {(playing || quest.type === 'garden') && <div className="forest-guide" role="status">
          {gardenStatus && <span>{gardenStatus}{playing ? ' · ' : ''}</span>}
          {playing && <>
            {panel === 'bag' && <div>Рюкзак: {state.inventory.map((id) => game.objects.find((o) => o.id === id)?.label).join(', ') || 'пока пусто'}</div>}
            {panel === 'hint' && <div>{hint}</div>}
            {!path || !action ? 'Нет пути к цели' : path.length
              ? `${arrows[path[0]]} До цели: ${path.length}`
              : `Цель рядом · ${action.label}`}
          </>}
        </div>}
        {playing && <>
          <div className="forest-pad">
            {(['up', 'left', 'down', 'right'] as const).map((dir) =>
              <Button key={dir} aria-label={labels[dir]}
                onPointerDown={(e) => {
                  if (e.button !== 0) return
                  e.currentTarget.setPointerCapture(e.pointerId)
                  walk(dir)
                }}
                onLostPointerCapture={stop}
                onPointerUp={stop}
                onPointerCancel={stop}
                onClick={(e) => { if (!e.detail) act({ type: 'move', dir }) }}>
                {arrows[dir]}
              </Button>
            )}
          </div>
          {state.raft === 'sailing' && <Button className="voyage-return" onClick={() => {
            stop()
            act({ type: 'returnToPier' })
            actionButton.current?.focus({ preventScroll: true })
          }}>К причалу</Button>}
          {action && <Button ref={actionButton} aria-label={action.label} title={action.label}
            className={`forest-action ${path?.length === 0 ? 'near' : ''}`}
            onClick={() => { stop(); act({ type: 'interact' }) }}>
            <svg aria-hidden="true" viewBox="0 0 48 48" stroke="currentColor" fill="none"
              strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round">
              {action.picture}
            </svg>
          </Button>}
        </>}
        {session.ready && state.phase === 'dialogue' && npc && <section className="forest-panel stack">
          <Title>{npc.name}</Title>
          <p aria-live="polite">{npc.lines[state.progress]}</p>
          {quest.type === 'fork' ? <>
            <Button className="primary" onClick={() => act({ type: 'choose', i: 0 })}>
              Зажечь маяк и открыть тропу
            </Button>
            <Button onClick={() => act({ type: 'choose', i: 1 })}>
              Отдать свет и проводить совёнка
            </Button>
          </> : <Button className="primary" onClick={() => act({ type: 'choose', i: 0 })}>Дальше</Button>}
        </section>}
        {session.ready && state.phase === 'challenge' && state.challenge && quest.type === 'pattern' && (
          <PatternChallenge
            art={game.art}
            quest={quest}
            attempt={state.challenge}
            onInput={(input) => act({ type: 'challenge', input })}
            onClose={() => act({ type: 'close' })}
          />
        )}
        {session.ready && state.phase === 'challenge' && state.catch && quest.type === 'catch' && (
          <CatchChallenge
            quest={quest}
            state={state.catch}
            onMove={(dir) => { stop(); act({ type: 'pursuit', dir }) }}
            onClose={() => act({ type: 'close' })}
          />
        )}
        {session.ready && state.phase === 'field' && quest.type === 'identify' && (
          <FieldNotes game={game} quest={quest} state={state}
            choose={(i) => act({ type: 'choose', i })}
            close={() => act({ type: 'close' })} />
        )}
        {state.phase === 'end' && <Victory {...props} journey={journey} ending={state.ending}
          confirmedClueId={state.confirmedClueId}
          reset={() => { setPanel(null); restart() }} />}
        {panel === 'exit' && <section className="forest-panel stack">
          <Title>Выйти из игры?</Title>
          <p>При следующем запуске путь начнётся заново.</p>
          <Button className="primary" onClick={() => setPanel(null)}>Продолжить</Button>
          <Button onClick={onExit}>Выйти в ленту</Button>
        </section>}
      </div>
      {waiting && <CoopHandoff session={session} onConfirm={confirm} />}
      {playing && <div className="forest-tools">
        <Button aria-pressed={panel === 'bag'} onClick={() => setPanel(panel === 'bag' ? null : 'bag')}>Рюкзак · {state.inventory.length}</Button>
        <Button aria-pressed={panel === 'hint'} onClick={() => setPanel(panel === 'hint' ? null : 'hint')}>Подсказка</Button>
        <Button onClick={() => setPanel('exit')}>Выйти</Button>
      </div>}
    </section>
  )
}
