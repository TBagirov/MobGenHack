import { expect, type Page, test } from '@playwright/test'
import { GameV3Schema, type GameV3 } from '@iskra/contracts'
import { button, controls, playPearl, publishAndReplay } from './ocean-helpers'

async function phrase(page: Page, text: string) {
  await page.goto('/')
  await button(page, 'Войти').click()
  await button(page, 'Своя идея').click()
  await page.getByLabel('Расскажи о приключении').fill(text)
  await button(page, 'Разобрать идею').click()
}

test('поиск компаса не подменяется жемчужиной: предмет передают китёнку', async ({ page }) => {
  await phrase(page, 'Кот ищет компас в океане')
  await expect(page.getByLabel('Цель', { exact: true })).toHaveValue('Найти компас')
  const generated = page.waitForResponse(r => r.url().endsWith('/generations'))
  await button(page, 'Создать игру').click()
  const game = GameV3Schema.parse((await (await generated).json()).game)
  expect(game.objects.map(o => o.label)).toContain('Компас')
  expect(game.quests.map(q => q.type)).toEqual(['collect', 'deliver', 'talk'])
})

test('незнакомая цель требует явного выбора замены', async ({ page }) => {
  await phrase(page, 'Кот ищет летающий замок в океане')
  await expect(button(page, 'Создать игру')).toBeDisabled()
  await button(page, 'Найти жемчужину').click()
  await button(page, 'Создать игру').click()
  await expect(page.getByRole('heading', { name: 'Спроси китёнка о жемчужине' })).toBeVisible()
})

async function playCompass(page: Page, game: GameV3, touch: boolean) {
  const { approach, capture, guide, interact, stars, talk } = controls(page, touch)
  await expect(page.getByRole('heading', { name: 'Найди компас: 0 из 1' })).toBeVisible()
  await expect(button(page, 'Рюкзак · 0')).toBeVisible()
  await expect(stars).toHaveText(/Звёзд:.*0/)
  await approach()
  await capture('compass')
  await interact()
  const bag = button(page, 'Рюкзак · 1')
  await bag.click()
  await expect(guide).toContainText('Рюкзак: Компас')
  await bag.click()
  await approach()
  await interact('Передать')
  await expect(button(page, 'Рюкзак · 0')).toBeVisible()
  await talk(game)
  await expect(page.getByRole('heading', { name: 'Победа!' })).toBeVisible()
  await expect(page.getByText(game.winText)).toContainText('Компас')
  await expect(stars).toHaveText(/Звёзд:.*3/)
}

test('после жемчужины автор и гость проходят поиск компаса на тех же островах', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await phrase(page, 'Кот ищет жемчужину в океане')
  await expect(page.getByLabel('Цель', { exact: true })).toHaveValue('Найти жемчужину')
  const first = page.waitForResponse(r => r.url().endsWith('/generations'))
  await button(page, 'Создать игру').click()
  const pearl = GameV3Schema.parse((await (await first).json()).game)
  await playPearl(page, pearl, false)
  await button(page, 'Изменить').click()
  await button(page, 'Найти компас').click()
  const next = page.waitForResponse(r => r.url().endsWith('/generations'))
  await button(page, 'Создать новую версию').click()
  const compass = GameV3Schema.parse((await (await next).json()).game)
  expect(compass.idea).toEqual({ ...pearl.idea, mission: 'Найти компас' })
  expect(compass.map).toEqual(pearl.map)
  expect(compass.start).toEqual(pearl.start)
  await playCompass(page, compass, false)
  await publishAndReplay(page, compass, 2, playCompass)
})
