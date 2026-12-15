import { expect, type Page, test } from '@playwright/test'
import { GameV3Schema, type GameV3 } from '@iskra/contracts'
import oldWorlds from '../spec/worlds.json' with { type: 'json' }

import { button, mobile, controls, playPearl, publishAndReplay } from './ocean-helpers'
const mission = 'Помочь китёнку'
const pearlMission = 'Найти жемчужину'
const raftMission = 'Собрать плот'

async function createOcean(page: Page) {
  const generated = page.waitForResponse((response) => response.url().endsWith('/generations'))
  await button(page, 'Создать игру').click()
  const result = await generated
  expect(result.status()).toBe(200)
  const game = GameV3Schema.parse((await result.json()).game)
  expect(game.idea).toMatchObject({ themeId: 'ocean', goal: 'rescue', mission })
  expect(game.art).toBe('ocean')
  expect(game.quests.map(q => q.type)).toEqual(['collect', 'deliver', 'talk'])
  await expect(page.getByRole('heading', { name: 'Найди ракушку: 0 из 1' })).toBeVisible()
  return game
}

test('Карточки показывают только доступные цели каждого мира', async ({ page }) => {
  await page.goto('/')
  await button(page, 'Войти').click()
  const goals = page.getByRole('group', { name: 'Цель' }).getByRole('button')
  await expect(goals).toHaveCount(3)
  const ocean = button(page, 'Океан')
  await button(page, 'Лес').focus()
  await page.keyboard.press('Tab')
  await expect(ocean).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(goals).toHaveText([mission, pearlMission, raftMission])
  await expect(button(page, mission)).toHaveAttribute('aria-pressed', 'true')
  await button(page, 'Лес').click()
  await expect(goals).toHaveCount(3)
  await expect(button(page, 'Найти искры')).toHaveAttribute('aria-pressed', 'true')
  await page.setViewportSize(mobile.viewport)
  await ocean.click()
  await expect(page.locator('body')).toHaveJSProperty('scrollWidth', 320)
  await page.screenshot({ path: test.info().outputPath('studio.png'), fullPage: true })
  await createOcean(page)
})

test('Океан из фразы про плот открывается в режиме мира', async ({ page }) => {
  await page.goto('/')
  await button(page, 'Войти').click()
  await button(page, 'Своя идея').click()
  await page.getByLabel('Расскажи о приключении').fill('Кот собирает плот в океане')
  await button(page, 'Разобрать идею').click()
  await expect(page.getByLabel('Мир', { exact: true })).toHaveValue('Океан')
  await expect(page.getByLabel('Цель', { exact: true })).toHaveValue(raftMission)
  await button(page, 'Создать игру').click()
  await expect(page.getByRole('heading', { name: 'Собери материалы для плота: 0 из 3' })).toBeVisible()
})

async function play(page: Page, game: GameV3, touch: boolean) {
  const { press, interact, guide, stars, capture, approach, talk } = controls(page, touch)
  const canvas = page.locator('canvas')
  await expect(canvas).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Найди ракушку: 0 из 1' })).toBeVisible()
  await expect(stars).toHaveText(/Звёзд:.*0/)
  await expect(button(page, 'Рюкзак · 0')).toBeVisible()
  if (touch) {
    await expect(page.locator('body')).toHaveJSProperty('scrollWidth', 320)
    for (const name of ['Вверх', 'Влево', 'Вниз', 'Вправо', 'Взять']) {
      await expect(button(page, name)).toBeInViewport({ ratio: 1 })
      const box = await button(page, name).boundingBox()
      expect(Math.min(box?.width ?? 0, box?.height ?? 0)).toBeGreaterThanOrEqual(48)
    }
  }
  await capture('start')
  // На севере стартового острова после трёх шагов начинается глубокая вода.
  const { start, map } = game
  expect(map.tiles[(start.y - 4) * map.width + start.x]).toBe('w')
  const before = await guide.innerText()
  for (let i = 0; i < 3; i++) await press('↑')
  await expect(guide).not.toHaveText(before)
  const coast = await guide.innerText()
  // Сравниваем саму карту без наложенных кнопок, у которых при касании меняется фон.
  const frame = () => canvas.evaluate(async (node: HTMLCanvasElement) => {
    await new Promise(requestAnimationFrame)
    return node.toDataURL()
  })
  const pixels = await frame()
  await press('↑')
  await expect(guide).toHaveText(coast)
  expect((await frame()) === pixels).toBe(true)
  for (let i = 0; i < 3; i++) await press('↓')
  await expect(guide).toHaveText(before)
  await approach()
  await capture('shell')
  await interact()
  await expect(stars).toHaveText(/Звёзд:.*1/)
  await expect(page.getByRole('heading', { name: 'Отнеси ракушку китёнку' })).toBeVisible()
  const bag = button(page, 'Рюкзак · 1')
  if (touch) {
    await bag.tap()
    await expect(guide).toContainText('Рюкзак: Ракушка')
    await bag.tap()
  } else await expect(bag).toBeVisible()
  await approach()
  await expect(button(page, 'Передать')).toBeInViewport({ ratio: 1 })
  await capture('whale')
  await interact('Передать')
  await expect(stars).toHaveText(/Звёзд:.*2/)
  await expect(button(page, 'Рюкзак · 0')).toBeVisible()
  await talk(game)
  await expect(page.getByRole('heading', { name: 'Победа!' })).toBeVisible()
  await expect(stars).toHaveText(/Звёзд:.*3/)
  await capture('win')
}

