import { test, expect, type Page } from '@playwright/test'
const press = (p: Page, name: string) => p.getByRole('button', { name, exact: true }).click()
async function play(p: Page) {
  for (let i = 1; i <= 3; i++) {
    await expect(p.getByText(`Шаг ${i} из 3`, { exact: false })).toBeVisible()
    if ((await p.locator('.search-scene').count()) > 0) {
      // поисковая сцена: найти все предметы, затем «Дальше»
      const targets = p.locator('.search-item')
      const total = await targets.count()
      for (let k = 0; k < total; k++) await targets.nth(k).click()
      await expect(p.getByText('Дальше', { exact: true })).toBeVisible()
    } else if ((await p.locator('.build-scene').count()) > 0) {
      // сборочная сцена: выбрать деталь → выбрать место для каждого места
      const places = p.locator('.build-place')
      const total = await places.count()
      for (let k = 0; k < total; k++) {
        const accepts = await places.nth(k).getAttribute('data-accepts')
        await p.locator(`.build-piece[data-piece-id="${accepts}"]`).click()
        await places.nth(k).click()
      }
      await expect(p.getByText('Дальше', { exact: true })).toBeVisible()
    } else {
      await p.locator('.choice').first().click()
    }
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
  await press(page, 'Старые игры')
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
  // ремикс до публикации с отдельным автором
  await press(b, 'Создать игру')
  await play(b)
  await press(b, 'Опубликовать')
  const remixResponse = b.waitForResponse((r) => r.url().endsWith('/publications'))
  await press(b, 'Подтвердить публикацию')
  const remix = await (await remixResponse).json()
  expect(remix.publicationId).not.toBe(publicationId)
  await press(b, 'Открыть ленту')
  await expect(b.getByRole('article').filter({ hasText: 'Мост над ручьём' })).toHaveCount(2)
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
  await press(page, 'Старые игры')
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

test.describe('мобильная студия', () => {
  test.use({ viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true })

  test('T09: готовый старт Книги за одно касание после выбора режима', async ({ page }) => {
    await page.goto('/')
    await expect(page.locator('input, textarea')).toHaveCount(0)
    await page.getByRole('button', { name: 'Войти', exact: true }).tap()
    await page.getByRole('button', { name: 'Старые игры' }).tap()
    const start = page.getByRole('button', { name: 'Создать игру', exact: true })
    await expect(start).toBeInViewport({ ratio: 1 })
    await start.tap()
    await expect(page.getByText(/Шаг 1 из 3/)).toBeVisible()
  })

  test('T09: мир, герой, цель и первая сцена за четыре касания в Книге', async ({ page }) => {
    await page.goto('/')
    await page.getByRole('button', { name: 'Войти', exact: true }).tap()
    await page.getByRole('button', { name: 'Старые игры' }).tap()
    for (const [group, choice] of [
      ['Где?', 'Океан'],
      ['Кто?', 'Сова'],
      ['Что сделать?', 'Помочь китёнку'],
    ]) {
      const option = page.getByRole('group', { name: group }).getByRole('button', { name: choice })
      await option.tap()
      await expect(option).toHaveAttribute('aria-pressed', 'true')
    }
    await page.getByRole('button', { name: 'Создать игру', exact: true }).tap()
    await expect(page.getByText(/Шаг 1 из 3/)).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Песня китов' })).toBeVisible()
    await expect(page.getByText(/Сова начинает путь/)).toBeVisible()
  })

  test('T10 и T23: узкий экран, поворот, крупный текст и фокус', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/')
    await press(page, 'Войти')
    const title = page.getByRole('heading', { name: 'Придумай игру' })
    const start = page.getByRole('button', { name: 'Создать игру', exact: true })
    await expect(title).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(start).toBeFocused()
    await expect(start).toHaveCSS('outline-style', 'solid')
    await expect(start).toHaveCSS('transition-duration', '0s')
    await page.keyboard.press('Tab')
    await expect(page.getByRole('button', { name: 'Старые игры' })).toBeFocused()
    await page.keyboard.press('Enter')
    await page.keyboard.press('Shift+Tab')
    await expect(start).toBeFocused()

    for (const [width, height] of [
      [320, 740],
      [360, 800],
      [390, 844],
      [768, 1024],
      [844, 390],
    ]) {
      await page.setViewportSize({ width, height })
      await expect(page.locator('body')).toHaveJSProperty('scrollWidth', width)
      const buttons = await page
        .getByRole('button')
        .evaluateAll((items) => items.map((item) => item.getBoundingClientRect().height))
      expect(buttons.every((height) => height >= 48)).toBe(true)
    }
    await page.setViewportSize({ width: 320, height: 740 })
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%'
    })
    await expect(page.locator('body')).toHaveJSProperty('scrollWidth', 320)
    await page.keyboard.press('Enter')
    await expect(page.getByText(/Шаг 1 из 3/)).toBeVisible()
    await expect(page.getByRole('heading')).toBeFocused()
    await expect(page.locator('body')).toHaveJSProperty('scrollWidth', 320)
  })

  test('свой герой сохраняет имя и получает нейтральную иллюстрацию', async ({ page }) => {
    await page.goto('/')
    await press(page, 'Войти')
    await press(page, 'Старые игры')
    await press(page, 'Своя идея')
    await page
      .getByRole('textbox', { name: 'Расскажи о приключении' })
      .fill('Дракон ищет колокол в облаках')
    await press(page, 'Разобрать идею')
    await expect(page.getByLabel('Герой', { exact: true })).toHaveValue('Дракон')
    await expect(page.locator('[data-art="custom-hero"]')).toBeVisible()
    await press(page, 'Создать игру')
    await expect(page.getByText(/Дракон начинает путь/)).toBeVisible()
    await expect(page.locator('[data-art="custom-hero"]')).toBeVisible()
  })
})

