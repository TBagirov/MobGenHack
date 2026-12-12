import { useCallback, useState, useEffect } from 'react'
import type { GalleryProps, Feed } from '@iskra/contracts'
import { message } from '../../api/client'
import { Illustration } from '../../art'
import { Button, Title, ErrorNote } from '../../ui'
export function Gallery({ api, onPlay, onCreate }: GalleryProps) {
  const [feed, setFeed] = useState<Feed>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const load = useCallback(
    async (cursor?: string) => {
      setBusy(true)
      setError('')
      try {
        const data = await api.feed(cursor)
        setFeed((old) => (cursor && old ? { ...data, items: old.items.concat(data.items) } : data))
      } catch (e) {
        setError(message(e))
      } finally {
        setBusy(false)
      }
    },
    [api],
  )
  useEffect(() => {
    load()
  }, [load])
  return (
    <section className="gallery stack">
      <div className="row status">
        <Title>Лента игр</Title>
        <Button disabled={busy} onClick={() => load()}>
          Обновить
        </Button>
      </div>
      <ErrorNote error={error} />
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
        <Button disabled={busy} onClick={() => load(feed.nextCursor ?? undefined)}>
          Показать ещё
        </Button>
      )}
    </section>
  )
}