test('Океан из фразы, препятствие, доставка и победа двух игроков', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await button(page, 'Войти').click()
  await button(page, 'Своя идея').click()
  await page.getByLabel('Расскажи о приключении').fill('Кот помогает китёнку в океане')
  await button(page, 'Разобрать идею').click()
  await expect(page.getByLabel('Мир', { exact: true })).toHaveValue('Океан')
  await expect(page.getByLabel('Цель', { exact: true })).toHaveValue(mission)
  const game = await createOcean(page)
  await play(page, game, false)
  await publishAndReplay(page, game, 1, play)
})

test('Поиск жемчужины начинается из русской фразы', async ({ page }) => {
  await page.goto('/')
  await button(page, 'Войти').click()
  await button(page, 'Своя идея').click()
  await page.getByLabel('Расскажи о приключении').fill('Кот ищет жемчужину в океане')
  await button(page, 'Разобрать идею').click()
  await expect(page.getByLabel('Цель', { exact: true })).toHaveValue(pearlMission)
  await button(page, 'Создать игру').click()
  await expect(page.getByRole('heading', { name: 'Спроси китёнка о жемчужине' })).toBeVisible()
})

test('Изменение доставки на поиск жемчужины и две победы во второй версии', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await button(page, 'Войти').click()
  await button(page, 'Океан').click()
  const first = await createOcean(page)
  await play(page, first, false)
  await button(page, 'Изменить').click()
  await expect(button(page, mission)).toHaveAttribute('aria-pressed', 'true')
  await button(page, pearlMission).click()
  const generated = page.waitForResponse(r => r.url().endsWith('/generations'))
  await button(page, 'Создать новую версию').click()
  const draft = await (await generated).json()
  expect(draft.revision).toBe(2)
  const second = GameV3Schema.parse(draft.game)
  expect(second.idea).toEqual({ ...first.idea, goal: 'find', mission: pearlMission })
  expect(second.map).toEqual(first.map)
  expect(second.start).toEqual(first.start)
  expect(second.quests.map(q => q.type)).toEqual(['talk', 'pattern', 'collect'])
  await playPearl(page, second, false)
  await publishAndReplay(page, second, 2, playPearl)
})

test('Старый снимок v3 завершается разговором без переправы', async ({ page }) => {
  const game = GameV3Schema.parse(oldWorlds[1])
  const publicationId = 'c103f530-d9b6-44d5-8805-5a7790037302'
  await page.route(`**/api/v1/publications/${publicationId}`, route => route.fulfill({ json: {
    publicationId, title: game.title, nickname: 'Морской Кот', art: game.art,
    hero: game.idea.hero, revision: 1, publishedAt: '2026-12-14T12:00:00Z', game,
  } }))
  await page.goto('/')
  await button(page, 'Войти').click()
  await expect(button(page, 'Создать игру')).toBeVisible()
  await page.goto(`/p/${publicationId}`)
  const { approach, interact, talk, stars } = controls(page, false)
  await expect(button(page, 'Взять')).toBeVisible()
  for (let i = 0; i < 3; i++) { await approach(); await interact() }
  await approach()
  await interact('Построить')
  await expect(button(page, 'Сесть на плот')).toHaveCount(0)
  await approach()
  await talk(game)
  await expect(page.getByRole('heading', { name: 'Победа!' })).toBeVisible()
  await expect(stars).toHaveText(/Звёзд:.*3/)
})

