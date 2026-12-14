import { expect, test } from '@playwright/test'

test('T04: повтор сбрасывает прогресс, смена героя меняет только новую версию', async ({
  page,
}) => {
  const press = (name: string) => page.getByRole('button', { name, exact: true }).click()
  const opening = page.locator('section.page > p').first()
  const expectStart = async (revision: number, hero: string) => {
    await expect(page.getByText(`Шаг 1 из 3 · v${revision}`, { exact: true })).toBeVisible()
    await expect(opening).toContainText(hero)
    await expect(page.getByText('Найдено 0 из 3')).toBeVisible()
    await expect(page.getByText('0 / 3')).toBeVisible()
  }

  await page.goto('/')
  await press('Войти')
  await press('Старые игры')
  await press('Создать игру')
  await expectStart(1, 'Лисёнок')
  const original = page.url()
  const originalText = await opening.textContent()

  for (const attempt of [1, 2]) {
    await press('Перо у края тропы')
    await press('Перо среди листьев')
    const last = page.getByRole('button', { name: /Перо у ветки/ })
    await last.click()
    await last.click()
    await expect(page.getByText('Найдено 3 из 3')).toBeVisible()
    await expect(page.getByText('1 / 3')).toBeVisible()
    await press('Дальше')
    await press('Поднять его в корзинке')
    await press('Дальше')
    await press('Ответить «Ух-ух»')
    await press('Узнать итог')
    await expect(page.getByText('3 / 3')).toBeVisible()
    if (attempt === 1) {
      await press('Сыграть ещё')
      await expectStart(1, 'Лисёнок')
    }
  }

  await press('Изменить')
  await press('Сова')
  await press('Создать новую версию')
  await expectStart(2, 'Сова')
  expect(page.url()).not.toBe(original)
  await page.goto(original)
  await expectStart(1, 'Лисёнок')
  expect(await opening.textContent()).toBe(originalText)
})
