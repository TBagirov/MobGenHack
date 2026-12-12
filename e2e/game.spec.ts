import { test, expect, type Page } from '@playwright/test'
const press = (p: Page, name: string) => p.getByRole('button', { name, exact: true }).click()
async function play(p: Page) {
  for (let i = 1; i <= 3; i++) {
    await expect(p.getByText(`Шаг ${i} из 3`, { exact: false })).toBeVisible()
    await p.locator('.choice').first().click()
    await press(p, i < 3 ? 'Дальше' : 'Узнать итог')
  }
  await expect(p.getByText('Итог', { exact: false })).toBeVisible()
}
test('автор меняет игру, второй игрок открывает v2 и проходит её', async ({
  browser,
  page,
  baseURL,
}) => {
  const b = await browser.newPage({ baseURL, viewport: { width: 360, height: 800 } })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await press(page, 'Войти')
  await press(page, 'Создать игру')
  await play(page)
  await press(page, 'Изменить')
  await press(page, 'Построить мостик')
  await press(page, 'Создать новую версию')
  await expect(page.getByRole('heading', { name: 'Мост над ручьём' })).toBeVisible()
  await play(page)
  await press(page, 'Опубликовать')
  const response = page.waitForResponse((r) => r.url().endsWith('/publications'))
  await press(page, 'Подтвердить публикацию')
  const { publicationId } = await (await response).json()
  await press(page, 'Открыть ленту')
  await b.goto('/')
  await press(b, 'Другой ник')
  await press(b, 'Войти')
  await b.getByRole('link', { name: 'Лента' }).click()
  await b
    .getByRole('article')
    .filter({ hasText: 'Мост над ручьём' })
    .first()
    .getByRole('button')
    .click()
  await expect(b).toHaveURL(`${baseURL}/p/${publicationId}`)
  await b.reload()
  await expect(b.getByText(/Шаг 1 из 3 · v2/)).toBeVisible()
  await play(b)
  await expect(b.getByText('Изменить')).toHaveCount(0)
  await press(b, 'Сделать свою версию')
  await expect(b.getByRole('button', { name: 'Построить мостик', pressed: true })).toBeVisible()
  await b.close()
})
test('малый экран, клавиатура и свободный ввод', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  for (const width of [1280, 768, 390, 360, 320]) {
    await page.setViewportSize({ width, height: 800 })
    await page.goto('/')
    await expect(page.getByRole('heading')).toBeVisible()
    await page.evaluate(() => document.fonts.ready)
    await expect(page.locator('body')).toHaveJSProperty('scrollWidth', width)
    if (process.env.ISKRA_SCREENSHOTS)
      await page.screenshot({ path: `test-results/login-${width}.png`, fullPage: true })
  }
  await page.keyboard.press('Tab')
  await expect(page.getByRole('button', { name: 'Другой ник' })).toBeFocused()
  await page.keyboard.press('Tab')
  await page.keyboard.press('Enter')
  await expect(page.getByText('Придумай игру')).toBeVisible()
  await expect(page.locator('body')).toHaveJSProperty('scrollWidth', 320)
  if (process.env.ISKRA_SCREENSHOTS)
    await page.screenshot({ path: 'test-results/studio.png', fullPage: true })
  await press(page, 'Своя идея')
  await page.locator('textarea').fill('Кот ищет колокол в облаках')
  await press(page, 'Разобрать идею')
  await expect(page.getByLabel('Цель', { exact: true })).toHaveValue('Найти колокол')
  await press(page, 'Создать игру')
  await expect(page.locator('.choice')).toHaveCount(2)
  await expect(page.getByText('Звон над облаками')).toBeVisible()
  if (process.env.ISKRA_SCREENSHOTS)
    await page.screenshot({ path: 'test-results/game.png', fullPage: true })
})

test('ошибка генератора сохраняет поля, кнопка повтора восстанавливает путь', async ({ page }) => {
  await page.goto('/')
  await press(page, 'Войти')
  await press(page, 'Космос')
  await page.route(
    '**/api/v1/generations',
    (route) =>
      route.fulfill({
        status: 504,
        json: { code: 'GEN_TIMEOUT', requestId: '83022cbb-7c5e-47ea-beaa-a6dce752ce73' },
      }),
    { times: 1 },
  )
  await press(page, 'Создать игру')
  await expect(page.getByRole('alert')).toContainText('Идея сохранилась')
  await expect(page.getByRole('button', { name: 'Космос', pressed: true })).toBeVisible()
  await press(page, 'Повторить')
  await expect(page.locator('.choice')).toHaveCount(2)
})
