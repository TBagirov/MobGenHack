import { randomUUID } from 'node:crypto'
import { expect, type Locator, type Page, test } from '@playwright/test'
import {
  DraftSchema,
  PublicationSchema,
  moodPresets,
  type Draft,
  type Idea,
  type MoodId,
} from '@iskra/contracts'

const v1Idea: Idea = {
  themeId: 'space',
  world: 'Космос',
  hero: 'robot',
  heroName: 'Робот',
  goal: 'find',
  mission: 'Найти звёздную карту',
}
const v2Idea: Idea = {
  themeId: 'forest',
  world: 'Лес',
  hero: 'fox',
  heroName: 'Лисёнок',
  goal: 'rescue',
  mission: 'Помочь совёнку вернуться в гнездо',
}
const v3Idea: Idea = {
  themeId: 'forest',
  world: 'Лес',
  hero: 'fox',
  heroName: 'Лисёнок',
  goal: 'find',
  mission: 'Найти искры',
}
const patternWorldIdea: Idea = {
  themeId: 'forest',
  world: 'Лес',
  hero: 'fox',
  heroName: 'Лисёнок',
  goal: 'build',
  mission: 'Зажечь маяк',
}

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
type ApiResult = { status: number; body: unknown }

async function api(page: Page, method: 'GET' | 'POST', path: string, body?: object): Promise<ApiResult> {
  return page.evaluate(
    async ({ method, path, body }) => {
      const response = await fetch(`/api/v1/${path}`, {
        method,
        ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}),
      })
      const text = await response.text()
      return { status: response.status, body: text ? JSON.parse(text) : undefined }
    },
    { method, path, body },
  )
}

async function login(page: Page) {
  await page.goto('/')
  await button(page, 'Войти').click()
  await expect(page.getByRole('link', { name: 'Создать' })).toBeVisible()
}

async function generate(page: Page, idea: Idea, format?: 'book' | 'world') {
  const result = await api(page, 'POST', 'generations', {
    idea,
    requestId: randomUUID(),
    mode: 'rules',
    ...(format ? { format } : {}),
  })
  expect(result.status, JSON.stringify(result.body)).toBe(200)
  return DraftSchema.parse(result.body)
}

function moodBody(base: Draft, moodId: MoodId, requestId = randomUUID()) {
  return {
    idea: base.game.idea,
    edit: { type: 'mood' as const, moodId },
    baseVersionId: base.versionId,
    requestId,
    mode: 'rules' as const,
    format: base.game.schemaVersion === 3 ? 'world' as const : 'book' as const,
  }
}

async function addMood(page: Page, base: Draft, moodId: MoodId) {
  const result = await api(page, 'POST', 'generations', moodBody(base, moodId))
  expect(result.status, JSON.stringify(result.body)).toBe(200)
  return DraftSchema.parse(result.body)
}

async function publish(page: Page, versionId: string) {
  const result = await api(page, 'POST', 'publications', { versionId })
  expect(result.status, JSON.stringify(result.body)).toBe(200)
  return PublicationSchema.parse(result.body)
}

function withoutMood(game: Draft['game']) {
  const { mood: _mood, ...rest } = game
  return rest
}

async function openWorkshop(page: Page, base: Draft) {
  await page.goto(`/edit/${base.versionId}`)
  await expect(button(page, 'Настроение')).toBeEnabled()
  await button(page, 'Настроение').click()
  await expect(page.getByRole('heading', { name: 'Мастерская настроения' })).toBeVisible()
}

function moodOption(page: Page, title: string) {
  return page.locator('.mood-option').filter({ hasText: title })
}

async function playBookToVictory(page: Page, game: Draft['game']) {
  if (game.schemaVersion === 3) throw Error('Ожидалась книжная игра')
  for (let index = 0; index < game.scenes.length; index++) {
    if (await page.locator('.search-scene').isVisible()) {
      const items = page.locator('.search-item')
      for (let item = 0; item < await items.count(); item++) await items.nth(item).click()
    } else if (await page.locator('.build-scene').isVisible()) {
      const places = page.locator('.build-place')
      for (let place = 0; place < await places.count(); place++) {
        const accepts = await places.nth(place).getAttribute('data-accepts')
        if (!accepts) throw Error('У места сборки нет принимаемой детали')
        await page.locator(`.build-piece[data-piece-id="${accepts}"]`).click()
        await places.nth(place).click()
      }
    } else {
      const scene = game.scenes[index]
      if (!('choices' in scene)) throw Error('Неизвестная сцена книжной игры')
      const correct = scene.choices.find((choice) => choice.stars === 1) ?? scene.choices[0]
      await button(page, correct.label).click()
    }
    await button(page, index === game.scenes.length - 1 ? 'Узнать итог' : 'Дальше').click()
  }
  await expect(page.getByRole('heading', { name: 'Победа!' })).toBeVisible()
}

