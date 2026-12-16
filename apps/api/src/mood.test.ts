import { randomUUID } from 'node:crypto'
import { afterEach, expect, it } from 'vitest'
import { createGenerator } from '@iskra/generator'
import { DraftSchema, type Draft, type Idea, type MoodId } from '@iskra/contracts'
import { buildApp } from './app'

const origin = 'http://localhost:3000'
const opened: ReturnType<typeof buildApp>[] = []

const v1Idea: Idea = {
  themeId: 'space',
  world: 'Космос',
  hero: 'robot',
  heroName: 'Робот',
  goal: 'find',
  mission: 'Найти звёздную карту',
}
const v2Idea: Idea = {
  themeId: 'forest',
  world: 'Лес',
  hero: 'fox',
  heroName: 'Лисёнок',
  goal: 'rescue',
  mission: 'Помочь совёнку вернуться в гнездо',
}
const v3Idea: Idea = {
  themeId: 'forest',
  world: 'Лес',
  hero: 'fox',
  heroName: 'Лисёнок',
  goal: 'find',
  mission: 'Найти искры',
}

function start(generator = createGenerator(), timeout = 250) {
  const app = buildApp({ dbPath: ':memory:', origin, generator, timeout, limitScale: 20 })
  opened.push(app)
  async function request(path: string, sid = '', payload?: object) {
    return app.inject({
      url: `/api/v1/${path}`,
      method: payload ? 'POST' : 'GET',
      cookies: { sid },
      payload,
    })
  }
  async function login(nickname = 'Тихий Лис') {
    return (await request('session', '', { nickname })).cookies[0].value
  }
  return { app, login, request }
}

afterEach(async () => {
  for (const app of opened.splice(0)) await app.close()
})

async function create(
  request: ReturnType<typeof start>['request'],
  sid: string,
  idea: Idea,
  options: { format?: 'book' | 'world'; baseVersionId?: string } = {},
) {
  const response = await request('generations', sid, {
    idea,
    requestId: randomUUID(),
    mode: 'rules',
    ...options,
  })
  expect(response.statusCode, response.body).toBe(200)
  return DraftSchema.parse(response.json())
}

function moodBody(base: Draft, moodId: MoodId, requestId = randomUUID()) {
  return {
    idea: base.game.idea,
    edit: { type: 'mood' as const, moodId },
    baseVersionId: base.versionId,
    requestId,
    mode: 'rules' as const,
    format: base.game.schemaVersion === 3 ? 'world' as const : 'book' as const,
  }
}

function withoutMood(game: Draft['game']) {
  const { mood: _mood, ...rest } = game
  return rest
}

it('для v1, v2 и v3 создаёт следующую ревизию, публикует и переносит mood', async () => {
  const { request, login } = start()
  const author = await login()
  const guest = await login('Лунный Кит')
  const cases = [
    { idea: v1Idea, format: 'book' as const },
    { idea: v2Idea, format: 'book' as const },
    { idea: v3Idea, format: 'world' as const },
  ]

  for (const item of cases) {
    const base = await create(request, author, item.idea, { format: item.format })
    expect('mood' in base.game).toBe(false)
    const oldPublication = await request('publications', author, { versionId: base.versionId })
    expect(oldPublication.statusCode, oldPublication.body).toBe(200)

    const body = moodBody(base, 'brave')
    const response = await request('generations', author, body)
    expect(response.statusCode, response.body).toBe(200)
    const draft = DraftSchema.parse(response.json())
    expect(draft).toMatchObject({
      gameId: base.gameId,
      revision: base.revision + 1,
      source: 'rules',
      game: { mood: 'brave' },
    })
    expect(draft.versionId).not.toBe(base.versionId)
    expect(withoutMood(draft.game)).toEqual(base.game)
    expect((await request(`drafts/${base.versionId}`, author)).json()).toEqual(base)
    expect((await request('generations', author, body)).json()).toEqual(draft)

    const newPublication = await request('publications', author, { versionId: draft.versionId })
    expect(newPublication.statusCode, newPublication.body).toBe(200)
    const newPub = newPublication.json()
    const oldSnapshot = await request(`publications/${oldPublication.json().publicationId}`, guest)
    const newSnapshot = await request(`publications/${newPub.publicationId}`, guest)
    expect('mood' in oldSnapshot.json().game).toBe(false)
    expect(newSnapshot.json().game.mood).toBe('brave')

    const changedIdea = { ...draft.game.idea, heroName: 'Смелый герой' }
    const next = await create(request, author, changedIdea, {
      format: item.format,
      baseVersionId: draft.versionId,
    })
    expect(next.gameId).toBe(base.gameId)
    expect(next.revision).toBe(3)
    expect(next.game.mood).toBe('brave')
    expect(next.game.idea.heroName).toBe('Смелый герой')
  }

  const remix = await create(request, author, v3Idea, { format: 'world' })
  expect('mood' in remix.game).toBe(false)
})

