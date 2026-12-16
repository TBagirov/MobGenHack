import { test, expect, type BrowserContext, type Locator, type Page } from '@playwright/test'
import { randomUUID } from 'node:crypto'

type ShareMode = 'success' | 'abort' | 'error' | 'missing'
type FlagMode = 'yes' | 'no' | 'missing'
type ClipboardMode = 'success' | 'error' | 'missing'
type Behavior = {
  shareMode: ShareMode
  canShareMode: FlagMode
  clipboardMode: ClipboardMode
  delay: number
}
type StubState = Behavior & {
  calls: { share: number; canShare: number; clipboard: number }
  sharePayloads: { title: string; text: string; url: string }[]
  clipboardTexts: string[]
}
type StubWindow = Window & { __shareTest: StubState }
type Published = {
  publicationId: string
  versionId: string
  title: string
  nickname: string
  url: string
}

async function login(page: Page) {
  await page.goto('/')
  await page.getByRole('button', { name: 'Войти', exact: true }).click()
  await expect(page).toHaveURL(/\/create$/)
}

function requiredBaseURL(baseURL: string | undefined) {
  if (!baseURL) throw new Error('В playwright.config.ts должен быть задан baseURL')
  return baseURL
}

async function createPublication(
  context: BrowserContext,
  baseURL: string,
  phrase: string,
  format?: 'world' | 'book',
): Promise<Published> {
  const base = new URL(baseURL)
  const endpoint = (path: string) => new URL(path, base).toString()
  const parsed = await context.request.post(endpoint('/api/v1/ideas/parse'), {
    data: { text: phrase },
  })
  expect(parsed.status(), await parsed.text()).toBe(200)
  const { idea } = await parsed.json()
  const generated = await context.request.post(endpoint('/api/v1/generations'), {
    data: { idea, requestId: randomUUID(), mode: 'rules', ...(format ? { format } : {}) },
  })
  expect(generated.status(), await generated.text()).toBe(200)
  const draft = await generated.json()
  const published = await context.request.post(endpoint('/api/v1/publications'), {
    data: { versionId: draft.versionId },
  })
  expect(published.status(), await published.text()).toBe(200)
  const publication = await published.json()
  return {
    publicationId: publication.publicationId,
    versionId: draft.versionId,
    title: publication.title,
    nickname: publication.nickname,
    url: new URL(`/p/${publication.publicationId}`, base).toString(),
  }
}

async function installStub(page: Page, initial: Partial<Behavior> = {}) {
  await page.addInitScript((overrides: Partial<Behavior>) => {
    const state = {
      shareMode: 'missing',
      canShareMode: 'missing',
      clipboardMode: 'missing',
      delay: 0,
      ...overrides,
      calls: { share: 0, canShare: 0, clipboard: 0 },
      sharePayloads: [],
      clipboardTexts: [],
    } as StubState
    Object.defineProperty(window, '__shareTest', { configurable: true, value: state })

    const reject = (mode: ShareMode) =>
      new DOMException(
        mode === 'abort' ? 'cancelled' : 'denied',
        mode === 'abort' ? 'AbortError' : 'NotAllowedError',
      )
    const share = (data: { title: string; text: string; url: string }) => {
      state.calls.share += 1
      state.sharePayloads.push(data)
      const settle = () =>
        state.shareMode === 'success'
          ? Promise.resolve()
          : Promise.reject(reject(state.shareMode))
      if (!state.delay) return settle()
      return new Promise<void>((resolve, rejectResult) => {
        window.setTimeout(() => {
          if (state.shareMode === 'success') resolve()
          else rejectResult(reject(state.shareMode))
        }, state.delay)
      })
    }
    const canShare = () => {
      state.calls.canShare += 1
      return state.canShareMode === 'yes'
    }
    const clipboard = {
      writeText: (text: string) => {
        state.calls.clipboard += 1
        state.clipboardTexts.push(text)
        return state.clipboardMode === 'success'
          ? Promise.resolve()
          : Promise.reject(reject('error'))
      },
    }

    Object.defineProperty(navigator, 'share', {
      configurable: true,
      get: () => (state.shareMode === 'missing' ? undefined : share),
    })
    Object.defineProperty(navigator, 'canShare', {
      configurable: true,
      get: () => (state.canShareMode === 'missing' ? undefined : canShare),
    })
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      get: () => (state.clipboardMode === 'missing' ? undefined : clipboard),
    })
  }, initial)
}

async function configure(page: Page, behavior: Partial<Behavior>) {
  await page.evaluate((patch) => Object.assign((window as unknown as StubWindow).__shareTest, patch), behavior)
}

async function stubState(page: Page) {
  return page.evaluate(() => {
    const state = (window as unknown as StubWindow).__shareTest
    return {
      calls: { ...state.calls },
      sharePayloads: [...state.sharePayloads],
      clipboardTexts: [...state.clipboardTexts],
    }
  })
}

