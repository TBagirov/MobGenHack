import { expect, type Page, test } from '@playwright/test'
import { GameV3Schema, type GameV3 } from '@iskra/contracts'
import { button, mobile } from './ocean-helpers'

const arrowKeys: Record<string, string> = {
  '↑': 'ArrowUp', '→': 'ArrowRight', '↓': 'ArrowDown', '←': 'ArrowLeft',
}
const arrowNames: Record<string, string> = {
  '↑': 'Вверх', '→': 'Вправо', '↓': 'Вниз', '←': 'Влево',
}

async function approachOnMap(page: Page, touch: boolean) {
  const guide = page.locator('.forest-guide')
  for (let step = 0; step < 100; step += 1) {
    const text = (await guide.innerText()).trim()
    if (text.includes('Цель рядом')) return
    const arrow = text[0] ?? ''
    const key = arrowKeys[arrow]
    const name = arrowNames[arrow]
    if (!key || !name) throw Error(`Неизвестная подсказка карты: ${text}`)
    if (touch) await button(page, name).tap()
    else await page.keyboard.press(key)
  }
  throw Error('Указатель не привёл к улике')
}

async function mapAction(page: Page, name: string, touch: boolean) {
  await expect(page.locator('.forest-guide')).toContainText(`Цель рядом · ${name}`)
  if (touch) await button(page, name).tap()
  else await page.keyboard.press('e')
}

async function talkToOwl(page: Page, game: GameV3, touch: boolean) {
  await approachOnMap(page, touch)
  await mapAction(page, 'Поговорить', touch)
  const owl = game.npcs[0]
  if (!owl) throw Error('Нет совы в миссии')
  for (const [index, line] of owl.lines.entries()) {
    await expect(page.getByText(line, { exact: true })).toBeVisible()
    const next = button(page, 'Дальше')
    if (touch) await next.tap()
    else {
      if (index === 0) {
        await page.keyboard.press('Tab')
        await expect(next).toBeFocused()
      }
      await page.keyboard.press('Enter')
    }
  }
  await expect(page.getByRole('heading', { name: 'Осмотри три улики: 0 из 3' })).toBeVisible()
}

async function inspectClues(page: Page, game: GameV3, touch: boolean) {
  const investigation = game.quests[1]
  if (investigation?.type !== 'investigate') throw Error('Нет задания осмотра')
  const canvas = page.locator('canvas')
  for (const [index] of investigation.clues.entries()) {
    const before = (await canvas.getAttribute('data-observed-clues'))?.split(',') ?? []
    await approachOnMap(page, touch)
    await mapAction(page, 'Осмотреть', touch)
    const observed = (await canvas.getAttribute('data-observed-clues'))?.split(',') ?? []
    expect(observed).toHaveLength(index + 1)
    expect(observed.some((id) => !before.includes(id))).toBe(true)
    expect(observed.every((id) => investigation.clues.some(({ objectId }) => objectId === id))).toBe(true)
    expect(await button(page, 'Рюкзак · 0').count()).toBe(1)
    if (index < 2)
      await expect(page.getByRole('heading', {
        name: `Осмотри три улики: ${index + 1} из 3`,
      })).toBeVisible()
  }
  await expect(page.getByRole('heading', { name: 'Выясни, чей это след' })).toBeVisible()
}

async function openNotes(page: Page, touch: boolean) {
  await mapAction(page, 'Сравнить следы', touch)
  const notes = page.getByRole('region', { name: 'Полевой блокнот' })
  await expect(notes).toBeVisible()
  await expect(notes.getByRole('heading', { name: 'Полевой блокнот' })).toBeFocused()
  await expect(notes.locator('.field-clue')).toHaveCount(3)
  return notes
}

async function answerCorrect(notes: ReturnType<Page['getByRole']>, game: GameV3) {
  const identify = game.quests[2]
  if (identify?.type !== 'identify') throw Error('Нет выбора владельца следа')
  await notes.locator(`[data-option="${identify.correctId}"]`).click()
}

