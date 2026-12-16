import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ArchitectureViewSchema, GameV3Schema, type Generator, type Idea } from '@iskra/contracts'
import { type ArchitectureContentRequest, type ArchitectureModel, type ArchitecturePlanRequest, canWin, createArchitectureTestModel, createGenerator } from '@iskra/generator'
import Database from 'better-sqlite3'
import { afterEach, expect, it } from 'vitest'
import { buildApp } from './app'

const origin = 'http://localhost:3000'
const generator = createGenerator()
const forestIdea: Idea = generator.parse('Лисёнок помогает совёнку вернуться в гнездо в лесу').idea
const opened: ReturnType<typeof buildApp>[] = []
const temp: string[] = []
afterEach(async () => { for (const app of opened.splice(0)) await app.close(); for (const path of temp.splice(0)) rmSync(path, { recursive: true, force: true }) })
const tmp = () => { const dir = mkdtempSync(join(tmpdir(), 'iskra-architecture-')); temp.push(dir); return join(dir, 'test.sqlite') }
function boot(options: { dbPath?: string; model?: ArchitectureModel; timeout?: number; customGenerator?: Generator } = {}) {
  const app = buildApp({ dbPath: options.dbPath ?? ':memory:', origin, generator: options.customGenerator ?? generator, architectureModel: options.model, timeout: options.timeout ?? 80 })
  opened.push(app)
  const call = (method: 'GET' | 'POST', path: string, sid = '', payload?: object) => app.inject({ method, url: `/api/v1/${path}`, cookies: { sid }, ...(payload === undefined ? {} : { payload }) })
  return { app, post: (path: string, sid: string, payload: object) => call('POST', path, sid, payload), get: (path: string, sid: string) => call('GET', path, sid), async login() { return (await call('POST', 'session', '', { nickname: 'Тихий Лис' })).cookies[0].value } }
}
async function stop(app: ReturnType<typeof buildApp>) { const index = opened.indexOf(app); if (index >= 0) opened.splice(index, 1); await app.close() }
type Reply = ReturnType<ReturnType<typeof boot>['post']>
const ok = async (promise: Reply) => { const response = await promise; expect(response.statusCode, response.body).toBe(200); return response.json() }
const bad = async (promise: Reply, status: number, code?: string) => { const response = await promise; expect(response.statusCode, response.body).toBe(status); if (code) expect(response.json().code).toBe(code); return response }
function planFor(r: ArchitecturePlanRequest) {
  const v = (id: string) => r.catalog.bricks.find((brick) => brick.id === id)?.version
  return { schemaVersion: 'game-plan/v1', catalogDigest: r.catalog.digest, seed: r.spec.seed, startNodeId: 'n1', nodes: [
    { id: 'n1', textRef: 'n1', brick: { id: 'quest.talk', version: v('quest.talk') }, bindings: { npc: 'npc.owl' } },
    { id: 'n2', textRef: 'n2', brick: { id: 'quest.collect', version: v('quest.collect') }, bindings: { objects: ['branch.1', 'branch.2'] } },
    { id: 'n3', textRef: 'n3', brick: { id: 'quest.build', version: v('quest.build') }, bindings: { materials: ['branch.1', 'branch.2'], placeId: 'place.bridge' } },
  ],
    edges: [{ from: 'n1', to: 'n2', when: { op: 'always' } }, { from: 'n2', to: 'n3', when: { op: 'ownsAll', items: ['branch.1', 'branch.2'] } }],
    goals: [{ nodeId: 'n3', outcome: 'win' }], resources: ['branch.1', 'branch.2'].map((id) => ({ id, type: 'resource', initial: 0 })) }
}
function contentFor(r: ArchitectureContentRequest) { return { schemaVersion: 'content-bundle/v1', planDigest: r.planDigest, locale: 'ru', style: 'calm-fairytale-forest',
    slots: { title: 'Мостик через ручей', intro: 'Лисёнок собирает ветки, чтобы помочь лесным друзьям перейти ручей.', win: 'Мостик готов, и лесная тропа снова открыта для всех.',
      nodes: Object.fromEntries(r.slots.nodes.map((id) => [id, { text: `Лисёнок делает добрый шаг ${id} и внимательно смотрит на лесную тропу.`, hint: 'Подойди ближе и выбери действие.' }])) } } }