async function openStubPage(
  context: BrowserContext,
  url: string,
  behavior: Partial<Behavior> = {},
) {
  const page = await context.newPage()
  await installStub(page, behavior)
  await page.goto(url)
  await expect(page.getByRole('button', { name: 'Поделиться', exact: true })).toBeVisible()
  return page
}

function shareButton(page: Page | Locator) {
  return page.getByRole('button', { name: 'Поделиться', exact: true })
}

test('Web Share: успех, AbortError и полный ручной fallback без ложного успеха', async ({
  page,
  context,
  baseURL,
}) => {
  await login(page)
  const base = requiredBaseURL(baseURL)
  const published = await createPublication(
    context,
    base,
    'Робот ищет звёздную карту в космосе',
  )
  const sharePage = await openStubPage(context, published.url, {
    shareMode: 'success',
    canShareMode: 'yes',
    clipboardMode: 'success',
  })
  let requests = 0
  sharePage.on('request', () => requests++)
  const button = shareButton(sharePage)
  const status = sharePage.locator('.share-status')
  const urlField = sharePage.getByRole('textbox', { name: 'Ссылка на игру' })

  await expect(status).toHaveText('')
  await button.click()
  await expect(status).toHaveText('Ссылка передана')
  await expect(urlField).toHaveCount(0)
  expect(await stubState(sharePage)).toEqual({
    calls: { share: 1, canShare: 1, clipboard: 0 },
    sharePayloads: [
      {
        title: published.title,
        text: `Пройди приключение «${published.title}» от ${published.nickname} в «Искре».`,
        url: published.url,
      },
    ],
    clipboardTexts: [],
  })

  await configure(sharePage, { shareMode: 'abort', canShareMode: 'yes', clipboardMode: 'error' })
  await button.click()
  await expect(status).toHaveText('Системное меню не завершило отправку')
  await expect(urlField).toHaveValue(published.url)
  const copy = sharePage.getByRole('button', { name: 'Скопировать ссылку', exact: true })
  await expect(copy).toBeVisible()
  expect((await stubState(sharePage)).calls.clipboard).toBe(0)

  await copy.click()
  await expect(status).toHaveText('Скопируйте ссылку вручную')
  await expect(urlField).toBeFocused()
  expect(
    await urlField.evaluate((input: HTMLInputElement) => ({
      start: input.selectionStart,
      end: input.selectionEnd,
      length: input.value.length,
    })),
  ).toEqual({ start: 0, end: published.url.length, length: published.url.length })

  await configure(sharePage, { shareMode: 'success', clipboardMode: 'success' })
  await button.click()
  await expect(status).toHaveText('Ссылка передана')
  await expect(urlField).toHaveCount(0)

  await configure(sharePage, { shareMode: 'abort', clipboardMode: 'success' })
  await button.click()
  await expect(status).toHaveText('Системное меню не завершило отправку')
  await expect(urlField).toBeVisible()
  const beforeCopy = requests
  await copy.click()
  await expect(status).toHaveText('Ссылка скопирована')
  await expect(urlField).toHaveCount(0)
  expect(requests).toBe(beforeCopy)
  expect((await stubState(sharePage)).clipboardTexts).toEqual([
    published.url,
    published.url,
  ])
})

test('canShare=false и отсутствующий Web Share ведут к Clipboard; без Clipboard открывается ручное поле', async ({
  page,
  context,
  baseURL,
}) => {
  await login(page)
  const base = requiredBaseURL(baseURL)
  const published = await createPublication(
    context,
    base,
    'Робот ищет звёздную карту в космосе',
  )
  const sharePage = await openStubPage(context, published.url, {
    shareMode: 'success',
    canShareMode: 'no',
    clipboardMode: 'success',
  })
  const button = shareButton(sharePage)
  const status = sharePage.locator('.share-status')
  const urlField = sharePage.getByRole('textbox', { name: 'Ссылка на игру' })

  await button.click()
  await expect(status).toHaveText('Ссылка скопирована')
  expect(await stubState(sharePage)).toMatchObject({
    calls: { share: 0, canShare: 1, clipboard: 1 },
    clipboardTexts: [published.url],
  })

  await configure(sharePage, { canShareMode: 'missing', shareMode: 'success' })
  await button.click()
  await expect(status).toHaveText('Ссылка передана')
  expect((await stubState(sharePage)).calls).toMatchObject({ share: 1, canShare: 1 })

  await configure(sharePage, { shareMode: 'missing', clipboardMode: 'success' })
  await button.click()
  await expect(status).toHaveText('Ссылка скопирована')
  expect((await stubState(sharePage)).calls.clipboard).toBe(2)

  await configure(sharePage, { shareMode: 'missing', clipboardMode: 'missing' })
  await button.click()
  await expect(status).toHaveText('Скопируйте ссылку вручную')
  await expect(urlField).toBeVisible()
  await expect(urlField).toBeFocused()
  await expect(urlField).toBeEditable({ editable: false })
})

