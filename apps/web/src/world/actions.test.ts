import { expect, it } from 'vitest'
import { GameV3Schema, ROUTE_WORKSHOP_TARGET_ID, type WorldQuest } from '@iskra/contracts'
import { initial } from '@iskra/engine'
import worlds from '../../../../spec/worlds.json'
import { questAction } from './actions'

it('показывает «Построить» для мастерской маршрута и «Зажечь» для фонаря', () => {
  const game = GameV3Schema.parse(worlds[0])
  const build = game.quests.find((quest) => quest.type === 'build')
  if (build?.type !== 'build') throw Error('Нужна сборка фонаря')
  const forestFind = { ...game, idea: { ...game.idea, goal: 'find' as const } }
  const state = initial(forestFind)
  expect(questAction(forestFind, build, state)?.label).toBe('Зажечь')
  expect(questAction(forestFind, { ...build, placeIds: [ROUTE_WORKSHOP_TARGET_ID] }, state)?.label).toBe(
    'Построить',
  )
})

it('показывает «Посадить коралл» для океанского сада', () => {
  const game = GameV3Schema.parse(worlds[1])
  const garden: WorldQuest = {
    type: 'garden',
    objectIds: ['coral-sprout-0', 'coral-sprout-1', 'coral-sprout-2'],
    placeIds: ['coral-bed-0', 'coral-bed-1', 'coral-bed-2'],
    star: 1,
    text: 'Оживи кораллы',
    hint: 'Посади ростки в пустые грядки.',
  }
  expect(questAction(game, garden, initial(game))?.label).toBe('Посадить коралл')
})
