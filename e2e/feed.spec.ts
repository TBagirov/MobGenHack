import { test, expect, type Page, type Route } from '@playwright/test'
import { randomUUID } from 'node:crypto'

type Card = {
  publicationId: string
  title: string
  nickname: string
  art: 'forest'
  hero: 'fox'
  revision: number
  publishedAt: string
}
const card = (n: number, title = `Игра ${n}`): Card => ({
  publicationId: randomUUID(),
  title,
  nickname: 'Тихий Лис',
  art: 'forest',
  hero: 'fox',
  revision: 1,
  publishedAt: '2026-12-13T00:00:00.000Z',
})

async function login(page: Page) {
  await page.goto('/')
  await page.getByRole('button', { name: 'Войти', exact: true }).click()
  await page.getByRole('link', { name: 'Лента' }).click()
}

/** Маршрут ленты управляется тестом: handler(route) вызывается на каждый запрос. */
async function mockFeed(page: Page, handler: (route: Route) => Promise<void> | void) {
  await page.route('**/api/v1/feed*', async (route) => handler(route))
}

test('пустая лента показывает состояние и кнопку создать', async ({ page }) => {
  await mockFeed(page, (route) => route.fulfill({ json: { items: [], nextCursor: null } }))
  await login(page)
  await expect(page.getByText('Здесь пока нет игр. Создай первую!')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Создать игру' })).toBeVisible()
})

test('отказ сети: понятная ошибка и повтор', async ({ page }) => {
  let failed = false
  await mockFeed(page, (route) => {
    if (!failed) {
      failed = true
      return route.abort('failed')
    }
    return route.fulfill({ json: { items: [card(1, 'Лесная сказка')], nextCursor: null } })
  })
  await login(page)
  await expect(page.getByText('Проверь связь и попробуй ещё раз.')).toBeVisible()
  await page.getByRole('button', { name: 'Повторить' }).click()
  await expect(page.getByText('Лесная сказка')).toBeVisible()
})

test('повтор идёт по упавшему запросу, а не по nextCursor', async ({ page }) => {
  const pageOne = [card(1, 'Первая страница'), card(2, 'Вторая карточка')]
  const pageTwo = card(99, 'Страница двадцать вторая')
  let refreshFailed = false
  await mockFeed(page, (route) => {
    const url = new URL(route.request().url())
    if (url.searchParams.has('cursor'))
      return route.fulfill({ json: { items: [pageTwo], nextCursor: null } })
    if (refreshFailed)
      return route.fulfill({ json: { items: [card(3, 'Новая первая страница')], nextCursor: null } })
    return route.fulfill({ json: { items: pageOne, nextCursor: 'cursor-2' } })
  })
  await login(page)
  await expect(page.getByText('Первая страница')).toBeVisible()
  // «Обновить» (замена, без курсора) падает
  await page.unroute('**/api/v1/feed*')
  await mockFeed(page, (route) => {
    const url = new URL(route.request().url())
    if (url.searchParams.has('cursor'))
      return route.fulfill({ json: { items: [pageTwo], nextCursor: null } })
    if (!refreshFailed) {
      refreshFailed = true
      return route.abort('failed')
    }
    return route.fulfill({ json: { items: [card(3, 'Новая первая страница')], nextCursor: null } })
  })
  await page.getByRole('button', { name: 'Обновить' }).click()
  await expect(page.getByText('Проверь связь и попробуй ещё раз.')).toBeVisible()
  await page.getByRole('button', { name: 'Повторить' }).click()
  await expect(page.getByText('Новая первая страница')).toBeVisible()
  await expect(page.getByText('Страница двадцать вторая')).toHaveCount(0)
  await expect(page.getByText('Первая страница', { exact: true })).toHaveCount(0)
})

test('обновление заменяет список, а не дописывает', async ({ page }) => {
  let current = [card(1, 'Старая игра')]
  await mockFeed(page, (route) => route.fulfill({ json: { items: current, nextCursor: null } }))
  await login(page)
  await expect(page.getByText('Старая игра')).toBeVisible()
  current = [card(2, 'Свежая игра')]
  await page.getByRole('button', { name: 'Обновить' }).click()
  await expect(page.getByText('Свежая игра')).toBeVisible()
  await expect(page.getByText('Старая игра')).toHaveCount(0)
})

test('21 карточка с одинаковым временем: две страницы без дублей', async ({ page }) => {
  const all = Array.from({ length: 21 }, (_, i) => card(i))
  const first = all.slice(0, 20)
  // дубль по publicationId, но с ДРУГИМ заголовком: дедуп по id отличает от дедупа по title
  const second = [all[20], { ...first[0], title: 'Тот же id, другой заголовок' }]
  const cursors: (string | null)[] = []
  await mockFeed(page, (route) => {
    const url = new URL(route.request().url())
    cursors.push(url.searchParams.get('cursor'))
    return url.searchParams.has('cursor')
      ? route.fulfill({ json: { items: second, nextCursor: null } })
      : route.fulfill({ json: { items: first, nextCursor: 'cursor-2' } })
  })
  await login(page)
  await expect(page.locator('.shelf article')).toHaveCount(20)
  await page.getByRole('button', { name: 'Показать ещё' }).click()
  await expect(page.locator('.shelf article')).toHaveCount(21)
  expect(cursors.at(-1)).toBe('cursor-2') // запрошен именно серверный курсор
  await expect(page.getByText('Тот же id, другой заголовок')).toHaveCount(0)
})

test('устаревший ответ отброшен: побеждает последний запрос', async ({ page }) => {
  let call = 0
  await mockFeed(page, async (route) => {
    call++
    if (call === 1) return route.fulfill({ json: { items: [card(1, 'Первая загрузка')], nextCursor: null } })
    if (call === 2) {
      // задержанный старый ответ
      await new Promise((r) => setTimeout(r, 1500))
      return route.fulfill({ json: { items: [card(2, 'Старый ответ')], nextCursor: null } })
    }
    return route.fulfill({ json: { items: [card(3, 'Новый ответ')], nextCursor: null } })
  })
  await login(page)
  await expect(page.getByText('Первая загрузка')).toBeVisible()
  await page.getByRole('button', { name: 'Обновить' }).click() // задержанный
  await page.getByRole('button', { name: 'Обновить' }).click() // быстрый
  await expect(page.getByText('Новый ответ')).toBeVisible()
  await page.waitForTimeout(2000) // дождаться доставки задержанного ответа
  await expect(page.getByText('Старый ответ')).toHaveCount(0)
  await expect(page.getByText('Новый ответ')).toBeVisible()
})

test('лента на 390 px без горизонтальной прокрутки', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await mockFeed(page, (route) => route.fulfill({ json: { items: [card(1)], nextCursor: null } }))
  await login(page)
  await expect(page.getByText('Игра 1')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
})