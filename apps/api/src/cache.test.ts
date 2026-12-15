import { randomUUID } from 'node:crypto'
import { expect, it } from 'vitest'
import { createGenerator } from '@iskra/generator'
import { GameV3Schema } from '@iskra/contracts'
import { buildApp } from './app'

it('только автор добавляет тайник один раз и повторяет запрос без новой версии', async () => {
  const app = buildApp({ dbPath: ':memory:', origin: 'http://localhost:3000' })
  const login = async () => (await app.inject({
    method: 'POST', url: '/api/v1/session', payload: { nickname: 'Тихий Лис' },
  })).cookies[0].value
  const generate = (sid: string, payload: object) => app.inject({
    method: 'POST', url: '/api/v1/generations', cookies: { sid }, payload,
  })
  try {
    const author = await login()
    const guest = await login()
    const idea = createGenerator().parse('Кот ищет компас в океане').idea
    const input = { idea, mode: 'rules', format: 'world', requestId: randomUUID() }
    const base = (await generate(author, input)).json()
    const command = { ...input, requestId: randomUUID(), edit: 'addCache' }
    expect((await generate(author, command)).statusCode).toBe(400)
    const edit = { ...command, baseVersionId: base.versionId }
    expect((await generate(guest, edit)).statusCode).toBe(404)
    const result = await generate(author, edit)
    expect(result.statusCode).toBe(200)
    const saved = result.json()
    expect(saved).toMatchObject({ gameId: base.gameId, revision: 2 })
    const game = GameV3Schema.parse(saved.game)
    expect(game.map).toEqual(base.game.map)
    expect(game.quests[0]).toMatchObject({ type: 'cache', star: 0 })
    expect((await generate(author, edit)).json()).toEqual(saved)
    const duplicate = { ...command, baseVersionId: saved.versionId, requestId: randomUUID() }
    expect((await generate(author, duplicate)).statusCode).toBe(400)
  } finally {
    await app.close()
  }
})
