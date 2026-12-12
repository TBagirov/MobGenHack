import { it, expect, afterEach, vi } from 'vitest'
import games from '../../../spec/games.json'
import { createGenerator } from './index'

const config = { provider: 'ollama', model: 'test-local' } as const
const gen = createGenerator(config)
const { idea, title, scenes, endings } = games[0]
const input = { ...idea, themeId: 'space', goal: 'find', hero: 'robot' } as const
const story = {
  title,
  scenes: scenes.map((s, i) => (i === 0 ? { ...s, text: `Робот на Луне. ${s.text}` } : s)),
  endings,
}
const run = () => gen.build(input, 'auto', 'a', new AbortController().signal)
function response(content: string) {
  return Response.json({ message: { content } })
}
afterEach(() => {
  vi.unstubAllGlobals()
})
it('передаёт только три поля, без параметров автора и версии', async () => {
  const fetch = vi.fn().mockResolvedValue(response(JSON.stringify(story)))
  vi.stubGlobal('fetch', fetch)
  const result = await run()
  expect(result.source).toBe('ollama')
  expect(result.game.idea).toEqual(input)
  const [endpoint, options] = fetch.mock.calls[0]
  expect(endpoint.href).toBe('http://127.0.0.1:11434/api/chat')
  const body = JSON.parse(options.body)
  expect(body.stream).toBe(false)
  expect(body.format.properties.scenes.maxItems).toBe(3)
  expect(JSON.parse(body.messages[1].content)).toEqual({
    world: input.world,
    mission: input.mission,
    heroName: input.heroName,
  })
})
it.each([
  '{',
  JSON.stringify({ ...story, scenes: scenes.slice(1) }),
  JSON.stringify({ ...story, scenes: games[1].scenes }),
  JSON.stringify({ ...story, html: 'not-allowed' }),
])('отклоняет ответ вне формата или замысла', async (raw) => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response(raw)))
  await expect(run()).rejects.toMatchObject({ code: 'GEN_INVALID' })
})
it('при отказе провайдера явный повтор по правилам не вызывает его снова', async () => {
  const fetch = vi.fn().mockRejectedValue(new Error('offline'))
  vi.stubGlobal('fetch', fetch)
  await expect(run()).rejects.toMatchObject({ code: 'GEN_DOWN' })
  const draft = await gen.build(input, 'rules', 'a', new AbortController().signal)
  expect(draft.source).toBe('rules')
  expect(fetch).toHaveBeenCalledTimes(1)
})
it('запрещает внешние адреса и пустую настройку модели', () => {
  expect(() => createGenerator({ ...config, url: 'https://example.invalid' })).toThrow()
  expect(() => createGenerator({ ...config, model: '' })).toThrow()
})
