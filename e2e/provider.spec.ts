import { resolve } from 'node:path'
import { createGenerator } from '@iskra/generator'
import { expect, type Page, test } from '@playwright/test'
import Database from 'better-sqlite3'
import Fastify from 'fastify'
import { buildApp } from '../apps/api/src/app'
import games from '../spec/games.json' with { type: 'json' }

const { title, scenes, endings } = games[0]
const story = {
  title,
  scenes: [{ ...scenes[0], text: `Робот в космосе. ${scenes[0].text}` }, ...scenes.slice(1)],
  endings,
}
const phrase = 'Робот ищет звёздную карту в космосе'

async function withModel(
  page: Page,
  dbPath: string,
  reply: () => Promise<string>,
  run: (origin: string, db: Database.Database) => Promise<void>,
) {
  // После отмены fetch клиент может открыть новое соединение без HTTP-запроса.
  // При завершении теста освобождаем и его, чтобы не ждать сетевого таймаута.
  const model = Fastify({ forceCloseConnections: true })
  model.post('/api/chat', async () => ({ message: { content: await reply() } }))
  const url = await model.listen({ host: '127.0.0.1', port: 0 })
  try {
    const options = {
      dbPath,
      origin: '',
      staticDir: resolve('apps/web/dist'),
      generator: createGenerator({ provider: 'ollama', model: 'test-local', url }),
    }
    const app = buildApp(options)
    try {
      options.origin = await app.listen({ host: '127.0.0.1', port: 0 })
      const db = new Database(dbPath, { readonly: true })
      try {
        await run(options.origin, db)
      } finally {
        db.close()
      }
    } finally {
      // Chromium после reload может оставить соединение без запроса.
      // Завершаем клиент и освобождаем сокеты только у временного API этого теста.
      try {
        await page.close()
      } finally {
        app.server.closeAllConnections()
        await app.close()
      }
    }
  } finally {
    await model.close()
  }
}

async function enterIdea(page: Page, origin: string) {
  await page.goto(origin)
  await page.getByRole('button', { name: 'Войти' }).click()
  await page.getByRole('button', { name: 'Старые игры' }).click()
  await page.getByRole('button', { name: 'Своя идея' }).click()
  await page.locator('textarea').fill(phrase)
  await page.getByRole('button', { name: 'Разобрать идею' }).click()
}

async function generate(page: Page, name: string) {
  const response = page.waitForResponse((r) => r.url().endsWith('/generations'))
  await page.getByRole('button', { name, exact: true }).click()
  return response
}

async function unchanged(page: Page, db: Database.Database) {
  await expect(page.locator('textarea')).toHaveValue(phrase)
  await expect(page.getByLabel('Герой', { exact: true })).toHaveValue('Робот')
  await expect(page.getByLabel('Мир', { exact: true })).toHaveValue('Космос')
  await expect(page.getByLabel('Цель', { exact: true })).toHaveValue('Найти звёздную карту')
  for (const table of ['games', 'versions', 'requests'])
    expect(db.prepare(`SELECT count(*) AS n FROM ${table}`).get()).toEqual({ n: 0 })
}

test('T05: неверные истории не записываются, после восстановления работает повтор', async ({
  page,
}, info) => {
  const broken = [
    '{',
    JSON.stringify({ ...story, scenes: story.scenes.slice(0, 2) }),
    JSON.stringify({
      ...story,
      scenes: story.scenes.map((scene, i) =>
        i ? scene : { ...scene, choices: scene.choices.map((c) => ({ ...c, stars: 1 })) },
      ),
    }),
    '',
  ]
  await withModel(
    page,
    info.outputPath('invalid.sqlite'),
    async () => broken.shift() ?? JSON.stringify(story),
    async (origin, db) => {
      await enterIdea(page, origin)
      for (const name of ['Создать игру', 'Повторить', 'Повторить', 'Повторить']) {
        const response = await generate(page, name)
        expect(response.status()).toBe(502)
        expect(await response.json()).toMatchObject({ code: 'GEN_INVALID' })
        await expect(page.getByRole('alert')).toContainText('Не получилось собрать игру')
        await unchanged(page, db)
      }
      const retry = await generate(page, 'Повторить')
      expect(await retry.json()).toMatchObject({ source: 'ollama', revision: 1 })
      await expect(page.getByRole('heading', { name: title })).toBeVisible()
      expect(db.prepare('SELECT source FROM versions').all()).toEqual([{ source: 'ollama' }])
    },
  )
})

test('T06: после таймаута поздняя история не заменяет игру по шаблону', async ({ page }, info) => {
  let release: () => void = () => {}
  const pending = new Promise<void>((resolve) => {
    release = resolve
  })
  let calls = 0
  const late = pending.then(() => JSON.stringify(story))
  await withModel(
    page,
    info.outputPath('timeout.sqlite'),
    () => {
      calls++
      return late
    },
    async (origin, db) => {
      try {
        await enterIdea(page, origin)
        const start = Date.now()
        const response = await generate(page, 'Создать игру')
        expect(response.status()).toBe(504)
        expect(await response.json()).toMatchObject({ code: 'GEN_TIMEOUT' })
        expect(Date.now() - start).toBeGreaterThanOrEqual(12000)
        await expect(page.getByRole('alert')).toContainText('Идея сохранилась')
        await unchanged(page, db)
        const retry = await generate(page, 'Создать по шаблону')
        expect(await retry.json()).toMatchObject({ revision: 1, source: 'rules' })
        await expect(page.getByRole('heading', { name: 'Мелодия карты' })).toBeVisible()
      } finally {
        release()
      }
      await late
      await page.reload()
      await expect(page.getByRole('heading', { name: 'Мелодия карты' })).toBeVisible()
      expect(calls).toBe(1)
      expect(db.prepare('SELECT source FROM versions').all()).toEqual([{ source: 'rules' }])
    },
  )
})
