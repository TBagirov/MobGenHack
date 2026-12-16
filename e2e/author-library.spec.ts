import { randomUUID } from 'node:crypto'
import { expect, type Page, test } from '@playwright/test'

type Draft = {
  gameId: string
  versionId: string
  revision: number
  source: 'rules' | 'ollama'
  game: { title: string; schemaVersion: number; idea: Record<string, string> }
}

async function login(page: Page) {
  await page.goto('/')
  await page.getByRole('button', { name: 'Войти', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Придумай игру' })).toBeVisible()
}

async function api<T>(
  page: Page,
  path: string,
  method: 'GET' | 'POST' = 'GET',
  payload?: object,
): Promise<{ status: number; body: T }> {
  return page.evaluate(
    async ({ path, method, payload }) => {
      const response = await fetch(`/api/v1/${path}`, {
        method,
        headers: payload ? { 'Content-Type': 'application/json' } : {},
        body: payload ? JSON.stringify(payload) : undefined,
      })
      return {
        status: response.status,
        body: response.status === 204 ? null : await response.json(),
      }
    },
    { path, method, payload },
  )
}

async function createGame(page: Page, text = 'Лисёнок помогает совёнку вернуться в гнездо в лесу') {
  const parsed = await api<{ idea: Record<string, string> }>(page, 'ideas/parse', 'POST', {
    text,
  })
  const idea = parsed.body.idea
  const firstResponse = await api<Draft>(page, 'generations', 'POST', {
    idea,
    requestId: randomUUID(),
    mode: 'rules',
  })
  expect(firstResponse.status).toBe(200)
  const first = firstResponse.body
  const secondResponse = await api<Draft>(page, 'generations', 'POST', {
    idea: { ...idea, hero: 'owl', heroName: 'Сова' },
    baseVersionId: first.versionId,
    requestId: randomUUID(),
    mode: 'rules',
  })
  expect(secondResponse.status).toBe(200)
  const second = secondResponse.body
  const publication = await api<{ publicationId: string }>(page, 'publications', 'POST', {
    versionId: first.versionId,
  })
  expect(publication.status).toBe(200)
  return { idea, first, second }
}

test('автор видит ревизии, открывает старую и безопасно повторяет потерянный restore', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await login(page)
  const { first, second } = await createGame(page)
  let restorePosts = 0
  page.on('request', (request) => {
    if (request.method() === 'POST' && request.url().endsWith('/restore')) restorePosts++
  })

  await page.getByRole('link', { name: 'Мои игры' }).click()
  await expect(page).toHaveURL(/\/library$/)
  const gameLink = page.locator('.library-game').filter({ hasText: second.game.title })
  await expect(gameLink).toContainText('v2 · 2 ревизии')
  await gameLink.click()
  await expect(page).toHaveURL(new RegExp(`/library/${second.gameId}$`))
  await expect(page.locator('.revision-row')).toHaveCount(2)
  await expect(page.locator('.library-detail h2')).toBeFocused()

  const oldRow = page.locator('.revision-row').filter({ hasText: 'v1' })
  const currentRow = page.locator('.revision-row').filter({ hasText: 'v2' })
  await expect(oldRow.getByRole('link', { name: 'Изменить' })).toHaveCount(0)
  await expect(currentRow.getByRole('link', { name: 'Изменить' })).toHaveAttribute(
    'href',
    `/edit/${second.versionId}`,
  )

  await oldRow.getByRole('link', { name: 'Играть' }).click()
  await expect(page).toHaveURL(new RegExp(`/play/${first.versionId}$`))
  await expect(page.getByText('Это старая ревизия')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Изменить', exact: true })).toHaveCount(0)
  await expect(page.getByText(/Шаг 1 из 3 · v1/)).toBeVisible()

  await page.goto(`/library/${second.gameId}`)
  await expect(page.locator('.revision-row')).toHaveCount(2)
  await page
    .locator('.revision-row')
    .filter({ hasText: 'v1' })
    .getByRole('button', { name: 'Восстановить' })
    .click()
  await expect(page.getByText(/v1 станет новой версией v3/)).toBeVisible()
  await page.getByRole('button', { name: 'Отменить' }).click()
  await expect(page.getByText(/станет новой версией/)).toHaveCount(0)
  expect(restorePosts).toBe(0)

  let dropResponse = true
  await page.route('**/api/v1/library/versions/*/restore', async (route) => {
    if (dropResponse) {
      dropResponse = false
      await route.fetch()
      await route.abort('failed')
      return
    }
    await route.continue()
  })
  await page
    .locator('.revision-row')
    .filter({ hasText: 'v1' })
    .getByRole('button', { name: 'Восстановить' })
    .click()
  await page.getByRole('button', { name: 'Подтвердить восстановление' }).click()
  await expect(page.getByText('Проверь связь и попробуй ещё раз.')).toBeVisible()
  await expect(page.getByText(/Восстановление не завершено/)).toBeVisible()

  const replay = page.waitForResponse(
    (response) => response.url().endsWith('/restore') && response.status() === 200,
  )
  await page.getByRole('button', { name: 'Повторить', exact: true }).click()
  const restored = (await (await replay).json()) as Draft
  expect(restored.revision).toBe(3)
  await expect(page.getByRole('status').filter({ hasText: 'Версия v3 создана' })).toBeVisible()
  await expect(page.locator('.revision-row')).toHaveCount(3)
  await expect(page.locator('.revision-row').first()).toContainText('v3')
  await expect(page.locator('.revision-row').first()).toContainText('Черновик')
  expect(restorePosts).toBe(2)

  await page.getByRole('link', { name: 'К списку' }).click()
  await expect(page.locator('.library-game')).toContainText('v3 · 3 ревизии')
  await page.locator('.library-game').click()
  await page.locator('.revision-row').first().getByRole('link', { name: 'Играть' }).click()
  await expect(page).toHaveURL(new RegExp(`/play/${restored.versionId}$`))
  await expect(page.getByText(/Шаг 1 из 3 · v3/)).toBeVisible()
})

test('маршрут, библиотека и восстановление работают в одном цикле ревизий', async ({ page }) => {
  test.setTimeout(60_000)
  await login(page)
  const forestIdea = {
    themeId: 'forest',
    world: 'Лес',
    hero: 'fox',
    heroName: 'Лисёнок',
    goal: 'find',
    mission: 'Найти искры',
  }
  const created = await api<Draft>(page, 'generations', 'POST', {
    idea: forestIdea,
    requestId: randomUUID(),
    mode: 'rules',
    format: 'world',
  })
  expect(created.status).toBe(200)
  const first = created.body
  const publishedResponse = await api<{
    publicationId: string
    publishedAt: string
    game: unknown
  }>(page, 'publications', 'POST', { versionId: first.versionId })
  expect(publishedResponse.status).toBe(200)
  const publication = publishedResponse.body

  await page.goto(`/edit/${first.versionId}`)
  await expect(page.getByRole('heading', { name: 'Изменить игру' })).toBeVisible()
  await page.getByRole('button', { name: 'Собери маршрут', exact: true }).click()
  await page.getByRole('button', { name: 'Узор светлячков', exact: true }).click()
  const routeResponse = page.waitForResponse(
    (response) =>
      response.url().endsWith('/api/v1/generations') &&
      response.request().method() === 'POST',
  )
  await page.getByRole('button', { name: 'Подтвердить маршрут', exact: true }).click()
  const generated = await routeResponse
  expect(generated.status()).toBe(200)
  const second = (await generated.json()) as Draft
  expect(second).toMatchObject({ gameId: first.gameId, revision: 2 })
  expect(second.versionId).not.toBe(first.versionId)
  await expect(page).toHaveURL(new RegExp(`/play/${second.versionId}$`))

  await page.goto(`/edit/${second.versionId}`)
  await expect(page.getByRole('heading', { name: 'Изменить игру' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Собери маршрут', exact: true })).toBeEnabled()

  await page.goto('/library')
  const gameLink = page.locator('.library-game').filter({ hasText: second.game.title })
  await expect(gameLink).toContainText('v2 · 2 ревизии')
  await gameLink.click()
  await expect(page.locator('.revision-row')).toHaveCount(2)
  const oldRow = page.locator('.revision-row').filter({ hasText: 'v1' })
  await expect(oldRow).toContainText('Опубликовано')
  await oldRow.getByRole('button', { name: 'Восстановить' }).click()
  await expect(page.getByText(/v1 станет новой версией v3/)).toBeVisible()
  const restoreResponse = page.waitForResponse(
    (response) => response.url().endsWith('/restore') && response.request().method() === 'POST',
  )
  await page.getByRole('button', { name: 'Подтвердить восстановление' }).click()
  const restoredPayload = await restoreResponse
  expect(restoredPayload.status()).toBe(200)
  const restored = (await restoredPayload.json()) as Draft
  expect(restored).toMatchObject({ gameId: first.gameId, revision: 3 })
  await expect(page.locator('.revision-row')).toHaveCount(3)
  await expect(page.locator('.revision-row').first()).toContainText('v3')
  await expect(page.locator('.revision-row').filter({ hasText: 'v1' })).toContainText(
    'Опубликовано',
  )
  await expect(page.locator('.revision-row').filter({ hasText: 'v2' })).toContainText(
    'Черновик',
  )

  const publicationAfterRestore = await api<{ game: unknown }>(
    page,
    `publications/${publication.publicationId}`,
  )
  expect(publicationAfterRestore.status).toBe(200)
  expect(publicationAfterRestore.body.game).toEqual(first.game)

  await page.locator('.revision-row').first().getByRole('link', { name: 'Играть' }).click()
  await expect(page).toHaveURL(new RegExp(`/play/${restored.versionId}$`))
  await expect(page.getByRole('heading', { name: 'Поговори с совой' })).toBeVisible()

  await page.goto(`/edit/${second.versionId}`)
  await expect(page.getByRole('heading', { name: 'Это старая ревизия' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Собери маршрут', exact: true })).toHaveCount(0)

  await page.goto(`/edit/${restored.versionId}`)
  await expect(page.getByRole('heading', { name: 'Изменить игру' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Собери маршрут', exact: true })).toBeEnabled()
})

test('текущая студия открывается, а старые play и edit не монтируют редактор и не запускают генерацию', async ({
  page,
}) => {
  await login(page)
  const { first, second } = await createGame(page)
  let generations = 0
  page.on('request', (request) => {
    if (request.method() === 'POST' && request.url().endsWith('/generations')) generations++
  })

  await page.goto(`/library/${second.gameId}`)
  await page
    .locator('.revision-row')
    .filter({ hasText: 'v2' })
    .getByRole('link', { name: 'Изменить' })
    .click()
  await expect(page).toHaveURL(new RegExp(`/edit/${second.versionId}$`))
  await expect(page.getByRole('heading', { name: 'Изменить игру' })).toBeVisible()
  expect(generations).toBe(0)

  await page.goto(`/edit/${first.versionId}`)
  await expect(page.getByRole('heading', { name: 'Это старая ревизия' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Изменить игру' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Создать новую версию' })).toHaveCount(0)
  expect(generations).toBe(0)

  await page.goto(`/play/${first.versionId}`)
  await expect(page.getByText('Это старая ревизия')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Изменить', exact: true })).toHaveCount(0)
  await expect(page.getByText(/Шаг 1 из 3 · v1/)).toBeVisible()
})

test('поздний ответ ранее выбранной игры не перерисовывает актуальную деталь', async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 900 })
  await login(page)
  const firstId = '30a63741-2c6e-4c70-9b23-7c6d9f7b6f09'
  const secondId = 'c390eb02-b4d7-4c21-9add-0dfc102ab314'
  const list = {
    items: [
      {
        gameId: firstId,
        title: 'Первая игра',
        art: 'forest',
        hero: 'fox',
        latestRevision: 1,
        revisionCount: 1,
      },
      {
        gameId: secondId,
        title: 'Вторая игра',
        art: 'ocean',
        hero: 'cat',
        latestRevision: 1,
        revisionCount: 1,
      },
    ],
  }
  const detail = (item: (typeof list.items)[number]) => ({ ...item, revisions: [] })
  await page.route('**/api/v1/library**', async (route) => {
    const path = new URL(route.request().url()).pathname
    if (path === '/api/v1/library') return route.fulfill({ json: list })
    if (path.endsWith(firstId)) {
      await new Promise((resolve) => setTimeout(resolve, 1000))
      return route.fulfill({ json: detail(list.items[0]) })
    }
    return route.fulfill({ json: detail(list.items[1]) })
  })
  await page.goto('/library')
  await page.getByRole('link', { name: /Первая игра/ }).click()
  await page.getByRole('link', { name: /Вторая игра/ }).click()
  await expect(page.locator('.library-detail h2')).toHaveText('Вторая игра')
  await expect(page).toHaveURL(new RegExp(`/library/${secondId}$`))
  await page.waitForTimeout(1200)
  await expect(page.locator('.library-detail h2')).toHaveText('Вторая игра')
  await expect(page).toHaveURL(new RegExp(`/library/${secondId}$`))
})

test('поздний успешный restore игры A не меняет выбранную деталь B', async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 900 })
  await login(page)
  const a = await createGame(page)
  const b = await createGame(page, 'Кот ищет жемчужину в океане')
  let aDetailRequests = 0
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname
    if (request.method() === 'GET' && path === `/api/v1/library/${a.second.gameId}`)
      aDetailRequests++
  })
  await page.goto(`/library/${a.second.gameId}`)
  await expect(page.locator('.revision-row')).toHaveCount(2)

  let releaseRestore!: () => void
  let restoreStarted!: () => void
  const release = new Promise<void>((resolve) => {
    releaseRestore = resolve
  })
  const started = new Promise<void>((resolve) => {
    restoreStarted = resolve
  })
  await page.route('**/api/v1/library/versions/*/restore', async (route) => {
    restoreStarted()
    await release
    await route.continue()
  })

  await page
    .locator('.revision-row')
    .filter({ hasText: 'v1' })
    .getByRole('button', { name: 'Восстановить' })
    .click()
  await page.getByRole('button', { name: 'Подтвердить восстановление' }).click()
  await started
  const detailRequestsBefore = aDetailRequests

  await page.getByRole('link', { name: new RegExp(b.second.game.title) }).click()
  await expect(page).toHaveURL(new RegExp(`/library/${b.second.gameId}$`))
  await expect(page.locator('.library-detail h2')).toHaveText(b.second.game.title)
  await expect(page.locator('.revision-row')).toHaveCount(2)

  const restored = page.waitForResponse(
    (response) => response.url().endsWith('/restore') && response.status() === 200,
  )
  const listRefreshed = page.waitForResponse(
    (response) =>
      response.request().method() === 'GET' &&
      new URL(response.url()).pathname === '/api/v1/library',
  )
  releaseRestore()
  const [restoreResponse, listResponse] = await Promise.all([restored, listRefreshed])
  expect(restoreResponse.status()).toBe(200)
  await listResponse.finished()

  expect(aDetailRequests).toBe(detailRequestsBefore)
  await expect(page).toHaveURL(new RegExp(`/library/${b.second.gameId}$`))
  await expect(page.locator('.library-detail h2')).toHaveText(b.second.game.title)
  await expect(page.locator('.revision-row')).toHaveCount(2)
  await expect(page.locator('.revision-row').filter({ hasText: 'v3' })).toHaveCount(0)
  await expect(page.getByText(/Версия v3 создана/)).toHaveCount(0)
})

test('поздний 409 для restore игры A не запускает её перечитывание после перехода на B', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1200, height: 900 })
  await login(page)
  const a = await createGame(page)
  const b = await createGame(page, 'Кот ищет жемчужину в океане')
  let aDetailRequests = 0
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname
    if (request.method() === 'GET' && path === `/api/v1/library/${a.second.gameId}`)
      aDetailRequests++
  })
  await page.goto(`/library/${a.second.gameId}`)
  await expect(page.locator('.revision-row')).toHaveCount(2)

  const changed = await api<Draft>(page, 'generations', 'POST', {
    idea: a.idea,
    baseVersionId: a.second.versionId,
    requestId: randomUUID(),
    mode: 'rules',
  })
  expect(changed.status).toBe(200)

  let releaseRestore!: () => void
  let restoreStarted!: () => void
  const release = new Promise<void>((resolve) => {
    releaseRestore = resolve
  })
  const started = new Promise<void>((resolve) => {
    restoreStarted = resolve
  })
  await page.route('**/api/v1/library/versions/*/restore', async (route) => {
    restoreStarted()
    await release
    await route.continue()
  })

  await page
    .locator('.revision-row')
    .filter({ hasText: 'v1' })
    .getByRole('button', { name: 'Восстановить' })
    .click()
  await page.getByRole('button', { name: 'Подтвердить восстановление' }).click()
  await started
  const detailRequestsBefore = aDetailRequests

  await page.getByRole('link', { name: new RegExp(b.second.game.title) }).click()
  await expect(page).toHaveURL(new RegExp(`/library/${b.second.gameId}$`))
  await expect(page.locator('.library-detail h2')).toHaveText(b.second.game.title)

  const conflicted = page.waitForResponse(
    (response) => response.url().endsWith('/restore') && response.status() === 409,
  )
  const listRefreshed = page.waitForResponse(
    (response) =>
      response.request().method() === 'GET' &&
      new URL(response.url()).pathname === '/api/v1/library',
  )
  releaseRestore()
  const [restoreResponse, listResponse] = await Promise.all([conflicted, listRefreshed])
  expect(restoreResponse.status()).toBe(409)
  await listResponse.finished()

  expect(aDetailRequests).toBe(detailRequestsBefore)
  await expect(page).toHaveURL(new RegExp(`/library/${b.second.gameId}$`))
  await expect(page.locator('.library-detail h2')).toHaveText(b.second.game.title)
  await expect(page.locator('.revision-row')).toHaveCount(2)
  await expect(page.getByText('Игра уже изменилась. Показываем актуальные версии.')).toHaveCount(0)
  await expect(
    page.locator('.revision-row').filter({ hasText: 'v1' }).getByRole('button', {
      name: 'Восстановить',
    }),
  ).toBeEnabled()
})

