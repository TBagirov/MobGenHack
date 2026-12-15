import { VoiceInput } from '../voice'
import { useEffect, useRef, useState } from 'react'
import { Check, Feather, Sparkles, Trees, Orbit, Waves, Cloud, BookOpen } from 'lucide-react'
import { extraGoals, supportsWorld, worldMission, worldThemes, type StudioProps, type Idea, type Theme, type GenerationRequest } from '@iskra/contracts'
import { Preview, WorldCards } from './cards'
import { message, RequestError } from '../../api/client'
import { Illustration } from '../../art'
import { Button, Title, ErrorNote } from '../../ui'
import './studio.css'

function pickTheme(theme: Theme): Pick<Idea, 'themeId' | 'goal' | 'world' | 'mission'> {
  const first = theme.goals[0]
  return { themeId: theme.id, world: theme.title, goal: first.id, mission: first.label }
}
const icons = { forest: Trees, space: Orbit, ocean: Waves, sky: Cloud, book: BookOpen }
export function Studio({ catalog, api, base, initial, onReady, initialBook }: StudioProps & { initialBook?: boolean }) {
  const { heroes } = catalog
  const worlds = worldThemes.filter((world) => catalog.themes.some((t) => t.id === world.id))
  const [bookMode, setBookMode] = useState(!worlds.length || (base ? base.game.schemaVersion !== 3 : Boolean(initialBook)))
  const themes = bookMode ? catalog.themes : worlds
  const [idea, setIdea] = useState<Idea>(
    base?.game.idea ??
      initial ?? { ...pickTheme(themes[0]), hero: heroes[0].id, heroName: heroes[0].label },
  )
  const theme = themes.find((t) => t.id === idea.themeId)
  const [custom, setCustom] = useState(bookMode
    ? !theme?.goals.some(g => g.label === idea.mission)
    : !supportsWorld(idea))
  const [text, setText] = useState('')
  const [parsedText, setParsedText] = useState('')
  const [recording, setRecording] = useState(false)
  const dirty = text.trim() !== parsedText.trim() && Boolean(text.trim())
  const needsBook = !bookMode && (!theme || !supportsWorld(idea))
  const [review, setReview] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [fallback, setFallback] = useState(false)
  const [choosing, setChoosing] = useState(Boolean(base || initial))
  const quickStart = !custom && !choosing
  const active = useRef<AbortController | null>(null)
  const pending = useRef<GenerationRequest | null>(null)
  useEffect(() => () => active.current?.abort(), [])
  function update(patch: Partial<Idea>) {
    setChoosing(true)
    setIdea({ ...idea, ...patch })
    setError('')
    pending.current = null
    setFallback(false)
  }
  async function run(mode: 'parse' | 'auto' | 'rules', phrase = text) {
    const controller = new AbortController()
    active.current = controller
    setBusy(true)
    setError('')
    try {
      if (mode === 'parse') {
        const result = await api.parse({ text: phrase })
        if (!controller.signal.aborted) {
          update(result.idea)
          setParsedText(phrase)
          setReview(result.needsReview)
        }
      } else {
        const data: GenerationRequest =
          pending.current?.mode === mode && pending.current?.format === (bookMode ? undefined : 'world')
            ? pending.current
            : {
                idea,
                baseVersionId: base?.versionId,
                requestId: crypto.randomUUID(),
                mode,
                ...(bookMode ? {} : { format: 'world' }),
              }
        pending.current = data
        const draft = await api.generate(data, controller.signal)
        if (!controller.signal.aborted) onReady(draft)
      }
    } catch (e) {
      if (controller.signal.aborted) return
      if (e instanceof RequestError) pending.current = null
      setError(message(e))
      setFallback(mode !== 'parse')
    } finally {
      if (active.current === controller) setBusy(false)
    }
  }
  const start = !dirty && (
    <div className="studio-actions stack">
      <ErrorNote error={error} />
      {needsBook && <p role="status">{theme
        ? `В мире «${theme.title}» пока нет такой цели. Выбери другую.`
        : base ? 'Выбери Лес или Океан.' : 'Этот мир доступен в «Книге».'}</p>}
      {needsBook && custom && theme && [...theme.goals, ...extraGoals(theme.id)].map((goal) => (
        <Button key={goal.label} onClick={() => update({ goal: goal.id, mission: goal.label })}>
          {goal.label}
        </Button>
      ))}
      <Button className="primary create" disabled={needsBook} onClick={() => run('auto')}>
        <Sparkles />
        {busy
          ? 'Придумываем…'
          : fallback
            ? 'Повторить'
            : base
              ? 'Создать новую версию'
              : 'Создать игру'}
      </Button>
      {fallback && !needsBook && <Button onClick={() => run('rules')}>Создать по шаблону</Button>}
    </div>
  )
  const progress = busy && (
    <div className="studio-actions stack">
      <p role="status">{dirty ? 'Разбираем идею…' : 'Придумываем игру…'}</p>
      <Button
        onClick={() => {
          active.current?.abort()
          setBusy(false)
        }}
      >
        Отменить
      </Button>
    </div>
  )
  return (
    <div className={`book studio ${bookMode ? 'studio-book-mode' : 'studio-world-mode'}`}>
      <div className="art">
        <Illustration hero={idea.hero} heroName={idea.heroName} art={theme?.art ?? 'book'} />
      </div>
      <section className="page">
        <Title>{base ? 'Измени игру' : 'Придумай игру'}</Title>
        {quickStart && (
          <div className="quick-start">
            <p>
              {idea.world} · {idea.heroName} · {idea.mission}
            </p>
            <fieldset disabled={busy || recording}>{start}</fieldset>
            {progress}
          </div>
        )}
        {worlds.length > 0 && !base && (
          <Button
            className="studio-mode-switch"
            disabled={busy || recording}
            onClick={() => {
              setBookMode(!bookMode)
              setError('')
              setFallback(false)
              pending.current = null
              if (!custom) {
                const next = pickTheme(bookMode ? worlds[0] : catalog.themes[0])
                setIdea({ ...idea, ...next })
              }
            }}
          >
            {bookMode ? 'Миры' : 'Старые игры'}
          </Button>
        )}
        {catalog.voiceEnabled && (
          <VoiceInput
            api={api}
            enabled={!busy}
            onBusy={setRecording}
            onText={(phrase) => {
              setCustom(true)
              setText(phrase)
              setParsedText('')
              void run('parse', phrase)
            }}
          />
        )}
        <fieldset disabled={busy || recording}>
          <div className="row tabs">
            <Button
              aria-pressed={!custom}
              onClick={() => {
                setCustom(false)
                setText('')
                setParsedText('')
                setError('')
                setFallback(false)
                if (bookMode ? !theme?.goals.some(g => g.label === idea.mission) : needsBook)
                  update(pickTheme(theme ?? themes[0]))
              }}
            >
              <BookOpen />
              Выбрать
            </Button>
            <Button aria-pressed={custom} onClick={() => setCustom(true)}>
              <Feather />
              Своя идея
            </Button>
          </div>
          {custom ? (
            <div className="stack">
              <label>
                Расскажи о приключении
                <textarea
                  placeholder={bookMode ? 'Кот ищет колокол в облаках' : 'Кот ищет компас в океане'}
                  maxLength={160}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                />
              </label>
              {dirty ? (
                <Button disabled={text.trim().length < 3} onClick={() => run('parse')}>
                  Разобрать идею
                </Button>
              ) : (
                <>
                  {review && <p role="status">Проверь, верно ли всё получилось.</p>}
                  <label>
                    Мир
                    <input
                      maxLength={40}
                      value={idea.world}
                      onChange={(e) => update({ world: e.target.value, themeId: 'custom' })}
                    />
                  </label>
                  <label>
                    Герой
                    <input
                      maxLength={24}
                      value={idea.heroName}
                      onChange={(e) => update({ heroName: e.target.value })}
                    />
                  </label>
                  <label>
                    Цель
                    <input
                      maxLength={80}
                      value={idea.mission}
                      onChange={(e) => {
                        const mission = e.target.value
                        const goal = !bookMode && worldMission(idea.themeId, mission)
                        update(goal ? { mission, goal: goal.id } : { mission })
                      }}
                    />
                  </label>
                </>
              )}
            </div>
          ) : !bookMode ? (
            <WorldCards worlds={worlds} heroes={heroes} idea={idea} update={update} />
          ) : (
            <>
              <h2 id="studio-world">{bookMode ? 'Где?' : 'Мир'}</h2>
              <fieldset className="worlds" aria-labelledby="studio-world">
                {themes.map((t) => {
                  const Icon = icons[t.art]
                  return (
                    <Button
                      key={t.id}
                      aria-pressed={theme === t}
                      onClick={() => update(pickTheme(t))}
                    >
                      <Icon />
                      {t.title}
                    </Button>
                  )
                })}
              </fieldset>
              <h2 id="studio-hero">Кто?</h2>
              <fieldset className="row heroes" aria-labelledby="studio-hero">
                {heroes.map((h) => (
                  <Button
                    key={h.id}
                    aria-pressed={idea.hero === h.id}
                    onClick={() => update({ hero: h.id, heroName: h.label })}
                  >
                    {h.label}
                  </Button>
                ))}
              </fieldset>
              <h2 id="studio-mission">{bookMode ? 'Что сделать?' : 'Цель'}</h2>
              <fieldset className="stack" aria-labelledby="studio-mission">
                {theme?.goals.map((g) => (
                  <Button
                    className="mission"
                    key={g.id}
                    aria-pressed={idea.mission === g.label}
                    onClick={() => update({ goal: g.id, mission: g.label })}
                  >
                    {idea.mission === g.label && <Check />}
                    {g.label}
                  </Button>
                ))}
              </fieldset>
            </>
          )}
          {dirty && <ErrorNote error={error} />}
          {!quickStart && !bookMode && !dirty && !needsBook && (
            <Preview idea={idea} original={base?.game.idea} />
          )}
          {!quickStart && start}
        </fieldset>
        {!quickStart && progress}
      </section>
    </div>
  )
}
