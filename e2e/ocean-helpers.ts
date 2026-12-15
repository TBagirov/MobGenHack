import { expect, type Page, test } from '@playwright/test'
import { GameV3Schema, type GameV3 } from '@iskra/contracts'

export const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
export const mobile = { viewport: { width: 320, height: 740 }, hasTouch: true, isMobile: true }
export function controls(page: Page, touch: boolean) {
  const directions: Record<string, [string, string]> = {
    '↑': ['ArrowUp', 'Вверх'], '→': ['ArrowRight', 'Вправо'],
    '↓': ['ArrowDown', 'Вниз'], '←': ['ArrowLeft', 'Влево'],
  }
  const press = async (direction: string) => {
    const [key, name] = directions[direction]
    if (touch) await button(page, name).tap()
    else await page.keyboard.press(key)
  }
  const guide = page.getByRole('status')
  async function interact(name = 'Взять') {
    const action = button(page, name)
    await expect(guide).toContainText(`Цель рядом · ${name}`)
    await expect(action).toHaveText('')
    await expect(action.locator('svg')).toBeVisible()
    if (touch) await action.tap()
    else await page.keyboard.press('e')
  }
  const stars = page.locator('.forest-hud strong')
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
  async function talk(game: GameV3) {
    await interact('Поговорить')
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
  }
  return { press, interact, guide, stars, capture, approach, talk }
}

export async function playPearl(page: Page, game: GameV3, touch: boolean) {
  const { interact, stars, capture, approach, talk } = controls(page, touch)
  const pattern = game.quests[1]
  if (pattern.type !== 'pattern') throw Error('Нет узора волн')
  const names = ['Ракушка', 'Волна', 'Рыбка', 'Звезда']
  const send = (symbol: number) => touch
    ? button(page, names[symbol]).tap()
    : page.keyboard.press(String(symbol + 1))
  const panel = page.getByRole('region', { name: 'Повтори узор' })
  await expect(page.getByRole('heading', { name: 'Спроси китёнка о жемчужине' })).toBeVisible()
  await expect(stars).toHaveText(/Звёзд:.*0/)
  await expect(button(page, 'Рюкзак · 0')).toBeVisible()
  await approach()
  await talk(game)
  await expect(stars).toHaveText(/Звёзд:.*1/)
  await expect(page.getByRole('heading', { name: 'Повтори узор волн' })).toBeVisible()
  await interact('Повторить узор')
  await expect(panel.getByRole('heading')).toBeFocused()
  await expect(panel.getByRole('listitem').locator('.sr')).toHaveText(pattern.sequence.map(i => names[i]))
  await expect(button(page, 'Вернуться на остров')).toBeVisible()
  await capture('waves')
  if (touch) {
    await button(page, 'Вернуться на остров').tap()
    await expect(button(page, 'Повторить узор')).toBeFocused()
    await interact('Повторить узор')
    await button(page, 'Начать повтор').tap()
    await expect(page.locator('body')).toHaveJSProperty('scrollWidth', 320)
    for (const name of names) {
      const option = button(page, name)
      await expect(option).toBeInViewport({ ratio: 1 })
      const box = await option.boundingBox()
      expect(Math.min(box?.width ?? 0, box?.height ?? 0)).toBeGreaterThanOrEqual(48)
    }
  } else {
    await page.keyboard.press('Tab')
    await expect(button(page, 'Начать повтор')).toBeFocused()
    await page.keyboard.press('Enter')
  }
  await send(pattern.sequence[0])
  await expect(panel.getByRole('status')).toHaveText('1 из 4')
  await send((pattern.sequence[1] + 1) % 4)
  await expect(panel.getByRole('status')).toHaveText('Почти! Попробуй с начала. 0 из 4')
  await expect(stars).toHaveText(/Звёзд:.*1/)
  await capture('retry')
  for (const symbol of pattern.sequence) await send(symbol)
  await expect(panel).toBeHidden()
  await expect(stars).toHaveText(/Звёзд:.*2/)
  await expect(page.getByRole('heading', { name: 'Найди жемчужину: 0 из 1' })).toBeVisible()
  await approach()
  await capture('pearl')
  await interact()
  await expect(page.getByRole('heading', { name: 'Победа!' })).toBeVisible()
  await expect(page.getByText(game.winText)).toBeVisible()
  await expect(stars).toHaveText(/Звёзд:.*3/)
  await capture('pearl-win')
}

export async function publishAndReplay(page: Page, game: GameV3, revision: number, replay: typeof playPearl) {
  const browser = page.context().browser()
  if (!browser) throw Error('Нужен второй контекст Chromium')
  await button(page, 'Опубликовать').click()
  const published = page.waitForResponse((r) => r.url().endsWith('/publications'))
  await button(page, 'Подтвердить публикацию').click()
  const publication = await (await published).json()
  expect(publication.game).toEqual(game)
  expect(publication.revision).toBe(revision)
  const guest = await browser.newPage({ baseURL: new URL(page.url()).origin, ...mobile, reducedMotion: 'reduce' })
  try {
    await guest.goto('/')
    await button(guest, 'Другой ник').tap()
    await button(guest, 'Войти').tap()
    await guest.getByRole('link', { name: 'Лента' }).tap()
    const snapshot = guest.waitForResponse((r) => r.url().endsWith(`/publications/${publication.publicationId}`))
    const card = guest.getByRole('article').filter({ hasText: game.title })
    await expect(card).toContainText(`v${revision}`)
    await card.getByRole('button').tap()
    const copy = GameV3Schema.parse((await (await snapshot).json()).game)
    expect(copy).toEqual(game)
    await replay(guest, copy, true)
    await expect(button(guest, 'Опубликовать')).toHaveCount(0)
  } finally {
    await guest.close()
  }
}
