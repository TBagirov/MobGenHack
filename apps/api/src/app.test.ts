import { it, expect, afterEach } from 'vitest'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createGenerator } from '@iskra/generator'
import { buildApp } from './app'
import { checkContent } from './policy'
const origin = 'http://localhost:3000'
const opened: ReturnType<typeof buildApp>[] = []
const temp: string[] = []
function start(dbPath = ':memory:', generator = createGenerator()) {
  const app = buildApp({ dbPath, origin, generator, timeout: 80 })
  opened.push(app)
  async function request(path: string, sid = '', payload?: object) {
    return app.inject({
      url: '/api/v1/' + path,
      method: payload ? 'POST' : 'GET',
      cookies: { sid },
      payload,
    })
  }
  async function login() {
    return (await request('session', '', { nickname: 'Тихий Лис' })).cookies[0].value
  }
  return { request, login, app }
}
afterEach(async () => {
  for (const app of opened.splice(0)) await app.close()
  for (const path of temp.splice(0)) rmSync(path, { recursive: true, force: true })
})
const idea = createGenerator().parse('Робот ищет звёздную карту в космосе').idea
const input = () => ({ idea, requestId: randomUUID(), mode: 'rules' })
it('сохраняет правки, изолирует авторов, повторяет безопасно, переживает рестарт', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'iskra-'))
  temp.push(dir)
  const path = join(dir, 'test.sqlite')
  const { request, login, app } = start(path)
  const a = await login(),
    b = await login()
  const data = input()
  const first = await request('generations', a, data)
  expect(first.statusCode, first.body).toBe(200)
  const v = first.json()
  expect((await request('generations', a, data)).json()).toEqual(v)
  expect((await request('drafts/' + v.versionId, b)).statusCode).toBe(404)
  expect((await request('publications', b, { versionId: v.versionId })).statusCode).toBe(404)
  const edit = {
    ...input(),
    baseVersionId: v.versionId,
    idea: { ...idea, hero: 'fox', heroName: 'Лисёнок' },
  }
  const next = (await request('generations', a, edit)).json()
  expect(next.revision).toBe(2)
  expect((await request('generations', a, { ...edit, requestId: randomUUID() })).statusCode).toBe(
    409,
  )
  const publish = () => request('publications', a, { versionId: next.versionId })
  const pub = (await publish()).json()
  expect(pub.game).toEqual(next.game)
  expect((await publish()).json()).toEqual(pub)
  expect((await request('feed', b)).json().items).toHaveLength(1)
  await app.close()
  opened.pop()
  const fresh = start(path)
  expect(
    (await fresh.request('publications/' + pub.publicationId, await fresh.login())).json(),
  ).toEqual(pub)
})
it('блокирует контакты, чужой origin и частые вызовы', async () => {
  for (const s of [
    'телефон 123 456 78 90',
    'test@example.invalid',
    'https://example.invalid',
    'дурак',
    'сайт.рф',
  ])
    expect(() => checkContent(s)).toThrow()
  const { app, login, request } = start()
  expect((await request('feed')).statusCode).toBe(401)
  expect(
    (
      await app.inject({
        url: '/api/v1/session',
        method: 'POST',
        headers: { origin: 'https://example.invalid' },
      })
    ).statusCode,
  ).toBe(400)
  const a = await login()
  for (let i = 0; i < 6; i++)
    expect((await request('generations', a, input())).statusCode).toBe(200)
  expect((await request('generations', a, input())).statusCode).toBe(429)
})
it('таймаут и неверный ответ не создают частичных игр', async () => {
  const gen = createGenerator()
  const { login, request } = start(':memory:', gen)
  const author = await login()
  const build = gen.build
  gen.build = () => new Promise(() => {})
  expect((await request('generations', author, input())).statusCode).toBe(504)
  gen.build = async (...args) => {
    const value = await build(...args)
    value.game.scenes[1].choices[1].feedback = 'https://example.invalid'
    return value
  }
  expect((await request('generations', author, input())).statusCode).toBe(502)
  gen.build = build
  expect((await request('generations', author, input())).statusCode).toBe(200)
})
