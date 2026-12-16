import { BookOpen, Check, Cloud, Orbit, Shuffle, Trees, Waves } from 'lucide-react'
import { extraGoals, worldMission, type Catalog, type Idea, type Theme } from '@iskra/contracts'
import { Friend, Illustration } from '../../art'
import { Button } from '../../ui'

type Props = {
  readonly worlds: readonly Theme[]
  readonly heroes: Catalog['heroes']
  readonly idea: Idea
  readonly update: (patch: Partial<Idea>) => void
}

export function pickTheme(theme: Theme): Pick<Idea, 'themeId' | 'goal' | 'world' | 'mission'> {
  const first = theme.goals[0]
  return { themeId: theme.id, world: theme.title, goal: first.id, mission: first.label }
}

const icons = { forest: Trees, space: Orbit, ocean: Waves, sky: Cloud, book: BookOpen }

export function BookCards({ worlds, heroes, idea, update }: Props) {
  const theme = worlds.find(t => t.id === idea.themeId)
  return <>
    <h2 id="studio-world">Где?</h2>
    <fieldset className="worlds" aria-labelledby="studio-world">
      {worlds.map(t => {
        const Icon = icons[t.art]
        return <Button key={t.id} aria-pressed={theme === t} onClick={() => update(pickTheme(t))}>
          <Icon />
          {t.title}
        </Button>
      })}
    </fieldset>
    <h2 id="studio-hero">Кто?</h2>
    <fieldset className="row heroes" aria-labelledby="studio-hero">
      {heroes.map(h => <Button key={h.id} aria-pressed={idea.hero === h.id}
        onClick={() => update({ hero: h.id, heroName: h.label })}>
        {h.label}
      </Button>)}
    </fieldset>
    <h2 id="studio-mission">Что сделать?</h2>
    <fieldset className="stack" aria-labelledby="studio-mission">
      {theme?.goals.map(g => <Button key={g.id} className="mission"
        aria-pressed={idea.mission === g.label}
        onClick={() => update({ goal: g.id, mission: g.label })}>
        {idea.mission === g.label && <Check />}
        {g.label}
      </Button>)}
    </fieldset>
  </>
}

export function WorldCards({ worlds, heroes, idea, update }: Props) {
  const theme = worlds.find(t => t.id === idea.themeId)
  const special = extraGoals(idea.themeId)
  function surprise() {
    const options = worlds.flatMap(t => [...t.goals, ...extraGoals(t.id)].map(g => ({
      world: t.title, themeId: t.id, goal: g.id, mission: g.label,
    }))).filter(option => option.mission !== idea.mission)
    const hero = heroes[Math.floor(Math.random() * heroes.length)]
    update({ ...options[Math.floor(Math.random() * options.length)], hero: hero.id, heroName: hero.label })
  }
  function mission(g: Theme['goals'][number]) {
    const selected = idea.mission === g.label
    return (
      <Button key={g.label} className="mission" aria-pressed={selected}
        onClick={() => update({ goal: g.id, mission: g.label })}>
        <span className="pick-mark" aria-hidden="true">{selected && <Check />}</span>
        {g.label}
      </Button>
    )
  }
  return <>
    <div className="world-header">
      <h2 id="studio-world">Мир</h2>
      <Button className="plain" onClick={surprise}><Shuffle />Удиви меня</Button>
    </div>
    <fieldset className="worlds" aria-labelledby="studio-world">
      {worlds.map(t => {
        return <Button key={t.id} aria-pressed={theme === t} onClick={() => {
          if (t !== theme) update(pickTheme(t))
        }}>
          <Illustration art={t.art} hero={idea.hero} />
          {t.title}
        </Button>
      })}
    </fieldset>
    <h2 id="studio-hero">Кто?</h2>
    <fieldset className="portraits" aria-labelledby="studio-hero">
      {heroes.map(h => <Button key={h.id} aria-pressed={idea.hero === h.id}
        onClick={() => update({ hero: h.id, heroName: h.label })}>
        <svg aria-hidden="true" viewBox="130 108 350 350"><Friend hero={h.id} /></svg>
        {h.label}
      </Button>)}
    </fieldset>
    <h2 id="studio-mission">Цель</h2>
    <fieldset className="stack" aria-labelledby="studio-mission">{theme?.goals.map(mission)}</fieldset>
    {special.length > 0 && <>
      <h2 id="studio-more">Ещё приключения</h2>
      <fieldset className="stack" aria-labelledby="studio-more">{special.map(mission)}</fieldset>
    </>}
  </>
}

export function summary({ heroName, mission, themeId, world }: Idea) {
  const action = mission
    .replace(/^Найти /iu, 'ищет ')
    .replace(/^Помочь /iu, 'помогает ')
    .replace(/^Оживи /iu, 'оживляет ')
    .replace(/^Зажечь /iu, 'зажигает ')
    .replace(/^Собрать /iu, 'собирает ')
  const place = themeId === 'forest' ? 'в лесу' : themeId === 'ocean' ? 'в океане' : ''
  if (!place || action === mission) return `${heroName} · ${world} · ${mission}`
  return `${heroName} ${action} ${place}.`
}

export function Preview({ idea, original }: { readonly idea: Idea; readonly original?: Idea }) {
  return <div className="idea-preview" aria-live="polite">
    {original && <p><b>Было:</b> {summary(original)}</p>}
    <p>{original && <b>Стало: </b>}{summary(idea)}</p>
  </div>
}

type FieldProps = Pick<Props, 'idea' | 'update'> & {
  readonly bookMode: boolean
  readonly review: boolean
}

export function IdeaFields({ idea, update, bookMode, review }: FieldProps) {
  return <>
    {review && <p role="status">Проверь, верно ли всё получилось.</p>}
    <label>
      Мир
      <input maxLength={40} value={idea.world}
        onChange={e => update({ world: e.target.value, themeId: 'custom' })} />
    </label>
    <label>
      Герой
      <input maxLength={24} value={idea.heroName}
        onChange={e => update({ heroName: e.target.value })} />
    </label>
    <label>
      Цель
      <input maxLength={80} value={idea.mission} onChange={e => {
        const mission = e.target.value
        const goal = !bookMode && worldMission(idea.themeId, mission)
        update(goal ? { mission, goal: goal.id } : { mission })
      }} />
    </label>
  </>
}