test('409 после внешнего изменения перечитывает список и ревизии без локальной подмены', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1200, height: 900 })
  await login(page)
  const { idea, second } = await createGame(page)
  await page.goto(`/library/${second.gameId}`)
  await expect(page.locator('.revision-row')).toHaveCount(2)

  const third = await api<Draft>(page, 'generations', 'POST', {
    idea,
    baseVersionId: second.versionId,
    requestId: randomUUID(),
    mode: 'rules',
  })
  expect(third.status).toBe(200)

  await page
    .locator('.revision-row')
    .filter({ hasText: 'v1' })
    .getByRole('button', { name: 'Восстановить' })
    .click()
  await page.getByRole('button', { name: 'Подтвердить восстановление' }).click()
  await expect(page.getByText('Игра уже изменилась. Показываем актуальные версии.')).toBeVisible()
  await expect(page.locator('.revision-row')).toHaveCount(3)
  await expect(page.locator('.revision-row').first()).toContainText('v3')
  await expect(page.locator('.library-game')).toContainText('v3 · 3 ревизии')
})

test('429 сохраняет pending restore и повторяет тот же requestId', async ({ page }) => {
  await login(page)
  const { first, second } = await createGame(page)
  await page.goto(`/library/${second.gameId}`)
  const bodies: { requestId: string; expectedLatestRevision: number }[] = []
  let limited = true
  await page.route('**/api/v1/library/versions/*/restore', async (route) => {
    bodies.push(route.request().postDataJSON())
    if (limited) {
      limited = false
      return route.fulfill({
        status: 429,
        headers: { 'Retry-After': '12' },
        json: { code: 'LIMIT', requestId: randomUUID(), retryAfterSec: 12 },
      })
    }
    await route.continue()
  })
  await page
    .locator('.revision-row')
    .filter({ hasText: 'v1' })
    .getByRole('button', { name: 'Восстановить' })
    .click()
  await page.getByRole('button', { name: 'Подтвердить восстановление' }).click()
  await expect(page.getByText('Подожди ещё 12 с и попробуй снова.')).toBeVisible()
  await expect(page.getByText(/Восстановление не завершено/)).toBeVisible()
  expect(bodies).toHaveLength(1)

  const replay = page.waitForResponse(
    (response) => response.url().endsWith('/restore') && response.status() === 200,
  )
  await page.getByRole('button', { name: 'Повторить', exact: true }).click()
  const restored = (await (await replay).json()) as Draft
  expect(restored.versionId).not.toBe(first.versionId)
  expect(bodies).toHaveLength(2)
  expect(bodies[1].requestId).toBe(bodies[0].requestId)
  expect(bodies[1].expectedLatestRevision).toBe(bodies[0].expectedLatestRevision)
  await expect(page.locator('.revision-row')).toHaveCount(3)
})

