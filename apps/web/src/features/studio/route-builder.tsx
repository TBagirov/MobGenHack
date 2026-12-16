import { useEffect, useRef, useState } from 'react'
import {
  canBuildRoute,
  routeModules,
  type Draft,
  type GameV3,
  type GenerationRequest,
  type Id,
  type RouteModuleId,
} from '@iskra/contracts'
import { message, RequestError } from '../../api/client'
import { Illustration } from '../../art'
import { Button, ErrorNote, Title } from '../../ui'

type Props = {
  readonly base: Draft
  readonly api: import('@iskra/contracts').Api
  readonly onReady: (draft: Draft) => void
  readonly onCancel: () => void
  readonly onOpenDraft?: (versionId: Id) => void
}

type PendingRoute = {
  readonly moduleId: RouteModuleId
  readonly body: GenerationRequest
}

type Phase =
  | 'selecting'
  | 'ready'
  | 'pending'
  | 'retryable'
  | 'conflict-checking'
  | 'conflict-newer'
  | 'occupied'
  | 'check-failed'

const STANDARD_PHASES: readonly Phase[] = ['selecting', 'ready', 'retryable', 'pending']
const LOCKED_MODULE_PHASES: readonly Phase[] = [
  'pending',
  'conflict-checking',
  'conflict-newer',
  'occupied',
  'check-failed',
]

export function RouteBuilder(props: Props) {
  if (!canBuildRoute(props.base.game)) return null
  return <RoutePlanner {...props} game={props.base.game} />
}