async function chooseByCard(page: Page) {
  await page.goto('/')
  await button(page, 'Войти').click()
  const forest = button(page, 'Лес')
  if (await forest.getAttribute('aria-pressed') !== 'true') await forest.click()
  await button(page, 'Чей это след?').click()
  await expect(button(page, 'Чей это след?')).toHaveAttribute('aria-pressed', 'true')
  const generated = page.waitForResponse((response) => response.url().endsWith('/generations'))
  await button(page, 'Создать игру').click()
  const response = await generated
  expect(response.status()).toBe(200)
  const draft = await response.json()
  const game = GameV3Schema.parse(draft.game)
  expect(game.idea).toMatchObject({ themeId: 'forest', goal: 'find', mission: 'Чей это след?' })
  expect(game.quests.map(({ type }) => type)).toEqual(['talk', 'investigate', 'identify'])
  return { game, draft }
}

async function acceptCoopTurn(page: Page, act: () => Promise<void>) {
  await act()
  const handoff = page.locator('.coop-handoff')
  await expect(handoff).toBeVisible()
  await handoff.getByRole('button').click()
  await expect(handoff).toHaveCount(0)
}

async function approachInCoop(page: Page) {
  const guide = page.locator('.forest-guide')
  for (let step = 0; step < 100; step += 1) {
    const text = (await guide.innerText()).trim()
    if (text.includes('Цель рядом')) return
    const name = arrowNames[text[0] ?? '']
    if (!name) throw Error(`Неизвестная подсказка карты: ${text}`)
    await acceptCoopTurn(page, () => button(page, name).click())
  }
  throw Error('Указатель не привёл к цели в совместной игре')
}

async function actOnCoopMap(page: Page, name: string) {
  await expect(page.locator('.forest-guide')).toContainText(`Цель рядом · ${name}`)
  await acceptCoopTurn(page, () => button(page, name).click())
}

test('фраза о следах создаёт миссию, а в редакторе нет маршрута и тайника', async ({ page }) => {
  await page.goto('/')
  await button(page, 'Войти').click()
  await button(page, 'Своя идея').click()
  await page.getByLabel('Расскажи о приключении').fill('Кот распутывает следы в лесу')
  await button(page, 'Разобрать идею').click()
  await expect(page.getByLabel('Цель', { exact: true })).toHaveValue('Чей это след?')
  const generated = page.waitForResponse((response) => response.url().endsWith('/generations'))
  await button(page, 'Создать игру').click()
  const draft = await (await generated).json()
  const game = GameV3Schema.parse(draft.game)
  expect(game.idea.hero).toBe('cat')
  expect(game.quests.map(({ type }) => type)).toEqual(['talk', 'investigate', 'identify'])
  await page.goto(`/edit/${draft.versionId}`)
  await expect(page.getByRole('heading', { name: 'Изменить игру' })).toBeVisible()
  await expect(button(page, 'Собери маршрут')).toHaveCount(0)
  await expect(button(page, 'Добавь тайник')).toHaveCount(0)
})