test('ошибка генератора сохраняет поля, кнопка повтора восстанавливает путь', async ({ page }) => {
  await page.goto('/')
  await press(page, 'Войти')
  await press(page, 'Старые игры')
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

test('поисковая сцена: подсказка, пропуск без звезды и повторный клик', async ({ page }) => {
  await page.goto('/')
  await press(page, 'Войти')
  await press(page, 'Старые игры')
  await press(page, 'Создать игру')
  await expect(page.locator('.search-scene')).toBeVisible()
  await expect(page.getByText('Найдено 0 из 3')).toBeVisible()
  // подсказка
  await page.getByText('Подсказка').click()
  await expect(page.getByText(/Перья лежат на листьях/)).toBeVisible()
  // повторный клик по найденному не меняет счётчик
  await page.locator('.search-item').first().click()
  await expect(page.getByText('Найдено 1 из 3')).toBeVisible()
  await page.locator('.search-item').first().click()
  await expect(page.getByText('Найдено 1 из 3')).toBeVisible()
  // пропуск без звезды
  await press(page, 'Продолжить без звезды')
  await expect(page.getByText(/Ладно, пойдём дальше/)).toBeVisible()
  await expect(page.getByText('0 / 3')).toBeVisible()
  await press(page, 'Дальше')
  await expect(page.getByText('Шаг 2 из 3', { exact: false })).toBeVisible()
  await expect(page.locator('.search-scene')).toHaveCount(0)
})

test('поисковая сцена на 320 px: цели ≥48 px, без перекрытий, клавиатура', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await press(page, 'Войти')
  await press(page, 'Старые игры')
  await press(page, 'Создать игру')
  const scene = page.locator('.search-scene')
  await expect(scene).toBeVisible()
  const boxes = []
  const targets = page.locator('.search-item')
  const count = await targets.count()
  expect(count).toBe(3)
  for (let i = 0; i < count; i++) {
    const box = await targets.nth(i).boundingBox()
    expect(box).not.toBeNull()
    expect(box?.width ?? 0).toBeGreaterThanOrEqual(48)
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(48)
    boxes.push(box ?? { x: 0, y: 0, width: 0, height: 0 })
  }
  for (let i = 0; i < boxes.length; i++)
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i],
        b = boxes[j]
      const overlap =
        a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y
      expect(overlap).toBe(false)
    }
  // клавиатура: Tab до цели + Enter засчитывает находку
  await page.keyboard.press('Tab')
  let found = false
  for (let i = 0; i < 20 && !found; i++) {
    const focused = await page.evaluate(() => document.activeElement?.className ?? '')
    if (focused.includes('search-item')) {
      await page.keyboard.press('Enter')
      found = true
    } else await page.keyboard.press('Tab')
  }
  expect(found).toBe(true)
  await expect(page.getByText('Найдено 1 из 3')).toBeVisible()
})

