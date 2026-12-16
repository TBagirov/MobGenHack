import { it, expect, vi, afterEach } from 'vitest'
import { createApi, message, RequestError } from './client'
import games from '../../../../spec/games.json'
it('показывает понятную причину и время ожидания', () => {
  expect(message(new RequestError('LIMIT', 12))).toContain('12')
  expect(message(new RequestError('GEN_TIMEOUT'))).toContain('сохранилась')
})

afterEach(() => {
  vi.unstubAllGlobals()
})

it('кодирует идентификаторы и валидирует ответы библиотеки', async () => {
  const gameId = 'a/b ?игра'
  const versionId = 'v/1 ?версия'
  const requests: Request[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = new Request(`http://localhost${String(input)}`, init)
      requests.push(request)
      const path = new URL(request.url).pathname
      if (path === '/api/v1/library') return Response.json({ items: [] })
      if (path.startsWith('/api/v1/library/versions/'))
        return Response.json({
          gameId: '8e48a89c-5203-40f7-b765-42ec8fc3d163',
          versionId: '2eb37c72-a696-4f61-b0fd-5d99e3fbb0fc',
          revision: 3,
          source: 'rules',
          game: games[0],
        })
      return Response.json({
        gameId: '8e48a89c-5203-40f7-b765-42ec8fc3d163',
        title: 'Дорога',
        art: 'forest',
        hero: 'owl',
        latestRevision: 2,
        revisionCount: 2,
        revisions: [],
      })
    }),
  )
  const api = createApi()
  expect((await api.library()).items).toEqual([])
  const detail = await api.libraryGame(gameId)
  expect(detail.revisionCount).toBe(2)
  const restored = await api.restore(versionId, {
    requestId: '6e71fd7f-73ae-43ae-8661-a2d7b4fa82e5',
    expectedLatestRevision: 2,
  })
  expect(restored.revision).toBe(3)
  expect(new URL(requests[1].url).pathname).toBe(
    `/api/v1/library/${encodeURIComponent(gameId)}`,
  )
  expect(new URL(requests[2].url).pathname).toBe(
    `/api/v1/library/versions/${encodeURIComponent(versionId)}/restore`,
  )
})
