import { expect, it } from 'vitest'
import { GameV3Schema, ROUTE_WORKSHOP_TARGET_ID } from '@iskra/contracts'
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
