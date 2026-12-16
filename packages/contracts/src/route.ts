import { z } from 'zod'
import type { GameV3, WorldQuest } from '../../../spec/v3'
import type { Game, RouteModuleId } from '../../../spec/v1'

export const ROUTE_WORKSHOP_TARGET_ID = 'route-workshop'

export type RouteModule = {
  readonly id: RouteModuleId
  readonly title: string
  readonly description: string
  readonly actions: readonly string[]
}

export const routeModules: readonly RouteModule[] = [
  {
    id: 'pattern',
    title: 'Узор светлячков',
    description: 'Одно испытание с последовательностью из четырёх фигур.',
    actions: ['Повтори узор светлячков'],
  },
  {
    id: 'gift',
    title: 'Подарок сове',
    description: 'Найди подарок в лесу и отнеси его сове.',
    actions: ['Найди подарок для совы', 'Отнеси подарок сове'],
  },
  {
    id: 'workshop',
    title: 'Лесная мастерская',
    description: 'Собери два лесных ресурса и построй из них маяк.',
    actions: ['Собери ветки и листья', 'Построй лесной маяк'],
  },
]

export const RouteModuleIdSchema = z.enum(['pattern', 'gift', 'workshop'])
export const RouteEditSchema = z.strictObject({
  type: z.literal('route'),
  moduleId: RouteModuleIdSchema,
})

const ordinaryQuests = new Set<WorldQuest['type']>([
  'talk',
  'collect',
  'deliver',
  'build',
  'pattern',
])

export function canBuildRoute(game: Game): game is GameV3 {
  return game.schemaVersion === 3 && game.art === 'forest' && game.idea.themeId === 'forest' &&
    game.quests.every((quest) => ordinaryQuests.has(quest.type)) &&
    !game.objects.some((object) => object.kind === 'gate')
}

export function isWorkshopBuild(quest: WorldQuest): quest is Extract<WorldQuest, { type: 'build' }> {
  return quest.type === 'build' && quest.placeIds.includes(ROUTE_WORKSHOP_TARGET_ID)
}