test('«Чей это след?»: улики, блокнот, ошибка, публикация и чистый проход гостя', async ({ page }) => {
  test.setTimeout(90000)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const { game, draft } = await chooseByCard(page)
  await talkToOwl(page, game, false)
  await inspectClues(page, game, false)
  await page.screenshot({ path: test.info().outputPath('tracks-observed-map.png'), fullPage: true })

  const notes = await openNotes(page, false)
  const investigation = game.quests[1]
  const identify = game.quests[2]
  if (investigation?.type !== 'investigate' || identify?.type !== 'identify')
    throw Error('Нет расследования')
  for (const clue of investigation.clues) await expect(notes).toContainText(clue.observation)
  await expect(page.locator('canvas')).toHaveAttribute('data-observed-clues', /track-footprint/)
  await expect(page.locator('canvas')).toHaveAttribute('data-observed-clues', /track-tuft/)
  await expect(page.locator('canvas')).toHaveAttribute('data-observed-clues', /track-tail/)

  await page.keyboard.press('Escape')
  await expect(notes).toBeHidden()
  await expect(button(page, 'Сравнить следы')).toBeFocused()
  const observedBeforeWrong = await page.locator('canvas').getAttribute('data-observed-clues')
  await page.keyboard.press('Enter')
  await expect(notes).toBeVisible()
  await expect(page.locator('canvas')).toHaveAttribute('data-observed-clues', observedBeforeWrong ?? '')

  const wrong = identify.variants.find(({ id }) => id !== identify.correctId)
  if (!wrong) throw Error('Нет неверного варианта')
  const cellBeforeWrong = await page.locator('canvas').getAttribute('data-cell')
  await notes.locator(`[data-option="${wrong.id}"]`).click()
  const wrongClue = investigation.clues.find(({ objectId }) => objectId === wrong.basedOn)
  const wrongObject = game.objects.find(({ id }) => id === wrong.basedOn)
  if (!wrongClue || !wrongObject) throw Error('Нет улики неверной версии')
  const result = notes.locator('.field-result')
  await expect(result).toContainText('Не сходится')
  await expect(result).toContainText(wrong.hint ?? '')
  await expect(result).toContainText(wrongObject.label)
  await expect(result).toContainText(wrongClue.observation)
  await expect(page.locator('.forest-hud strong')).toHaveText(/Звёзд:.*2/)
  await expect(page.locator('canvas')).toHaveAttribute('data-cell', cellBeforeWrong ?? '')
  await expect(page.locator('canvas')).toHaveAttribute('data-observed-clues', observedBeforeWrong ?? '')

  for (const width of [320, 360, 390, 439, 441, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: width < 500 ? 740 : 900 })
    await expect(notes).toBeVisible()
    await expect(page.locator('body')).toHaveJSProperty('scrollWidth', width)
    const overflow = await notes.evaluate((element) => ({
      clientWidth: element.clientWidth, scrollWidth: element.scrollWidth,
    }))
    expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.clientWidth + 1)
    for (const option of await notes.locator('.field-option').all()) {
      await option.scrollIntoViewIfNeeded()
      const bounds = await option.boundingBox()
      expect(Math.min(bounds?.width ?? 0, bounds?.height ?? 0)).toBeGreaterThanOrEqual(48)
    }
    const close = notes.getByRole('button', { name: 'Вернуться к следам' })
    await close.scrollIntoViewIfNeeded()
    const closeBounds = await close.boundingBox()
    expect(Math.min(closeBounds?.width ?? 0, closeBounds?.height ?? 0)).toBeGreaterThanOrEqual(48)
    if (width === 320)
      await page.screenshot({ path: test.info().outputPath('tracks-notes-320.png'), fullPage: true })
  }
  await page.setViewportSize({ width: 390, height: 740 })
  await page.evaluate(() => { document.documentElement.style.fontSize = '200%' })
  await expect(page.locator('body')).toHaveJSProperty('scrollWidth', 390)
  expect(await notes.evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(true)
  await page.screenshot({ path: test.info().outputPath('tracks-notes-200-percent.png'), fullPage: true })
  await page.evaluate(() => { document.documentElement.style.fontSize = '' })

  await page.setViewportSize({ width: 1440, height: 900 })
  await page.screenshot({ path: test.info().outputPath('tracks-notes-1440.png'), fullPage: true })
  await notes.getByRole('button', { name: 'Вернуться к следам' }).click()
  await expect(notes).toBeHidden()
  await expect(button(page, 'Сравнить следы')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(notes.locator('.field-result')).toContainText(wrongClue.observation)

  await answerCorrect(notes, game)
  await expect(page.getByRole('heading', { name: 'Победа!' })).toBeVisible()
  await expect(page.locator('.forest-hud strong')).toHaveText(/Звёзд:.*3/)
  const correct = identify.variants.find(({ id }) => id === identify.correctId)
  const correctClue = investigation.clues.find(({ objectId }) => objectId === correct?.basedOn)
  const correctObject = game.objects.find(({ id }) => id === correct?.basedOn)
  if (!correct || !correctClue || !correctObject) throw Error('Нет подтверждающей улики')
  await expect(page.locator('.forest-panel').getByText(
    `${identify.explanation} Подтверждает улика «${correctObject.label}»: ${correctClue.observation}`,
    { exact: true },
  )).toBeVisible()
  const confirmed = page.locator(`[data-confirmed-clue="${correct.basedOn}"]`)
  await expect(confirmed).toContainText(correctObject.label)
  await expect(confirmed).toContainText(correctClue.observation)

  await button(page, 'Опубликовать').click()
  const published = page.waitForResponse((response) => response.url().endsWith('/publications'))
  await button(page, 'Подтвердить публикацию').click()
  const publication = await (await published).json()
  expect(publication.game).toEqual(game)

  const browser = page.context().browser()
  if (!browser) throw Error('Нужен второй контекст Chromium')
  const guest = await browser.newPage({ baseURL: new URL(page.url()).origin, ...mobile, reducedMotion: 'reduce' })
  try {
    await guest.goto('/')
    await button(guest, 'Другой ник').tap()
    await button(guest, 'Войти').tap()
    await guest.getByRole('link', { name: 'Лента' }).tap()
    const opened = guest.waitForResponse((response) =>
      response.url().endsWith(`/publications/${publication.publicationId}`))
    await guest.getByRole('article').filter({ hasText: game.title }).getByRole('button').tap()
    const copy = GameV3Schema.parse((await (await opened).json()).game)
    expect(copy).toEqual(game)
    expect(guest.url()).toContain(`/p/${publication.publicationId}`)
    await expect(guest.getByRole('heading', { name: 'Поговори с совой о следах' })).toBeVisible()
    await expect(guest.locator('.forest-hud strong')).toHaveText(/Звёзд:.*0/)
    await expect(button(guest, 'Рюкзак · 0')).toBeVisible()
    await expect(guest.locator('canvas')).toHaveAttribute('data-observed-clues', '')

    await talkToOwl(guest, copy, true)
    await inspectClues(guest, copy, true)
    const guestNotes = await openNotes(guest, true)
    await answerCorrect(guestNotes, copy)
    await expect(guest.getByRole('heading', { name: 'Победа!' })).toBeVisible()
    await expect(guest.locator('.forest-hud strong')).toHaveText(/Звёзд:.*3/)
    await expect(button(guest, 'Опубликовать')).toHaveCount(0)
  } finally {
    await guest.close()
  }

  await page.goto(`/edit/${draft.versionId}`)
  await expect(page.getByRole('heading', { name: 'Изменить игру' })).toBeVisible()
  await expect(button(page, 'Собери маршрут')).toHaveCount(0)
  await expect(button(page, 'Добавь тайник')).toHaveCount(0)
})

