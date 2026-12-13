import { it, expect, afterEach } from 'vitest'
import { buildApp } from './app'
import type { Recognize } from './voice'
const servers: ReturnType<typeof buildApp>[] = []
afterEach(async () => {
  for (const app of servers.splice(0)) await app.close()
})
async function setup(recognize?: Recognize) {
  let time = 0
  const app = buildApp({
    dbPath: ':memory:',
    origin: 'http://localhost:3000',
    recognize,
    voiceTimeout: 40,
    now: () => time,
  })
  servers.push(app)
  const login = await app.inject({
    url: '/api/v1/session',
    method: 'POST',
    payload: { nickname: 'Тихий Лис' },
  })
  const sid = login.cookies[0].value
  const send = (payload = Buffer.from('voice'), type = 'audio/webm;codecs=opus', cookie = sid) =>
    app.inject({
      method: 'POST',
      url: '/api/v1/voice',
      headers: { 'content-type': type },
      cookies: { sid: cookie },
      payload,
    })
  return {
    app,
    send,
    advance: () => {
      time += 60000
    },
  }
}
it('проверяет авторизацию и конфигурацию', async () => {
  const { app, send } = await setup()
  expect((await app.inject('/api/v1/catalog')).json().voiceEnabled).toBe(false)
  expect((await send(undefined, undefined, 'bad')).statusCode).toBe(401)
  expect((await send()).statusCode).toBe(503)
})
it('передаёт только звук и возвращает проверенный текст', async () => {
  const { app, send, advance } = await setup(async (data, type) => {
    expect(data.toString()).toBe('voice')
    expect(type).toContain('audio/webm')
    return { text: 'Робот ищет звёздную карту в космосе' }
  })
  expect((await app.inject('/api/v1/catalog')).json().voiceEnabled).toBe(true)
  for (let i = 0; i < 6; i++) expect((await send()).json().text).toContain('Робот')
  expect((await send()).statusCode).toBe(429)
  advance()
  expect((await send()).statusCode).toBe(200)
})
it('отказывает на неверном формате, лишнем размере, контактах и молчании', async () => {
  let text = 'https://example.invalid'
  const { send } = await setup(async () => ({ text }))
  expect((await send(undefined, 'text/plain')).statusCode).toBe(415)
  expect((await send(Buffer.alloc(2097153))).statusCode).toBe(413)
  expect((await send()).json().code).toBe('CONTENT')
  text = 'сайт.рф'
  expect((await send()).json().code).toBe('CONTENT')
  text = 'дурак'
  expect((await send()).json().code).toBe('CONTENT')
  text = ''
  expect((await send()).json().code).toBe('NO_SPEECH')
})
it('отмена по таймауту освобождает запись', async () => {
  let first = true
  const { send } = await setup(async () => {
    if (first) {
      first = false
      return new Promise(() => {})
    }
    return { text: 'Лесная игра' }
  })
  expect((await send()).json().code).toBe('VOICE_DOWN')
  expect((await send()).statusCode).toBe(200)
})
