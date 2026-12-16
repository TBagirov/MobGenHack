import { expect, type Page, test } from '@playwright/test'

test.describe.configure({ timeout: 90000 })

const button = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true })
const handoff = (page: Page) => page.locator('.coop-handoff')
const victory = (page: Page) => page.getByRole('heading', { name: 'Победа!', exact: true })

async function enter(page: Page) {
  await page.goto('/')
  await button(page, 'Войти').click()
}

async function createBook(page: Page) {
  await enter(page)
  await button(page, 'Старые игры').click()
  await button(page, 'Создать игру').click()
  await expect(page.locator('.search-scene')).toBeVisible()
}

async function confirmHandoff(page: Page, recipient: 'Проводник' | 'Хранитель') {
  const card = handoff(page)
  await expect(card).toBeVisible()
  await expect(card).toContainText(`Ход передан: ${recipient}`)
  const next = card.getByRole('button', { name: `Продолжить как ${recipient}`, exact: true })
  await expect(next).toBeFocused()
  await next.click()
  await expect(card).toHaveCount(0)
}

async function acceptedAction(page: Page, run: () => Promise<void>) {
  await run()
  const card = handoff(page)
  await expect.poll(async () => (await card.count()) > 0 || (await victory(page).isVisible())).toBe(true)
  if ((await card.count()) > 0) {
    await card.getByRole('button').click()
    await expect(card).toHaveCount(0)
  }
}

async function playBookSolo(page: Page) {
  for (let scene = 1; scene <= 3; scene++) {
    await expect(page.getByText(`Шаг ${scene} из 3`, { exact: false })).toBeVisible()
    if ((await page.locator('.search-scene').count()) > 0) {
      const items = page.locator('.search-item')
      for (let index = 0; index < (await items.count()); index++) await items.nth(index).click()
    } else if ((await page.locator('.build-scene').count()) > 0) {
      const places = page.locator('.build-place')
      for (let index = 0; index < (await places.count()); index++) {
        const accepts = await places.nth(index).getAttribute('data-accepts')
        await page.locator(`.build-piece[data-piece-id="${accepts}"]`).click()
        await places.nth(index).click()
      }
    } else {
      await page.locator('.choice').first().click()
    }
    await button(page, scene < 3 ? 'Дальше' : 'Узнать итог').click()
  }
  await expect(page.getByText('Итог', { exact: false })).toBeVisible()
}

test('Книга v2: ход передаётся только после изменения, финал общий, «Сыграть ещё» остаётся общим', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 })
  await createBook(page)
  await button(page, 'Играть вдвоём').click()
  await expect(page.locator('.coop-roles')).toContainText('Ходит: Проводник')
  await expect(button(page, 'Играть вдвоём')).toHaveCount(0)

  await page.locator('.search-item').first().click()
  await expect(page.locator('.search-item')).toHaveCount(0)
  await expect(page.locator('.forest-pad, .search-scene')).toHaveCount(0)
  await confirmHandoff(page, 'Хранитель')
  await expect(page.locator('.coop-roles')).toContainText('Ходит: Хранитель')
  await expect(page.locator('.search-item').first()).toBeFocused()

  // Повтор уже найденного предмета не меняет партию и не открывает передачу.
  await page.locator('.search-item').first().click()
  await expect(handoff(page)).toHaveCount(0)
  await expect(page.locator('.coop-roles')).toContainText('Ходит: Хранитель')

  await page.locator('.search-item').nth(1).click()
  await confirmHandoff(page, 'Проводник')
  await page.locator('.search-item').nth(2).click()
  await confirmHandoff(page, 'Хранитель')
  await acceptedAction(page, () => button(page, 'Дальше').click())
  await page.locator('.choice').first().click()
  await confirmHandoff(page, 'Хранитель')
  await acceptedAction(page, () => button(page, 'Дальше').click())
  await page.locator('.choice').first().click()
  await confirmHandoff(page, 'Хранитель')
  await button(page, 'Узнать итог').click()

  await expect(page.locator('.coop-outcome')).toContainText('Общий результат: победа!')
  await expect(page.locator('.coop-roles')).toContainText('Игра завершена')
  await expect(handoff(page)).toHaveCount(0)
  await button(page, 'Сыграть ещё').click()
  await expect(page.locator('.coop-roles')).toContainText('Ходит: Проводник')
  await expect(page.getByText('Найдено 0 из 3')).toBeVisible()
  await expect(page.locator('.coop-handoff')).toHaveCount(0)
  await expect(button(page, 'Играть вдвоём')).toHaveCount(0)
})

const arrowToButton: Record<string, string> = {
  '↑': 'Вверх',
  '→': 'Вправо',
  '↓': 'Вниз',
  '←': 'Влево',
}

