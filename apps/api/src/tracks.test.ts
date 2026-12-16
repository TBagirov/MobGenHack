import { randomUUID } from 'node:crypto'
import { afterEach, expect, it } from 'vitest'
import type { Idea } from '@iskra/contracts'
import { createGenerator } from '@iskra/generator'
import { buildApp } from './app'

const origin = 'http://localhost:3000'
const opened: ReturnType<typeof buildApp>[] = []
const idea: Idea = {
  themeId: 'forest', world: 'Лес', hero: 'cat', heroName: 'Кот',
  goal: 'find', mission: 'Чей это след?',
}

function start() {
  const app = buildApp({
    dbPath: ':memory:', origin, generator: createGenerator(), timeout: 100, limitScale: 20,
  })
  opened.push(app)
  async function request(path: string, sid = '', payload?: object) {
    return app.inject({
      url: `/api/v1/${path}`, method: payload ? 'POST' : 'GET', cookies: { sid }, payload,
    })
  }
  async function login(nickname = 'Тихий Лис') {
    return (await request('session', '', { nickname })).cookies[0].value
  }
  return { request, login }
}

afterEach(async () => {
  for (const app of opened.splice(0)) await app.close()
})

it('создаёт, публикует и неизменно отдаёт расследование второму игроку', async () => {
  const { request, login } = start()
  const author = await login()
  const generated = await request('generations', author, {
    idea, requestId: randomUUID(), mode: 'rules', format: 'world',
  })
  expect(generated.statusCode, generated.body).toBe(200)
  const draft = generated.json()
  expect(draft.game.quests.map(({ type }: { type: string }) => type)).toEqual([
    'talk', 'investigate', 'identify',
  ])
  const published = await request('publications', author, { versionId: draft.versionId })
  expect(published.statusCode, published.body).toBe(200)
  const snapshot = published.json()
  expect(snapshot.game).toEqual(draft.game)
  const guest = await login('Лунный Кит')
  const reopened = await request(`publications/${snapshot.publicationId}`, guest)
  expect(reopened.statusCode, reopened.body).toBe(200)
  expect(reopened.json().game).toEqual(draft.game)
  expect(reopened.json().game.quests[1].clues).toHaveLength(3)
})

it('отклоняет маршрут и тайник поверх миссии-расследования', async () => {
  const { request, login } = start()
  const author = await login()
  const generated = await request('generations', author, {
    idea, requestId: randomUUID(), mode: 'rules', format: 'world',
  })
  const base = generated.json()
  const cache = await request('generations', author, {
    idea, edit: 'addCache', baseVersionId: base.versionId,
    requestId: randomUUID(), mode: 'rules', format: 'world',
  })
  expect(cache.statusCode).toBe(400)
  expect(cache.json().code).toBe('INVALID')
  const route = await request('generations', author, {
    idea, edit: { type: 'route', moduleId: 'pattern' }, baseVersionId: base.versionId,
    requestId: randomUUID(), mode: 'rules', format: 'world',
  })
  expect(route.statusCode).toBe(400)
  expect(route.json().code).toBe('INVALID')
})
