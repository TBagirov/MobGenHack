import { expect, type Page, test } from '@playwright/test'
import { GameV3Schema, type GameV3 } from '@iskra/contracts'
import { button, publishAndReplay } from './ocean-helpers'

const arrowKeys: Record<string, string> = {
  '↑': 'ArrowUp', '→': 'ArrowRight', '↓': 'ArrowDown', '←': 'ArrowLeft',
}
const arrowNames: Record<string, string> = {
  '↑': 'Вверх', '→': 'Вправо', '↓': 'Вниз', '←': 'Влево',
}

async function approachOnMap(player: Page, touch: boolean) {
  const guide = player.locator('.forest-guide')
  for (let step = 0; step < 100; step++) {
    const text = (await guide.innerText()).trim()
    if (text.includes('Цель рядом')) return
    const arrow = text[0]
    const key = arrowKeys[arrow]
    const name = arrowNames[arrow]
    if (!key || !name) throw Error(`Неизвестная подсказка карты: ${text}`)
    if (touch) await button(player, name).tap()
    else await player.keyboard.press(key)
  }
  throw Error('Указатель не привёл к цели')
}

async function mapAction(player: Page, name: string, touch: boolean) {
  await expect(player.locator('.forest-guide')).toContainText(`Цель рядом · ${name}`)
  if (touch) await button(player, name).tap()
  else await player.keyboard.press('e')
}

async function reachCatchPanel(player: Page, game: GameV3, touch: boolean) {
  await approachOnMap(player, touch)
  await mapAction(player, 'Поговорить', touch)
  const dialogue = button(player, 'Дальше')
  for (const [index, line] of game.npcs[0].lines.entries()) {
    await expect(player.getByText(line, { exact: true })).toBeVisible()
    if (touch) await dialogue.tap()
    else {
      if (index === 0) {
        await player.keyboard.press('Tab')
        await expect(dialogue).toBeFocused()
      }
      await player.keyboard.press('Enter')
    }
  }
  await expect(player.getByRole('heading', { name: 'Собери три светящихся цветка: 0 из 3' })).toBeVisible()
  for (let index = 0; index < 3; index++) {
    await approachOnMap(player, touch)
    await mapAction(player, 'Взять', touch)
  }
  await expect(player.getByRole('heading', { name: 'Догони лесную искру' })).toBeVisible()
  await approachOnMap(player, touch)
  await mapAction(player, 'Поймать', touch)
  const panel = player.getByRole('region', { name: 'Догони лесную искру' })
  await expect(panel).toBeVisible()
  await expect(panel.getByRole('heading', { name: 'Поймай искру' })).toBeFocused()
  return panel
}

async function chooseCatch(page: Page) {
  await page.goto('/')
  await button(page, 'Войти').click()
  const forest = button(page, 'Лес')
  if (await forest.getAttribute('aria-pressed') !== 'true') await forest.click()
  await button(page, 'Поймай искру').click()
  await expect(button(page, 'Поймай искру')).toHaveAttribute('aria-pressed', 'true')
  const generated = page.waitForResponse((response) => response.url().endsWith('/generations'))
  await button(page, 'Создать игру').click()
  const response = await generated
  expect(response.status()).toBe(200)
  const game = GameV3Schema.parse((await response.json()).game)
  expect(game.idea).toMatchObject({ themeId: 'forest', mission: 'Поймай искру' })
  expect(game.quests.map((quest) => quest.type)).toEqual(['talk', 'collect', 'catch'])
  await expect(page.locator('canvas')).toBeVisible()
  return game
}

