import { test, expect, chromium, type Page } from '@playwright/test'
import { resolve } from 'node:path'
const press = (p: Page, name: string) => p.getByRole('button', { name, exact: true }).click()

test('отмена, сворачивание и отказ разрешения сохраняют доступ к форме', async ({ baseURL }) => {
  const browser = await chromium.launch({
    args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'],
  })
  try {
    const page = await browser.newPage({
      baseURL,
      permissions: ['microphone'],
      viewport: { width: 360, height: 800 },
    })
    await page.route('**/api/v1/catalog', async (route) => {
      const res = await route.fetch()
      await route.fulfill({ response: res, json: { ...(await res.json()), voiceEnabled: true } })
    })
    const requests: string[] = []
    page.on('request', (req) => {
      if (req.url().endsWith('/voice')) requests.push(req.url())
    })
    await page.goto('/')
    await page.evaluate(() => {
      const { mediaDevices } = navigator
      const capture = mediaDevices.getUserMedia.bind(mediaDevices)
      mediaDevices.getUserMedia = async (options) => {
        const stream = await capture(options)
        const [track] = stream.getAudioTracks()
        const stop = track.stop.bind(track)
        track.stop = () => {
          stop()
          document.body.dataset.microphone = track.readyState
        }
        document.body.dataset.microphone = track.readyState
        return stream
      }
    })
    await page.getByRole('button', { name: 'Войти' }).click()
    await page.getByRole('button', { name: 'Старые игры' }).click()
    await page.getByText('Сказать идею').click()
    await expect(page.getByText(/Слушаю/)).toBeVisible()
    await page.getByText('Отменить').click()
    await expect(page.locator('body')).toHaveAttribute('data-microphone', 'ended')
    await page.getByText('Сказать идею').click()
    await expect(page.getByText(/Слушаю/)).toBeVisible()
    await expect(page.locator('body')).toHaveAttribute('data-microphone', 'live')
    await page.evaluate(() => {
      const state = Object.getOwnPropertyDescriptor(document, 'visibilityState')
      Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' })
      document.dispatchEvent(new Event('visibilitychange'))
      if (state) Object.defineProperty(document, 'visibilityState', state)
      else Reflect.deleteProperty(document, 'visibilityState')
    })
    await expect(page.getByRole('alert')).toContainText('Запись остановлена')
    await expect(page.locator('body')).toHaveAttribute('data-microphone', 'ended')
    await page.evaluate(() => {
      Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {
        value: () => Promise.reject(new DOMException('Denied', 'NotAllowedError')),
      })
    })
    await page.getByText('Сказать идею').click()
    await expect(page.getByRole('alert')).toContainText('микрофон')
    expect(requests).toEqual([])
    await press(page, 'Миры')
    await press(page, 'Океан')
    await press(page, 'Найти компас')
    await expect(page.locator('.idea-preview')).toContainText('ищет компас в океане')
    await expect(page.getByRole('button', { name: 'Создать игру' })).toBeEnabled()
    await press(page, 'Старые игры')
    // дефолтная студия — лесная история с интерактивной первой сценой;
    // для проверки формы выбора переключиться на чисто-выборочную цель
    await press(page, 'Найти волшебный орех')
    await page.getByText('Создать игру').click()
    await expect(page.locator('.choice')).toHaveCount(2)
  } finally {
    await browser.close()
  }
})
if (process.env.ISKRA_TEST_WAV) {
  test('местный микрофон Chromium с синтезированной фразой про маяк', async ({ baseURL }) => {
    const browser = await chromium.launch({
      args: [
        '--use-fake-ui-for-media-stream',
        '--use-fake-device-for-media-stream',
        `--use-file-for-fake-audio-capture=${resolve(process.env.ISKRA_TEST_WAV ?? '')}%noloop`,
      ],
    })
    try {
      const page = await browser.newPage({
        baseURL,
        permissions: ['microphone'],
        viewport: { width: 390, height: 844 },
      })
      await page.goto('/')
      await page.getByRole('button', { name: 'Войти' }).click()
      await page.getByRole('button', { name: 'Старые игры' }).click()
      await page.getByText('Сказать идею').click()
      await expect(page.getByText(/Слушаю/)).toBeVisible()
      const res = await page.waitForResponse((response) => response.url().endsWith('/voice'))
      expect(res.status(), await res.text()).toBe(200)
      await expect(page.getByLabel('Мир', { exact: true })).toHaveValue('Космос')
      await expect(page.getByLabel('Цель', { exact: true })).toHaveValue('Построить лунный маяк')
      await page.getByLabel('Расскажи о приключении').fill('Лисёнок ищет волшебный орех в лесу')
      await page.getByText('Разобрать идею').click()
      await expect(page.getByLabel('Мир', { exact: true })).toHaveValue('Лес')
      await page.getByText('Создать игру').click()
      await expect(page.getByText('Секрет белки')).toBeVisible()
    } finally {
      await browser.close()
    }
  })
}