type CoopWorldGame = { art: string; quests: Array<{ type: string; sequence?: number[] }> }

async function advanceCoopWorld(page: Page, game: CoopWorldGame) {
  const symbols = game.art === 'ocean'
    ? ['Ракушка', 'Волна', 'Рыбка', 'Звезда']
    : ['Круг', 'Треугольник', 'Ромб', 'Звезда']

  if ((await handoff(page).count()) > 0) {
    await handoff(page).getByRole('button').click()
    await expect(handoff(page)).toHaveCount(0)
    return
  }
  const pattern = page.locator('.forest-pattern')
  if ((await pattern.count()) > 0) {
    const start = pattern.getByRole('button', { name: 'Начать повтор', exact: true })
    if (await start.isVisible()) await start.click()
    const progress = await pattern.locator('.pattern-progress').innerText()
    const position = Number(progress.match(/(\d+) из/)?.[1])
    const meta = await page.locator('.forest-hud small').innerText()
    const questIndex = Number(meta.match(/· (\d+) из/)?.[1]) - 1
    const sequence = game.quests[questIndex]?.sequence
    if (!Number.isInteger(position) || !sequence) throw Error('Не удалось прочитать узор')
    await button(page, symbols[sequence[position]]).click()
    await acceptedAction(page, async () => undefined)
    return
  }
  const dialogue = page.locator('.forest-panel:not(.forest-pattern) button.primary')
  if ((await dialogue.count()) > 0) {
    await acceptedAction(page, () => dialogue.first().click())
    return
  }
  const guide = await page.locator('.forest-guide').innerText()
  if (guide.includes('Цель рядом · ')) {
    const action = guide.split(' · ')[1]
    await acceptedAction(page, () => button(page, action).click())
  } else {
    const direction = arrowToButton[guide[0]]
    if (!direction) throw Error(`Неизвестное направление: ${guide}`)
    await acceptedAction(page, () => button(page, direction).click())
  }
}

async function finishCoopWorld(page: Page, game: CoopWorldGame) {
  for (let step = 0; step < 240; step++) {
    if (await victory(page).isVisible()) return
    if ((await page.locator('.catch-panel').count()) > 0) {
      for (const name of ['Вверх', 'Вверх', 'Вверх', 'Вправо', 'Вправо', 'Вправо', 'Вправо']) {
        await acceptedAction(page, () => button(page, name).click())
      }
      continue
    }
    await advanceCoopWorld(page, game)
  }
  throw Error('Совместное прохождение мира не завершилось за отведённый бюджет')
}

async function advanceCoopToCatch(page: Page, game: CoopWorldGame) {
  for (let step = 0; step < 120; step++) {
    if ((await page.locator('.catch-panel').count()) > 0) return
    await advanceCoopWorld(page, game)
  }
  throw Error('Совместное прохождение не дошло до погони за отведённый бюджет')
}

async function createCatchWorld(page: Page) {
  await enter(page)
  const forest = button(page, 'Лес')
  if ((await forest.getAttribute('aria-pressed')) !== 'true') await forest.click()
  await button(page, 'Поймай искру').click()
  const generated = page.waitForResponse((response) => response.url().endsWith('/generations'))
  await button(page, 'Создать игру').click()
  const response = await generated
  expect(response.status()).toBe(200)
  const { game } = await response.json()
  expect(game.quests.map((quest: { type: string }) => quest.type)).toEqual(['talk', 'collect', 'catch'])
  return game
}

test('Мир v3: передача после каждого шага, удержание заблокировано, фокус возвращается, финал и рестарт общие', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 })
  await enter(page)
  const generated = page.waitForResponse((response) => response.url().endsWith('/generations'))
  await button(page, 'Создать игру').click()
  const response = await generated
  expect(response.status()).toBe(200)
  const { game } = await response.json()

  await expect(button(page, 'Играть вдвоём')).toBeVisible()
  await button(page, 'Играть вдвоём').click()
  await expect(page.locator('.coop-roles')).toContainText('Ходит: Проводник')
  const canvas = page.locator('canvas')
  const before = await canvas.getAttribute('data-cell')
  const guide = await page.locator('.forest-guide').innerText()
  if (guide.includes('Цель рядом · ')) {
    await button(page, guide.split(' · ')[1]).click()
  } else {
    await button(page, arrowToButton[guide[0]]).click()
  }
  await expect(handoff(page)).toBeVisible()
  await expect(page.locator('.forest-pad')).toHaveCount(0)
  await expect(page.locator('.forest-tools')).toHaveCount(0)
  const after = await canvas.getAttribute('data-cell')
  expect(after).not.toBe(before)
  await page.keyboard.press('ArrowDown')
  await expect(canvas).toHaveAttribute('data-cell', after ?? '')
  await confirmHandoff(page, 'Хранитель')
  await expect(page.locator('.coop-roles')).toContainText('Ходит: Хранитель')
  await expect(page.locator('.forest-map button:focus')).toHaveCount(1)

  await finishCoopWorld(page, game)
  await expect(page.locator('.coop-outcome')).toContainText('Общий результат: победа!')
  await expect(page.locator('.coop-roles')).toContainText('Игра завершена')
  await expect(handoff(page)).toHaveCount(0)
  await button(page, 'Сыграть ещё').click()
  await expect(page.locator('.coop-roles')).toContainText('Ходит: Проводник')
  await expect(canvas).toHaveAttribute('data-cell', `${game.hero.x},${game.hero.y}`)
  await expect(button(page, 'Играть вдвоём')).toHaveCount(0)
})