async function playCatch(page: Page, game: GameV3, touch: boolean) {
  const panel = await reachCatchPanel(page, game, touch)
  if (touch) {
    await expect(page.locator('body')).toHaveJSProperty('scrollWidth', 320)
    for (const name of Object.values(arrowNames)) {
      const control = button(page, name)
      await expect(control).toBeInViewport({ ratio: 1 })
      const box = await control.boundingBox()
      expect(Math.min(box?.width ?? 0, box?.height ?? 0)).toBeGreaterThanOrEqual(48)
    }
    await button(page, 'Вернуться на карту').tap()
    await expect(panel).toBeHidden()
    await expect(button(page, 'Поймать')).toBeFocused()
    await button(page, 'Поймать').tap()
    await expect(panel).toBeVisible()
    for (const name of ['Вверх', 'Вверх', 'Вверх', 'Вправо', 'Вправо', 'Вправо', 'Вправо'])
      await button(page, name).tap()
  } else {
    await expect(panel.locator('.catch-status')).toContainText('Осталось ходов: 12')
    await page.keyboard.press('Escape')
    await expect(panel).toBeHidden()
    await expect(button(page, 'Поймать')).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(panel).toBeVisible()
    const status = panel.locator('.catch-status')
    await expect(status).toContainText('Герой: (0, 5). Искра: (4, 0).')
    await page.keyboard.press('ArrowLeft')
    await expect(status).toContainText('Осталось ходов: 12')
    const waiting = await status.innerText()
    await page.waitForTimeout(250)
    expect(await status.innerText()).toBe(waiting)
    for (let index = 0; index < 6; index++) {
      await page.keyboard.press('ArrowRight')
      await page.keyboard.press('ArrowLeft')
    }
    await expect(status).toContainText('Искра ускользнула — попробуй ещё')
    await expect(status).toContainText('Осталось ходов: 12')
    for (const key of ['ArrowUp', 'ArrowUp', 'ArrowUp', 'ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowRight'])
      await page.keyboard.press(key)
  }
  await expect(page.getByRole('heading', { name: 'Победа!' })).toBeVisible()
  await expect(page.getByText(game.winText)).toBeVisible()
  await expect(page.locator('.forest-hud strong')).toHaveText(/Звёзд:.*3/)
}

test('«Поймай искру»: автор проходит клавиатурой, публикует, гость проходит касанием', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const game = await chooseCatch(page)
  const panel = await reachCatchPanel(page, game, false)
  for (const width of [320, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: width < 500 ? 740 : 900 })
    await expect(page.locator('body')).toHaveJSProperty('scrollWidth', width)
    await expect(panel).toBeVisible()
    const overflow = await panel.evaluate((element) => ({
      clientWidth: element.clientWidth, scrollWidth: element.scrollWidth,
    }))
    expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.clientWidth)
    for (const name of Object.values(arrowNames)) {
      const control = button(page, name)
      await expect(control).toBeInViewport({ ratio: 1 })
      const box = await control.boundingBox()
      expect(Math.min(box?.width ?? 0, box?.height ?? 0)).toBeGreaterThanOrEqual(48)
    }
    const close = button(page, 'Вернуться на карту')
    await close.scrollIntoViewIfNeeded()
    await expect(close).toBeInViewport({ ratio: 1 })
    await panel.evaluate((element) => { element.scrollTop = 0 })
  }
  await page.setViewportSize({ width: 1440, height: 900 })
  await expect(panel).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(panel).toBeHidden()
  await expect(button(page, 'Поймать')).toBeFocused()
  await page.keyboard.press('Enter')

  const chase = page.getByRole('region', { name: 'Догони лесную искру' })
  await expect(chase).toBeVisible()
  const status = chase.locator('.catch-status')
  await expect(status).toContainText('Осталось ходов: 12')
  await page.keyboard.press('ArrowLeft')
  await expect(status).toContainText('Осталось ходов: 12')
  const waiting = await status.innerText()
  await page.waitForTimeout(250)
  expect(await status.innerText()).toBe(waiting)
  for (let index = 0; index < 6; index++) {
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('ArrowLeft')
  }
  await expect(status).toContainText('Искра ускользнула — попробуй ещё')
  for (const key of ['ArrowUp', 'ArrowUp', 'ArrowUp', 'ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowRight'])
    await page.keyboard.press(key)
  await expect(page.getByRole('heading', { name: 'Победа!' })).toBeVisible()
  await expect(page.getByText(game.winText)).toBeVisible()
  await expect(page.locator('.forest-hud strong')).toHaveText(/Звёзд:.*3/)

  await publishAndReplay(page, game, 1, async (guest, copy, touch) => {
    expect(touch).toBe(true)
    await playCatch(guest, copy, touch)
  })
})
