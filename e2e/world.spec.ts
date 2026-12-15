import { expect, type Page, test } from '@playwright/test'
import { GameV3Schema, type GameV3 } from '@iskra/contracts'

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
      for (const name of ['Вниз', 'Поговорить', 'Подсказка']) {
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
    await button(page, 'Поговорить').tap()
    await expect(page.getByRole('heading', { name: 'Сова Луна' })).toBeVisible()
    await button(page, 'Дальше').tap()
    await button(page, 'Дальше').tap()
    await expect(page.getByRole('heading', { name: 'Собери три искры: 0 из 3' })).toBeVisible()
    await button(page, 'Рюкзак · 0').tap()
    await expect(page.getByRole('status')).toContainText('пока пусто')
  })
})

async function playForest(page: Page, game: GameV3, touch = false) {
  const keys: Record<string, string> = { '↑': 'ArrowUp', '→': 'ArrowRight', '↓': 'ArrowDown', '←': 'ArrowLeft' }
  const dialogue = button(page, 'Дальше')
  const pattern = game.quests.find((quest) => quest.type === 'pattern')
  const panel = page.getByRole('region', { name: 'Повтори узор' })
  const victory = page.getByRole('heading', { name: 'Победа!' })
  await expect(page.locator('.forest-hud strong')).toHaveText(/Звёзд:.*0/)
  await expect(page.locator('canvas')).toBeVisible()
  let talks = 0
  let patterns = 0
  for (let i = 0; i < 140; i++) {
    if (await victory.isVisible()) break
    if (await dialogue.isVisible()) {
      await dialogue.click()
      talks++
      continue
    }
    if (pattern && await panel.isVisible()) {
      const names = ['Круг', 'Треугольник', 'Ромб', 'Звезда']
      const send = (symbol: number) => touch
        ? button(page, names[symbol]).tap()
        : page.keyboard.press(String(symbol + 1))
      await expect(panel.getByRole('listitem').locator('.sr')).toHaveText(
        pattern.sequence.map((symbol) => names[symbol]),
      )
      await expect(panel.getByRole('heading')).toBeFocused()
      if (touch) await panel.getByRole('button', { name: 'Начать повтор' }).tap()
      else {
        await page.keyboard.press('Tab')
        await expect(button(page, 'Начать повтор')).toBeFocused()
        await page.keyboard.press('Enter')
      }
      if (touch) {
        for (const name of names) {
          const box = await button(page, name).boundingBox()
          expect(box?.width).toBeGreaterThanOrEqual(48)
          expect(box?.height).toBeGreaterThanOrEqual(48)
          await expect(button(page, name)).toBeInViewport({ ratio: 1 })
        }
        await expect(page.locator('body')).toHaveJSProperty('scrollWidth', 320)
      }
      await send(pattern.sequence[0])
      await expect(panel.getByRole('status')).toHaveText(`1 из ${pattern.sequence.length}`)
      await send((pattern.sequence[1] + 1) % 4)
      await expect(panel.getByRole('status')).toHaveText(`Почти! Попробуй с начала. 0 из ${pattern.sequence.length}`)
      await expect(page.locator('.forest-hud strong')).toHaveText(/Звёзд:.*1/)
      await page.screenshot({ path: test.info().outputPath(touch ? 'pattern-touch.png' : 'pattern-keyboard.png') })
      for (const symbol of pattern.sequence) await send(symbol)
      await expect(panel).toBeHidden()
      await expect(page.getByRole('heading', { name: 'Построй лесной маяк' })).toBeVisible()
      await expect(page.locator('.forest-hud strong')).toHaveText(/Звёзд:.*2/)
      const inventory = button(page, 'Рюкзак · 3')
      if (touch) await inventory.tap()
      else await inventory.click()
      await expect(page.getByRole('status')).toContainText('Рюкзак: Ветка, Ветка, Ветка')
      if (touch) await inventory.tap()
      else await inventory.click()
      patterns++
      continue
    }
    const guide = await page.getByRole('status').innerText()
    if (guide.includes('Цель рядом')) await button(page, guide.split(' · ')[1]).click()
    else {
      const key = keys[guide[0]]
      if (!key) throw Error(`Неизвестная подсказка: ${guide}`)
      await page.keyboard.press(key)
    }
  }
  await expect(victory).toBeVisible()
  expect(talks).toBe(game.quests.some((quest) => quest.type === 'talk') ? 2 : 0)
  expect(patterns).toBe(pattern ? 1 : 0)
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
    return GameV3Schema.parse(game)
  }
  const first = await generate('Создать игру')
  await page.screenshot({ path: info.outputPath('desktop.png') })
  await playForest(page, first)
  await button(page, 'Изменить').click()
  await button(page, 'Зажечь маяк').click()
  const next = await generate('Создать новую версию')
  expect(next.map).toEqual(first.map)
  expect(next.quests).not.toEqual(first.quests)
  await playForest(page, next)
  await button(page, 'Опубликовать').click()
  const published = page.waitForResponse((r) => r.url().endsWith('/publications'))
  await button(page, 'Подтвердить публикацию').click()
  const { publicationId } = await (await published).json()
  await button(page, 'Открыть ленту').click()
  const guest = await browser.newPage({ baseURL, viewport: { width: 320, height: 740 }, hasTouch: true, isMobile: true })
  await guest.goto('/')
  await button(guest, 'Другой ник').tap()
  await button(guest, 'Войти').tap()
  await guest.getByRole('link', { name: 'Лента' }).tap()
  const snapshot = guest.waitForResponse((r) => r.url().endsWith(`/publications/${publicationId}`))
  await guest.getByRole('article').filter({ hasText: next.title }).first().getByRole('button').tap()
  expect((await (await snapshot).json()).game).toEqual(next)
  await expect(guest.getByRole('heading', { name: /Собери три ветки: 0 из 3/ })).toBeVisible()
  await expect(guest.locator('body')).toHaveJSProperty('scrollWidth', 320)
  await guest.screenshot({ path: info.outputPath('phone.png') })
  const before = await guest.getByRole('status').innerText()
  await button(guest, 'Вниз').tap()
  await expect(guest.getByRole('status')).not.toHaveText(before)
  await playForest(guest, next, true)
  await expect(button(guest, 'Опубликовать')).toHaveCount(0)
  await guest.close()
})