function RoutePlanner(props: Props & { readonly game: GameV3 }) {
  const { api, base, game, onCancel, onOpenDraft, onReady } = props
  const [selected, setSelected] = useState<RouteModuleId>()
  const [phase, setPhase] = useState<Phase>('selecting')
  const [pending, setPending] = useState<PendingRoute>()
  const [error, setError] = useState('')
  const [latestVersionId, setLatestVersionId] = useState<Id>()
  const controller = useRef<AbortController | null>(null)
  const mounted = useRef(true)

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      controller.current?.abort()
    }
  }, [])

  async function checkLatest() {
    setPhase('conflict-checking')
    setError('')
    try {
      const latest = await api.latestDraft(base.gameId)
      if (!mounted.current) return
      if (latest.versionId !== base.versionId) {
        setLatestVersionId(latest.versionId)
        setPhase('conflict-newer')
      } else {
        setPhase('occupied')
      }
    } catch (cause) {
      if (!mounted.current) return
      setError(message(cause))
      setPhase('check-failed')
    }
  }

  async function send(body: GenerationRequest, moduleId: RouteModuleId) {
    const request = new AbortController()
    controller.current?.abort()
    controller.current = request
    setPending({ moduleId, body })
    setError('')
    setPhase('pending')
    try {
      const draft = await api.generate(body, request.signal)
      if (!request.signal.aborted && mounted.current) onReady(draft)
    } catch (cause) {
      if (request.signal.aborted || !mounted.current) return
      if (cause instanceof RequestError && cause.code === 'CONFLICT') {
        await checkLatest()
        return
      }
      setError(message(cause))
      setPhase('retryable')
    }
  }

  function choose(moduleId: RouteModuleId) {
    if (LOCKED_MODULE_PHASES.includes(phase)) return
    if (phase === 'retryable' && moduleId === selected) return
    setSelected(moduleId)
    setPending(undefined)
    setError('')
    setLatestVersionId(undefined)
    setPhase('ready')
  }

  function confirm() {
    if (!selected || phase === 'pending' || phase === 'conflict-checking') return
    if (phase === 'retryable' && pending) {
      void send(pending.body, pending.moduleId)
      return
    }
    if (phase !== 'ready' && phase !== 'selecting') return
    const body: GenerationRequest = {
      idea: game.idea,
      edit: { type: 'route', moduleId: selected },
      baseVersionId: base.versionId,
      requestId: crypto.randomUUID(),
      mode: 'rules',
      format: 'world',
    }
    void send(body, selected)
  }

  function openLatest() {
    if (!latestVersionId) return
    if (onOpenDraft) onOpenDraft(latestVersionId)
    else window.location.assign(`/edit/${encodeURIComponent(latestVersionId)}`)
  }

  const chosen = routeModules.find((module) => module.id === selected)
  const isBusy = phase === 'pending' || phase === 'conflict-checking'
  const stages = chosen
    ? ['Поговори с совой', ...chosen.actions, 'Собери звезду маршрута']
    : []

  return (
    <div className="book studio route-builder" aria-busy={isBusy}>
      <div className="art">
        <Illustration hero={game.idea.hero} heroName={game.idea.heroName} art={game.art} />
      </div>
      <section className="page stack">
        <Title>Собери маршрут</Title>
        <p className="route-lead">
          Карта, герой и старт сохранятся. Начало и финал останутся общими, а середину
          маршрута ты выберешь сам.
        </p>
        <p className="route-revision">
          Сохраним версию {base.revision + 1}. Версия {base.revision} останется без изменений.
        </p>

        <section className="route-stages stack" aria-label="Структура маршрута">
          <div className="route-stage">
            <span>Начало</span>
            <strong>Разговор с совой</strong>
          </div>
          <div className="route-stage route-stage-selected">
            <span>Середина</span>
            <strong>{chosen?.title ?? 'Выбери модуль'}</strong>
          </div>
          <div className="route-stage">
            <span>Финал</span>
            <strong>Звезда маршрута</strong>
          </div>
        </section>

        <fieldset disabled={LOCKED_MODULE_PHASES.includes(phase)}>
          <legend>Средний этап</legend>
          <div className="route-modules">
            {routeModules.map((module, index) => (
              <button
                key={module.id}
                type="button"
                className="route-module"
                aria-label={module.title}
                aria-describedby={`route-module-${module.id}`}
                aria-pressed={selected === module.id}
                disabled={LOCKED_MODULE_PHASES.includes(phase)}
                onClick={() => choose(module.id)}
              >
                <span className="route-module-title">
                  <span>{module.title}</span>
                  <span className="route-module-mark">{index + 1}</span>
                </span>
                <span id={`route-module-${module.id}`} className="route-module-copy">
                  {module.description}
                </span>
                <span className="route-module-actions">
                  {module.actions.map((action) => <span key={action}>{action}</span>)}
                </span>
              </button>
            ))}
          </div>
        </fieldset>

        <section className="route-change stack" aria-live="polite">
          <div>
            <span>Было</span>
            <p>{game.quests.map((quest) => quest.text).join(' → ')}</p>
          </div>
          <div>
            <span>Стало</span>
            <p>{stages.length ? stages.join(' → ') : 'Выбери модуль, чтобы увидеть новый путь.'}</p>
          </div>
        </section>

        <div className="route-status stack">
          {phase === 'pending' && <p role="status">Собираем маршрут и проверяем путь…</p>}
          {phase === 'conflict-checking' && <p role="status">Проверяем актуальную версию…</p>}
          {phase === 'retryable' && (
            <p role="status">Маршрут не сохранён. Можно повторить это же действие.</p>
          )}
          {phase === 'occupied' && (
            <p role="status">
              Другая операция ещё выполняется. Маршрут не сохранён; проверь версию ещё раз.
            </p>
          )}
          {phase === 'conflict-newer' && (
            <p role="status">
              Маршрут не сохранён: игра уже изменилась. Открой актуальную версию и собери
              маршрут заново.
            </p>
          )}
          {phase === 'check-failed' && (
            <p role="status">Не удалось проверить последнюю версию. Маршрут не сохранён.</p>
          )}
          <ErrorNote error={error} />
        </div>

        <div className="route-controls stack">
          {STANDARD_PHASES.includes(phase) && (
            <Button
              className="primary"
              disabled={!selected || phase === 'pending'}
              onClick={confirm}
            >
              {phase === 'pending'
                ? 'Собираем маршрут…'
                : phase === 'retryable'
                  ? 'Повторить'
                  : 'Подтвердить маршрут'}
            </Button>
          )}
          {phase === 'conflict-checking' && <Button disabled>Проверяем версию…</Button>}
          {phase === 'conflict-newer' && (
            <Button className="primary" onClick={openLatest}>Открыть актуальную версию</Button>
          )}
          {(phase === 'occupied' || phase === 'check-failed') && (
            <Button className="primary" onClick={() => void checkLatest()}>
              Проверить снова
            </Button>
          )}
          <Button disabled={isBusy} onClick={onCancel}>
            {phase === 'conflict-newer' || phase === 'occupied' || phase === 'check-failed'
              ? 'Вернуться'
              : 'Отменить'}
          </Button>
        </div>
      </section>
    </div>
  )
}
