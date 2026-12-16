import { useEffect, useState, useMemo } from 'react'
import {
  Link,
  Navigate,
  NavLink,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useParams,
} from 'react-router-dom'
import { ArrowRight, Shuffle, LogOut, Compass, PenLine } from 'lucide-react'
import type { Api, Catalog, Author, Draft, Publication } from '@iskra/contracts'
import { publicationShare } from '@iskra/contracts'
import { message, createApi, RequestError } from './api/client'
import { Studio } from './features/studio'
import { Player } from './features/player'
import { Gallery } from './features/gallery'
import { ShareAction } from './features/share'
import { Illustration } from './art'
import { Button, Title, ErrorNote } from './ui'

function Brand() {
  return (
    <span className="brand">
      <img width="38" height="38" src="/spark.svg" alt="" />
      Искра
    </span>
  )
}
function Login({ names, enter }: { names: string[]; enter: (name: string) => Promise<void> }) {
  const [index, setIndex] = useState(0)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  return (
    <div className="book login">
      <div className="art">
        <Illustration art="forest" hero="fox" />
      </div>
      <section className="page stack">
        <Brand />
        <Title>Как тебя называть?</Title>
        <p>Выбери сказочный ник. С ним ты сможешь создавать игры и делиться ими.</p>
        <div className="nickname">
          <strong aria-live="polite">{names[index]}</strong>
          <Button
            className="plain"
            disabled={busy}
            onClick={() => setIndex((index + 1) % names.length)}
          >
            <Shuffle />
            Другой ник
          </Button>
        </div>
        <ErrorNote error={error} />
        <Button
          className="primary"
          disabled={busy}
          onClick={async () => {
            setBusy(true)
            try {
              await enter(names[index])
            } catch (e) {
              setError(message(e))
              setBusy(false)
            }
          }}
        >
          {busy ? 'Входим…' : 'Войти'}
          <ArrowRight />
        </Button>
      </section>
    </div>
  )
}
type Context = { api: Api; catalog: Catalog; author: Author }
function GameRoute({ api, catalog, author, kind }: Context & { kind: 'play' | 'edit' | 'p' }) {
  const { id = '' } = useParams()
  const go = useNavigate()
  const [data, setData] = useState<Draft | Publication>()
  const [error, setError] = useState('')
  useEffect(() => {
    let current = true
    const load = kind === 'p' ? api.publication(id) : api.draft(id)
    load
      .then((d) => {
        if (current) setData(d)
      })
      .catch((e) => {
        if (current) setError(message(e))
      })
    return () => {
      current = false
    }
  }, [id, kind, api])
  if (error)
    return (
      <>
        <ErrorNote error={error} />
        <Link to="/feed">В ленту</Link>
      </>
    )
  if (!data) return <p role="status">Открываем игру…</p>
  if (kind === 'edit' && 'versionId' in data)
    return (
      <Studio
        api={api}
        catalog={catalog}
        base={data}
        onReady={(draft) => go(`/play/${draft.versionId}`)}
        onOpenDraft={(versionId) => go(`/edit/${versionId}`)}
      />
    )
  const shared = kind === 'p' && 'publicationId' in data
  const share = shared ? publicationShare(data, window.location.origin) : undefined
  return (
    <>
      {share && (
        <ShareAction details={share} variant={data.game.schemaVersion === 3 ? 'world' : 'book'} />
      )}
      <Player
        game={data.game}
        revision={data.revision}
        nickname={author.nickname}
        onExit={() => go('/feed')}
        onEdit={shared ? undefined : () => go(`/edit/${id}`)}
        onPublish={shared ? undefined : () => api.publish(id)}
        onRemix={
          shared
            ? () =>
                go('/create', {
                  state: { idea: data.game.idea, book: data.game.schemaVersion !== 3 },
                })
            : undefined
        }
      />
    </>
  )
}
export function App() {
  const navigate = useNavigate()
  const location = useLocation()
  const [author, setAuthor] = useState<Author>()
  const [catalog, setCatalog] = useState<Catalog>()
  const [error, setError] = useState('')
  const [online, setOnline] = useState(navigator.onLine)
  const api = useMemo(() => createApi(() => setAuthor(undefined)), [])
  useEffect(() => {
    const change = () => setOnline(navigator.onLine)
    window.addEventListener('offline', change)
    window.addEventListener('online', change)
    Promise.all([
      api.catalog(),
      api.me().catch((e) => {
        if (e instanceof RequestError && e.code === 'NO_SESSION') return undefined
        throw e
      }),
    ])
      .then(([catalog, me]) => {
        setAuthor(me)
        setCatalog(catalog)
      })
      .catch((e) => setError(message(e)))
    return () => {
      window.removeEventListener('offline', change)
      window.removeEventListener('online', change)
    }
  }, [api])
  if (!catalog)
    return (
      <main>
        {error ? (
          <>
            <ErrorNote error={error} />
            <Button onClick={() => window.location.reload()}>Повторить</Button>
          </>
        ) : (
          <p role="status">Открываем Искру…</p>
        )}
      </main>
    )
  if (!author)
    return (
      <main className="welcome">
        <Login
          names={catalog.nicknames}
          enter={async (nickname) => {
            setAuthor(await api.login(nickname))
            if (!location.pathname.startsWith('/p/')) navigate('/create', { replace: true })
          }}
        />
      </main>
    )
  const playing = /^\/(play|p)\//.test(location.pathname)
  return (
    <>
      {!playing && (
        <header>
          <Brand />
          <nav>
            <NavLink to="/create">
              <PenLine />
              Создать
            </NavLink>
            <NavLink to="/feed">
              <Compass />
              Лента
            </NavLink>
          </nav>
          <Button
            className="plain"
            aria-label="Выйти из профиля"
            onClick={async () => {
              if (!window.confirm('Выйти из профиля? Вернуть доступ к черновикам не получится.'))
                return
              try {
                await api.logout()
                setAuthor(undefined)
                navigate('/login', { replace: true })
              } catch (e) {
                setError(message(e))
              }
            }}
          >
            <span>{author.nickname}</span>
            <LogOut />
          </Button>
        </header>
      )}
      <main>
        {!online && <p role="status">Нет связи. Создание и публикация требуют сети.</p>}
        <ErrorNote error={error} />
        <Routes>
          <Route
            path="/create"
            element={
              <Studio
                api={api}
                catalog={catalog}
                initial={location.state?.idea}
                initialBook={location.state?.book}
                onReady={(d) => navigate(`/play/${d.versionId}`)}
              />
            }
          />
          <Route
            path="/feed"
            element={
              <Gallery
                api={api}
                onPlay={(id) => navigate(`/p/${id}`)}
                onCreate={() => navigate('/create')}
              />
            }
          />
          {(['play', 'edit', 'p'] as const).map((kind) => (
            <Route
              key={kind}
              path={`/${kind}/:id`}
              element={
                <GameRoute
                  key={location.pathname}
                  api={api}
                  kind={kind}
                  author={author}
                  catalog={catalog}
                />
              }
            />
          ))}
          <Route path="*" element={<Navigate to="/create" replace />} />
        </Routes>
      </main>
    </>
  )
}
