import { expect, type Page, test } from '@playwright/test'
import { GameV3Schema, type GameV3 } from '@iskra/contracts'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const mobile = { viewport: { width: 320, height: 740 }, hasTouch: true, isMobile: true }
const mission = 'Помочь китёнку'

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
  await expect(goals).toHaveText([mission])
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

test('Цель Книги в Океане требует явного выбора доступной миссии', async ({ page }) => {
  await page.goto('/')
  await button(page, 'Войти').click()
  await button(page, 'Своя идея').click()
  await page.getByLabel('Расскажи о приключении').fill('Кот ищет жемчужину в океане')
  await button(page, 'Разобрать идею').click()
  await expect(button(page, 'Создать игру')).toBeDisabled()
  await button(page, mission).click()
  await expect(page.getByLabel('Цель', { exact: true })).toHaveValue(mission)
  await createOcean(page)
})

async function play(page: Page, game: GameV3, touch: boolean) {
  const directions: Record<string, [string, string]> = {
    '↑': ['ArrowUp', 'Вверх'], '→': ['ArrowRight', 'Вправо'],
    '↓': ['ArrowDown', 'Вниз'], '←': ['ArrowLeft', 'Влево'],
  }
  const press = async (direction: string) => {
    const [key, name] = directions[direction]
    if (touch) await button(page, name).tap()
    else await page.keyboard.press(key)
  }
  const interact = (name = 'Действие') => touch ? button(page, name).tap() : page.keyboard.press('e')
  const guide = page.getByRole('status')
  const stars = page.locator('.forest-hud strong')
  const canvas = page.locator('canvas')
  const capture = (name: string) => page.screenshot({
    path: test.info().outputPath(`${touch ? 'phone' : 'desktop'}-${name}.png`),
  })
  async function approach() {
    for (let i = 0; i < 50; i++) {
      const text = await guide.innerText()
      if (text.includes('Цель рядом')) return
      await press(text[0])
    }
    throw Error('Указатель не привёл к цели')
  }
  await expect(canvas).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Найди ракушку: 0 из 1' })).toBeVisible()
  await expect(stars).toHaveText(/Звёзд:.*0/)
  await expect(button(page, 'Рюкзак · 0')).toBeVisible()
  if (touch) {
    await expect(page.locator('body')).toHaveJSProperty('scrollWidth', 320)
    for (const name of ['Вверх', 'Влево', 'Вниз', 'Вправо', 'Действие']) {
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
  await interact()
  await expect(page.getByRole('heading', { name: 'Китёнок Буль' })).toBeVisible()
  for (const [index, line] of game.npcs[0].lines.entries()) {
    await expect(page.getByText(line)).toBeVisible()
    if (touch) await button(page, 'Дальше').tap()
    else {
      if (index === 0) await page.keyboard.press('Tab')
      await expect(button(page, 'Дальше')).toBeFocused()
      await page.keyboard.press('Enter')
    }
  }
  await expect(page.getByRole('heading', { name: 'Победа!' })).toBeVisible()
  await expect(stars).toHaveText(/Звёзд:.*3/)
  await capture('win')
}

test('Океан из фразы, препятствие, доставка и победа двух игроков', async ({ page, browser, baseURL }) => {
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
  await button(page, 'Опубликовать').click()
  const published = page.waitForResponse((r) => r.url().endsWith('/publications'))
  await button(page, 'Подтвердить публикацию').click()
  const publication = await (await published).json()
  expect(publication.game).toEqual(game)
  const guest = await browser.newPage({ baseURL, ...mobile, reducedMotion: 'reduce' })
  try {
    await guest.goto('/')
    await button(guest, 'Другой ник').tap()
    await button(guest, 'Войти').tap()
    await guest.getByRole('link', { name: 'Лента' }).tap()
    const snapshot = guest.waitForResponse((r) => r.url().endsWith(`/publications/${publication.publicationId}`))
    await guest.getByRole('article').filter({ hasText: game.title }).getByRole('button').tap()
    const copy = GameV3Schema.parse((await (await snapshot).json()).game)
    expect(copy).toEqual(game)
    await play(guest, copy, true)
    await expect(button(guest, 'Опубликовать')).toHaveCount(0)
  } finally {
    await guest.close()
  }
})