const model = () => createArchitectureTestModel({ plan: planFor, content: contentFor })
const input = (overrides: Record<string, unknown> = {}) => ({ idea: forestIdea, requestText: 'Лисёнок собирает ветки для мостика через ручей', requestId: randomUUID(), ...overrides })
function counts(path: string) { const db = new Database(path, { readonly: true }); try { return Object.fromEntries(['games', 'versions', 'architectures', 'requests'].map((table) => [table, (db.prepare(`SELECT count(*) AS n FROM ${table}`).get() as { n: number }).n])) } finally { db.close() } }
const empty = { games: 0, versions: 0, architectures: 0, requests: 0 }
it('атомарно сохраняет архитектуру, повторяет запрос и не раскрывает sidecar', async () => {
  const path = tmp(), api = boot({ dbPath: path, model: model() }), author = await api.login(), guest = await api.login(), data = input()
  await bad(api.post('architecture/generations', '', input()), 401)
  const result = await ok(api.post('architecture/generations', author, data)), game = GameV3Schema.parse(result.draft.game)
  expect(result.draft).toMatchObject({ revision: 1, source: 'ollama', gameId: expect.any(String), versionId: expect.any(String) })
  expect(result.architecture).toMatchObject({ schemaVersion: 'architecture-view/v1', versionId: result.draft.versionId, revision: 1, model: { kind: 'test', name: 'test-model' } })
  expect(ArchitectureViewSchema.parse(result.architecture)).toEqual(result.architecture)
  expect(canWin(game)).toBe(true)
  expect(result.architecture.plan.nodes.map((node: { brick: { id: string } }) => node.brick.id)).toEqual(['quest.talk', 'quest.collect', 'quest.build'])
  expect(await ok(api.get(`architecture/versions/${result.draft.versionId}`, author))).toEqual(result.architecture)
  await bad(api.get(`architecture/versions/${result.draft.versionId}`, guest), 404)
  expect(await ok(api.post('architecture/generations', author, data))).toEqual(result)
  await bad(api.post('architecture/generations', author, { ...data, requestText: 'Другое описание той же мирной лесной прогулки' }), 409)
  const snapshot = await ok(api.post('publications', author, { versionId: result.draft.versionId }))
  for (const key of ['architecture', 'plan', 'content', 'report', 'model', 'requestText']) expect(snapshot).not.toHaveProperty(key)
  expect(await ok(api.get(`publications/${snapshot.publicationId}`, guest))).toEqual(snapshot)
  await stop(api.app)
  expect(await ok(boot({ dbPath: path }).post('architecture/generations', author, data))).toEqual(result)
  expect(counts(path)).toEqual({ games: 1, versions: 1, architectures: 1, requests: 1 })
})
it('отдаёт GEN_DOWN без записи, если модель не настроена или недоступна', async () => {
  const offline = createArchitectureTestModel({ plan: () => Promise.reject(Object.assign(new Error('offline'), { code: 'GEN_DOWN' })), content: contentFor })
  for (const chosen of [undefined, offline]) {
    const path = tmp(), api = boot({ dbPath: path, model: chosen })
    await bad(api.post('architecture/generations', await api.login(), input()), 503, 'GEN_DOWN')
    expect(counts(path)).toEqual(empty)
  }
})
it('даёт не более одного repair и не пишет невалидный или просроченный результат', async () => {
  const invalid = createArchitectureTestModel({ plan: () => ({ invalid: true }), content: contentFor }), invalidPath = tmp(), invalidApi = boot({ dbPath: invalidPath, model: invalid })
  await bad(invalidApi.post('architecture/generations', await invalidApi.login(), input()), 502, 'GEN_INVALID')
  expect([invalid.calls.plan.length, invalid.calls.content.length, counts(invalidPath)]).toEqual([2, 0, empty])
  const pending = createArchitectureTestModel({ plan: () => new Promise(() => {}), content: contentFor }), timeoutPath = tmp(), timeoutApi = boot({ dbPath: timeoutPath, model: pending, timeout: 20 })
  await bad(timeoutApi.post('architecture/generations', await timeoutApi.login(), input()), 504, 'GEN_TIMEOUT')
  expect([pending.calls.plan.length, pending.calls.content.length, counts(timeoutPath)]).toEqual([1, 0, empty])
})
it('проверяет вход, владельца baseVersionId и устаревшую ревизию', async () => {
  const chosen = model(), api = boot({ model: chosen }), author = await api.login(), guest = await api.login()
  await bad(api.post('architecture/generations', author, { ...input(), plan: {} }), 400, 'INVALID')
  await bad(api.post('architecture/generations', author, { ...input(), requestText: 'Напишите на test@example.invalid' }), 422, 'CONTENT')
  await bad(api.post('architecture/generations', author, { ...input(), idea: { ...forestIdea, themeId: 'ocean', world: 'Океан' } }), 400, 'INVALID')
  await bad(api.post('architecture/generations', author, { ...input(), idea: { ...forestIdea, world: 'Океан' } }), 400, 'INVALID')
  const first = await ok(api.post('architecture/generations', author, input())), baseId = first.draft.versionId, before = chosen.calls.plan.length
  await bad(api.post('architecture/generations', guest, input({ baseVersionId: baseId })), 404)
  await bad(api.post('architecture/generations', author, input({ baseVersionId: baseId, idea: { ...forestIdea, heroName: 'Совёнок' } })), 400)
  expect(chosen.calls.plan).toHaveLength(before)
  const second = await ok(api.post('architecture/generations', author, input({ baseVersionId: baseId })))
  expect(second.draft.revision).toBe(2)
  await bad(api.post('architecture/generations', author, input({ baseVersionId: baseId })), 409)
  expect(await ok(api.get(`games/${first.draft.gameId}/latest-draft`, author))).toMatchObject({ revision: 2, versionId: second.draft.versionId })
})
it('не допускает одновременную обычную и архитектурную генерацию одного автора', async () => {
  const customGenerator = createGenerator()
  let releaseArch!: () => void, startedArch!: () => void
  const archGate = new Promise<void>((resolve) => { releaseArch = resolve }), archStarted = new Promise<void>((resolve) => { startedArch = resolve })
  const blockedModel = createArchitectureTestModel({ plan: async (request) => { startedArch(); await archGate; return planFor(request) }, content: contentFor })
  const api = boot({ customGenerator, model: blockedModel }), author = await api.login(), pending = api.post('architecture/generations', author, input())
  await archStarted
  try { await bad(api.post('generations', author, { idea: forestIdea, requestId: randomUUID(), mode: 'rules', format: 'world' }), 409) } finally { releaseArch() }
  await ok(pending)
  const originalBuild = customGenerator.build
  let releaseOrdinary!: () => void, startedOrdinary!: () => void
  const ordinaryGate = new Promise<void>((resolve) => { releaseOrdinary = resolve }), ordinaryStarted = new Promise<void>((resolve) => { startedOrdinary = resolve })
  customGenerator.build = async (...args) => { startedOrdinary(); await ordinaryGate; return originalBuild(...args) }
  const ordinary = api.post('generations', author, { idea: forestIdea, requestId: randomUUID(), mode: 'rules', format: 'world' })
  await ordinaryStarted
  try { await bad(api.post('architecture/generations', author, input()), 409) } finally { releaseOrdinary() }
  await ok(ordinary)
})
it('ограничивает новые архитектурные запросы, но не повтор уже сохранённого', async () => {
  const api = boot({ model: model() }), author = await api.login(), first = input()
  await ok(api.post('architecture/generations', author, first))
  for (let index = 0; index < 5; index++) await ok(api.post('architecture/generations', author, input()))
  await ok(api.post('architecture/generations', author, first))
  await bad(api.post('architecture/generations', author, input()), 429, 'LIMIT')
})
it('копирует sidecar при restore и не создаёт его для обычной версии', async () => {
  const path = tmp(), api = boot({ dbPath: path, model: model() }), author = await api.login()
  const first = await ok(api.post('architecture/generations', author, input())), second = await ok(api.post('architecture/generations', author, input({ baseVersionId: first.draft.versionId })))
  expect(second.draft.revision).toBe(2)
  const restoreRequest = randomUUID(), restored = await ok(api.post(`library/versions/${first.draft.versionId}/restore`, author, { requestId: restoreRequest, expectedLatestRevision: 2 }))
  expect(restored.revision).toBe(3)
  expect(await ok(api.get(`architecture/versions/${restored.versionId}`, author))).toMatchObject({ versionId: restored.versionId, revision: 3, model: first.architecture.model, plan: first.architecture.plan, report: first.architecture.report, digests: first.architecture.digests })
  expect(await ok(api.post(`library/versions/${first.draft.versionId}/restore`, author, { requestId: restoreRequest, expectedLatestRevision: 2 }))).toEqual(restored)
  expect(counts(path).architectures).toBe(3)
  const ordinary = await ok(api.post('generations', author, { idea: forestIdea, requestId: randomUUID(), mode: 'rules', format: 'world' }))
  await ok(api.post('generations', author, { idea: forestIdea, requestId: randomUUID(), mode: 'rules', format: 'world', baseVersionId: ordinary.versionId }))
  const ordinaryRestore = await ok(api.post(`library/versions/${ordinary.versionId}/restore`, author, { requestId: randomUUID(), expectedLatestRevision: 2 }))
  await bad(api.get(`architecture/versions/${ordinaryRestore.versionId}`, author), 404)
})
it('откатывает version, sidecar и request при сбое записи архитектуры', async () => {
  const path = tmp(), api = boot({ dbPath: path, model: model() }), author = await api.login(), data = input(), db = new Database(path)
  try {
    db.exec("CREATE TRIGGER broken_architecture BEFORE INSERT ON architectures BEGIN SELECT RAISE(ABORT,'storage-test'); END")
    const failed = await bad(api.post('architecture/generations', author, data), 500, 'INTERNAL')
    expect(failed.body).not.toContain('storage-test')
    expect(counts(path)).toEqual(empty)
    db.exec('DROP TRIGGER broken_architecture')
    db.exec("CREATE TRIGGER broken_request BEFORE INSERT ON requests BEGIN SELECT RAISE(ABORT,'storage-test'); END")
    await bad(api.post('architecture/generations', author, data), 500, 'INTERNAL')
    expect(counts(path)).toEqual(empty)
    db.exec('DROP TRIGGER broken_request')
    await ok(api.post('architecture/generations', author, data))
    expect(counts(path)).toEqual({ games: 1, versions: 1, architectures: 1, requests: 1 })
  } finally { db.close() }
})