test('«Чей это след?» в кооперативе сохраняет улики, фокус и режим после рестарта', async ({ page }) => {
  test.setTimeout(180000)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const { game } = await chooseByCard(page)
  const investigation = game.quests[1]
  const identify = game.quests[2]
  if (investigation?.type !== 'investigate' || identify?.type !== 'identify')
    throw Error('Нет расследования')

  await button(page, 'Играть вдвоём').click()
  await expect(page.locator('.coop-roles')).toContainText('Ходит: Проводник')
  await expect(page.locator('.coop-roles')).toHaveAttribute('data-actor', 'guide')
  await expect(button(page, 'Играть вдвоём')).toHaveCount(0)

  await approachInCoop(page)
  await actOnCoopMap(page, 'Поговорить')
  for (const line of game.npcs[0]?.lines ?? [])
    await acceptCoopTurn(page, async () => {
      await expect(page.getByText(line, { exact: true })).toBeVisible()
      await button(page, 'Дальше').click()
    })
  await expect(page.getByRole('heading', { name: 'Осмотри три улики: 0 из 3' })).toBeVisible()

  for (const [index] of investigation.clues.entries()) {
    const before = ((await page.locator('canvas').getAttribute('data-observed-clues')) ?? '')
      .split(',').filter(Boolean)
    await approachInCoop(page)
    await actOnCoopMap(page, 'Осмотреть')
    const after = ((await page.locator('canvas').getAttribute('data-observed-clues')) ?? '')
      .split(',').filter(Boolean)
    expect(after).toHaveLength(index + 1)
    expect(after.some((id) => !before.includes(id))).toBe(true)
    expect(after.every((id) => investigation.clues.some(({ objectId }) => objectId === id))).toBe(true)
  }
  await expect(page.getByRole('heading', { name: 'Выясни, чей это след' })).toBeVisible()
  const observed = await page.locator('canvas').getAttribute('data-observed-clues')
  expect(observed).toBe(investigation.clues.map(({ objectId }) => objectId).join(','))

  await approachInCoop(page)
  expect(await page.locator('.forest-guide').innerText()).toContain('Цель рядом · Сравнить следы')
  await button(page, 'Сравнить следы').click()
  const handoff = page.locator('.coop-handoff')
  await expect(handoff).toBeVisible()
  await expect(page.locator('.field-notes')).toHaveCount(0)
  await expect(page.locator('.forest-pad, .forest-tools')).toHaveCount(0)
  await expect(page.locator('canvas')).toHaveAttribute('data-observed-clues', observed ?? '')
  await page.keyboard.press('Escape')
  await expect(handoff).toBeVisible()
  await handoff.getByRole('button').click()
  await expect(handoff).toHaveCount(0)

  const notes = page.getByRole('region', { name: 'Полевой блокнот' })
  await expect(notes).toBeVisible()
  await expect(notes.locator('.field-clue')).toHaveCount(3)
  await expect(notes.locator('.field-option').first()).toBeFocused()
  await expect(page.locator('canvas')).toHaveAttribute('data-observed-clues', observed ?? '')

  await notes.getByRole('button', { name: 'Вернуться к следам' }).click()
  await expect(handoff).toBeVisible()
  await expect(notes).toHaveCount(0)
  await page.keyboard.press('ArrowUp')
  await expect(handoff).toBeVisible()
  await handoff.getByRole('button').click()
  await expect(handoff).toHaveCount(0)
  await expect(button(page, 'Сравнить следы')).toBeFocused()
  await expect(page.locator('canvas')).toHaveAttribute('data-observed-clues', observed ?? '')

  await button(page, 'Сравнить следы').click()
  await expect(handoff).toBeVisible()
  await handoff.getByRole('button').click()
  await expect(notes).toBeVisible()
  await expect(notes.locator('.field-option').first()).toBeFocused()

  const wrong = identify.variants.find(({ id }) => id !== identify.correctId)
  if (!wrong) throw Error('Нет неверного варианта')
  await notes.locator(`[data-option="${wrong.id}"]`).click()
  await expect(handoff).toBeVisible()
  await expect(notes).toHaveCount(0)
  await expect(page.locator('.forest-pad, .forest-tools')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(handoff).toBeVisible()
  await expect(page.locator('canvas')).toHaveAttribute('data-observed-clues', observed ?? '')
  await handoff.getByRole('button').click()
  await expect(handoff).toHaveCount(0)
  await expect(notes).toBeVisible()
  await expect(notes.locator('.field-result')).toContainText('Не сходится')
  await expect(notes.locator(`[data-option="${wrong.id}"]`)).toBeVisible()
  await expect(page.locator('canvas')).toHaveAttribute('data-observed-clues', observed ?? '')
  await expect(page.locator('.forest-hud strong')).toHaveText(/Звёзд:.*2/)

  await answerCorrect(notes, game)
  await expect(page.getByRole('heading', { name: 'Победа!' })).toBeVisible()
  await expect(page.locator('.coop-outcome')).toContainText('Общий результат: победа!')
  await expect(page.locator('.coop-roles')).toContainText('Игра завершена')
  await expect(handoff).toHaveCount(0)

  await button(page, 'Сыграть ещё').click()
  await expect(page.locator('.coop-roles')).toContainText('Ходит: Проводник')
  await expect(page.locator('.coop-roles')).toHaveAttribute('data-actor', 'guide')
  await expect(page.locator('.coop-roles')).toHaveAttribute('data-ready', 'true')
  await expect(button(page, 'Играть вдвоём')).toHaveCount(0)
  await expect(handoff).toHaveCount(0)
  await expect(page.locator('canvas')).toHaveAttribute('data-observed-clues', '')
  await expect(page.getByRole('heading', { name: 'Поговори с совой о следах' })).toBeVisible()

  await page.reload()
  await expect(page.locator('.coop-roles')).toHaveCount(0)
  await expect(handoff).toHaveCount(0)
  await expect(button(page, 'Играть вдвоём')).toBeVisible()
  await expect(page.locator('canvas')).toHaveAttribute('data-observed-clues', '')
  await expect(page.locator('.forest-hud strong')).toHaveText(/Звёзд:.*0/)
})
