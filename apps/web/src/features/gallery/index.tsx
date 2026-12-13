import { useCallback, useState, useEffect, useRef } from 'react'
import type { GalleryProps, Feed } from '@iskra/contracts'
import { message } from '../../api/client'
import { Illustration } from '../../art'
import { Button, Title, ErrorNote } from '../../ui'
type LoadRequest = { cursor?: string; replace: boolean }
export function Gallery({ api, onPlay, onCreate }: GalleryProps) {
  const [feed, setFeed] = useState<Feed>()
  const [error, setError] = useState('')
  const [loadingId, setLoadingId] = useState<number | null>(null)
  const lastId = useRef(0)
  const lastRequest = useRef<LoadRequest | null>(null)
  const busy = loadingId !== null && loadingId === lastId.current
  const load = useCallback(
    async (request: LoadRequest) => {
      const id = ++lastId.current
      lastRequest.current = request
      setLoadingId(id)
      setError('')
      try {
        const data = await api.feed(request.cursor)
        if (id !== lastId.current) return // устаревший ответ отброшен
        setFeed((old) =>
          request.cursor && !request.replace && old
            ? {
                ...data,
                items: old.items
                  .concat(data.items)
                  .filter((card, i, all) => all.findIndex((c) => c.publicationId === card.publicationId) === i),
              }
            : data,
        )
      } catch (e) {
        if (id === lastId.current) setError(message(e))
      } finally {
        setLoadingId((current) => (current === id ? null : current))
      }
    },
    [api],
  )
  useEffect(() => {
    void load({ replace: true })
  }, [load])
  return (
    <section className="gallery stack">
      <div className="row status">
        <Title>Лента игр</Title>
        <Button onClick={() => load({ replace: true })}>Обновить</Button>
      </div>
      <ErrorNote error={error} />
      {error && (
        <Button onClick={() => lastRequest.current && load(lastRequest.current)}>Повторить</Button>
      )}
      {busy && <p role="status">Ищем игры…</p>}
      {feed?.items.length === 0 && (
        <>
          <p>Здесь пока нет игр. Создай первую!</p>
          <Button className="primary" onClick={onCreate}>
            Создать игру
          </Button>
        </>
      )}
      <div className="shelf">
        {feed?.items.map((c) => (
          <article key={c.publicationId}>
            <Illustration hero={c.hero} art={c.art} />
            <div className="stack">
              <h2>{c.title}</h2>
              <span>
                {c.nickname} · v{c.revision}
              </span>
              <Button onClick={() => onPlay(c.publicationId)}>Играть</Button>
            </div>
          </article>
        ))}
      </div>
      {feed?.nextCursor && (
        <Button
          disabled={busy}
          onClick={() => load({ cursor: feed.nextCursor ?? undefined, replace: false })}
        >
          Показать ещё
        </Button>
      )}
    </section>
  )
}