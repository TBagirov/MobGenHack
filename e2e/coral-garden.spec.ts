import { expect, type Page, test } from '@playwright/test'
import { GameV3Schema, type GameV3 } from '@iskra/contracts'
import { button, controls, publishAndReplay } from './ocean-helpers'

async function openPhrase(page: Page, phrase: string) {
  await page.goto('/')
  await button(page, 'Войти').click()
  await button(page, 'Своя идея').click()
  await page.getByLabel('Расскажи о приключении').fill(phrase)
  await button(page, 'Разобрать идею').click()
}

async function approachGarden(page: Page, press: (direction: string) => Promise<void>) {
  const guide = page.getByRole('status')
  for (let step = 0; step < 60; step++) {
    const text = await guide.innerText()
    if (text.includes('Цель рядом')) return
    const direction = text.match(/[↑→↓←]/u)?.[0]
    if (!direction) throw Error(`Нет направления к цели: ${text}`)
    await press(direction)
  }
  throw Error('Указатель не привёл к цели')
}

async function playGarden(page: Page, game: GameV3, touch: boolean) {
  const { capture, guide, interact, press, stars, talk } = controls(page, touch)
  const approach = () => approachGarden(page, press)
  await expect(page.getByRole('heading', { name: 'Поговори с китёнком' })).toBeVisible()
  await expect(button(page, 'Рюкзак · 0')).toBeVisible()
  await expect(stars).toHaveText(/Звёзд:.*0/)
  await approach()
  await talk(game)
  await expect(stars).toHaveText(/Звёзд:.*1/)
  await expect(page.getByRole('heading', { name: 'Собери три ростка: 0 из 3' })).toBeVisible()

  for (let index = 0; index < 3; index++) {
    await approach()
    await interact('Взять')
    if (index < 2)
      await expect(page.getByRole('heading', { name: `Собери три ростка: ${index + 1} из 3` })).toBeVisible()
  }
  await expect(button(page, 'Рюкзак · 3')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Оживи кораллы: 0 из 3' })).toBeVisible()
  await expect(guide).toContainText('Оживи кораллы: 0 из 3')

  for (let planted = 0; planted < 3; planted++) {
    await approach()
    const action = button(page, 'Посадить коралл')
    const box = await action.boundingBox()
    expect(Math.min(box?.width ?? 0, box?.height ?? 0)).toBeGreaterThanOrEqual(48)
    await capture(`garden-${planted}`)
    await interact('Посадить коралл')
    if (planted < 2) {
      await expect(page.getByRole('heading', { name: `Оживи кораллы: ${planted + 1} из 3` })).toBeVisible()
      await expect(guide).toContainText(`Оживи кораллы: ${planted + 1} из 3`)
    }
  }
  await expect(page.getByRole('heading', { name: 'Оживи кораллы: 3 из 3' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Победа!' })).toBeVisible()
  await expect(page.getByText(game.winText)).toBeVisible()
  await expect(stars).toHaveText(/Звёзд:.*3/)
  await capture('garden-win')
}

test('карточка «Оживи кораллы» создаёт отдельную океанскую миссию', async ({ page }) => {
  await page.goto('/')
  await button(page, 'Войти').click()
  await button(page, 'Кот').click()
  await button(page, 'Океан').click()
  const card = button(page, 'Оживи кораллы')
  await expect(card).toBeVisible()
  await card.click()
  await expect(card).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('.idea-preview')).toContainText('Кот оживляет кораллы в океане.')
  const generated = page.waitForResponse((response) => response.url().endsWith('/generations'))
  await button(page, 'Создать игру').click()
  const game = GameV3Schema.parse((await (await generated).json()).game)
  expect(game.idea).toMatchObject({ themeId: 'ocean', goal: 'rescue', mission: 'Оживи кораллы' })
  expect(game.quests.map((quest) => quest.type)).toEqual(['talk', 'collect', 'garden'])
})

test('фраза запускает сад, автор и гость проходят его, а редактор не предлагает несовместимые правки', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await openPhrase(page, 'Кот оживляет кораллы в океане')
  await expect(page.getByLabel('Цель', { exact: true })).toHaveValue('Оживи кораллы')
  await expect(page.locator('.idea-preview')).toContainText('Кот оживляет кораллы в океане.')
  await expect(page.getByText('Проверь, верно ли всё получилось.')).toHaveCount(0)
  const generated = page.waitForResponse((response) => response.url().endsWith('/generations'))
  await button(page, 'Создать игру').click()
  const game = GameV3Schema.parse((await (await generated).json()).game)
  expect(game.idea).toMatchObject({ themeId: 'ocean', goal: 'rescue', mission: 'Оживи кораллы' })

  await playGarden(page, game, false)
  await publishAndReplay(page, game, 1, async (guest, copy, touch) => {
    await playGarden(guest, copy, touch)
    await expect(button(guest, 'Опубликовать')).toHaveCount(0)
  })

  await button(page, 'Изменить игру').click()
  await expect(page.getByRole('heading', { name: 'Изменить игру' })).toBeVisible()
  await expect(button(page, 'Собери маршрут')).toHaveCount(0)
  await expect(button(page, 'Добавь тайник')).toHaveCount(0)
})