async function playWorldToVictory(page: Page, game: Draft['game']) {
  if (game.schemaVersion !== 3) throw Error('Ожидалась мировая игра')
  const keys: Record<string, string> = {
    '↑': 'ArrowUp',
    '→': 'ArrowRight',
    '↓': 'ArrowDown',
    '←': 'ArrowLeft',
  }
  const victory = page.getByRole('heading', { name: 'Победа!' })
  const dialogue = button(page, 'Дальше')
  const pattern = game.quests.find((quest) => quest.type === 'pattern')
  const panel = page.getByRole('region', { name: 'Повтори узор' })
  for (let step = 0; step < 140; step++) {
    if (await victory.isVisible()) break
    if (await dialogue.isVisible()) {
      await dialogue.click()
      continue
    }
    if (pattern && await panel.isVisible()) {
      await page.keyboard.press('Tab')
      await expect(button(page, 'Начать повтор')).toBeFocused()
      await page.keyboard.press('Enter')
      for (const symbol of pattern.sequence) await page.keyboard.press(String(symbol + 1))
      continue
    }
    const guide = await page.getByRole('status').innerText()
    if (guide.includes('Цель рядом')) {
      await button(page, guide.split(' · ')[1]).click()
    } else {
      const key = keys[guide[0]]
      if (!key) throw Error(`Неизвестная подсказка: ${guide}`)
      await page.keyboard.press(key)
    }
  }
  await expect(victory).toBeVisible()
}

async function playWorldUntilPattern(page: Page) {
  const keys: Record<string, string> = {
    '↑': 'ArrowUp',
    '→': 'ArrowRight',
    '↓': 'ArrowDown',
    '←': 'ArrowLeft',
  }
  await expect(page.locator('.forest-game')).toBeVisible()
  const dialogue = button(page, 'Дальше')
  const pattern = page.getByRole('region', { name: 'Повтори узор' })
  for (let step = 0; step < 140; step++) {
    if (await pattern.isVisible()) return pattern
    if (await dialogue.isVisible()) {
      await dialogue.click()
      continue
    }
    const guide = await page.getByRole('status').innerText()
    if (guide.includes('Цель рядом')) {
      await button(page, guide.split(' · ')[1]).click()
    } else {
      const key = keys[guide[0]]
      if (!key) throw Error(`Неизвестная подсказка: ${guide}`)
      await page.keyboard.press(key)
    }
  }
  throw Error('Не удалось дойти до узора')
}

async function expectMoodAfterVictory(page: Page, game: Draft['game'], versionId: string) {
  if (game.schemaVersion === 3) await playWorldToVictory(page, game)
  else await playBookToVictory(page, game)
  await button(page, 'Изменить').click()
  await expect(page).toHaveURL(new RegExp(`/edit/${versionId}$`))
  await expect(button(page, 'Настроение')).toBeEnabled()
}

function rgb(value: string) {
  const match = value.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/)
  if (!match) throw Error(`Не удалось разобрать цвет: ${value}`)
  return match.slice(1, 4).map(Number)
}

