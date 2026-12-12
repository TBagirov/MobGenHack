import { readdirSync, readFileSync } from 'node:fs'
import {
  GameSchema,
  type Generator,
  type Hero,
  type Idea,
  type Scene,
  type Theme,
} from '@iskra/contracts'
import type forest from '../themes/forest.json'

const dir = new URL('../themes/', import.meta.url)
const packs = readdirSync(dir)
  .filter((p) => p.endsWith('.json'))
  .sort()
  .map((p) => JSON.parse(readFileSync(new URL(p, dir), 'utf8')) as typeof forest)
if (new Set(packs.map((p) => p.id)).size !== packs.length) throw Error('Повтор темы')
export const heroes: { id: Hero; label: string }[] = [
  { id: 'fox', label: 'Лисёнок' },
  { id: 'robot', label: 'Робот' },
  { id: 'cat', label: 'Кот' },
  { id: 'owl', label: 'Сова' },
]
const aliases = [/лис[аёе]/iu, /робот/iu, /кот|кошк/iu, /сов[аыу]/iu]
function parse(text: string) {
  const key = text.toLowerCase().replaceAll('ё', 'е')
  const pack = packs.find((p) =>
    p.aliases.some((alias) => key.includes(alias.replaceAll('ё', 'е'))),
  )
  const actor = heroes.find((_, i) => aliases[i].test(text))
  const action =
    /(ищет|найти|отыскать|помогает|помочь|спасает|спасти|строит|построить|собрать|соберёт|вернуть)\s+(.+)/iu.exec(
      text,
    )
  const verb = action?.[1].toLowerCase() ?? ''
  const goal: Idea['goal'] = /стро|соб/.test(verb)
    ? 'build'
    : /пом|спас|верн/.test(verb)
      ? 'rescue'
      : 'find'
  const target = action?.[2]
    .replace(/\s+в\s+(?:лесу|космосе|океане|облаках|городе облаков|небесном городе)[.!]?$/iu, '')
    .replace(/[.!]$/, '')
  const prefix =
    goal === 'build'
      ? /соб/.test(verb)
        ? 'Собрать'
        : 'Построить'
      : goal === 'find'
        ? 'Найти'
        : /спас/.test(verb)
          ? 'Спасти'
          : /верн/.test(verb)
            ? 'Вернуть'
            : 'Помочь'
  const idea: Idea = {
    themeId: pack?.id ?? 'custom',
    world: pack?.title ?? 'Мир фантазии',
    hero: actor?.id ?? 'cat',
    heroName: actor?.label ?? 'Кот',
    goal,
    mission: Array.from(target ? `${prefix} ${target}` : text)
      .slice(0, 80)
      .join(''),
  }
  return { idea, needsReview: !actor || !action || !pack || text.length > 80 }
}
function buildScenes(idea: Idea, seed: string) {
  const pack = packs.find((p) => p.id === idea.themeId)
  const plan = pack?.plans.find((p) => p.id === idea.goal)
  if (!plan && idea.themeId !== 'custom') throw Error('Неизвестный мир')
  const exact = plan?.label.toLowerCase() === idea.mission.toLowerCase()
  const source = exact && plan ? plan.scenes : wordQuest(idea)
  const side = seed.charCodeAt(0) % 2
  const scenes = source.map(({ text, hint, yes, no, good, bad }, index): Scene => {
    const choices: Scene['choices'] = [
      { label: yes, feedback: good, stars: 1 },
      { label: no, feedback: bad, stars: 0 },
    ]
    if (index % 2 === side) choices.reverse()
    return { text: index === 0 ? `${idea.heroName} начинает путь. ${text}` : text, hint, choices }
  })
  return GameSchema.parse({
    idea,
    schemaVersion: 1,
    art: pack?.art ?? 'book',
    title: exact ? plan?.title : 'Загадка слов',
    scenes,
    endings: {
      win: exact ? plan?.win : `Шифр разгадан! ${idea.heroName} у цели.`,
      retry: 'Ещё немного! Попробуй снова и собери две звезды.',
    },
  })
}
function wordQuest({ mission, world, goal }: Idea) {
  const word = mission.split(/\s+/).at(-1) ?? mission
  const letters = Array.from(word.toUpperCase())
  const first = letters[0]
  const location = Array.from(world.toUpperCase())[0]
  const paths = { find: 'Найди след', build: 'Выбери деталь', rescue: 'Подай сигнал' }
  return [
    {
      text: `${paths[goal]} по первой букве слова «${word}».`,
      hint: 'Прочитай последнее слово.',
      yes: `Буква ${first}`,
      no: first === 'А' ? 'Буква Б' : 'Буква А',
      good: 'Буква совпала!',
      bad: `Нужная буква — ${first}.`,
    },
    {
      text: `Теперь ворота. На них написано «${world}». Какая буква в начале?`,
      hint: 'Прочитай слева направо.',
      yes: `Буква ${location}`,
      no: location === 'Л' ? 'Буква М' : 'Буква Л',
      good: 'Ворота открыты!',
      bad: `Первая буква — ${location}.`,
    },
    {
      text: `Сколько знаков в последнем слове цели? ${mission}`,
      hint: 'Считай слева направо.',
      yes: `Ответ ${letters.length}`,
      no: `Ответ ${letters.length + 1}`,
      good: 'Шифр совпал!',
      bad: `Сосчитаем вместе. Ответ — ${letters.length}.`,
    },
  ]
}
export function createGenerator(_config: { provider: 'rules' } = { provider: 'rules' }): Generator {
  return {
    themes: () =>
      packs.map(
        ({ id, title, art, plans }) =>
          ({ id, title, art, goals: plans.map(({ id, label }) => ({ id, label })) }) as Theme,
      ),
    parse,
    async build(idea, _mode, seed, signal) {
      signal.throwIfAborted()
      return { game: buildScenes(idea, seed), source: 'rules' }
    },
  }
}
