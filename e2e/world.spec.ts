import { expect, type Page, test } from '@playwright/test'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

test.describe('Мобильный Лес', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 320, height: 740 } })

  test('одно касание после входа, удержание стрелки и диалог', async ({ page }, info) => {
    await page.goto('/')
    await button(page, 'Войти').tap()
    const start = button(page, 'Создать игру')
    await expect(start).toBeInViewport({ ratio: 1 })
    await start.tap()
    await expect(page.getByRole('heading', { name: 'Поговори с совой' })).toBeVisible()
    for (const [width, height] of [[320, 740], [390, 844], [768, 1024], [1440, 900]]) {
      await page.setViewportSize({ width, height })
      await expect(page.locator('body')).toHaveJSProperty('scrollWidth', width)
      for (const name of ['Вниз', 'Действие', 'Подсказка']) {
        await expect(button(page, name)).toBeInViewport({ ratio: 1 })
      }
      for (const colorScheme of ['light', 'dark'] as const) {
        await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' })
        await page.screenshot({ path: info.outputPath(`${width}-${colorScheme}.png`) })
      }
    }
    await page.setViewportSize({ width: 320, height: 740 })
    const down = await button(page, 'Вниз').boundingBox()
    if (!down) throw Error('Нет кнопки движения')
    await page.mouse.move(down.x + down.width / 2, down.y + down.height / 2)
    await page.mouse.down()
    await expect(page.getByRole('status')).toContainText('Цель рядом')
    await page.mouse.up()
    await button(page, 'Действие').tap()
    await expect(page.getByRole('heading', { name: 'Сова Луна' })).toBeVisible()
    await button(page, 'Дальше').tap()
    await button(page, 'Дальше').tap()
    await expect(page.getByRole('heading', { name: 'Собери три искры: 0 из 3' })).toBeVisible()
    await button(page, 'Рюкзак · 0').tap()
    await expect(page.getByRole('status')).toContainText('пока пусто')
  })
})

async function playForest(page: Page) {
  const keys: Record<string, string> = { '↑': 'ArrowUp', '→': 'ArrowRight', '↓': 'ArrowDown', '←': 'ArrowLeft' }
  const dialogue = button(page, 'Дальше')
  const victory = page.getByRole('heading', { name: 'Победа!' })
  await expect(page.locator('.forest-hud strong')).toHaveText(/Звёзд:.*0/)
  await expect(page.locator('canvas')).toBeVisible()
  let talks = 0
  for (let i = 0; i < 140; i++) {
    if (await victory.isVisible()) break
    if (await dialogue.isVisible()) {
      await dialogue.click()
      talks++
      continue
    }
    const guide = await page.getByRole('status').innerText()
    if (guide.includes('Цель рядом')) await button(page, 'Действие').click()
    else {
      const key = keys[guide[0]]
      if (!key) throw Error(`Неизвестная подсказка: ${guide}`)
      await page.keyboard.press(key)
    }
  }
  await expect(victory).toBeVisible()
  expect(talks).toBeGreaterThan(0)
  await expect(page.locator('.forest-hud strong')).toHaveText(/Звёзд:.*3/)
}

test('Лес: две цели на одной карте и чистый старт второго игрока', async ({ page, browser, baseURL }, info) => {
  await page.goto('/')
  await button(page, 'Войти').click()
  async function generate(name: string) {
    const response = page.waitForResponse((r) => r.url().endsWith('/generations'))
    await button(page, name).click()
    const result = await response
    expect(result.status()).toBe(200)
    const { game } = await result.json()
    expect(game.schemaVersion).toBe(3)
    await expect(page.locator('canvas')).toBeVisible()
    return game
  }
  const first = await generate('Создать игру')
  await page.screenshot({ path: info.outputPath('desktop.png') })
  await playForest(page)
  await button(page, 'Изменить').click()
  await button(page, 'Зажечь маяк').click()
  const next = await generate('Создать новую версию')
  expect(next.map).toEqual(first.map)
  expect(next.quests).not.toEqual(first.quests)
  await playForest(page)
  await button(page, 'Опубликовать').click()
  const published = page.waitForResponse((r) => r.url().endsWith('/publications'))
  await button(page, 'Подтвердить публикацию').click()
  const { publicationId } = await (await published).json()
  await button(page, 'Открыть ленту').click()
  const guest = await browser.newPage({ baseURL, viewport: { width: 360, height: 800 }, hasTouch: true })
  await guest.goto('/')
  await button(guest, 'Другой ник').tap()
  await button(guest, 'Войти').tap()
  await guest.getByRole('link', { name: 'Лента' }).tap()
  const snapshot = guest.waitForResponse((r) => r.url().endsWith(`/publications/${publicationId}`))
  await guest.getByRole('article').filter({ hasText: next.title }).first().getByRole('button').tap()
  expect((await (await snapshot).json()).game).toEqual(next)
  await expect(guest.getByRole('heading', { name: /Собери три ветки: 0 из 3/ })).toBeVisible()
  await expect(guest.locator('body')).toHaveJSProperty('scrollWidth', 360)
  await guest.screenshot({ path: info.outputPath('phone.png') })
  const before = await guest.getByRole('status').innerText()
  await button(guest, 'Вниз').tap()
  await expect(guest.getByRole('status')).not.toHaveText(before)
  await playForest(guest)
  await expect(button(guest, 'Опубликовать')).toHaveCount(0)
  await guest.close()
})