function luminance(color: string) {
  const channels = rgb(color).map((value) => {
    const normalized = value / 255
    return normalized <= 0.03928 ? normalized / 12.92 : ((normalized + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2]
}

function contrast(first: string, second: string) {
  const a = luminance(first)
  const b = luminance(second)
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
}

type ReadableSurface = { name: string; selector: string }

async function expectReadableSurfaces(
  page: Page,
  context: string,
  surfaces: readonly ReadableSurface[],
) {
  for (const surface of surfaces) {
    const elements = page.locator(surface.selector)
    const total = await elements.count()
    expect(total, `${context}: ${surface.name}`).toBeGreaterThan(0)
    for (let index = 0; index < total; index++) {
      const element = elements.nth(index)
      await expect(element, `${context}: ${surface.name} #${index + 1}`).toBeVisible()
      const style = await element.evaluate((node) => {
        const computed = getComputedStyle(node)
        let background = computed.backgroundColor
        let ancestor = node.parentElement
        while ((background === 'rgba(0, 0, 0, 0)' || background === 'transparent') && ancestor) {
          background = getComputedStyle(ancestor).backgroundColor
          ancestor = ancestor.parentElement
        }
        return { color: computed.color, background }
      })
      expect(contrast(style.color, style.background), `${context}: ${surface.name} #${index + 1}`).toBeGreaterThanOrEqual(
        4.5,
      )
    }
  }
}

async function moodInteractionStyle(locator: Locator) {
  return locator.evaluate((node) => {
    const computed = getComputedStyle(node)
    let background = computed.backgroundColor
    let ancestor = node.parentElement
    while ((background === 'rgba(0, 0, 0, 0)' || background === 'transparent') && ancestor) {
      background = getComputedStyle(ancestor).backgroundColor
      ancestor = ancestor.parentElement
    }

    const probe = document.createElement('span')
    probe.style.backgroundColor = 'var(--mood-hover-bg)'
    node.appendChild(probe)
    const expectedBackground = getComputedStyle(probe).backgroundColor
    probe.style.backgroundColor = ''
    probe.style.color = 'var(--mood-on-accent)'
    const expectedColor = getComputedStyle(probe).color
    probe.remove()

    return {
      color: computed.color,
      background,
      expectedBackground,
      expectedColor,
      hovered: node.matches(':hover'),
      focused: node.matches(':focus'),
      focusVisible: node.matches(':focus-visible'),
    }
  })
}

function expectMoodInteractionPair(
  style: Awaited<ReturnType<typeof moodInteractionStyle>>,
  context: string,
) {
  expect(style.background, `${context}: paired background`).not.toBe('rgb(226, 237, 222)')
  expect(style.background, `${context}: mood background token`).toBe(style.expectedBackground)
  expect(style.color, `${context}: mood foreground token`).toBe(style.expectedColor)
  expect(contrast(style.color, style.background), context).toBeGreaterThanOrEqual(4.5)
}

test('v1, v2 и v3: выбор настроения, ревизия, публикация, второй профиль и ремикс', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(120_000)
  await login(page)
  const guest = await browser.newPage({ baseURL })
  try {
    await guest.goto('/')
    await button(guest, 'Другой ник').click()
    await button(guest, 'Войти').click()
    await expect(guest.getByRole('link', { name: 'Лента' })).toBeVisible()

    const cases = [
      { idea: v1Idea, format: 'book' as const, version: 1 as const },
      { idea: v2Idea, format: 'book' as const, version: 2 as const },
      { idea: v3Idea, format: 'world' as const, version: 3 as const },
    ]
    let latestPublicationId = ''

    for (const [index, item] of cases.entries()) {
      const base = await generate(page, item.idea, item.format)
      expect(base.game.schemaVersion).toBe(item.version)
      expect('mood' in base.game).toBe(false)
      const oldPublication = await publish(page, base.versionId)

      await page.goto(`/edit/${base.versionId}`)
      await expect(button(page, 'Настроение')).toBeEnabled()
      let posts = 0
      const countPosts = (request: import('@playwright/test').Request) => {
        if (request.method() === 'POST' && request.url().endsWith('/api/v1/generations')) posts++
      }
      page.on('request', countPosts)
      await button(page, 'Настроение').click()
      await expect(page.getByRole('heading', { name: 'Мастерская настроения' })).toBeVisible()
      await expect(page.locator('.mood-option')).toHaveCount(3)
      await expect(page.getByText(/Механика, карта и задания не изменятся/)).toBeVisible()
      await button(page, 'Отменить').click()
      await expect(page.getByRole('heading', { name: 'Изменить игру' })).toBeVisible()
      expect(posts).toBe(0)
      page.off('request', countPosts)

      await button(page, 'Настроение').click()
      const preset = moodPresets[index]
      const option = moodOption(page, preset.title)
      await option.click()
      await expect(option).toHaveAttribute('aria-pressed', 'true')
      await expect(page.locator('.mood-preview')).toHaveAttribute('data-mood', preset.cssKey)
      await expect(page.locator('.mood-preview .mood-narrator')).toContainText(preset.narrator)

      const generated = page.waitForResponse((response) =>
        response.url().endsWith('/api/v1/generations') && response.request().method() === 'POST',
      )
      await button(page, 'Подтвердить настроение').click()
      const response = await generated
      const requestBody = response.request().postDataJSON() as Record<string, unknown>
      expect(requestBody).toMatchObject({
        idea: base.game.idea,
        edit: { type: 'mood', moodId: preset.id },
        baseVersionId: base.versionId,
        mode: 'rules',
        format: item.format,
      })
      expect(typeof requestBody.requestId).toBe('string')
      expect(response.status()).toBe(200)
      const mooded = DraftSchema.parse(await response.json())
      expect(mooded.gameId).toBe(base.gameId)
      expect(mooded.revision).toBe(base.revision + 1)
      expect(mooded.game.mood).toBe(preset.id)
      expect(withoutMood(mooded.game)).toEqual(base.game)
      expect(DraftSchema.parse((await api(page, 'GET', `drafts/${base.versionId}`)).body)).toEqual(base)
      await expect(page).toHaveURL(new RegExp(`/play/${mooded.versionId}$`))

      const playerRoot = page.locator(item.version === 3 ? '.forest-game' : '.book.player')
      await expect(playerRoot).toHaveAttribute('data-mood', preset.cssKey)
      await expect(playerRoot).toHaveAttribute('data-mood-label', preset.title)
      await expect(page.locator('.mood-narrator')).toHaveCount(1)
      await expect(page.locator('.mood-narrator')).toContainText(preset.narrator)
      await expectMoodAfterVictory(page, mooded.game, mooded.versionId)

      const publication = await publish(page, mooded.versionId)
      latestPublicationId = publication.publicationId
      const guestRoot = guest.locator(item.version === 3 ? '.forest-game' : '.book.player')
      if (index === 0) {
        const feed = await api(guest, 'GET', 'feed')
        const parsed = feed.body as { items: { publicationId: string; revision: number; title: string }[] }
        const position = parsed.items.findIndex((entry) => entry.publicationId === publication.publicationId)
        expect(position).toBeGreaterThanOrEqual(0)
        await guest.goto('/feed')
        const card = guest.getByRole('article').nth(position)
        await expect(card).toContainText(mooded.game.title)
        await expect(card).toContainText(`v${mooded.revision}`)
        await card.getByRole('button', { name: 'Играть' }).click()
        await expect(guest).toHaveURL(new RegExp(`/p/${publication.publicationId}$`))
      } else {
        await guest.goto(`/p/${publication.publicationId}`)
      }
      await expect(guestRoot).toHaveAttribute('data-mood', preset.cssKey)
      await expect(guest.locator('.mood-narrator')).toHaveCount(1)
      await expect(guest.locator('.mood-narrator')).toContainText(preset.narrator)

      if (index === 0) {
        await playBookToVictory(guest, mooded.game)
        await button(guest, 'Сделать свою версию').click()
        await expect(guest).toHaveURL(/\/create$/)
        await expect(button(guest, 'Настроение')).toHaveCount(0)
        const created = guest.waitForResponse((response) =>
          response.url().endsWith('/api/v1/generations') && response.request().method() === 'POST',
        )
        await button(guest, 'Создать игру').click()
        const createdResponse = await created
        const createdBody = createdResponse.request().postDataJSON() as Record<string, unknown>
        expect(createdBody.baseVersionId).toBeUndefined()
        const remix = DraftSchema.parse(await createdResponse.json())
        expect('mood' in remix.game).toBe(false)
      }

      await guest.goto(`/p/${oldPublication.publicationId}`)
      await expect(guest.locator('.mood-narrator')).toHaveCount(0)
      await expect(guest.locator('[data-mood]')).toHaveCount(0)
    }

    await guest.goto(`/p/${latestPublicationId}`)
    await expect(guest.locator('.forest-game')).toHaveAttribute('data-mood', moodPresets[2].cssKey)
  } finally {
    await guest.close()
  }
})

test('запрос настроения защищён от дубля, повтора и смены выбора', async ({ page }) => {
  test.setTimeout(90_000)
  await login(page)
  const base = await generate(page, v3Idea, 'world')

  await openWorkshop(page, base)
  await moodOption(page, moodPresets[0].title).click()
  let release!: () => void
  const held = new Promise<void>((resolve) => { release = resolve })
  let seen!: () => void
  const requestSeen = new Promise<void>((resolve) => { seen = resolve })
  let posts = 0
  const heldHandler = async (route: import('@playwright/test').Route) => {
    if (route.request().method() !== 'POST') return route.continue()
    posts++
    seen()
    await held
    await route.continue()
  }
  await page.route('**/api/v1/generations', heldHandler)
  const confirm = button(page, 'Подтвердить настроение')
  await confirm.focus()
  await confirm.evaluate((element) => {
    const buttonElement = element as HTMLButtonElement
    buttonElement.click()
    buttonElement.click()
  })
  await requestSeen
  expect(posts).toBe(1)
  await expect(page.locator('.mood-workshop')).toHaveAttribute('aria-busy', 'true')
  await expect(page.locator('.mood-option:disabled')).toHaveCount(3)
  await expect(button(page, 'Сохраняем…')).toBeDisabled()
  await expect(button(page, 'Отменить')).toBeDisabled()
  await page.keyboard.press('Enter')
  expect(posts).toBe(1)
  const firstDone = page.waitForResponse((response) => response.url().endsWith('/api/v1/generations'))
  release()
  const firstDraft = DraftSchema.parse(await (await firstDone).json())
  expect(firstDraft.game.mood).toBe(moodPresets[0].id)
  await expect(page).toHaveURL(new RegExp(`/play/${firstDraft.versionId}$`))
  await page.unroute('**/api/v1/generations', heldHandler)

  const repeatBase = await generate(page, v3Idea, 'world')
  await openWorkshop(page, repeatBase)
  await moodOption(page, moodPresets[1].title).click()
  const sent: Record<string, unknown>[] = []
  let abortOnce = true
  const abortHandler = async (route: import('@playwright/test').Route) => {
    if (route.request().method() !== 'POST') return route.continue()
    sent.push(route.request().postDataJSON() as Record<string, unknown>)
    if (abortOnce) {
      abortOnce = false
      await route.abort('failed')
      return
    }
    await route.continue()
  }
  await page.route('**/api/v1/generations', abortHandler)
  await button(page, 'Подтвердить настроение').click()
  await expect(button(page, 'Повторить')).toBeEnabled()
  await expect(page.getByText(/Настроение не сохранено/)).toBeVisible()
  const retried = page.waitForResponse((response) => response.url().endsWith('/api/v1/generations'))
  await button(page, 'Повторить').click()
  await expect(retried).resolves.toHaveProperty('status')
  expect(sent).toHaveLength(2)
  expect(sent[1]).toEqual(sent[0])
  await page.unroute('**/api/v1/generations', abortHandler)

  const changedBase = await generate(page, v3Idea, 'world')
  await openWorkshop(page, changedBase)
  await moodOption(page, moodPresets[0].title).click()
  const changed: Record<string, unknown>[] = []
  let failAgain = true
  const changeHandler = async (route: import('@playwright/test').Route) => {
    if (route.request().method() !== 'POST') return route.continue()
    changed.push(route.request().postDataJSON() as Record<string, unknown>)
    if (failAgain) {
      failAgain = false
      await route.abort('failed')
      return
    }
    await route.continue()
  }
  await page.route('**/api/v1/generations', changeHandler)
  await button(page, 'Подтвердить настроение').click()
  await expect(button(page, 'Повторить')).toBeEnabled()
  await moodOption(page, moodPresets[1].title).click()
  await expect(button(page, 'Повторить')).toHaveCount(0)
  const next = page.waitForResponse((response) => response.url().endsWith('/api/v1/generations'))
  await button(page, 'Подтвердить настроение').click()
  await next
  expect(changed).toHaveLength(2)
  expect(changed[0]).toMatchObject({ edit: { type: 'mood', moodId: moodPresets[0].id } })
  expect(changed[1]).toMatchObject({ edit: { type: 'mood', moodId: moodPresets[1].id } })
  expect(changed[1].requestId).not.toBe(changed[0].requestId)
})

test('409 открывает актуальную версию, а изменённая идея блокирует мастерскую', async ({
  page,
}) => {
  await login(page)
  const base = await generate(page, v3Idea, 'world')
  await page.goto(`/edit/${base.versionId}`)
  await expect(button(page, 'Настроение')).toBeEnabled()
  await button(page, 'Сова').click()
  await expect(button(page, 'Настроение')).toBeDisabled()
  await expect(page.getByText(/Настроение сохраняет идею версии/)).toBeVisible()
  await button(page, 'Лисёнок').click()
  await expect(button(page, 'Настроение')).toBeEnabled()
  await button(page, 'Своя идея').click()
  await page.getByLabel('Расскажи о приключении').fill('Лисёнок ищет новую тропу')
  await expect(button(page, 'Настроение')).toBeDisabled()
  await expect(page.locator('#mood-entry-reason')).toHaveText(
    'Незаконченный текст: сначала заверши ввод идеи',
  )
  await page.getByLabel('Расскажи о приключении').fill('')
  await expect(button(page, 'Настроение')).toBeEnabled()

  await button(page, 'Настроение').click()
  await moodOption(page, moodPresets[2].title).click()
  const newer = await addMood(page, base, moodPresets[0].id)
  let posts = 0
  let latestChecks = 0
  page.on('request', (request) => {
    if (request.method() === 'POST' && request.url().endsWith('/api/v1/generations')) posts++
    if (request.method() === 'GET' && request.url().endsWith(`/games/${base.gameId}/latest-draft`)) {
      latestChecks++
    }
  })
  await button(page, 'Подтвердить настроение').click()
  await expect(page.getByText(/игра уже изменилась/)).toBeVisible()
  await expect(button(page, 'Открыть актуальную версию')).toBeVisible()
  expect(posts).toBe(1)
  expect(latestChecks).toBe(1)
  await button(page, 'Открыть актуальную версию').click()
  await expect(page).toHaveURL(new RegExp(`/edit/${newer.versionId}$`))
  await expect(page.getByRole('heading', { name: 'Изменить игру' })).toBeVisible()
  expect(posts).toBe(1)
})

test('мастерская и мировой проигрыватель адаптивны, доступны и учитывают темы', async ({
  page,
}) => {
  test.setTimeout(90_000)
  await login(page)
  const base = await generate(page, v3Idea, 'world')
  const mooded = await addMood(page, base, moodPresets[0].id)
  const widths = [320, 354, 355, 360, 390, 439, 440, 441, 768, 850, 851, 852, 1024, 1440]

  await page.goto(`/edit/${base.versionId}`)
  await button(page, 'Настроение').click()
  await expect(page.getByRole('heading', { name: 'Мастерская настроения' })).toBeVisible()
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' })

  const colors = new Map<string, { color: string; background: string; darkColor?: string; darkBackground?: string }>()
  for (const preset of moodPresets) {
    const option = moodOption(page, preset.title)
    await expect(option).toHaveAccessibleName(new RegExp(`${preset.title}.*${preset.description}`))
    await option.focus()
    await page.keyboard.press('Enter')
    await expect(option).toHaveAttribute('aria-pressed', 'true')
    await expect(page.locator('.mood-preview')).toHaveAttribute('data-mood', preset.cssKey)
    const light = await page.locator('.mood-preview .mood-narrator').evaluate((element) => {
      const style = getComputedStyle(element)
      return { color: style.color, background: style.backgroundColor }
    })
    expect(contrast(light.color, light.background)).toBeGreaterThanOrEqual(4.5)
    colors.set(preset.id, light)
    await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' })
    const dark = await page.locator('.mood-preview .mood-narrator').evaluate((element) => {
      const style = getComputedStyle(element)
      return { color: style.color, background: style.backgroundColor }
    })
    expect(contrast(dark.color, dark.background)).toBeGreaterThanOrEqual(4.5)
    expect(dark.color).not.toBe(light.color)
    expect(dark.background).not.toBe(light.background)
    const stored = colors.get(preset.id)
    if (stored) {
      stored.darkColor = dark.color
      stored.darkBackground = dark.background
    }
    await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' })
  }
  expect(new Set([...colors.values()].map((entry) => entry.background)).size).toBe(moodPresets.length)

  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' })
  for (const selector of ['.mood-preview', '.mood-option', '.mood-preview .mood-narrator']) {
    const duration = await page.locator(selector).first().evaluate(
      (element) => getComputedStyle(element).transitionDuration,
    )
    expect(duration).toBe('0s')
  }

  for (const width of widths) {
    await page.setViewportSize({ width, height: 900 })
    const layout = await page.evaluate(() => {
      const documentElement = document.documentElement
      const narrator = document.querySelector('.mood-preview .mood-narrator')?.getBoundingClientRect()
      const buttons = [...document.querySelectorAll('.mood-option, .mood-controls button')].map((node) => {
        const rect = node.getBoundingClientRect()
        return { width: rect.width, height: rect.height }
      })
      return {
        clientWidth: documentElement.clientWidth,
        scrollWidth: documentElement.scrollWidth,
        narrator: narrator ? { left: narrator.left, right: narrator.right } : undefined,
        buttons,
      }
    })
    expect(layout.scrollWidth).toBeLessThanOrEqual(layout.clientWidth)
    expect(layout.narrator?.left ?? -1).toBeGreaterThanOrEqual(0)
    expect(layout.narrator?.right ?? width + 1).toBeLessThanOrEqual(width)
    expect(layout.buttons).not.toHaveLength(0)
    for (const control of layout.buttons) {
      expect(Math.min(control.width, control.height)).toBeGreaterThanOrEqual(48)
    }
  }

  await page.setViewportSize({ width: 390, height: 900 })
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%'
  })
  const zoomedWorkshop = await page.evaluate(() => ({
    clientWidth: document.documentElement.clientWidth,
    scrollWidth: document.documentElement.scrollWidth,
    narratorRight: document.querySelector('.mood-preview .mood-narrator')?.getBoundingClientRect().right ?? 0,
  }))
  expect(zoomedWorkshop.scrollWidth).toBeLessThanOrEqual(zoomedWorkshop.clientWidth)
  expect(zoomedWorkshop.narratorRight).toBeLessThanOrEqual(390)

  await page.goto(`/play/${mooded.versionId}`)
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' })
  await expect(page.locator('.forest-game .mood-narrator')).toBeVisible()
  for (const width of widths) {
    await page.setViewportSize({ width, height: 900 })
    const layout = await page.evaluate(() => {
      const documentElement = document.documentElement
      const hud = document.querySelector('.forest-hud')?.getBoundingClientRect()
      const narrator = document.querySelector('.mood-narrator')?.getBoundingClientRect()
      const map = document.querySelector('.forest-map')?.getBoundingClientRect()
      const controls = [...document.querySelectorAll('.forest-pad button, .forest-action, .forest-tools button')].map(
        (node) => {
          const rect = node.getBoundingClientRect()
          return { width: rect.width, height: rect.height }
        },
      )
      return {
        clientWidth: documentElement.clientWidth,
        scrollWidth: documentElement.scrollWidth,
        narrator: narrator ? { left: narrator.left, right: narrator.right } : undefined,
        overlapTop: hud && narrator ? narrator.top + 1 < hud.bottom : true,
        overlapBottom: narrator && map ? narrator.bottom - 1 > map.top : true,
        controls,
      }
    })
    expect(layout.scrollWidth).toBeLessThanOrEqual(layout.clientWidth)
    expect(layout.narrator?.left ?? -1).toBeGreaterThanOrEqual(0)
    expect(layout.narrator?.right ?? width + 1).toBeLessThanOrEqual(width)
    expect(layout.overlapTop).toBe(false)
    expect(layout.overlapBottom).toBe(false)
    expect(layout.controls).not.toHaveLength(0)
    for (const control of layout.controls) {
      expect(Math.min(control.width, control.height)).toBeGreaterThanOrEqual(48)
    }
  }

  await page.setViewportSize({ width: 390, height: 900 })
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%'
  })
  const zoomedPlayer = await page.evaluate(() => ({
    clientWidth: document.documentElement.clientWidth,
    scrollWidth: document.documentElement.scrollWidth,
    narratorRight: document.querySelector('.mood-narrator')?.getBoundingClientRect().right ?? 0,
  }))
  expect(zoomedPlayer.scrollWidth).toBeLessThanOrEqual(zoomedPlayer.clientWidth)
  expect(zoomedPlayer.narratorRight).toBeLessThanOrEqual(390)
})

