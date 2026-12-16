import { expect, it } from 'vitest'
import worlds from '../../../spec/worlds.json'
import books from '../../../spec/games.json'
import {
  canBuildRoute,
  GameV1Schema,
  GameV3Schema,
  GenerationRequestSchema,
  isWorkshopBuild,
  sameIdea,
  type Game,
  type WorldQuest,
} from './index'

const standard = () => GameV3Schema.parse(worlds[0])

it('допускает обычный лес и уже собранный маршрут, отклоняет другие классы игр', () => {
  const forest = standard()
  expect(canBuildRoute(forest)).toBe(true)
  expect(canBuildRoute(GameV3Schema.parse(worlds[1]))).toBe(false)
  expect(canBuildRoute(GameV1Schema.parse(books[0]))).toBe(false)

  const specialTypes = ['cache', 'voyage', 'fork', 'trail', 'escort', 'maze', 'catch'] as const
  for (const type of specialTypes) {
    const special = { ...forest.quests[0], type } as unknown as WorldQuest
    expect(canBuildRoute({ ...forest, quests: [special] } as Game)).toBe(false)
  }
  const gate = { ...forest.objects[0], id: 'gate', kind: 'gate' as const }
  expect(canBuildRoute({ ...forest, objects: [...forest.objects, gate] })).toBe(false)
})

it('сравнивает идею по полям независимо от порядка ключей', () => {
  const idea = standard().idea
  const reordered = {
    mission: idea.mission,
    goal: idea.goal,
    heroName: idea.heroName,
    hero: idea.hero,
    world: idea.world,
    themeId: idea.themeId,
  }
  expect(sameIdea(idea, reordered)).toBe(true)
  expect(sameIdea(idea, { ...idea, heroName: 'Другой герой' })).toBe(false)
})

it('принимает старый addCache и строгий route-edit в общем запросе', () => {
  const base = {
    idea: standard().idea,
    requestId: crypto.randomUUID(),
    mode: 'rules' as const,
    format: 'world' as const,
  }
  expect(GenerationRequestSchema.safeParse({ ...base, edit: 'addCache' }).success).toBe(true)
  expect(GenerationRequestSchema.safeParse({
    ...base,
    edit: { type: 'route', moduleId: 'gift' },
  }).success).toBe(true)
  expect(GenerationRequestSchema.safeParse({
    ...base,
    edit: { type: 'route', moduleId: 'unknown' },
  }).success).toBe(false)
  expect(GenerationRequestSchema.safeParse({
    ...base,
    edit: { type: 'route', moduleId: 'gift', extra: true },
  }).success).toBe(false)
})

it('узнаёт мастерскую маршрута по доменному id и не путает её с обычной сборкой', () => {
  const standardBuild = standard().quests.find((quest) => quest.type === 'build')
  if (standardBuild?.type !== 'build') throw Error('Нужна сборка')
  expect(isWorkshopBuild(standardBuild)).toBe(false)
  expect(isWorkshopBuild({ ...standardBuild, placeIds: ['route-workshop'] })).toBe(true)
})
