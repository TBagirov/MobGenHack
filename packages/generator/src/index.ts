import { readdirSync, readFileSync } from 'node:fs'
import {
  type BuildScene,
  GameSchema,
  type Generator,
  type Idea,
  type Scene,
  type SearchScene,
  type ThemePack,
  ThemePackSchema,
} from '@iskra/contracts'
import { freePlan } from './free'
import { ollama, type Provider } from './ollama'
import { parseIdea } from './parse'
import { buildWorld } from './world'

export {
  type ArchitectureContentRequest,
  type ArchitectureGenerationCode,
  ArchitectureGenerationError,
  type ArchitectureModel,
  type ArchitecturePlanRequest,
} from './architecture/model'
export { createOllamaArchitectureModel } from './architecture/ollama-model'
export { createRulesArchitectureModel } from './architecture/rules'
export { architectureDigest } from './architecture/catalog'
export {
  type GenerateArchitectureOptions,
  type GeneratedArchitecture,
  generateArchitecture,
} from './architecture/pipeline'
export {
  type ArchitectureTestModel,
  createArchitectureTestModel,
} from './architecture/testing'
export { addCache } from './cache'
export { applyMood, inheritMood } from './mood'
export { heroes } from './parse'
export { buildRoute } from './route'
export { buildWorld, canWin } from './world'
export function loadThemes(dir: URL) {
  const packs = readdirSync(dir)
    .filter((p) => p.endsWith('.json'))
    .sort()
    .map((p) => ThemePackSchema.parse(JSON.parse(readFileSync(new URL(p, dir), 'utf8'))))
  if (!packs.length || new Set(packs.map((p) => p.id)).size !== packs.length)
    throw Error('Проверь список тем и уникальность id')
  return packs
}
const packs = loadThemes(new URL('../themes/', import.meta.url))
type SceneTemplate = ThemePack['plans'][number]['scenes'][number]
function isSearchTemplate(
  scene: SceneTemplate,
): scene is Extract<SceneTemplate, { items: unknown[] }> {
  return 'items' in scene
}
function isBuildTemplate(
  scene: SceneTemplate,
): scene is Extract<SceneTemplate, { pieces: unknown[] }> {
  return 'pieces' in scene
}
function buildScenes(idea: Idea, seed: string) {
  const pack = packs.find((p) => p.id === idea.themeId)
  const plan = pack?.plans.find((p) => p.id === idea.goal)
  if (!plan && idea.themeId !== 'custom') throw Error('Неизвестный мир')
  const exact = plan?.label.toLowerCase() === idea.mission.toLowerCase()
  // план мира берём только при точном совпадении миссии; иначе свободный план,
  // который учитывает и миссию, и мир (без подмены чужой историей про другой предмет)
  const selected = exact && plan ? plan : freePlan(idea)
  const source = selected.scenes
  const side = seed.charCodeAt(0) % 2
  const hasInteractive = isSearchTemplate(source[0]) || isBuildTemplate(source[0])
  const scenes = source.map((template, index) => {
    if (isSearchTemplate(template)) {
      const search: SearchScene = {
        text: index === 0 ? `${idea.heroName} начинает путь. ${template.text}` : template.text,
        hint: template.hint,
        items: template.items,
        complete: template.complete,
        skip: template.skip,
      }
      return search
    }
    if (isBuildTemplate(template)) {
      const build: BuildScene = {
        text: index === 0 ? `${idea.heroName} начинает путь. ${template.text}` : template.text,
        hint: template.hint,
        pieces: template.pieces,
        places: template.places,
        complete: template.complete,
        skip: template.skip,
      }
      return build
    }
    const { text, hint, yes, no, good, bad } = template
    const choices: Scene['choices'] = [
      { label: yes, feedback: good, stars: 1 },
      { label: no, feedback: bad, stars: 0 },
    ]
    if (index % 2 === side) choices.reverse()
    return {
      text: index === 0 ? `${idea.heroName} начинает путь. ${text}` : text,
      hint,
      choices,
    } satisfies Scene
  })
  return GameSchema.parse({
    idea,
    schemaVersion: hasInteractive ? 2 : 1,
    art: pack?.art ?? 'book',
    title: selected.title,
    scenes,
    endings: {
      win: selected.win,
      retry: 'Ещё немного! Попробуй снова и собери две звезды.',
    },
  })
}
export function createGenerator(config: Provider = { provider: 'rules' }): Generator {
  const model = config.provider === 'ollama' ? ollama(config) : undefined
  return {
    themes: () =>
      packs.map(({ id, title, art, plans }) => ({
        id,
        title,
        art,
        goals: plans.map(({ id, label }) => ({ id, label })),
      })),
    parse: (text) => parseIdea(text, packs),
    async build(idea, mode, seed, signal, format, baseMap) {
      signal.throwIfAborted()
      if (format === 'world') return { source: 'rules', game: buildWorld(idea, seed, baseMap) }
      if (mode === 'auto' && model) {
        const art = packs.find((p) => p.id === idea.themeId)?.art ?? 'book'
        const story = await model(idea, signal)
        return {
          source: 'ollama',
          game: GameSchema.parse({ ...story, schemaVersion: 1, idea, art }),
        }
      }
      return { game: buildScenes(idea, seed), source: 'rules' }
    },
  }
}