test('Мир v3: погоня за искрой блокируется во время передачи и сохраняется после подтверждения', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 })
  const game = await createCatchWorld(page)
  await button(page, 'Играть вдвоём').click()
  await advanceCoopToCatch(page, game)

  const panel = page.locator('.catch-panel')
  await expect(panel).toBeVisible()
  await expect(panel.locator('.catch-status')).toContainText('Осталось ходов: 12')

  await button(page, 'Вверх').click()
  await expect(panel).toHaveCount(0)
  await expect(handoff(page)).toBeVisible()
  await page.keyboard.press('ArrowDown')
  await handoff(page).getByRole('button').click()
  await expect(handoff(page)).toHaveCount(0)

  await expect(panel).toBeVisible()
  await expect(panel.locator('.catch-status')).toContainText('Осталось ходов: 11')
  await expect(panel.locator('.catch-status')).toContainText('Герой: (1, 4)')
  await expect(page.locator('.catch-panel button:focus')).toHaveCount(1)

  for (const name of ['Вверх', 'Вверх', 'Вправо', 'Вправо', 'Вправо', 'Вправо']) {
    await acceptedAction(page, () => button(page, name).click())
  }
  await expect(victory(page)).toBeVisible()
  await expect(page.locator('.coop-outcome')).toContainText('Общий результат: победа!')
  await expect(page.locator('.coop-roles')).toContainText('Игра завершена')
  await button(page, 'Сыграть ещё').click()
  await expect(page.locator('.coop-roles')).toContainText('Ходит: Проводник')
  await page.reload()
  await expect(page.locator('.coop-roles')).toHaveCount(0)
  await expect(button(page, 'Играть вдвоём')).toBeVisible()
})

test('Публикация не меняется, второй игрок запускает кооператив, reload возвращает соло', async ({ browser, page, baseURL }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await enter(page)
  await button(page, 'Старые игры').click()
  const generated = page.waitForResponse((response) => response.url().endsWith('/generations'))
  await button(page, 'Создать игру').click()
  const generatedGame = (await (await generated).json()).game
  await playBookSolo(page)

  await button(page, 'Опубликовать').click()
  const publication = page.waitForResponse((response) => response.url().endsWith('/publications'))
  await button(page, 'Подтвердить публикацию').click()
  const published = await (await publication).json()
  expect(published.game).toEqual(generatedGame)
  await button(page, 'Открыть ленту').click()

  const guest = await browser.newPage({ baseURL, viewport: { width: 390, height: 844 } })
  try {
    await guest.goto('/')
    await button(guest, 'Другой ник').click()
    await button(guest, 'Войти').click()
    await guest.getByRole('link', { name: 'Лента' }).click()
    await guest
      .getByRole('article')
      .filter({ hasText: generatedGame.title })
      .first()
      .getByRole('button')
      .click()
    await expect(guest).toHaveURL(`${baseURL}/p/${published.publicationId}`)
    await expect(guest.locator('.coop-roles')).toHaveCount(0)
    await expect(button(guest, 'Играть вдвоём')).toBeVisible()

    await button(guest, 'Играть вдвоём').click()
    await guest.locator('.search-item').first().click()
    await expect(handoff(guest)).toBeVisible()
    await guest.reload()
    await expect(guest.locator('.search-scene')).toBeVisible()
    await expect(guest.locator('.coop-roles')).toHaveCount(0)
    await expect(handoff(guest)).toHaveCount(0)
    await expect(button(guest, 'Играть вдвоём')).toBeVisible()
    await expect(guest.getByText('Найдено 0 из 3')).toBeVisible()

    const snapshot = await guest.evaluate(async (id) => {
      const result = await fetch(`/api/v1/publications/${id}`)
      if (!result.ok) throw Error(`Публикация недоступна: ${result.status}`)
      return result.json()
    }, published.publicationId)
    expect(snapshot.game).toEqual(generatedGame)
  } finally {
    await guest.close()
  }
})