test('все текстовые поверхности проигрывателей сохраняют контраст в обеих темах и трёх настроениях', async ({
  page,
}) => {
  test.setTimeout(180_000)
  await login(page)
  let book = await generate(page, v2Idea, 'book')
  let world = await generate(page, v3Idea, 'world')
  let pattern = await generate(page, patternWorldIdea, 'world')

  for (const preset of moodPresets) {
    book = await addMood(page, book, preset.id)
    world = await addMood(page, world, preset.id)
    pattern = await addMood(page, pattern, preset.id)

    for (const scheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
      await page.goto(`/play/${book.versionId}`)
      await expect(page.locator('.book.player .page')).toBeVisible()
      await expect(page.locator('.search-scene, .build-scene')).toBeVisible()
      await expectReadableSurfaces(page, `book ${preset.id} ${scheme}`, [
        { name: 'page', selector: '.book.player .page' },
        { name: 'narrator', selector: '.book.player .mood-narrator' },
        { name: 'secondary', selector: '.book.player .search-item, .book.player .build-place' },
        { name: 'plain button', selector: '.book.player button.plain' },
      ])

      await button(page, 'Продолжить без звезды').click()
      await expect(page.locator('.feedback')).toBeVisible()
      await expectReadableSurfaces(page, `book result ${preset.id} ${scheme}`, [
        { name: 'feedback', selector: '.book.player .feedback' },
        { name: 'primary', selector: '.book.player .primary' },
      ])
    }

    for (const scheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
      await page.goto(`/play/${world.versionId}`)
      await expect(page.locator('.forest-game')).toBeVisible()
      await expectReadableSurfaces(page, `world ${preset.id} ${scheme}`, [
        { name: 'narrator', selector: '.forest-game .mood-narrator' },
        { name: 'HUD', selector: '.forest-hud' },
        { name: 'HUD stars', selector: '.forest-hud strong' },
        { name: 'HUD subtitle', selector: '.forest-hud small' },
        { name: 'guide', selector: '.forest-guide' },
        { name: 'direction pad', selector: '.forest-pad button' },
        { name: 'tools', selector: '.forest-tools button' },
        { name: 'action', selector: '.forest-action' },
      ])

      await button(page, 'Выйти').click()
      await expect(page.locator('.forest-panel')).toBeVisible()
      await expectReadableSurfaces(page, `world panel ${preset.id} ${scheme}`, [
        { name: 'panel', selector: '.forest-panel' },
        { name: 'primary', selector: '.forest-panel .primary' },
        { name: 'secondary', selector: '.forest-panel button:not(.primary):not(.plain)' },
      ])
    }

    await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' })
    await page.goto(`/play/${pattern.versionId}`)
    const patternPanel = await playWorldUntilPattern(page)
    for (const scheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
      await expectReadableSurfaces(page, `pattern preview ${preset.id} ${scheme}`, [
        { name: 'panel', selector: '.forest-panel' },
        { name: 'sequence', selector: '.pattern-sequence li' },
        { name: 'primary', selector: '.forest-panel .primary' },
      ])
    }

    await button(page, 'Начать повтор').click()
    await expect(patternPanel.locator('.pattern-light').first()).toBeVisible()
    for (const scheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
      await expectReadableSurfaces(page, `pattern buttons ${preset.id} ${scheme}`, [
        { name: 'pattern light', selector: '.pattern-buttons .pattern-light' },
        { name: 'retry', selector: '.pattern-buttons + button' },
      ])
    }
  }
})

