import { randomUUID } from 'node:crypto'
import { expect, type Page, test } from '@playwright/test'
import {
  DraftSchema,
  GameV3Schema,
  routeModules,
  type GameV3,
  type Idea,
  type RouteModuleId,
} from '@iskra/contracts'

const forestIdea: Idea = {
  themeId: 'forest',
  world: 'Лес',
  hero: 'fox',
  heroName: 'Лисёнок',
  goal: 'find',
  mission: 'Найти искры',
}

const oceanIdea: Idea = {
  ...forestIdea,
  themeId: 'ocean',
  world: 'Океан',
  mission: 'Найти жемчужину',
}

const raftIdea: Idea = {
  ...oceanIdea,
  goal: 'build',
  mission: 'Собрать плот',
}

const bookIdea: Idea = {
  ...forestIdea,
  goal: 'rescue',
  mission: 'Помочь совёнку вернуться в гнездо',
}

const specialIdea: Idea = {
  ...forestIdea,
  mission: 'Найти лесной огонёк',
}

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

async function login(page: Page) {
  await page.goto('/')
  await button(page, 'Войти').click()
}

async function post(page: Page, path: string, body: object) {
  return page.evaluate(async ({ path, body }) => {
    const response = await fetch(`/api/v1/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    return { status: response.status, body: await response.json() }
  }, { path, body })
}

async function generate(page: Page, idea: Idea, format?: 'world') {
  const result = await post(page, 'generations', {
    idea,
    requestId: randomUUID(),
    mode: 'rules',
    ...(format ? { format } : {}),
  })
  expect(result.status, JSON.stringify(result.body)).toBe(200)
  return DraftSchema.parse(result.body)
}

async function assemble(page: Page, moduleId: RouteModuleId) {
  const module = routeModules.find((item) => item.id === moduleId)
  if (!module) throw Error(`Нет модуля ${moduleId}`)
  await button(page, 'Собери маршрут').click()
  await expect(button(page, 'Подтвердить маршрут')).toBeDisabled()
  await button(page, module.title).click()
  await expect(button(page, module.title)).toHaveAttribute('aria-pressed', 'true')
  const generated = page.waitForResponse((response) =>
    response.url().endsWith('/api/v1/generations') && response.request().method() === 'POST',
  )
  await button(page, 'Подтвердить маршрут').click()
  const response = await generated
  expect(response.status()).toBe(200)
  return DraftSchema.parse(await response.json())
}

async function playRoute(
  page: Page,
  game: GameV3,
  touch = false,
  expectedBuild?: 'light' | 'build',
) {
  const guide = page.locator('.forest-guide')
  const victory = page.getByRole('heading', { name: 'Победа!' })
  const dialogue = button(page, 'Дальше')
  const pattern = page.getByRole('region', { name: 'Повтори узор' })
  const directions: Record<string, [string, string]> = {
    '↑': ['ArrowUp', 'Вверх'],
    '→': ['ArrowRight', 'Вправо'],
    '↓': ['ArrowDown', 'Вниз'],
    '←': ['ArrowLeft', 'Влево'],
  }
  const names = ['Круг', 'Треугольник', 'Ромб', 'Звезда']
  const sequence = game.quests.flatMap((quest) => quest.type === 'pattern' ? quest.sequence : [])
  const expectedAction = expectedBuild === 'light'
    ? 'Зажечь'
    : expectedBuild === 'build' ? 'Построить' : undefined
  let patternDone = false
  let buildSeen = false
  await expect(page.getByRole('heading', { name: 'Поговори с совой' })).toBeVisible()
  await expect(page.locator('.forest-hud strong')).toHaveText(/Звёзд:.*0/)
  for (let step = 0; step < 600; step++) {
    if (await victory.isVisible()) break
    if (await dialogue.isVisible()) {
      if (touch) await dialogue.tap()
      else await dialogue.click()
      continue
    }
    if (await pattern.isVisible()) {
      if (!patternDone) {
        await button(page, 'Начать повтор').click()
        for (const symbol of sequence) {
          const control = button(page, names[symbol])
          if (touch) await control.tap()
          else await control.click()
        }
        patternDone = true
      }
      await expect(pattern).toBeHidden()
      continue
    }
    const text = await guide.innerText()
    if (text.includes('Цель рядом')) {
      const action = text.split(' · ')[1]
      if (expectedAction && (action === 'Построить' || action === 'Зажечь') && action !== expectedAction) {
        throw Error(`Ожидалось действие «${expectedAction}», но показано «${action}»`)
      }
      if (action === 'Построить') {
        buildSeen = true
        await expect(button(page, 'Построить')).toBeVisible()
        await expect(button(page, 'Зажечь')).toHaveCount(0)
      }
      if (action === 'Зажечь') {
        buildSeen = true
        await expect(button(page, 'Зажечь')).toBeVisible()
        await expect(button(page, 'Построить')).toHaveCount(0)
      }
      const control = button(page, action)
      if (touch) await control.tap()
      else await control.click()
      continue
    }
    const direction = directions[text[0] ?? '']
    if (!direction) throw Error(`Неизвестная подсказка: ${text}`)
    if (touch) await button(page, direction[1]).tap()
    else await page.keyboard.press(direction[0])
  }
  await expect(victory).toBeVisible()
  await expect(page.locator('.forest-hud strong')).toHaveText(/Звёзд:.*3/)
  if (expectedBuild) expect(buildSeen).toBe(true)
}

test('полный путь: три маршрута автора, публикация и чистое прохождение гостя', async ({
  page,
  browser,
  baseURL,
}, info) => {
  test.setTimeout(120_000)
  await login(page)
  const original = await generate(page, forestIdea, 'world')
  const originalGame = GameV3Schema.parse(original.game)
  await page.goto(`/edit/${original.versionId}`)
  await expect(page.getByRole('heading', { name: 'Изменить игру' })).toBeVisible()
  await expect(button(page, 'Собери маршрут')).toBeEnabled()

  let posts = 0
  const countPost = (request: import('@playwright/test').Request) => {
    if (request.method() === 'POST' && request.url().endsWith('/api/v1/generations')) posts++
  }
  page.on('request', countPost)
  await button(page, 'Собери маршрут').click()
  await expect(button(page, 'Подтвердить маршрут')).toBeDisabled()
  await expect(page.locator('.route-module')).toHaveCount(3)
  await button(page, 'Отменить').click()
  await expect(page.getByRole('heading', { name: 'Изменить игру' })).toBeVisible()
  expect(posts).toBe(0)
  page.off('request', countPost)

  let current = original
  for (const [index, moduleId] of (['pattern', 'gift', 'workshop'] as const).entries()) {
    const module = routeModules.find((item) => item.id === moduleId)
    if (!module) throw Error(`Нет модуля ${moduleId}`)
    const next = await assemble(page, moduleId)
    expect(next.gameId).toBe(original.gameId)
    expect(next.revision).toBe(current.revision + 1)
    expect(next.versionId).not.toBe(current.versionId)
    const game = GameV3Schema.parse(next.game)
    expect(game.map).toEqual(originalGame.map)
    expect(game.start).toEqual(originalGame.start)
    expect(game.hero).toEqual(originalGame.hero)
    expect(game.idea).toEqual(originalGame.idea)
    expect(game.quests.reduce((sum, quest) => sum + quest.star, 0)).toBe(3)
    await expect(page).toHaveURL(new RegExp(`/play/${next.versionId}$`))
    await playRoute(page, game, false, moduleId === 'workshop' ? 'build' : undefined)
    await page.screenshot({ path: info.outputPath(`route-${module.title}.png`) })
    current = next
    if (index < 2) {
      await button(page, 'Изменить').click()
      await expect(page).toHaveURL(new RegExp(`/edit/${next.versionId}$`))
      await expect(button(page, 'Собери маршрут')).toBeEnabled()
    }
  }

  await page.emulateMedia({ reducedMotion: 'reduce' })
  await button(page, 'Опубликовать').click()
  const published = page.waitForResponse((response) =>
    response.url().endsWith('/api/v1/publications') && response.request().method() === 'POST',
  )
  await button(page, 'Подтвердить публикацию').click()
  const publication = await (await published).json()
  expect(publication.game).toEqual(current.game)
  expect(publication.revision).toBe(current.revision)

  const guest = await browser.newPage({
    baseURL,
    viewport: { width: 320, height: 740 },
    hasTouch: true,
    isMobile: true,
    reducedMotion: 'reduce',
  })
  try {
    await guest.goto('/')
    await button(guest, 'Другой ник').tap()
    await button(guest, 'Войти').tap()
    await guest.getByRole('link', { name: 'Лента' }).tap()
    const snapshot = guest.waitForResponse((response) =>
      response.url().endsWith(`/publications/${publication.publicationId}`),
    )
    const card = guest.getByRole('article').filter({ hasText: current.game.title })
    await expect(card).toContainText(`v${current.revision}`)
    await card.getByRole('button').tap()
    const shared = GameV3Schema.parse((await (await snapshot).json()).game)
    expect(shared).toEqual(current.game)
    await expect(button(guest, 'Рюкзак · 0')).toBeVisible()
    await playRoute(guest, shared, true, 'build')
    await expect(button(guest, 'Опубликовать')).toHaveCount(0)
  } finally {
    await guest.close()
  }
})

test('старая лесная сборка сохраняет игровое действие Зажечь', async ({ page }) => {
  await login(page)
  const base = await generate(page, forestIdea, 'world')
  const game = GameV3Schema.parse(base.game)
  expect(game.quests.some((quest) => quest.type === 'build')).toBe(true)
  await page.goto(`/play/${base.versionId}`)
  await playRoute(page, game, false, 'light')
})

test('вход в маршрут скрыт для v2, Океана, переправы, тайника и специального леса', async ({ page }) => {
  await login(page)
  const valid = await generate(page, forestIdea, 'world')
  const book = await generate(page, bookIdea)
  const ocean = await generate(page, oceanIdea, 'world')
  const raft = await generate(page, raftIdea, 'world')
  const special = await generate(page, specialIdea, 'world')
  await page.goto(`/edit/${valid.versionId}`)
  await expect(page.getByRole('heading', { name: 'Изменить игру' })).toBeVisible()
  await expect(button(page, 'Собери маршрут')).toBeEnabled()

  const added = await post(page, 'generations', {
    idea: forestIdea,
    edit: 'addCache',
    baseVersionId: valid.versionId,
    requestId: randomUUID(),
    mode: 'rules',
    format: 'world',
  })
  expect(added.status, JSON.stringify(added.body)).toBe(200)
  const cache = DraftSchema.parse(added.body)
  expect(book.game.schemaVersion).toBe(2)
  const voyage = GameV3Schema.parse(raft.game)
  const light = GameV3Schema.parse(special.game)
  expect(voyage.quests.some((quest) => quest.type === 'voyage')).toBe(true)
  expect(light.quests.some((quest) => quest.type === 'fork')).toBe(true)
  expect(light.quests.some((quest) => quest.type === 'trail')).toBe(true)
  expect(light.objects.some((object) => object.kind === 'gate')).toBe(true)

  for (const draft of [book, ocean, raft, special, cache]) {
    await page.goto(`/edit/${draft.versionId}`)
    await expect(page.getByRole('heading', { name: 'Изменить игру' })).toBeVisible()
    await expect(button(page, 'Собери маршрут')).toHaveCount(0)
    await expect(button(page, 'Создать новую версию')).toBeVisible()
  }

  await page.goto(`/edit/${valid.versionId}`)
  await expect(page.getByRole('heading', { name: 'Это старая ревизия' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Изменить игру' })).toHaveCount(0)
  await expect(button(page, 'Собери маршрут')).toHaveCount(0)
})

test('ошибка latest-draft не повторяет POST и восстанавливается по Проверить снова', async ({
  page,
  context,
}) => {
  await login(page)
  const base = await generate(page, forestIdea, 'world')
  const second = await context.newPage()
  try {
    await page.goto(`/edit/${base.versionId}`)
    await second.goto(`/edit/${base.versionId}`)
    const newer = await assemble(second, 'pattern')

    await button(page, 'Собери маршрут').click()
    await button(page, 'Подарок сове').click()
    let posts = 0
    let latestChecks = 0
    page.on('request', (request) => {
      if (request.method() === 'POST' && request.url().endsWith('/api/v1/generations')) posts++
    })
    let failLatest = true
    await page.route(`**/api/v1/games/${base.gameId}/latest-draft`, async (route) => {
      latestChecks++
      if (failLatest) {
        failLatest = false
        await route.abort('failed')
        return
      }
      await route.continue()
    })

    await button(page, 'Подтвердить маршрут').click()
    await expect(page.getByText(
      'Не удалось проверить последнюю версию. Маршрут не сохранён.',
    )).toBeVisible()
    await expect(button(page, 'Проверить снова')).toBeVisible()
    await expect(button(page, 'Вернуться')).toBeVisible()
    expect(posts).toBe(1)
    expect(latestChecks).toBe(1)

    await button(page, 'Проверить снова').click()
    await expect(page.getByText(/Маршрут не сохранён: игра уже изменилась/)).toBeVisible()
    expect(posts).toBe(1)
    expect(latestChecks).toBe(2)
    await button(page, 'Открыть актуальную версию').click()
    await expect(page).toHaveURL(new RegExp(`/edit/${newer.versionId}$`))
    expect(posts).toBe(1)
  } finally {
    await second.close()
  }
})

test('409 при неизменной ревизии показывает занятую операцию без повторного POST', async ({ page }) => {
  await login(page)
  const base = await generate(page, forestIdea, 'world')
  await page.goto(`/edit/${base.versionId}`)
  await button(page, 'Собери маршрут').click()
  await button(page, 'Узор светлячков').click()

  let posts = 0
  let latestChecks = 0
  page.on('request', (request) => {
    if (request.method() === 'GET' && request.url().endsWith(`/games/${base.gameId}/latest-draft`)) {
      latestChecks++
    }
  })
  await page.route('**/api/v1/generations', async (route) => {
    if (route.request().method() !== 'POST') return route.continue()
    posts++
    await route.fulfill({
      status: 409,
      contentType: 'application/json',
      body: JSON.stringify({ code: 'CONFLICT', requestId: randomUUID() }),
    })
  })

  await button(page, 'Подтвердить маршрут').click()
  await expect(page.getByText(/Другая операция ещё выполняется/)).toBeVisible()
  await expect(button(page, 'Проверить снова')).toBeEnabled()
  await expect(button(page, 'Вернуться')).toBeEnabled()
  expect(posts).toBe(1)
  expect(latestChecks).toBe(1)

  await button(page, 'Проверить снова').click()
  await expect(page.getByText(/Другая операция ещё выполняется/)).toBeVisible()
  expect(posts).toBe(1)
  expect(latestChecks).toBe(2)

  await button(page, 'Вернуться').click()
  await expect(page.getByRole('heading', { name: 'Изменить игру' })).toBeVisible()
  expect(posts).toBe(1)
})

test('изменённая идея или неразобранный текст не отправляют маршрут', async ({ page }) => {
  await login(page)
  const base = await generate(page, forestIdea, 'world')
  await page.goto(`/edit/${base.versionId}`)
  let posts = 0
  page.on('request', (request) => {
    if (request.method() === 'POST' && request.url().endsWith('/api/v1/generations')) posts++
  })

  await button(page, 'Сова').click()
  await expect(button(page, 'Собери маршрут')).toBeDisabled()
  await expect(page.getByText(/Маршрут сохраняет идею версии/)).toBeVisible()
  await button(page, 'Лисёнок').click()
  await expect(button(page, 'Собери маршрут')).toBeEnabled()

  await button(page, 'Своя идея').click()
  await page.getByLabel('Расскажи о приключении').fill('Лисёнок ищет новую тропу')
  await expect(button(page, 'Собери маршрут')).toBeDisabled()
  await expect(page.getByText('Сначала закончи работу с текстом идеи')).toBeVisible()
  await page.getByLabel('Расскажи о приключении').fill('')
  await expect(button(page, 'Собери маршрут')).toBeEnabled()
  expect(posts).toBe(0)
})

test('пока запрос в полёте, выбор и отмена заблокированы, отправлен один POST', async ({ page }) => {
  await login(page)
  const base = await generate(page, forestIdea, 'world')
  await page.goto(`/edit/${base.versionId}`)
  await button(page, 'Собери маршрут').click()
  await button(page, 'Узор светлячков').click()

  let release!: () => void
  const held = new Promise<void>((resolve) => { release = resolve })
  let seen!: () => void
  const requestSeen = new Promise<void>((resolve) => { seen = resolve })
  let posts = 0
  let body: Record<string, unknown> | undefined
  await page.route('**/api/v1/generations', async (route) => {
    if (route.request().method() !== 'POST') return route.continue()
    posts++
    body = route.request().postDataJSON() as Record<string, unknown>
    seen()
    await held
    await route.continue()
  })

  await button(page, 'Подтвердить маршрут').click()
  await requestSeen
  expect(posts).toBe(1)
  await expect(page.locator('.route-builder')).toHaveAttribute('aria-busy', 'true')
  await expect(page.locator('.route-module:disabled')).toHaveCount(3)
  await expect(page.locator('.route-controls .primary')).toBeDisabled()
  await expect(button(page, 'Отменить')).toBeDisabled()
  release()
  await expect(page).toHaveURL(/\/play\/[0-9a-f-]+$/)
  expect(body).toMatchObject({ edit: { type: 'route', moduleId: 'pattern' } })
  expect(posts).toBe(1)
})

test('сетевая ошибка повторяет тот же ключ, а смена модуля создаёт новый', async ({ page }) => {
  await login(page)
  const firstBase = await generate(page, forestIdea, 'world')
  await page.goto(`/edit/${firstBase.versionId}`)
  await button(page, 'Собери маршрут').click()
  await button(page, 'Подарок сове').click()

  const sent: Record<string, unknown>[] = []
  let failFirst = true
  await page.route('**/api/v1/generations', async (route) => {
    if (route.request().method() !== 'POST') return route.continue()
    sent.push(route.request().postDataJSON() as Record<string, unknown>)
    if (failFirst) {
      failFirst = false
      await route.abort('failed')
      return
    }
    await route.continue()
  })
  await button(page, 'Подтвердить маршрут').click()
  await expect(button(page, 'Повторить')).toBeEnabled()
  await expect(page.getByText(/Маршрут не сохранён/)).toBeVisible()
  const retried = page.waitForResponse((response) => response.url().endsWith('/api/v1/generations'))
  await button(page, 'Повторить').click()
  const result = await (await retried).json()
  expect(sent).toHaveLength(2)
  expect(sent[1]).toEqual(sent[0])
  expect(result.revision).toBe(2)
  await expect(page).toHaveURL(new RegExp(`/play/${result.versionId}$`))
  await page.unroute('**/api/v1/generations')

  await page.goto('/create')
  const secondBase = await generate(page, forestIdea, 'world')
  await page.goto(`/edit/${secondBase.versionId}`)
  await button(page, 'Собери маршрут').click()
  await button(page, 'Узор светлячков').click()
  const changed: Record<string, unknown>[] = []
  let abortOnce = true
  await page.route('**/api/v1/generations', async (route) => {
    if (route.request().method() !== 'POST') return route.continue()
    changed.push(route.request().postDataJSON() as Record<string, unknown>)
    if (abortOnce) {
      abortOnce = false
      await route.abort('failed')
      return
    }
    await route.continue()
  })
  await button(page, 'Подтвердить маршрут').click()
  await expect(button(page, 'Повторить')).toBeEnabled()
  await button(page, 'Подарок сове').click()
  const next = page.waitForResponse((response) => response.url().endsWith('/api/v1/generations'))
  await button(page, 'Подтвердить маршрут').click()
  await next
  expect(changed).toHaveLength(2)
  expect(changed[0]).toMatchObject({ edit: { type: 'route', moduleId: 'pattern' } })
  expect(changed[1]).toMatchObject({ edit: { type: 'route', moduleId: 'gift' } })
  expect(changed[1].requestId).not.toBe(changed[0].requestId)
})

test('409 открывает актуальную версию без автоматического повторного POST', async ({ page, context }) => {
  await login(page)
  const base = await generate(page, forestIdea, 'world')
  const second = await context.newPage()
  try {
    await page.goto(`/edit/${base.versionId}`)
    await second.goto(`/edit/${base.versionId}`)
    const newer = await assemble(second, 'pattern')
    expect(newer.revision).toBe(2)

    await button(page, 'Собери маршрут').click()
    await button(page, 'Лесная мастерская').click()
    let posts = 0
    let latestChecks = 0
    page.on('request', (request) => {
      if (request.method() === 'POST' && request.url().endsWith('/api/v1/generations')) posts++
      if (request.method() === 'GET' && request.url().endsWith(`/games/${base.gameId}/latest-draft`)) {
        latestChecks++
      }
    })
    await button(page, 'Подтвердить маршрут').click()
    await expect(page.getByText(/Маршрут не сохранён: игра уже изменилась/)).toBeVisible()
    await expect(button(page, 'Открыть актуальную версию')).toBeVisible()
    expect(posts).toBe(1)
    expect(latestChecks).toBe(1)
    await button(page, 'Открыть актуальную версию').click()
    await expect(page).toHaveURL(new RegExp(`/edit/${newer.versionId}$`))
    expect(posts).toBe(1)
    await expect(button(page, 'Собери маршрут')).toBeEnabled()
  } finally {
    await second.close()
  }
})
