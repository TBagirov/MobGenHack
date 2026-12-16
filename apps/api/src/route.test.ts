import { randomUUID } from 'node:crypto'
import { afterEach, expect, it } from 'vitest'
import { createGenerator } from '@iskra/generator'
import type { Idea } from '@iskra/contracts'
import { buildApp } from './app'

const origin = 'http://localhost:3000'
const opened: ReturnType<typeof buildApp>[] = []
const idea: Idea = {
  themeId: 'forest',
  world: 'Лес',
  hero: 'fox',
  heroName: 'Лисёнок',
  goal: 'find',
  mission: 'Найти искры',
}
const coralIdea: Idea = {
  ...idea,
  themeId: 'ocean',
  world: 'Океан',
  goal: 'rescue',
  mission: 'Оживи кораллы',
}

function start() {
  const app = buildApp({
    dbPath: ':memory:',
    origin,
    generator: createGenerator(),
    timeout: 80,
    limitScale: 20,
  })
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

async function baseGame(
  request: ReturnType<typeof start>['request'],
  sid: string,
  sourceIdea = idea,
) {
  const generated = await request('generations', sid, {
    idea: sourceIdea,
    requestId: randomUUID(),
    mode: 'rules',
    format: 'world',
  })
  expect(generated.statusCode, generated.body).toBe(200)
  return generated.json()
}

function routeRequest(base: { versionId: string }, moduleId: string, requestId = randomUUID()) {
  return {
    idea,
    edit: { type: 'route', moduleId },
    baseVersionId: base.versionId,
    requestId,
    mode: 'rules',
    format: 'world',
  }
}

it('создаёт следующую версию маршрута, повторяет её безопасно и не меняет базу', async () => {
  const { request, login } = start()
  const sid = await login()
  const base = await baseGame(request, sid)
  const body = routeRequest(base, 'gift')
  const first = await request('generations', sid, body)
  expect(first.statusCode, first.body).toBe(200)
  const route = first.json()
  expect(route.gameId).toBe(base.gameId)
  expect(route.versionId).not.toBe(base.versionId)
  expect(route.revision).toBe(base.revision + 1)
  expect(route.game.map).toEqual(base.game.map)
  expect(route.game.start).toEqual(base.game.start)
  expect(route.game.hero).toEqual(base.game.hero)
  expect(route.game.idea).toEqual(base.game.idea)
  expect(route.game.quests.map((quest: { type: string }) => quest.type)).toEqual([
    'talk', 'collect', 'deliver', 'collect',
  ])

  const replay = await request('generations', sid, body)
  expect(replay.statusCode, replay.body).toBe(200)
  expect(replay.json()).toEqual(route)
  expect((await request('generations', sid, {
    ...body,
    edit: { type: 'route', moduleId: 'pattern' },
  })).statusCode).toBe(409)
  expect((await request('generations', sid, routeRequest(base, 'pattern'))).statusCode).toBe(409)

  const original = await request(`drafts/${base.versionId}`, sid)
  expect(original.statusCode).toBe(200)
  expect(original.json()).toEqual(base)
  const latest = await request(`games/${base.gameId}/latest-draft`, sid)
  expect(latest.statusCode, latest.body).toBe(200)
  expect(latest.json()).toEqual(route)
})

it('отклоняет чужую или неподходящую базу и изменённую идею до записи', async () => {
  const { request, login } = start()
  const author = await login()
  const other = await login('Лунный Кит')
  const base = await baseGame(request, author)
  expect((await request('generations', other, routeRequest(base, 'pattern'))).statusCode).toBe(404)

  const invalidIdea = await request('generations', author, {
    ...routeRequest(base, 'pattern'),
    idea: { ...idea, heroName: 'Другой герой' },
  })
  expect(invalidIdea.statusCode).toBe(400)
  expect(invalidIdea.json().code).toBe('INVALID')

  const cache = await request('generations', author, {
    idea,
    edit: 'addCache',
    baseVersionId: base.versionId,
    requestId: randomUUID(),
    mode: 'rules',
    format: 'world',
  })
  expect(cache.statusCode, cache.body).toBe(200)
  const afterCache = cache.json()
  expect((await request('generations', author, {
    ...routeRequest(afterCache, 'gift'),
  })).statusCode).toBe(400)

  const ocean = await baseGame(request, author, {
    ...idea,
    themeId: 'ocean',
    world: 'Океан',
    mission: 'Найти жемчужину',
  })
  expect((await request('generations', author, routeRequest(ocean, 'gift'))).statusCode).toBe(400)
  expect((await request('generations', author, {
    ...routeRequest(base, 'unknown'),
  })).statusCode).toBe(400)
})

it('закрывает latest-draft для чужого автора и отсутствующей игры', async () => {
  const { request, login } = start()
  const author = await login()
  const other = await login('Лунный Кит')
  const base = await baseGame(request, author)
  expect((await request(`games/${base.gameId}/latest-draft`, other)).statusCode).toBe(404)
  expect((await request(`games/${randomUUID()}/latest-draft`, author)).statusCode).toBe(404)
  expect((await request(`games/${base.gameId}/latest-draft`)).statusCode).toBe(401)
})

it('сохраняет старую ветку addCache', async () => {
  const { request, login } = start()
  const sid = await login()
  const base = await baseGame(request, sid)
  const response = await request('generations', sid, {
    idea,
    edit: 'addCache',
    baseVersionId: base.versionId,
    requestId: randomUUID(),
    mode: 'rules',
    format: 'world',
  })
  expect(response.statusCode, response.body).toBe(200)
  expect(response.json().revision).toBe(2)
  expect(response.json().game.quests[0].type).toBe('cache')
})

it('отклоняет маршрут и тайник для кораллового сада без создания новой версии', async () => {
  const { request, login } = start()
  const sid = await login()
  const base = await baseGame(request, sid, coralIdea)
  expect(base.game.quests.map((quest: { type: string }) => quest.type)).toEqual(['talk', 'collect', 'garden'])

  const cache = await request('generations', sid, {
    idea: coralIdea,
    edit: 'addCache',
    baseVersionId: base.versionId,
    requestId: randomUUID(),
    mode: 'rules',
    format: 'world',
  })
  expect(cache.statusCode, cache.body).toBe(400)
  expect(cache.json().code).toBe('INVALID')

  const route = await request('generations', sid, {
    idea: coralIdea,
    edit: { type: 'route', moduleId: 'gift' },
    baseVersionId: base.versionId,
    requestId: randomUUID(),
    mode: 'rules',
    format: 'world',
  })
  expect(route.statusCode, route.body).toBe(400)
  expect(route.json().code).toBe('INVALID')

  const latest = await request(`games/${base.gameId}/latest-draft`, sid)
  expect(latest.statusCode, latest.body).toBe(200)
  expect(latest.json()).toEqual(base)
})
