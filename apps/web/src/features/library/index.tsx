import type { Api, Library as LibraryData, LibraryGame } from '@iskra/contracts'
import { ArrowLeft, RefreshCw } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { message, RequestError } from '../../api/client'
import { Illustration } from '../../art'
import { Button, ErrorNote, Title } from '../../ui'
import './library.css'

type PendingRestore = {
  gameId: string
  versionId: string
  requestId: string
  expectedLatestRevision: number
  revision: number
}

type RestoreFeedback = { gameId: string; text: string }

function revisionsCount(count: number) {
  const last = count % 100
  if (last < 11 || last > 14) {
    if (count % 10 === 1) return `${count} ревизия`
    if (count % 10 >= 2 && count % 10 <= 4) return `${count} ревизии`
  }
  return `${count} ревизий`
}

export function Library({ api }: { api: Api }) {
  const { gameId } = useParams()
  const navigate = useNavigate()
  const [library, setLibrary] = useState<LibraryData>()
  const [listLoading, setListLoading] = useState(true)
  const [listError, setListError] = useState('')
  const [detail, setDetail] = useState<LibraryGame>()
  const [detailLoading, setDetailLoading] = useState(false)
  const [detailError, setDetailError] = useState('')
  const [detailUnavailable, setDetailUnavailable] = useState(false)
  const [confirm, setConfirm] = useState<PendingRestore | null>(null)
  const [pending, setPending] = useState<PendingRestore | null>(null)
  const [restoring, setRestoring] = useState(false)
  const [restoreError, setRestoreError] = useState<RestoreFeedback | null>(null)
  const [restoreSuccess, setRestoreSuccess] = useState<RestoreFeedback | null>(null)
  const [restoreUnavailable, setRestoreUnavailable] = useState<string | null>(null)
  const listGeneration = useRef(0)
  const detailGeneration = useRef(0)
  const restoreInFlight = useRef(false)
  const activeGameId = useRef(gameId ?? '')
  const detailHeading = useRef<HTMLHeadingElement>(null)
  const focusedGame = useRef('')

  useLayoutEffect(() => {
    activeGameId.current = gameId ?? ''
    return () => {
      activeGameId.current = ''
    }
  }, [gameId])

  const loadLibrary = useCallback(async () => {
    const generation = ++listGeneration.current
    setListLoading(true)
    setListError('')
    try {
      const result = await api.library()
      if (generation === listGeneration.current) setLibrary(result)
    } catch (error) {
      if (generation === listGeneration.current) setListError(message(error))
    } finally {
      if (generation === listGeneration.current) setListLoading(false)
    }
  }, [api])

  const loadDetail = useCallback(
    async (targetGameId: string, reset: boolean) => {
      const generation = ++detailGeneration.current
      if (reset) {
        setDetail(undefined)
        setDetailUnavailable(false)
      }
      setDetailLoading(true)
      setDetailError('')
      try {
        const result = await api.libraryGame(targetGameId)
        if (generation === detailGeneration.current) {
          setDetail(result)
          setDetailUnavailable(false)
        }
      } catch (error) {
        if (generation !== detailGeneration.current) return
        if (error instanceof RequestError && error.code === 'NOT_FOUND') {
          setDetail(undefined)
          setDetailUnavailable(true)
        } else {
          setDetailError(message(error))
        }
      } finally {
        if (generation === detailGeneration.current) setDetailLoading(false)
      }
    },
    [api],
  )

  useEffect(() => {
    void loadLibrary()
  }, [loadLibrary])

  useEffect(() => {
    if (!gameId) {
      detailGeneration.current++
      setDetail(undefined)
      setDetailLoading(false)
      setDetailError('')
      setDetailUnavailable(false)
      focusedGame.current = ''
      return
    }
    setConfirm(null)
    setRestoreError(null)
    setRestoreUnavailable(null)
    void loadDetail(gameId, true)
  }, [gameId, loadDetail])

  useEffect(() => {
    if (!gameId || !detail || detail.gameId !== gameId || focusedGame.current === gameId) return
    focusedGame.current = gameId
    if (window.matchMedia('(max-width: 819.98px)').matches)
      detailHeading.current?.focus({ preventScroll: true })
  }, [detail, gameId])

  async function runRestore(request: PendingRestore) {
    if (restoreInFlight.current) return
    restoreInFlight.current = true
    setRestoring(true)
    setRestoreError(null)
    setRestoreUnavailable(null)
    try {
      const draft = await api.restore(request.versionId, {
        requestId: request.requestId,
        expectedLatestRevision: request.expectedLatestRevision,
      })
      setRestoreSuccess({
        gameId: draft.gameId,
        text: `Версия v${draft.revision} создана. Старые версии и публикации сохранены.`,
      })
      setPending(null)
      setConfirm(null)
      setRestoreUnavailable(null)
      void loadLibrary()
      if (activeGameId.current === draft.gameId) void loadDetail(draft.gameId, false)
    } catch (error) {
      if (error instanceof RequestError && error.code === 'CONFLICT') {
        setPending(null)
        setConfirm(null)
        setRestoreError({
          gameId: request.gameId,
          text: 'Игра уже изменилась. Показываем актуальные версии.',
        })
        void loadLibrary()
        if (activeGameId.current === request.gameId) void loadDetail(request.gameId, false)
      } else if (error instanceof RequestError && error.code === 'NOT_FOUND') {
        setPending(null)
        setConfirm(null)
        setRestoreUnavailable(request.gameId)
        setRestoreError({
          gameId: request.gameId,
          text: 'Игра или версия недоступна. Вернись к списку игр.',
        })
      } else {
        setRestoreError({ gameId: request.gameId, text: message(error) })
      }
    } finally {
      restoreInFlight.current = false
      setRestoring(false)
    }
  }

  function beginRestore(game: LibraryGame, versionId: string, revision: number) {
    setRestoreError(null)
    setRestoreUnavailable(null)
    setConfirm({
      gameId: game.gameId,
      versionId,
      revision,
      requestId: crypto.randomUUID(),
      expectedLatestRevision: game.latestRevision,
    })
  }

  function confirmRestore(request: PendingRestore) {
    setRestoreSuccess(null)
    setConfirm(null)
    setPending(request)
    void runRestore(request)
  }

  const restoreHere = Boolean(gameId) && pending?.gameId === gameId
  const restoreSuccessHere = gameId && restoreSuccess?.gameId === gameId
  const restoreErrorHere = gameId && restoreError?.gameId === gameId
  const restoreUnavailableHere = gameId && restoreUnavailable === gameId
  const actionsLocked = restoring || restoreHere
  const back = (
    <Link className="library-back" to="/library">
      <ArrowLeft aria-hidden="true" />К списку
    </Link>
  )

  return (
    <section className="library stack">
      <div className="row status library-heading">
        <Title>Мои игры</Title>
        <Button onClick={() => void loadLibrary()} disabled={listLoading}>
          <RefreshCw />
          Обновить
        </Button>
      </div>

      {restoreSuccessHere && (
        <p className="restore-success" role="status">
          {restoreSuccess?.text}
        </p>
      )}
      {restoring && restoreHere && <p role="status">Восстанавливаем версию…</p>}
      {restoreErrorHere && <ErrorNote error={restoreError?.text ?? ''} />}
      {restoreUnavailableHere && (
        <Link className="library-action" to="/library">
          Вернуться к списку
        </Link>
      )}
      {pending && restoreHere && !restoring && (
        <div className="restore-pending stack">
          <p>Восстановление не завершено. Повтор безопасен и использует тот же запрос.</p>
          <Button className="primary" onClick={() => void runRestore(pending)}>
            Повторить
          </Button>
        </div>
      )}

      <div className={`library-layout${gameId ? ' library-has-detail' : ''}`}>
        <aside className="library-list stack" aria-label="Список игр">
          <ErrorNote error={listError} />
          {listError && (
            <Button onClick={() => void loadLibrary()} disabled={listLoading}>
              Повторить чтение списка
            </Button>
          )}
          {listLoading && !library && <p role="status">Загружаем игры…</p>}
          {!listLoading && !listError && library?.items.length === 0 && (
            <div className="library-empty stack">
              <p>Пока нет игр</p>
              <Button className="primary" onClick={() => navigate('/create')}>
                Создать игру
              </Button>
            </div>
          )}
          {library?.items.map((item) => (
            <Link
              key={item.gameId}
              className="library-game"
              to={`/library/${item.gameId}`}
              aria-current={item.gameId === gameId ? 'page' : undefined}
            >
              <span className="library-game-art" aria-hidden="true">
                <Illustration art={item.art} hero={item.hero} />
              </span>
              <span className="library-game-copy">
                <strong>{item.title}</strong>
                <small>
                  v{item.latestRevision} · {revisionsCount(item.revisionCount)}
                </small>
              </span>
            </Link>
          ))}
        </aside>

        <section className="library-detail stack" aria-label="Ревизии игры">
          {!gameId && (
            <div className="library-prompt">
              <h2>Выбери игру</h2>
              <p>Здесь появятся все её ревизии, публикации и действия.</p>
            </div>
          )}
          {gameId && (
            <>
              {back}
              {detailUnavailable && (
                <div className="library-unavailable stack" role="alert">
                  <h2>Игра недоступна</h2>
                  <p>Такой игры нет среди твоих или она больше не открывается.</p>
                  <Link className="library-action" to="/library">
                    К списку игр
                  </Link>
                </div>
              )}
              {detailError && (
                <>
                  <ErrorNote error={detailError} />
                  <Button onClick={() => void loadDetail(gameId, !detail)}>
                    Повторить чтение ревизий
                  </Button>
                </>
              )}
              {detailLoading && <p role="status">Загружаем ревизии…</p>}
              {detail && detail.gameId === gameId && (
                <>
                  <div className="library-detail-head">
                    <h2 ref={detailHeading} tabIndex={-1}>
                      {detail.title}
                    </h2>
                    <p>
                      Последняя ревизия v{detail.latestRevision} · всего {detail.revisionCount}
                    </p>
                  </div>
                  <ol className="revision-list">
                    {detail.revisions.map((revision) => {
                      const current = revision.revision === detail.latestRevision
                      const confirming = confirm?.versionId === revision.versionId
                      return (
                        <li key={revision.versionId} className="revision-row stack">
                          <div className="revision-copy">
                            <div className="revision-meta">
                              <strong>v{revision.revision}</strong>
                              <span>{revision.schemaVersion === 3 ? 'Мир' : 'Книга'}</span>
                              <span>{revision.publication ? 'Опубликовано' : 'Черновик'}</span>
                            </div>
                            <h3>{revision.title}</h3>
                          </div>
                          {confirming ? (
                            <div className="restore-confirm stack">
                              <p>
                                v{revision.revision} станет новой версией v
                                {detail.latestRevision + 1}; старые версии и публикации сохранятся.
                              </p>
                              <div className="library-actions">
                                <Button
                                  className="primary"
                                  disabled={actionsLocked}
                                  onClick={() => confirmRestore(confirm)}
                                >
                                  Подтвердить восстановление
                                </Button>
                                <Button disabled={restoring} onClick={() => setConfirm(null)}>
                                  Отменить
                                </Button>
                              </div>
                            </div>
                          ) : (
                            <div className="library-actions">
                              <Link
                                className="library-action"
                                aria-disabled={actionsLocked || undefined}
                                tabIndex={actionsLocked ? -1 : undefined}
                                to={`/play/${revision.versionId}`}
                                onClick={(event) => actionsLocked && event.preventDefault()}
                              >
                                Играть
                              </Link>
                              {current && (
                                <Link
                                  className="library-action"
                                  aria-disabled={actionsLocked || undefined}
                                  tabIndex={actionsLocked ? -1 : undefined}
                                  to={`/edit/${revision.versionId}`}
                                  onClick={(event) => actionsLocked && event.preventDefault()}
                                >
                                  Изменить
                                </Link>
                              )}
                              {!current && (
                                <Button
                                  disabled={actionsLocked}
                                  onClick={() =>
                                    beginRestore(detail, revision.versionId, revision.revision)
                                  }
                                >
                                  Восстановить
                                </Button>
                              )}
                            </div>
                          )}
                        </li>
                      )
                    })}
                  </ol>
                </>
              )}
            </>
          )}
        </section>
      </div>
    </section>
  )
}