test('основные кнопки книжного и мирового проигрывателей сохраняют палитру настроения при hover', async ({
  page,
}) => {
  test.setTimeout(120_000)
  await login(page)
  let book = await generate(page, v2Idea, 'book')
  let world = await generate(page, v3Idea, 'world')
  const samples: { player: 'book' | 'world'; scheme: 'light' | 'dark'; mood: MoodId; background: string }[] = []

  for (const preset of moodPresets) {
    book = await addMood(page, book, preset.id)
    world = await addMood(page, world, preset.id)

    for (const [player, versionId] of [
      ['book', book.versionId],
      ['world', world.versionId],
    ] as const) {
      await page.goto(`/play/${versionId}`)
      if (player === 'book') {
        await expect(page.locator('.search-scene, .build-scene')).toBeVisible()
        await button(page, 'Продолжить без звезды').click()
      } else {
        await button(page, 'Выйти').click()
      }

      const primary = page.locator(player === 'book' ? '.book.player .primary' : '.forest-game .primary')
      await expect(primary).toBeVisible()
      for (const scheme of ['light', 'dark'] as const) {
        await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
        await primary.hover()
        const style = await primary.evaluate((element) => {
          const computed = getComputedStyle(element)
          return {
            color: computed.color,
            background: computed.backgroundColor,
            transition: computed.transitionDuration,
          }
        })
        expect(contrast(style.color, style.background), `${player} ${preset.id} ${scheme}`).toBeGreaterThanOrEqual(
          4.5,
        )
        expect(style.transition).toBe('0s')
        samples.push({ player, scheme, mood: preset.id, background: style.background })
      }
    }
  }

  for (const player of ['book', 'world'] as const) {
    for (const scheme of ['light', 'dark'] as const) {
      const backgrounds = samples
        .filter((sample) => sample.player === player && sample.scheme === scheme)
        .map((sample) => sample.background)
      expect(backgrounds).toHaveLength(moodPresets.length)
      expect(new Set(backgrounds).size).toBe(moodPresets.length)
    }
  }
})

