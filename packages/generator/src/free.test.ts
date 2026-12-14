import { expect, it } from 'vitest'
import { createGenerator } from './index'

const gen = createGenerator()

it('в мосте из нот верную награду даёт продолжение музыкального узора', async () => {
  const { idea } = gen.parse('Пусть барсук соберёт мост из нот')
  for (const seed of ['a', 'b']) {
    const { game } = await gen.build(idea, 'rules', seed, new AbortController().signal)
    if (game.schemaVersion === 3) throw Error('Ожидалась Книга')
    const last = game.scenes[2]
    expect(last.text).toContain('до, ре, до, ре, до')
    expect(last.choices.find((c) => c.stars === 1)?.label).toBe('Ре')
  }
})

async function adventure(world: string, mission: string) {
  const { game } = await gen.build(
    { world, themeId: 'custom', mission, hero: 'owl', heroName: 'Сова', goal: 'find' },
    'rules',
    'a',
    new AbortController().signal,
  )
  if (game.schemaVersion !== 1) throw Error('Для свободной идеи ожидаются три выбора')
  return game
}

it('предмет меняет улику, а среда меняет способ пройти путь, а не только подпись', async () => {
  const sky = await adventure('Город облаков', 'Найти колокол')
  const sea = await adventure('Море', 'Найти колокол')
  const key = await adventure('Город облаков', 'Найти ключ')
  const correct = (scene: (typeof sky.scenes)[number]) =>
    scene.choices.find((c) => c.stars === 1)?.label
  expect(correct(sky.scenes[0])).not.toEqual(correct(key.scenes[0]))
  expect(correct(sky.scenes[1])).toMatch(/облак|воздуш|ветр/iu)
  expect(correct(sea.scenes[1])).toMatch(/лодк|плот|парус/iu)
  for (const scene of sky.scenes) {
    const [a, b] = scene.choices.map((c) => c.label.replace(/\p{P}/gu, ''))
    expect(a).not.toEqual(b)
  }
})

it('для предельных полей не обрывает символ в названии и сохраняет оба названия в финале', async () => {
  const world = '🌳'.repeat(40)
  const mission = `Найти ${'🌟'.repeat(74)}`
  const game = await adventure(world, mission)
  expect(game.endings.win).toContain(world)
  expect(game.endings.win).toContain(mission)
  expect(JSON.stringify(game)).not.toMatch(/\\ud[89ab][0-9a-f]{2}/iu)
})