test('busy блокирует двойной клик и Space, сохраняет фокус и разрешает повтор после завершения', async ({
  page,
  context,
  baseURL,
}) => {
  await login(page)
  const base = requiredBaseURL(baseURL)
  const published = await createPublication(
    context,
    base,
    'Робот ищет звёздную карту в космосе',
  )
  const sharePage = await openStubPage(context, published.url, {
    shareMode: 'success',
    canShareMode: 'yes',
    clipboardMode: 'success',
    delay: 250,
  })
  const button = shareButton(sharePage)
  const status = sharePage.locator('.share-status')
  await expect(status).toHaveAttribute('aria-live', 'polite')
  await button.focus()
  await sharePage.evaluate(() => {
    const current = document.querySelector('button[aria-busy]') as HTMLButtonElement
    current.click()
    current.click()
  })
  await sharePage.keyboard.press('Space')
  await expect(status).toHaveText('Ссылка передана', { timeout: 3000 })
  expect((await stubState(sharePage)).calls.share).toBe(1)
  await expect(button).toBeFocused()

  await configure(sharePage, { delay: 0 })
  await button.click()
  await expect.poll(async () => (await stubState(sharePage)).calls.share).toBe(2)
  await expect(status).toHaveText('Ссылка передана')
})

test('Поделиться есть только у загруженной публикации, а данные загрузки и ошибки не дают неполную ссылку', async ({
  page,
  context,
  baseURL,
}) => {
  await login(page)
  const base = requiredBaseURL(baseURL)
  const published = await createPublication(
    context,
    base,
    'Робот ищет звёздную карту в космосе',
  )
  await page.goto(new URL(`/play/${published.versionId}`, base).toString())
  await expect(page.getByText(/Шаг 1 из 3/)).toBeVisible()
  await expect(shareButton(page)).toHaveCount(0)

  await page.goto(new URL(`/edit/${published.versionId}`, base).toString())
  await expect(page.getByRole('heading', { name: 'Изменить игру' })).toBeVisible()
  await expect(shareButton(page)).toHaveCount(0)

  const loading = await context.newPage()
  let release!: () => void
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  await loading.route(`**/api/v1/publications/${published.publicationId}`, async (route) => {
    await gate
    await route.continue()
  })
  const opening = loading.goto(published.url)
  await expect(loading.getByText('Открываем игру…')).toBeVisible()
  await expect(shareButton(loading)).toHaveCount(0)
  release()
  await opening
  await expect(shareButton(loading)).toBeVisible()
  await loading.close()

  const failed = await context.newPage()
  await failed.route('**/api/v1/publications/**', (route) => route.abort('failed'))
  await failed.goto(published.url)
  await expect(failed.getByRole('alert')).toBeVisible()
  await expect(shareButton(failed)).toHaveCount(0)
  await failed.close()
})

test('кнопка доступна во всех форматах и не создаёт горизонтального overflow с ручным fallback', async ({
  page,
  context,
  baseURL,
}) => {
  await login(page)
  const base = requiredBaseURL(baseURL)
  const cases = [
    await createPublication(context, base, 'Робот ищет звёздную карту в космосе'),
    await createPublication(context, base, 'Лисёнок строит мостик в лесу'),
    await createPublication(
      context,
      base,
      'Кот помогает китёнку в океане',
      'world',
    ),
  ]
  for (const published of cases) {
    const sharePage = await openStubPage(context, published.url, {
      shareMode: 'abort',
      canShareMode: 'yes',
      clipboardMode: 'error',
    })
    await sharePage.setViewportSize({ width: 390, height: 844 })
    const share = sharePage.locator('.share-action')
    const button = shareButton(sharePage)
    await button.click()
    await expect(sharePage.getByRole('textbox', { name: 'Ссылка на игру' })).toBeVisible()
    for (const width of [320, 390, 768]) {
      await sharePage.setViewportSize({ width, height: 844 })
      await expect(sharePage.locator('body')).toHaveJSProperty('scrollWidth', width)
      const shareBox = await share.boundingBox()
      expect(shareBox).not.toBeNull()
      if (!shareBox) throw new Error('Блок «Поделиться» не отрисован')
      expect(shareBox.x).toBeGreaterThanOrEqual(0)
      expect(shareBox.x + shareBox.width).toBeLessThanOrEqual(width + 0.5)
      const buttonBox = await button.boundingBox()
      expect(buttonBox).not.toBeNull()
      if (!buttonBox) throw new Error('Кнопка «Поделиться» не отрисована')
      expect(buttonBox.height).toBeGreaterThanOrEqual(48)
      if (process.env.ISKRA_SCREENSHOTS)
        await sharePage.screenshot({
          path: `test-results/share-${published.publicationId.slice(0, 8)}-${width}.png`,
          fullPage: true,
        })
    }
    await sharePage.close()
  }
})