test('после restore успех остаётся отдельно от ошибок и повторов чтения двух панелей', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1200, height: 900 })
  await login(page)
  const { second } = await createGame(page)
  await page.goto(`/library/${second.gameId}`)
  await expect(page.locator('.revision-row')).toHaveCount(2)

  let failList = true
  let failDetail = true
  let restorePosts = 0
  await page.route('**/api/v1/library**', async (route) => {
    const request = route.request()
    const path = new URL(request.url()).pathname
    if (request.method() === 'POST' && path.endsWith('/restore')) {
      restorePosts++
      return route.continue()
    }
    if (request.method() === 'GET' && path === '/api/v1/library') {
      if (failList) {
        failList = false
        return route.abort('failed')
      }
      return route.continue()
    }
    if (request.method() === 'GET' && path === `/api/v1/library/${second.gameId}`) {
      if (failDetail) {
        failDetail = false
        return route.abort('failed')
      }
      return route.continue()
    }
    await route.continue()
  })

  await page
    .locator('.revision-row')
    .filter({ hasText: 'v1' })
    .getByRole('button', { name: 'Восстановить' })
    .click()
  await page.getByRole('button', { name: 'Подтвердить восстановление' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Версия v3 создана' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Повторить чтение списка' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Повторить чтение ревизий' })).toBeVisible()

  await page.getByRole('button', { name: 'Повторить чтение ревизий' }).click()
  await expect(page.locator('.revision-row')).toHaveCount(3)
  await expect(page.getByRole('status').filter({ hasText: 'Версия v3 создана' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Повторить чтение списка' })).toBeVisible()
  expect(restorePosts).toBe(1)

  await page.getByRole('button', { name: 'Повторить чтение списка' }).click()
  await expect(page.locator('.library-game')).toContainText('v3 · 3 ревизии')
  await expect(page.getByRole('status').filter({ hasText: 'Версия v3 создана' })).toBeVisible()
  expect(restorePosts).toBe(1)
})

test('свежий профиль не видит игру другого автора и получает безопасный 404', async ({
  page,
  browser,
  baseURL,
}) => {
  await login(page)
  const { second } = await createGame(page)
  const guest = await browser.newPage({ baseURL })
  try {
    await login(guest)
    await guest.getByRole('link', { name: 'Мои игры' }).click()
    await expect(guest.getByText('Пока нет игр')).toBeVisible()
    await guest.goto(`/library/${second.gameId}`)
    await expect(guest.getByRole('heading', { name: 'Игра недоступна' })).toBeVisible()
    await expect(guest.getByRole('link', { name: 'К списку игр' })).toBeVisible()
    await expect(guest.locator('.revision-row')).toHaveCount(0)
  } finally {
    await guest.close()
  }
})
