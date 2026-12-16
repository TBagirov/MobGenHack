import { expect, it } from 'vitest'
import {
  canAddCache,
  canBuildRoute,
  GameV3Schema,
  isWorkshopBuild,
  routeModules,
  type GameV3,
  type Idea,
  type RouteModuleId,
} from '@iskra/contracts'
import { addCache } from './cache'
import { buildRoute } from './route'
import { canWin } from './pilot'
import { buildWorld } from './world'

const idea: Idea = {
  themeId: 'forest',
  world: 'Лес',
  hero: 'fox',
  heroName: 'Лисёнок',
  goal: 'find',
  mission: 'Найти искры',
}

function stars(game: GameV3) {
  return game.quests.reduce((total, quest) => total + quest.star, 0)
}

function expectedTypes(moduleId: RouteModuleId) {
  if (moduleId === 'pattern') return ['talk', 'pattern', 'collect']
  if (moduleId === 'gift') return ['talk', 'collect', 'deliver', 'collect']
  return ['talk', 'collect', 'build', 'collect']
}

it.each(routeModules.map((module) => module.id))(
  'собирает проходимый маршрут «%s» на той же карте',
  (moduleId) => {
    const base = buildWorld(idea, 'route-source')
    const route = buildRoute(base, moduleId)
    expect(GameV3Schema.parse(route)).toEqual(route)
    expect(canBuildRoute(route)).toBe(true)
    expect(canWin(route)).toBe(true)
    expect(route.map).toEqual(base.map)
    expect(route.start).toEqual(base.start)
    expect(route.hero).toEqual(base.hero)
    expect(route.art).toBe(base.art)
    expect(route.idea).toEqual(base.idea)
    expect(route.quests.map((quest) => quest.type)).toEqual(expectedTypes(moduleId))
    expect(stars(route)).toBe(3)
    expect(route.objects.find((object) => object.id === 'route-star')?.label).toBe(
      'Звезда маршрута',
    )
    expect(new Set([...route.npcs, ...route.objects].map(({ x, y }) => `${x},${y}`)).size).toBe(
      route.npcs.length + route.objects.length,
    )
    if (moduleId === 'workshop') {
      const build = route.quests.find((quest) => quest.type === 'build')
      expect(build && isWorkshopBuild(build)).toBe(true)
    }
  },
)

it('держит общий финал на одной клетке и поддерживает повторную сборку', () => {
  const base = buildWorld(idea, 'route-rebuild')
  const routes = routeModules.map((module) => buildRoute(base, module.id))
  const starCells = routes.map((route) => {
    const star = route.objects.find((object) => object.id === 'route-star')
    return star ? `${star.x},${star.y}` : ''
  })
  expect(new Set(starCells).size).toBe(1)

  const rebuilt = buildRoute(routes[0], 'workshop')
  expect(rebuilt.map).toEqual(base.map)
  expect(rebuilt.idea).toEqual(base.idea)
  expect(rebuilt.quests.map((quest) => quest.type)).toEqual(expectedTypes('workshop'))
  expect(canWin(rebuilt)).toBe(true)
})

it('отклоняет Океан, тайник и неизвестный модуль', () => {
  const ocean = buildWorld({
    ...idea,
    themeId: 'ocean',
    world: 'Океан',
    mission: 'Найти жемчужину',
  }, 'route-bad')
  expect(() => buildRoute(ocean, 'gift')).toThrow('GEN_INVALID')
  const base = buildWorld(idea, 'route-cache')
  expect(() => buildRoute(addCache(base), 'gift')).toThrow('GEN_INVALID')
  expect(() => buildRoute(base, 'unknown' as RouteModuleId)).toThrow('GEN_INVALID')
})

it('не позволяет собрать маршрут поверх расследования', () => {
  const base = buildWorld({ ...idea, mission: 'Чей это след?' }, 'tracks-route')
  expect(canAddCache(base)).toBe(false)
  expect(canBuildRoute(base)).toBe(false)
  expect(() => buildRoute(base, 'pattern')).toThrow('GEN_INVALID')
})