test('мастерская сохраняет палитру и контраст карточек и действий при hover и focus', async ({ page }) => {
  test.setTimeout(120_000)
  await login(page)
  const base = await generate(page, v3Idea, 'world')
  await openWorkshop(page, base)

  for (const selectedPreset of moodPresets) {
    await moodOption(page, selectedPreset.title).click()
    await expect(page.locator('.mood-preview')).toHaveAttribute('data-mood', selectedPreset.cssKey)

    for (const scheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
      const targets: { name: string; locator: Locator; surfaces: readonly Locator[] }[] = []
      for (const cardPreset of moodPresets) {
        const card = page.locator(`.mood-option[data-mood="${cardPreset.cssKey}"]`)
        targets.push({
          name: `card ${selectedPreset.id} ${scheme} ${cardPreset.id}`,
          locator: card,
          surfaces: [card, card.locator('.mood-option-head strong'), card.locator('.mood-option-copy')],
        })
      }
      const controls = page.locator('.mood-controls button:not(:disabled)')
      const controlCount = await controls.count()
      expect(controlCount).toBeGreaterThanOrEqual(2)
      for (let index = 0; index < controlCount; index++) {
        const control = controls.nth(index)
        targets.push({
          name: `control ${selectedPreset.id} ${scheme} #${index + 1}`,
          locator: control,
          surfaces: [control],
        })
      }

      for (const target of targets) {
        await page.mouse.move(0, 0)
        await page.evaluate(() => {
          if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
        })
        for (const surface of target.surfaces) {
          const normal = await moodInteractionStyle(surface)
          expect(contrast(normal.color, normal.background), `${target.name}: normal`).toBeGreaterThanOrEqual(4.5)
        }

        await target.locator.hover()
        expect(await target.locator.evaluate((node) => node.matches(':hover')), `${target.name}: hover state`).toBe(true)
        for (const surface of target.surfaces) {
          expectMoodInteractionPair(await moodInteractionStyle(surface), `${target.name}: hover`)
        }

        await page.mouse.move(0, 0)
        await page.evaluate(() => {
          if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
        })
        await target.locator.focus()
        await page.keyboard.press('Shift+Tab')
        await page.keyboard.press('Tab')
        const focused = await moodInteractionStyle(target.locator)
        expect(focused.focused, `${target.name}: focus state`).toBe(true)
        expect(focused.focusVisible, `${target.name}: focus-visible state`).toBe(true)
        for (const surface of target.surfaces) {
          expectMoodInteractionPair(await moodInteractionStyle(surface), `${target.name}: focus-visible`)
        }
        await page.evaluate(() => {
          if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
        })
      }
    }
  }
})