test('Лес: доставка сове и победа второго игрока в том же мире', async ({ page, browser, baseURL }) => {
  const mission = 'Помочь совёнку вернуться в гнездо'
  await page.goto('/')
  await button(page, 'Войти').click()
  await expect(button(page, mission)).toBeVisible()
  await button(page, 'Своя идея').click()
  await page.getByLabel('Расскажи о приключении').fill('Лисёнок помогает совёнку вернуться в гнездо в лесу')
  await button(page, 'Разобрать идею').click()
  await expect(page.getByLabel('Цель', { exact: true })).toHaveValue(mission)
  await button(page, 'Выбрать').click()
  await expect(button(page, mission)).toHaveAttribute('aria-pressed', 'true')

  const generated = page.waitForResponse((response) => response.url().endsWith('/generations'))
  await button(page, 'Создать игру').click()
  const response = await generated
  expect(response.status()).toBe(200)
  const game = GameV3Schema.parse((await response.json()).game)
  expect(game.idea.goal).toBe('rescue')
  expect(game.quests.map((quest) => quest.type)).toEqual(['collect', 'deliver', 'talk'])

  async function rescue(player: Page, touch = false) {
    const directions: Record<string, [string, string]> = {
      '↑': ['ArrowUp', 'Вверх'], '→': ['ArrowRight', 'Вправо'],
      '↓': ['ArrowDown', 'Вниз'], '←': ['ArrowLeft', 'Влево'],
    }
    const press = (name: string) => touch ? button(player, name).tap() : button(player, name).click()
    const status = player.getByRole('status')
    const stars = player.locator('.forest-hud strong')
    async function approach() {
      for (let i = 0; i < 80; i++) {
        const guide = await status.innerText()
        if (guide.includes('Цель рядом')) return
        const [key, name] = directions[guide[0]]
        if (touch) await press(name)
        else await player.keyboard.press(key)
      }
      throw Error('Указатель не привёл к цели')
    }

    await expect(player.getByRole('heading', { name: 'Найди фонарик: 0 из 1' })).toBeVisible()
    await expect(stars).toHaveText(/Звёзд:.*0/)
    for (let i = 0; i < 6; i++) {
      if (touch) await press('Вниз')
      else await player.keyboard.press('ArrowDown')
    }
    await press('Взять')
    await expect(player.getByRole('heading', { name: 'Найди фонарик: 0 из 1' })).toBeVisible()
    await expect(button(player, 'Рюкзак · 0')).toBeVisible()
    await expect(stars).toHaveText(/Звёзд:.*0/)

    await approach()
    await press('Взять')
    await expect(player.getByRole('heading', { name: 'Отнеси фонарик сове' })).toBeVisible()
    await expect(button(player, 'Рюкзак · 1')).toBeVisible()
    await press('Передать')
    await expect(stars).toHaveText(/Звёзд:.*1/)
    await approach()
    await expect(button(player, 'Передать')).toBeInViewport({ ratio: 1 })
    await player.screenshot({ path: test.info().outputPath(touch ? 'rescue-touch.png' : 'rescue-desktop.png') })
    if (touch) await press('Передать')
    else await player.keyboard.press('e')
    await expect(stars).toHaveText(/Звёзд:.*2/)
    await expect(button(player, 'Рюкзак · 0')).toBeVisible()

    await press('Поговорить')
    await expect(player.getByText('Спасибо за фонарик! Теперь совёнок видит тропу.')).toBeVisible()
    await press('Дальше')
    await press('Дальше')
    await expect(player.getByRole('heading', { name: 'Победа!' })).toBeVisible()
    await expect(stars).toHaveText(/Звёзд:.*3/)
  }

  await rescue(page)
  await button(page, 'Опубликовать').click()
  const published = page.waitForResponse((result) => result.url().endsWith('/publications'))
  await button(page, 'Подтвердить публикацию').click()
  const { publicationId } = await (await published).json()
  const guest = await browser.newPage({ baseURL, viewport: { width: 320, height: 740 }, hasTouch: true, isMobile: true })
  try {
    await guest.goto('/')
    await button(guest, 'Другой ник').tap()
    await button(guest, 'Войти').tap()
    await guest.getByRole('link', { name: 'Лента' }).tap()
    const snapshot = guest.waitForResponse((result) => result.url().endsWith(`/publications/${publicationId}`))
    await guest.getByRole('article').filter({ hasText: game.title }).getByRole('button').tap()
    expect((await (await snapshot).json()).game).toEqual(game)
    await rescue(guest, true)
    await expect(button(guest, 'Опубликовать')).toHaveCount(0)
  } finally {
    await guest.close()
  }
})
