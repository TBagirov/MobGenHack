import { randomUUID } from 'node:crypto'
import { ArchitectureGenerationResultSchema, worldThemes } from '@iskra/contracts'
import { architectureDigest, canWin } from '@iskra/generator'
import { expect, it } from 'vitest'
import { buildApp } from './app'

it.each(worldThemes[0].goals)('Архитектор: $label, повтор, приватный план и публикация', async (goal) => {
  const app = buildApp({ dbPath: ':memory:', origin: 'http://localhost:3000' })
  const login = async () => (await app.inject({
    method: 'POST', url: '/api/v1/session', payload: { nickname: 'Тихий Лис' },
  })).cookies[0].value
  const request = (sid: string, path: string, payload?: object) => app.inject({
    method: payload ? 'POST' : 'GET', url: `/api/v1/${path}`, cookies: { sid }, payload,
  })
  try {
    const author = await login()
    const guest = await login()
    const input = {
      requestId: randomUUID(), requestText: 'Приключение в лесу',
      idea: { themeId: 'forest', world: 'Лес', hero: 'cat', heroName: 'Кот', goal: goal.id, mission: goal.label },
    }
    const create = (body: object) => request(author, 'architecture/generations', body)
    const first = await create(input)
    expect(first.statusCode, first.body).toBe(200)
    const { draft, architecture } = ArchitectureGenerationResultSchema.parse(first.json())
    expect(draft.game.schemaVersion === 3 && canWin(draft.game)).toBe(true)
    expect(architecture.digests.game).toBe(architectureDigest(draft.game))
    expect((await create(input)).json()).toEqual(first.json())
    expect((await create({ ...input, requestText: 'Другой замысел' })).statusCode).toBe(409)
    const path = `architecture/versions/${draft.versionId}`
    expect((await request(guest, path)).statusCode).toBe(404)
    expect((await request(author, path)).json()).toEqual(architecture)
    const publication = await request(author, 'publications', { versionId: draft.versionId })
    expect(publication.json().game).toEqual(draft.game)
    expect(publication.body).not.toContain(input.requestText)
    expect(publication.json()).not.toHaveProperty('architecture')
    const edit = { ...input, requestId: randomUUID(), baseVersionId: draft.versionId }
    const next = ArchitectureGenerationResultSchema.parse((await create(edit)).json())
    expect(next.draft.revision).toBe(2)
    expect((await create({ ...edit, requestId: randomUUID() })).statusCode).toBe(409)
    const restore = await request(author, `library/versions/${draft.versionId}/restore`, {
      requestId: randomUUID(), expectedLatestRevision: 2,
    })
    expect((await request(author, `architecture/versions/${restore.json().versionId}`)).json())
      .toEqual({ ...architecture, versionId: restore.json().versionId, revision: 3 })
  } finally {
    await app.close()
  }
})
