import type { GameSpec } from '@iskra/contracts'
import { afterEach, expect, it, vi } from 'vitest'
import games from '../../../spec/games.json'
import { createCatalogSnapshot } from './architecture/catalog'
import { createOllamaArchitectureModel } from './architecture/ollama-model'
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

const architectureSpec: GameSpec = {
  schemaVersion: 'game-spec/v1',
  idea: {
    themeId: 'forest',
    world: 'Лес',
    hero: 'fox',
    heroName: 'Лисёнок',
    goal: 'build',
    mission: 'Собрать мостик через ручей',
  },
  requestText: 'Лисёнок ищет три пера среди листьев',
  seed: 'ollama-test',
  constraints: {
    locale: 'ru',
    audience: 'child',
    minNodes: 2,
    maxNodes: 4,
    topology: 'linear',
    worlds: ['forest'],
  },
}

it('архитектурный адаптер отправляет две разные JSON-схемы и возвращает разобранный JSON', async () => {
  const catalog = createCatalogSnapshot(architectureSpec)
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(response(JSON.stringify({ kind: 'plan' })))
    .mockResolvedValueOnce(response(JSON.stringify({ kind: 'content' })))
  vi.stubGlobal('fetch', fetch)
  const model = createOllamaArchitectureModel(config)
  const signal = new AbortController().signal

  await expect(model.plan({ spec: architectureSpec, catalog }, signal)).resolves.toEqual({
    kind: 'plan',
  })
  await expect(
    model.content(
      {
        spec: architectureSpec,
        catalog,
        planDigest: `sha256:${'a'.repeat(64)}`,
        slots: { title: true, intro: true, win: true, nodes: ['n1', 'n2'] },
      },
      signal,
    ),
  ).resolves.toEqual({ kind: 'content' })

  expect(model.descriptor).toEqual({ kind: 'ollama', name: config.model })
  expect(fetch).toHaveBeenCalledTimes(2)
  const first = JSON.parse(fetch.mock.calls[0][1].body as string)
  const second = JSON.parse(fetch.mock.calls[1][1].body as string)
  expect(first.format).not.toEqual(second.format)
  expect(first.format.properties.schemaVersion).toEqual({ const: 'game-plan/v1' })
  expect(second.format.properties.schemaVersion).toEqual({ const: 'content-bundle/v1' })
  expect(Object.keys(second.format.properties.slots.properties.nodes.properties)).toEqual([
    'n1',
    'n2',
  ])
  expect(JSON.parse(first.messages[1].content)).toEqual({ spec: architectureSpec, catalog })
})

it('архитектурный адаптер различает невалидный JSON и недоступную модель', async () => {
  const spec = architectureSpec
  const catalog = createCatalogSnapshot(spec)
  const signal = new AbortController().signal
  const model = createOllamaArchitectureModel(config)

  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response('{')))
  await expect(model.plan({ spec, catalog }, signal)).rejects.toMatchObject({
    code: 'GEN_INVALID',
  })

  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))
  await expect(model.plan({ spec, catalog }, signal)).rejects.toMatchObject({
    code: 'GEN_DOWN',
  })
})
