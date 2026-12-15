import { Check, Shuffle } from 'lucide-react'
import { extraGoals, type Catalog, type Idea, type Theme } from '@iskra/contracts'
import { Friend, Illustration } from '../../art'
import { Button } from '../../ui'

type Props = {
  readonly worlds: readonly Theme[]
  readonly heroes: Catalog['heroes']
  readonly idea: Idea
  readonly update: (patch: Partial<Idea>) => void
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
        const [first] = t.goals
        return <Button key={t.id} aria-pressed={theme === t} onClick={() => {
          if (t !== theme) update({ world: t.title, themeId: t.id, goal: first.id, mission: first.label })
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

const summary = (idea: Idea) => `${idea.heroName} · ${idea.world} · ${idea.mission}`

export function Preview({ idea, original }: { readonly idea: Idea; readonly original?: Idea }) {
  return <div className="idea-preview" aria-live="polite">
    {original && <p><b>Было:</b> {summary(original)}</p>}
    <p>{original && <b>Станет: </b>}{summary(idea)}</p>
  </div>
}