test('передача: автор создаёт игру с поиском, проходит, меняет героя и публикует; Б проходит публикацию', async ({
  browser,
  page,
  baseURL,
}) => {
  const b = await browser.newPage({ baseURL, viewport: { width: 360, height: 800 } })
  await page.goto('/')
  await press(page, 'Войти')
  await press(page, 'Старые игры')
  await press(page, 'Создать игру') // дефолт = лес/совёнок, поисковая сцена
  await play(page)
  await press(page, 'Изменить')
  await press(page, 'Сова')
  await press(page, 'Создать новую версию')
  // предметы, которые увидит автор, пока игра ещё на первой сцене
  await expect(page.locator('.search-item')).toHaveCount(3)
  const authorNames = await page
    .locator('.search-item .sr')
    .evaluateAll((els) => els.map((e) => e.textContent?.trim()))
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
    .filter({ hasText: 'Дорога к гнезду' })
    .first()
    .getByRole('button')
    .click()
  await expect(b).toHaveURL(`${baseURL}/p/${publicationId}`)
  await b.reload()
  await expect(b.getByText(/Шаг 1 из 3/)).toBeVisible()
  await expect(b.getByText('Найдено 0 из 3')).toBeVisible() // нулевой прогресс
  // те же предметы, что у автора (доступные имена целей)
  const names = await b
    .locator('.search-item .sr')
    .evaluateAll((els) => els.map((e) => e.textContent?.trim()))
  expect(names).toEqual(authorNames)
  await play(b)
  await expect(b.getByText('Изменить')).toHaveCount(0)
})

test('сборка мостика: клик, drag мышью, клавиатура, пропуск и 320 px', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 })
  await page.goto('/')
  await press(page, 'Войти')
  await press(page, 'Старые игры')
  await press(page, 'Построить мостик')
  await press(page, 'Создать игру')
  await expect(page.locator('.build-scene')).toBeVisible()
  await expect(page.getByText('Собрано 0 из 3')).toBeVisible()

  // 320 px: места и детали ≥48 px, без перекрытий, без горизонтальной прокрутки
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  const boxes = []
  for (const el of [...(await page.locator('.build-place').all()), ...(await page.locator('.build-piece').all())]) {
    const box = await el.boundingBox()
    expect(box?.width ?? 0).toBeGreaterThanOrEqual(48)
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(48)
    boxes.push(box)
  }
  for (let i = 0; i < boxes.length; i++)
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i],
        b = boxes[j]
      if (!a || !b) continue
      const overlap =
        a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y
      expect(overlap).toBe(false)
    }

  // клик: неверная деталь даёт подсказку и не засчитывается
  await page.locator('.build-piece[data-piece-id="log"]').click()
  await page.locator('.build-place[data-accepts="plank"]').click()
  await expect(page.getByText('Эта деталь сюда не подходит.')).toBeVisible()
  await expect(page.getByText('Собрано 0 из 3')).toBeVisible()

  // drag мышью: доска → пролёт
  const piece = page.locator('.build-piece[data-piece-id="plank"]')
  const place = page.locator('.build-place[data-accepts="plank"]')
  const from = await piece.boundingBox()
  const to = await place.boundingBox()
  if (!from || !to) throw new Error('нет геометрии')
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
  await page.mouse.down()
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 8 })
  await page.mouse.up()
  await expect(page.getByText('Собрано 1 из 3')).toBeVisible()

  // клавиатура настоящим Tab/Enter: до детали log, затем до места, которое её принимает
  const reached = async (selector: string, limit = 40) => {
    for (let i = 0; i < limit; i++) {
      const hit = await page.evaluate((sel) => document.activeElement?.matches(sel) ?? false, selector)
      if (hit) return true
      await page.keyboard.press('Tab')
    }
    return false
  }
  expect(await reached('.build-piece[data-piece-id="log"]')).toBe(true)
  await page.keyboard.press('Enter')
  expect(await reached('.build-place[data-accepts="log"]')).toBe(true)
  await page.keyboard.press('Enter')
  await expect(page.getByText('Собрано 2 из 3')).toBeVisible()

  // последняя деталь кликом → complete и «Дальше»
  await page.locator('.build-piece[data-piece-id="peg"]').click()
  await page.locator('.build-place[data-accepts="peg"]').click()
  await expect(page.getByText('Мостик готов! Можно идти дальше.')).toBeVisible()
  await press(page, 'Дальше')
  await expect(page.getByText('Шаг 2 из 3', { exact: false })).toBeVisible()
})

test('старая игра с выбором (v1) проходит отдельно', async ({ page }) => {
  await page.goto('/')
  await press(page, 'Войти')
  await press(page, 'Старые игры')
  await press(page, 'Найти волшебный орех')
  await press(page, 'Создать игру')
  await expect(page.getByText('Найдено', { exact: false })).toHaveCount(0)
  await play(page)
})

test('сборка мостика: пропуск без звезды', async ({ page }) => {
  await page.goto('/')
  await press(page, 'Войти')
  await press(page, 'Старые игры')
  await press(page, 'Построить мостик')
  await press(page, 'Создать игру')
  await expect(page.locator('.build-scene')).toBeVisible()
  await press(page, 'Продолжить без звезды')
  await expect(page.getByText(/Пока без мостика/)).toBeVisible()
  await expect(page.getByText('0 / 3')).toBeVisible()
  await press(page, 'Дальше')
  await expect(page.getByText('Шаг 2 из 3', { exact: false })).toBeVisible()
})

