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

const arrowButtons: Record<string, string> = {
  '↑': 'Вверх', '→': 'Вправо', '↓': 'Вниз', '←': 'Влево',
}
const handoff = (page: Page) => page.locator('.coop-handoff')

async function confirmHandoff(page: Page) {
  const card = handoff(page)
  await expect(card).toBeVisible()
  const title = await card.locator('h2').innerText()
  const recipient = title.match(/Ход передан: (Проводник|Хранитель)/u)?.[1]
  if (!recipient) throw Error(`Не прочитан получатель хода: ${title}`)
  const next = card.getByRole('button', { name: `Продолжить как ${recipient}`, exact: true })
  await expect(next).toBeFocused()
  await next.click()
  await expect(card).toHaveCount(0)
  return recipient
}

async function coopAction(page: Page, run: () => Promise<void>) {
  await run()
  await expect(handoff(page)).toBeVisible()
  return confirmHandoff(page)
}

async function reachGardenInCoop(page: Page) {
  for (let step = 0; step < 160; step++) {
    if (await page.getByRole('heading', { name: 'Оживи кораллы: 0 из 3' }).isVisible()) return
    const dialogue = page.locator('.forest-panel button.primary')
    if (await dialogue.count()) {
      await coopAction(page, () => dialogue.first().click())
      continue
    }
    const guide = page.locator('.forest-guide')
    await expect(guide).toBeVisible()
    await expect(guide).toContainText(/[↑→↓←]|Цель рядом/u)
    const text = await guide.innerText()
    if (text.includes('Цель рядом · ')) {
      const name = text.slice(text.lastIndexOf('Цель рядом · ') + 'Цель рядом · '.length).trim()
      await coopAction(page, () => button(page, name).click())
      continue
    }
    const direction = text.match(/[↑→↓←]/u)?.[0]
    const name = direction ? arrowButtons[direction] : undefined
    if (!name) throw Error(`Не прочитано направление: ${text}`)
    await coopAction(page, () => button(page, name).click())
  }
  throw Error('Совместное прохождение не дошло до посадки кораллов')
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

test('сад в coop блокирует ход до подтверждения, сажает после передачи и возвращается в solo', async ({ page }) => {
  test.setTimeout(90000)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await openPhrase(page, 'Кот оживляет кораллы в океане')
  const generated = page.waitForResponse((response) => response.url().endsWith('/generations'))
  await button(page, 'Создать игру').click()
  GameV3Schema.parse((await (await generated).json()).game)

  await button(page, 'Играть вдвоём').click()
  await expect(page.locator('.coop-roles')).toContainText('Ходит: Проводник')
  const canvas = page.locator('canvas')
  const before = await canvas.getAttribute('data-cell')
  const guide = page.locator('.forest-guide')
  await expect(guide).toContainText(/[↑→↓←]/u)
  const direction = (await guide.innerText()).match(/[↑→↓←]/u)?.[0]
  const directionName = direction ? arrowButtons[direction] : undefined
  if (!directionName) throw Error('Нет направления первого хода')
  await button(page, directionName).click()

  await expect(handoff(page)).toBeVisible()
  await expect(page.locator('.forest-pad, .forest-tools, .forest-action, .forest-guide')).toHaveCount(0)
  const after = await canvas.getAttribute('data-cell')
  expect(after).not.toBe(before)
  await page.keyboard.press('ArrowDown')
  await expect(canvas).toHaveAttribute('data-cell', after ?? '')
  const firstRecipient = await confirmHandoff(page)
  expect(firstRecipient).toBe('Хранитель')
  await expect(page.locator('.forest-map button:focus')).toHaveCount(1)

  await reachGardenInCoop(page)
  await expect(button(page, 'Рюкзак · 3')).toBeVisible()
  await expect(guide).toContainText('Оживи кораллы: 0 из 3')
  const planting = page.locator('.forest-map').getByRole('button', { name: 'Посадить коралл', exact: true })
  while (!(await guide.innerText()).includes('Цель рядом · Посадить коралл')) {
    await expect(guide).toContainText(/[↑→↓←]|Цель рядом/u)
    const text = await guide.innerText()
    const nextDirection = text.match(/[↑→↓←]/u)?.[0]
    const nextName = nextDirection ? arrowButtons[nextDirection] : undefined
    if (!nextName) throw Error(`Не прочитано направление к грядке: ${text}`)
    await coopAction(page, () => button(page, nextName).click())
  }

  await planting.click()
  await expect(handoff(page)).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Оживи кораллы: 1 из 3' })).toBeVisible()
  await expect(guide).toContainText('Оживи кораллы: 1 из 3')
  await expect(planting).toHaveCount(0)
  await confirmHandoff(page)
  await expect(button(page, 'Рюкзак · 2')).toBeVisible()
  await expect(page.locator('.forest-map button:focus')).toHaveCount(1)

  await page.reload()
  await expect(page.locator('.coop-roles')).toHaveCount(0)
  await expect(button(page, 'Играть вдвоём')).toBeVisible()
})
