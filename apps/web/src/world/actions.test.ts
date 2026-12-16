import { expect, it } from 'vitest'
import { GameV3Schema, ROUTE_WORKSHOP_TARGET_ID, type WorldQuest } from '@iskra/contracts'
import { initial } from '@iskra/engine'
import worlds from '../../../../spec/worlds.json'
import { questAction } from './actions'
import { clueVisual } from './render'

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

it('показывает осмотр улик и сравнение следов как разные действия', () => {
  const game = GameV3Schema.parse(worlds[0])
  const state = initial(game)
  expect(questAction(game, {
    type: 'investigate', star: 1, text: 'Осмотри три улики', hint: 'Иди по указателю.',
    clues: [
      { objectId: 'a', mark: 'footprint', observation: 'Первый отпечаток на тропе.' },
      { objectId: 'b', mark: 'tuft', observation: 'Второй клочок на ветке.' },
      { objectId: 'c', mark: 'tail', observation: 'Третий след возле травы.' },
    ],
  }, state)?.label).toBe('Осмотреть')
  expect(questAction(game, {
    type: 'identify', star: 1, text: 'Выясни владельца следа', hint: 'Открой блокнот.',
    correctId: 'fox', explanation: 'Это лис.',
    variants: [
      { id: 'fox', label: 'Лис', figure: 'fox', basedOn: 'c' },
      { id: 'cat', label: 'Кот', figure: 'cat', basedOn: 'a', hint: 'Не кошачий след.' },
      { id: 'owl', label: 'Сова', figure: 'owl', basedOn: 'b', hint: 'Это шерсть.' },
    ],
  }, state)?.label).toBe('Сравнить следы')
})

it('оставляет осмотренную улику приглушённой и с постоянной отметкой', () => {
  expect(clueVisual('footprint', true, false)).toEqual({
    mark: 'footprint', tone: 'active', showCheck: false, opacity: 1,
  })
  expect(clueVisual('footprint', false, true)).toEqual({
    mark: 'footprint', tone: 'visited', showCheck: true, opacity: 0.52,
  })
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
