import { VoiceInput } from '../voice'
import { useEffect, useRef, useState } from 'react'
import { Feather, Sparkles, BookOpen } from 'lucide-react'
import {
  canAddCache,
  canBuildRoute,
  extraGoals,
  sameIdea,
  supportsArchitecture,
  supportsWorld,
  worldThemes,
  type StudioProps,
  type Idea,
  type GenerationRequest,
} from '@iskra/contracts'
import { CachePreview } from './cache-preview'
import { Architect } from './architect'
import { MoodWorkshop } from './mood-workshop'
import { RouteBuilder } from './route-builder'
import { BookCards, IdeaFields, pickTheme, Preview, summary, WorldCards } from './cards'
import { message, RequestError } from '../../api/client'
import { Illustration } from '../../art'
import { Button, Title, ErrorNote } from '../../ui'
import './studio.css'

export function Studio({ catalog, api, base, initial, onReady, onOpenDraft, initialBook }: StudioProps & { initialBook?: boolean }) {
  const { heroes } = catalog
  const worlds = worldThemes.filter((world) => catalog.themes.some((t) => t.id === world.id))
  const [bookMode, setBookMode] = useState(!worlds.length || (base ? base.game.schemaVersion !== 3 : Boolean(initialBook)))
  const themes = bookMode ? catalog.themes : worlds
  const Cards = bookMode ? BookCards : WorldCards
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
  const [cache, setCache] = useState(false)
  const [routeBuilder, setRouteBuilder] = useState(false)
  const [moodWorkshop, setMoodWorkshop] = useState(false)
  const [architect, setArchitect] = useState(false)
  const [choosing, setChoosing] = useState(Boolean(base || initial))
  const quickStart = !custom && !choosing
  const active = useRef<AbortController | null>(null)
  const pending = useRef<GenerationRequest | null>(null)
  const routeBase = base && canBuildRoute(base.game) ? base : undefined
  const routeReason = dirty
    ? 'Сначала закончи работу с текстом идеи'
    : routeBase && !sameIdea(idea, routeBase.game.idea)
      ? 'Маршрут сохраняет идею версии. Чтобы взять новую идею, сначала создай новую версию'
      : ''
  const moodReason = dirty
    ? 'Незаконченный текст: сначала заверши ввод идеи'
    : base && !sameIdea(idea, base.game.idea)
      ? 'Настроение сохраняет идею версии. Чтобы взять новую идею, сначала создай новую версию'
      : ''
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
            && Boolean(pending.current.edit) === cache
            ? pending.current
            : {
                idea,
                baseVersionId: base?.versionId,
                requestId: crypto.randomUUID(),
                mode,
                ...(cache ? { edit: 'addCache' } : {}),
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
  const generatePlan = api.architectureGenerate
  if (architect && generatePlan) return <Architect
    generate={generatePlan} view={api.architectureView} base={base} idea={idea}
    requestText={custom && parsedText && text.trim() ? parsedText : undefined}
    onReady={onReady} onCancel={() => setArchitect(false)}
  />
  if (routeBuilder && routeBase) return <RouteBuilder
    api={api}
    base={routeBase}
    onReady={onReady}
    onOpenDraft={onOpenDraft}
    onCancel={() => {
      setRouteBuilder(false)
      setError('')
    }}
  />
  if (moodWorkshop && base) return <MoodWorkshop
    api={api}
    base={base}
    onReady={onReady}
    onOpenDraft={onOpenDraft}
    onCancel={() => {
      setMoodWorkshop(false)
      setError('')
    }}
  />
  if (cache && base) return <CachePreview base={base} error={error} busy={busy}
    confirm={() => run('rules')} cancel={() => {
      setCache(false)
      update(idea)
    }} />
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
      {generatePlan && !bookMode && (!base || routeBase) && supportsArchitecture(idea) &&
        <Button onClick={() => setArchitect(true)}>Архитектор леса</Button>}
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
        <Title>{base ? 'Изменить игру' : 'Придумай игру'}</Title>
        {base && (
          <div className="mood-entry stack">
            <Button
              className="mood-open"
              disabled={busy || recording || Boolean(moodReason)}
              aria-describedby={moodReason ? 'mood-entry-reason' : undefined}
              onClick={() => {
                setError('')
                setFallback(false)
                pending.current = null
                setMoodWorkshop(true)
              }}
            >
              <Sparkles />Настроение
            </Button>
            {moodReason && <p id="mood-entry-reason" role="status">{moodReason}</p>}
          </div>
        )}
        {base?.game.schemaVersion === 3 && canAddCache(base.game) && !dirty &&
          sameIdea(idea, base.game.idea) &&
          <Button disabled={busy || recording} onClick={() => { setError(''); setCache(true) }}>
            <Sparkles />Добавь тайник
          </Button>}
        {routeBase && (
          <div className="route-entry stack">
            <Button
              className="route-open"
              disabled={busy || recording || Boolean(routeReason)}
              aria-describedby={routeReason ? 'route-entry-reason' : undefined}
              onClick={() => {
                setError('')
                setFallback(false)
                pending.current = null
                setRouteBuilder(true)
              }}
            >
              <Sparkles />Собери маршрут
            </Button>
            {routeReason && <p id="route-entry-reason" role="status">{routeReason}</p>}
          </div>
        )}
        {quickStart && (
          <div className="quick-start">
            <p>
              {bookMode ? `${idea.world} · ${idea.heroName} · ${idea.mission}` : summary(idea)}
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
                <IdeaFields idea={idea} update={update} bookMode={bookMode} review={review} />
              )}
            </div>
          ) : (
            <Cards worlds={themes} heroes={heroes} idea={idea} update={update} />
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