async function collectSceneTexts(p: Page) {
  const scenes: { text: string; answers: string }[] = []
  let mission = ''
  for (let i = 1; i <= 3; i++) {
    await expect(p.getByText(`Шаг ${i} из 3`, { exact: false })).toBeVisible()
    const text = (await p.locator('section.page > p').first().textContent()) ?? ''
    const answers = await p
      .locator('.choice')
      .evaluateAll((els) => els.map((e) => e.textContent?.trim()).sort().join('|'))
    scenes.push({ text, answers })
    if (i === 1) mission = (await p.locator('section.page small').first().textContent()) ?? ''
    if ((await p.locator('.search-scene').count()) > 0) {
      for (const target of await p.locator('.search-item').all()) await target.click()
    } else if ((await p.locator('.build-scene').count()) > 0) {
      const places = p.locator('.build-place')
      const total = await places.count()
      for (let k = 0; k < total; k++) {
        const accepts = await places.nth(k).getAttribute('data-accepts')
        await p.locator(`.build-piece[data-piece-id="${accepts}"]`).click()
        await places.nth(k).click()
      }
    } else {
      await p.locator('.choice').first().click()
    }
    await press(p, i < 3 ? 'Дальше' : 'Узнать итог')
  }
  const ending = (await p.locator('section.page > p').first().textContent()) ?? ''
  return { scenes, mission, ending }
}

test('T08 через Studio: смена только мира удерживает миссию и меняет сцены', async ({ page }) => {
  await page.goto('/')
  await press(page, 'Войти')
  await press(page, 'Старые игры')
  await press(page, 'Своя идея')
  await page.locator('textarea').fill('Кот ищет жемчужину в океане')
  await press(page, 'Разобрать идею')
  // вернуться из custom-режима к выбору темы; разбор уже поставил океан
  await press(page, 'Выбрать')
  await expect(page.getByRole('button', { name: 'Океан', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await press(page, 'Создать игру')
  const ocean = await collectSceneTexts(page)
  await press(page, 'Изменить')
  await press(page, 'Лес')
  await press(page, 'Найти волшебный орех')
  // custom-режим открывает поля Мир/Герой/Цель; миссию удерживаем исходной
  await press(page, 'Своя идея')
  await expect(page.getByLabel('Цель', { exact: true })).toBeVisible()
  await page.getByLabel('Цель', { exact: true }).fill('Найти жемчужину')
  await press(page, 'Создать новую версию')
  const forest = await collectSceneTexts(page)
  expect(forest.mission).toContain('Найти жемчужину') // миссия удержана
  // сравниваются только сцены, не финал; меняться должны И текст, И ответы
  expect(
    ocean.scenes.filter(
      (scene, i) =>
        scene.text !== forest.scenes[i].text && scene.answers !== forest.scenes[i].answers,
    ).length,
  ).toBeGreaterThanOrEqual(2)
})

test('T08 через Studio: собственный мир и предмет видны в игре и итоге', async ({ page }) => {
  await page.goto('/')
  await press(page, 'Войти')
  await press(page, 'Старые игры')
  await press(page, 'Своя идея')
  await page.locator('textarea').fill('В мастерской облаков найти звёздный ключ')
  await press(page, 'Разобрать идею')
  await expect(page.getByLabel('Мир', { exact: true })).toBeVisible()
  await page.getByLabel('Мир', { exact: true }).fill('Мастерская облаков')
  await page.getByLabel('Цель', { exact: true }).fill('Найти звёздный ключ')
  await press(page, 'Создать игру')
  const result = await collectSceneTexts(page)
  const sceneText = result.scenes.map((scene) => scene.text).join(' ')
  expect(sceneText).toContain('Мастерская облаков')
  expect(sceneText).toContain('ключ')
  expect(result.ending.length).toBeGreaterThan(10) // итог отрисован (win-итог с идеей проверен юнит-тестом)
})

test('T19: пятая тема из JSON появляется без правок UI и публикуется', async ({ page }) => {
  await page.goto('/')
  await press(page, 'Войти')
  await press(page, 'Старые игры')
  await press(page, 'Мастерская')
  await expect(page.getByRole('button', { name: 'Найти потерянную шестерёнку' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Починить заевшую дверцу' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Собрать скворечник' })).toBeVisible()
  await press(page, 'Создать игру')
  await expect(page.getByText('Шестерёнка под верстаком')).toBeVisible()
  await play(page)
  await press(page, 'Опубликовать')
  const response = page.waitForResponse((r) => r.url().endsWith('/publications'))
  await press(page, 'Подтвердить публикацию')
  expect((await response).status()).toBe(200)
  await expect(page.getByText(/Игра в ленте/)).toBeVisible()
})
