import { expect, type Page, test } from '@playwright/test'
import { GameV3Schema, type GameV3 } from '@iskra/contracts'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const mobile = { viewport: { width: 320, height: 740 }, hasTouch: true, isMobile: true }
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

function controls(page: Page, touch: boolean) {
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
  }
  return { press, interact, guide, stars, capture, approach, talk }
}

async function play(page: Page, game: GameV3, touch: boolean) {
  const { press, interact, guide, stars, capture, approach, talk } = controls(page, touch)
  const canvas = page.locator('canvas')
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
  await talk(game)
  await expect(page.getByRole('heading', { name: 'Победа!' })).toBeVisible()
  await expect(stars).toHaveText(/Звёзд:.*3/)
  await capture('win')
}

async function playPearl(page: Page, game: GameV3, touch: boolean) {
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
  await interact()
  await expect(panel.getByRole('heading')).toBeFocused()
  await expect(panel.getByRole('listitem').locator('.sr')).toHaveText(pattern.sequence.map(i => names[i]))
  await expect(button(page, 'Вернуться на остров')).toBeVisible()
  await capture('waves')
  if (touch) {
    await button(page, 'Вернуться на остров').tap()
    await expect(button(page, 'Действие')).toBeFocused()
    await interact()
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

async function publishAndReplay(page: Page, game: GameV3, revision: number, replay: typeof play) {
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

async function playRaft(page: Page, game: GameV3, touch: boolean) {
  const { interact, guide, stars, capture, approach, talk } = controls(page, touch)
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
  await interact()
  await expect(stars).toHaveText(/Звёзд:.*2/)
  await expect(button(page, 'Рюкзак · 0')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Покажи плот китёнку' })).toBeVisible()
  await capture('raft-after')
  await approach()
  await talk(game)
  await expect(page.getByRole('heading', { name: 'Победа!' })).toBeVisible()
  await expect(page.getByText(game.winText)).toBeVisible()
  await expect(stars).toHaveText(/Звёзд:.*3/)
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