it('повторяет mood-правку по ключу, но отклоняет конфликт, чужую базу и неверные данные', async () => {
  const { request, login } = start()
  const author = await login()
  const other = await login('Лунный Кит')
  const base = await create(request, author, v3Idea, { format: 'world' })

  const invalidRequests = [
    { ...moodBody(base, 'quiet'), edit: { type: 'mood', moodId: 'storm' } },
    { ...moodBody(base, 'quiet'), format: 'book' },
    { ...moodBody(base, 'quiet'), idea: { ...base.game.idea, heroName: 'Другой герой' } },
    { ...moodBody(base, 'quiet'), edit: { type: 'mood', moodId: 'quiet', extra: true } },
    { ...moodBody(base, 'quiet'), extra: true },
  ]
  for (const invalid of invalidRequests) {
    const response = await request('generations', author, invalid)
    expect(response.statusCode).toBe(400)
    expect(response.json().code).toBe('INVALID')
  }
  expect((await request(`games/${base.gameId}/latest-draft`, author)).json()).toEqual(base)

  expect((await request('generations', other, moodBody(base, 'quiet'))).statusCode).toBe(404)
  expect((await request('generations', author, {
    ...moodBody(base, 'quiet'),
    baseVersionId: randomUUID(),
  })).statusCode).toBe(404)

  const body = moodBody(base, 'quiet')
  const first = await request('generations', author, body)
  expect(first.statusCode, first.body).toBe(200)
  expect((await request('generations', author, body)).json()).toEqual(first.json())

  expect((await request('generations', author, {
    ...body,
    edit: { type: 'mood', moodId: 'brave' },
  })).statusCode).toBe(409)
  const stale = await request('generations', author, moodBody(base, 'mysterious'))
  expect(stale.statusCode).toBe(409)
  expect((await request(`games/${base.gameId}/latest-draft`, author)).json()).toEqual(first.json())

  const v1 = await create(request, author, v1Idea, { format: 'book' })
  expect((await request('generations', author, {
    ...moodBody(v1, 'quiet'),
    format: 'world',
  })).statusCode).toBe(400)
  expect((await request('generations', author, {
    ...moodBody(v1, 'quiet'),
    format: undefined,
  })).statusCode).toBe(400)
})

it('даёт 409 mood-правке, пока у автора идёт другая генерация', async () => {
  const generator = createGenerator()
  const originalBuild = generator.build
  const { request, login } = start(generator, 1000)
  const author = await login()
  const base = await create(request, author, v3Idea, { format: 'world' })
  let startBuild: (() => void) | undefined
  let release: (() => void) | undefined
  const began = new Promise<void>((resolve) => {
    startBuild = resolve
  })
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  generator.build = async (...args) => {
    startBuild?.()
    await gate
    return originalBuild(...args)
  }

  const slow = request('generations', author, {
    idea: v3Idea,
    requestId: randomUUID(),
    mode: 'rules',
    format: 'world',
  })
  await began
  const conflict = await request('generations', author, moodBody(base, 'quiet'))
  expect(conflict.statusCode).toBe(409)
  release?.()
  expect((await slow).statusCode, (await request(`games/${base.gameId}/latest-draft`, author)).body)
    .toBe(200)
  expect((await request(`games/${base.gameId}/latest-draft`, author)).json()).toEqual(base)
})

it('сохраняет mood в route и addCache', async () => {
  const { request, login } = start()
  const author = await login()

  const forCache = await create(request, author, v3Idea, { format: 'world' })
  const mooded = DraftSchema.parse((await request('generations', author, moodBody(forCache, 'quiet'))).json())
  const cachedResponse = await request('generations', author, {
    idea: mooded.game.idea,
    edit: 'addCache',
    baseVersionId: mooded.versionId,
    requestId: randomUUID(),
    mode: 'rules',
    format: 'world',
  })
  expect(cachedResponse.statusCode, cachedResponse.body).toBe(200)
  expect(cachedResponse.json().game.mood).toBe('quiet')
  expect(cachedResponse.json().game.quests[0].type).toBe('cache')

  const forRoute = await create(request, author, v3Idea, { format: 'world' })
  const quietRouteBase = DraftSchema.parse(
    (await request('generations', author, moodBody(forRoute, 'mysterious'))).json(),
  )
  const routeResponse = await request('generations', author, {
    idea: quietRouteBase.game.idea,
    edit: { type: 'route', moduleId: 'pattern' },
    baseVersionId: quietRouteBase.versionId,
    requestId: randomUUID(),
    mode: 'rules',
    format: 'world',
  })
  expect(routeResponse.statusCode, routeResponse.body).toBe(200)
  expect(routeResponse.json().game.mood).toBe('mysterious')
})
