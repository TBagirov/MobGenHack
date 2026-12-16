import { expect, test } from '@playwright/test'

test('Автор собирает лесной план, запускает игру и открывает тот же план из библиотеки', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
  await page.goto('/')
  await click('Войти')
  await click('Архитектор леса')
  await click('Собрать и сохранить план')
  await expect(page.getByRole('listitem')).toHaveText([
    'Поговори с совой', 'Повтори узор светлячков', 'Собери три искры',
  ])
  await click('Играть по плану')
  await expect(page.locator('.forest-hud')).toContainText('Поговори с совой')
  const url = page.url()
  await page.goto('/library')
  await page.locator('.library-game').click()
  await page.getByRole('link', { name: 'Изменить' }).click()
  await click('Архитектор леса')
  await click('Показать план версии v1')
  await click('Играть по плану')
  await expect(page).toHaveURL(url)
})