async function playRaft(page: Page, game: GameV3, touch: boolean) {
  const { interact, guide, stars, capture, approach, press } = controls(page, touch)
  const c = game.map.crossing
  if (!c || game.quests[2].type !== 'voyage') throw Error('Нет переправы')
  const forward = c.launch.x > c.pier.x ? '→' : '←'
  const back = forward === '→' ? '←' : '→'
  const at = async (point: { x: number; y: number }, raft: 'ashore' | 'sailing' | 'landed') => {
    const canvas = page.locator('canvas')
    await expect(canvas).toHaveAttribute('data-cell', `${point.x},${point.y}`)
    await expect(canvas).toHaveAttribute('data-raft', raft)
  }
  const frame = () => page.locator('canvas').evaluate(async (canvas: HTMLCanvasElement) => {
    await new Promise(requestAnimationFrame)
    return canvas.toDataURL()
  })
  await expect(page.getByRole('heading', { name: 'Собери материалы для плота: 0 из 3' })).toBeVisible()
  await expect(stars).toHaveText(/Звёзд:.*0/)
  await expect(button(page, 'Рюкзак · 0')).toBeVisible()
  for (let collected = 0; collected < 3; collected++) {
    await approach()
    if (collected === 0) await capture('raft-material')
    await interact()
    await expect(button(page, `Рюкзак · ${collected + 1}`)).toBeVisible()
  }
  await expect(stars).toHaveText(/Звёзд:.*1/)
  await expect(page.getByRole('heading', { name: 'Собери плот у отмели' })).toBeVisible()
  const bag = button(page, 'Рюкзак · 3')
  await bag.click()
  for (const material of ['Доски', 'Верёвка', 'Парус'])
    await expect(guide).toContainText(material)
  await bag.click()
  await approach()
  await capture('raft-before')
  await at(c.pier, 'ashore')
  const shore = await frame()
  await press(forward)
  await at(c.pier, 'ashore')
  await interact('Построить')
  await expect(stars).toHaveText(/Звёзд:.*2/)
  await expect(button(page, 'Рюкзак · 0')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Плот готов! Садись' })).toBeVisible()
  expect((await frame()) === shore).toBe(false)
  await capture('raft-after')
  await interact('Сесть на плот')
  await expect(guide).toContainText('До цели: 3')
  await at(c.launch, 'sailing')
  await press(back)
  await expect(guide).toContainText('До цели: 3')
  await at(c.launch, 'sailing')
  await press('↑')
  await expect(guide).toContainText('До цели: 4')
  const rescue = button(page, 'К причалу')
  if (touch) await rescue.tap()
  else {
    await rescue.focus()
    await page.keyboard.press('Enter')
  }
  await expect(button(page, 'Сесть на плот')).toBeFocused()
  await at(c.pier, 'ashore')
  await interact('Сесть на плот')
  await press(forward)
  await expect(guide).toContainText('До цели: 2')
  if (touch) {
    await expect(page.locator('body')).toHaveJSProperty('scrollWidth', 320)
    await expect(button(page, 'Высадиться')).toBeInViewport({ ratio: 1 })
  }
  await capture('raft-sailing')
  await approach()
  await at(c.mooring, 'sailing')
  await press(forward)
  await at(c.mooring, 'sailing')
  await interact('Высадиться')
  await at(c.landing, 'landed')
  await expect(stars).toHaveText(/Звёзд:.*2/)
  await expect(guide).toContainText('До цели: 1')
  await approach()
  await capture('raft-chest')
  await interact('Открыть тайник')
  await expect(page.getByRole('heading', { name: 'Победа!' })).toBeVisible()
  await expect(page.getByText(game.winText)).toBeVisible()
  await expect(stars).toHaveText(/Звёзд:.*3/)
  await capture('raft-win')
  if (touch) {
    await button(page, 'Сыграть ещё').tap()
    await expect(stars).toHaveText(/Звёзд:.*0/)
    await expect(button(page, 'Рюкзак · 0')).toBeVisible()
    await expect(button(page, 'Взять')).toBeVisible()
    await expect(button(page, 'Сесть на плот')).toHaveCount(0)
  }
}

test('На той же карте автор собирает плот и публикует игру для второго игрока', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await button(page, 'Войти').click()
  await button(page, 'Океан').click()
  const first = await createOcean(page)
  await play(page, first, false)
  await button(page, 'Изменить').click()
  await button(page, raftMission).click()
  const generated = page.waitForResponse(r => r.url().endsWith('/generations'))
  await button(page, 'Создать новую версию').click()
  const response = await generated
  expect(response.status()).toBe(200)
  const draft = await response.json()
  expect(draft.revision).toBe(2)
  const second = GameV3Schema.parse(draft.game)
  expect(second.idea).toEqual({ ...first.idea, goal: 'build', mission: raftMission })
  expect(second.map).toEqual(first.map)
  expect(second.start).toEqual(first.start)
  expect(second.npcs[0]).toMatchObject({ x: first.npcs[0].x, y: first.npcs[0].y })
  await playRaft(page, second, false)
  await publishAndReplay(page, second, 2, playRaft)
})
