import Database from 'better-sqlite3'
import { it, expect, afterEach, vi } from 'vitest'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { canWin, createGenerator } from '@iskra/generator'
import { GameV3Schema } from '@iskra/contracts'
import worlds from '../../../spec/worlds.json'
import { buildApp } from './app'
import games from '../../../spec/games.json'
import { checkContent } from './policy'
const origin = 'http://localhost:3000'
const opened: ReturnType<typeof buildApp>[] = []
const temp: string[] = []
function start(
  dbPath = ':memory:',
  generator = createGenerator(),
  now = Date.now,
  staticDir?: string,
) {
  const app = buildApp({ dbPath, origin, generator, now, staticDir, timeout: 80 })
  opened.push(app)
  async function request(path: string, sid = '', payload?: object) {
    return app.inject({
      url: `/api/v1/${path}`,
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
  expect((await request(`drafts/${v.versionId}`, b)).statusCode).toBe(404)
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
    (await fresh.request(`publications/${pub.publicationId}`, await fresh.login())).json(),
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
    if (value.game.schemaVersion === 3) throw Error('Ожидалась Книга')
    value.game.scenes[1].choices[1].feedback = 'https://example.invalid'
    return value
  }
  expect((await request('generations', author, input())).statusCode).toBe(502)
  gen.build = build
  expect((await request('generations', author, input())).statusCode).toBe(200)
})

it('разрешает в Океане три цели v3 и сохраняет прежние цели Книги', async () => {
  const { login, request } = start()
  const author = await login()
  const parse = async (text: string) => (await request('ideas/parse', author, { text })).json().idea
  for (const text of ['Помочь китёнку', 'В океане кот помогает киту вернуться к стае']) {
    const idea = await parse(text)
    expect(idea).toMatchObject({ themeId: 'ocean', goal: 'rescue' })
    const result = await request('generations', author, { ...input(), idea, format: 'world' })
    expect(result.json().game).toMatchObject({ schemaVersion: 3, art: 'ocean', idea })
  }
  const pearl = { ...input(), idea: await parse('Кот ищет жемчужину в океане') }
  expect(pearl.idea).toMatchObject({ themeId: 'ocean', goal: 'find', mission: 'Найти жемчужину' })
  const found = await request('generations', author, { ...pearl, format: 'world' })
  expect(found.json().game).toMatchObject({ schemaVersion: 3, art: 'ocean', objects: [{ id: 'pearl' }] })
  const raft = { ...input(), idea: await parse('Кот строит плот в океане') }
  const result = await request('generations', author, { ...raft, format: 'world' })
  expect(result.statusCode, result.body).toBe(200)
  expect(result.json().game).toMatchObject({ schemaVersion: 3, art: 'ocean', idea: { goal: 'build' } })
  for (const data of [pearl, raft])
    expect((await request('generations', author, { ...data, requestId: randomUUID() })).json().game.schemaVersion).toBe(1)
})

it('проверяет формат и достижимость победы до сохранения, включая повтор запроса', async () => {
  const gen = createGenerator()
  const { login, request } = start(':memory:', gen)
  const author = await login()
  const unavailable = await request('generations', author, { ...input(), format: 'world' })
  expect(unavailable.statusCode).toBe(400)
  expect(unavailable.json().code).toBe('INVALID')
  const data = {
    ...input(), format: 'world',
    idea: { ...idea, themeId: 'forest', world: 'Лес', goal: 'find', mission: 'Найти искры' },
  }
  const build = gen.build
  gen.build = (idea, mode, seed, signal) => build(idea, mode, seed, signal)
  expect((await request('generations', author, data)).json().code).toBe('GEN_INVALID')
  gen.build = async (...args) => {
    const result = await build(...args)
    if (result.game.schemaVersion !== 3) throw Error('Ожидался мир')
    const { hero, npcs } = result.game
    // Все соседи старта проходимы по тайлам, но перекрыты персонажами.
    for (const [dx, dy] of [[0, 1], [1, 0], [-1, 0], [0, -1]]) {
      npcs.push({ ...npcs[0], id: `guard-${npcs.length}`, x: hero.x + dx, y: hero.y + dy })
    }
    return result
  }
  expect((await request('generations', author, data)).json().code).toBe('GEN_INVALID')
  gen.build = build
  const saved = await request('generations', author, data)
  expect(saved.statusCode, saved.body).toBe(200)
  expect(saved.json().game.schemaVersion).toBe(3)
  expect((await request('generations', author, { ...data, format: 'book' })).statusCode).toBe(409)
})

function testDatabase() {
  const dir = mkdtempSync(join(tmpdir(), 'iskra-storage-'))
  temp.push(dir)
  return join(dir, 'test.sqlite')
}
it('через API старый плот сохраняет финал при публикации и смене цели туда и обратно', async () => {
  const legacy = GameV3Schema.parse(worlds[1])
  const generator = createGenerator()
  const build = generator.build
  // Первая версия создана прежним генератором. Для правок используем тот же seed эталона.
  generator.build = async () => ({ game: legacy, source: 'rules' })
  const { request, login } = start(':memory:', generator)
  const author = await login()
  const create = async (mission: string, baseVersionId?: string) => {
    const data = { ...input(), idea: generator.parse(mission).idea, format: 'world', baseVersionId }
    const reply = await request('generations', author, data)
    expect(reply.statusCode, reply.body).toBe(200)
    return reply.json()
  }
  const first = await create('Кот собирает плот в океане')
  const published = await request('publications', author, { versionId: first.versionId })
  expect(published.statusCode, published.body).toBe(200)
  generator.build = (idea, mode, _id, signal, format, map) =>
    build(idea, mode, 'legacy-raft', signal, format, map)
  const pearl = await create('Кот ищет жемчужину в океане', first.versionId)
  expect(pearl.game.map).toEqual(legacy.map)
  const third = await create('Кот собирает плот в океане', pearl.versionId)
  expect(third.game).toEqual(legacy)
  const snapshot = await request(`publications/${published.json().publicationId}`, await login())
  expect(snapshot.json().game).toEqual(legacy)
  expect(canWin(GameV3Schema.parse(snapshot.json().game))).toBe(true)
})

it('после перезапуска новый профиль видит снимки Леса и Океана, но не черновики', async () => {
  const path = testDatabase()
  const { request, login, app } = start(path)
  const author = await login()
  const saved = []
  for (const text of [
    'Лисёнок помогает совёнку вернуться в гнездо в лесу',
    'Кот помогает китёнку в океане',
    'Кот ищет компас в океане',
  ]) {
    const idea = createGenerator().parse(text).idea
    const draft = await request('generations', author, { ...input(), idea, format: 'world' })
    expect(draft.statusCode).toBe(200)
    const { versionId, game } = draft.json()
    const publication = await request('publications', author, { versionId })
    expect(publication.statusCode).toBe(200)
    saved.push({ versionId, game, publicationId: publication.json().publicationId })
  }
  await app.close()
  opened.pop()
  const fresh = start(path)
  const guest = await fresh.login()
  for (const { versionId, game, publicationId } of saved) {
    expect((await fresh.request(`drafts/${versionId}`, guest)).statusCode).toBe(404)
    const result = await fresh.request(`publications/${publicationId}`, guest)
    expect(result.json().game).toEqual(game)
  }
})

it('перепроверяет изменённое содержимое и структуру перед публикацией', async () => {
  const path = testDatabase()
  const { login, request } = start(path)
  const sid = await login()
  const { versionId, game } = (await request('generations', sid, input())).json()
  const db = new Database(path)
  try {
    const change = db.prepare('UPDATE versions SET body=? WHERE id=?')
    game.scenes[1].choices[0].feedback = 'https://example.invalid'
    change.run(JSON.stringify(game), versionId)
    expect((await request('publications', sid, { versionId })).json().code).toBe('CONTENT')
    expect((await request(`drafts/${versionId}`, sid)).statusCode).toBe(422)
    expect((await request('feed', sid)).json().items).toEqual([])
    game.scenes[1].choices[0].feedback = 'Крепкая ветка держит.'
    game.title = 'дурак'
    change.run(JSON.stringify(game), versionId)
    expect((await request('publications', sid, { versionId })).json().code).toBe('CONTENT')
    expect((await request('feed', sid)).json().items).toEqual([])
    game.title = 'Мост над ручьём'
    game.scenes[0].hint = 'теле'
    game.scenes[0].choices[0].label = 'грам'
    change.run(JSON.stringify(game), versionId)
    expect((await request('publications', sid, { versionId })).json().code).toBe('CONTENT')
    expect((await request('feed', sid)).json().items).toEqual([])
    change.run('{"scenes":[]}', versionId)
    expect((await request('publications', sid, { versionId })).json().code).toBe('INTERNAL')
    expect((await request('feed', sid)).json().items).toEqual([])
  } finally {
    db.close()
  }
})
it('сбой записи откатывает транзакцию и не маскируется ошибкой генератора', async () => {
  const path = testDatabase()
  const { login, request } = start(path)
  const sid = await login()
  const db = new Database(path)
  try {
    db.exec(
      "CREATE TRIGGER broken BEFORE INSERT ON requests BEGIN SELECT RAISE(ABORT,'storage-test'); END",
    )
    const data = input()
    const response = await request('generations', sid, data)
    expect(response.statusCode).toBe(500)
    expect(response.json().code).toBe('INTERNAL')
    expect(response.body).not.toContain('storage-test')
    expect(db.prepare('SELECT count(*) AS n FROM versions').get()).toEqual({ n: 0 })
    db.exec('DROP TRIGGER broken')
    expect((await request('generations', sid, data)).statusCode).toBe(200)
  } finally {
    db.close()
  }
})
it('не допускает две правки одной базы, сохраняет снимки и ответы при повторе', async () => {
  const gen = createGenerator()
  const { login, request } = start(':memory:', gen)
  const sid = await login()
  const v1 = (await request('generations', sid, input())).json()
  const pub1 = (await request('publications', sid, { versionId: v1.versionId })).json()
  const data = {
    ...input(),
    baseVersionId: v1.versionId,
    idea: { ...idea, hero: 'fox', heroName: 'Лисёнок' },
  }
  const [one, two] = await Promise.all([
    request('generations', sid, data),
    request('generations', sid, { ...data, requestId: randomUUID() }),
  ])
  expect([one.statusCode, two.statusCode].sort()).toEqual([200, 409])
  const v2 = (one.statusCode === 200 ? one : two).json()
  expect(v2.revision).toBe(2)
  const pub2 = (await request('publications', sid, { versionId: v2.versionId })).json()
  expect(pub2.publicationId).not.toEqual(pub1.publicationId)
  expect((await request(`publications/${pub1.publicationId}`, sid)).json()).toEqual(pub1)
  expect((await request('publications', sid, { versionId: v2.versionId })).json()).toEqual(pub2)
  expect((await request('feed', sid)).json().items).toHaveLength(2)
})
it('после потери ответа и рестарта не создаёт дубликаты', async () => {
  const path = testDatabase()
  const first = start(path)
  const sid = await first.login()
  const data = input()
  const draft = (await first.request('generations', sid, data)).json()
  await first.request('publications', sid, { versionId: draft.versionId })
  await first.app.close()
  opened.pop()
  const { request, login } = start(path)
  expect((await request('generations', sid, data)).json()).toEqual(draft)
  expect((await request('generations', sid, { ...data, mode: 'auto' })).statusCode).toBe(409)
  const pub = (await request('publications', sid, { versionId: draft.versionId })).json()
  const other = await login()
  const feed = (await request('feed', other)).json()
  expect(feed.items.map((item: { publicationId: string }) => item.publicationId)).toEqual([
    pub.publicationId,
  ])
  expect((await request(`drafts/${draft.versionId}`, other)).statusCode).toBe(404)
})
it('границы окна запросов, срока действия сессии и выход', async () => {
  let time = 0
  const { login, request, app } = start(':memory:', createGenerator(), () => time)
  const sid = await login()
  for (let n = 0; n < 6; n++)
    expect((await request('generations', sid, input())).statusCode).toBe(200)
  time = 59999
  expect((await request('generations', sid, input())).headers['retry-after']).toBe('1')
  time++
  expect((await request('generations', sid, input())).statusCode).toBe(200)
  time = 604800000
  expect((await request('session', sid)).statusCode).toBe(401)
  const next = await login()
  expect((await request('session', next)).statusCode).toBe(200)
  for (let n = 0; n < 2; n++)
    expect(
      (await app.inject({ method: 'DELETE', url: '/api/v1/session', cookies: { sid: next } }))
        .statusCode,
    ).toBe(204)
  expect((await request('feed', next)).statusCode).toBe(401)
})
it('у 21 публикации в одну миллисекунду нет пропусков и дублей', async () => {
  const { request, login } = start(':memory:', createGenerator(), () => 1000)
  const ids: string[] = []
  let sid = ''
  for (let i = 0; i < 21; i++) {
    if (i % 6 === 0) sid = await login()
    const { versionId } = (await request('generations', sid, input())).json()
    const result = await request('publications', sid, { versionId })
    expect(result.statusCode).toBe(200)
    ids.push(result.json().publicationId)
  }
  const first = (await request('feed', sid)).json()
  expect(first.items).toHaveLength(20)
  const last = (await request(`feed?cursor=${first.nextCursor}`, sid)).json()
  expect(last.nextCursor).toBeNull()
  expect([...first.items, ...last.items].map((x) => x.publicationId)).toEqual(ids.sort().reverse())
  expect((await request(`feed?cursor=${randomUUID()}`, sid)).statusCode).toBe(400)
})
it('запрещает редактирование чужого черновика и подстановку игры в публикацию', async () => {
  const { request, login } = start()
  const a = await login(),
    b = await login()
  const { versionId, game } = (await request('generations', a, input())).json()
  expect(
    (await request('generations', b, { ...input(), baseVersionId: versionId })).statusCode,
  ).toBe(404)
  expect((await request('publications', a, { versionId, game })).statusCode).toBe(400)
  expect((await request('feed', b)).json().items).toEqual([])
})

it('миграция старой базы не стирает игры и отказывается от неизвестной версии', async () => {
  const path = testDatabase()
  const first = start(path)
  const sid = await first.login()
  const original = (await first.request('generations', sid, input())).json()
  await first.app.close()
  opened.pop()
  const legacy = new Database(path)
  legacy.pragma('user_version=0')
  legacy.close()
  const upgraded = start(path)
  expect((await upgraded.request(`drafts/${original.versionId}`, sid)).json()).toEqual(original)
  await upgraded.app.close()
  opened.pop()
  const future = new Database(path)
  try {
    expect(future.pragma('user_version', { simple: true })).toBe(2)
    future.pragma('user_version=3')
    expect(() => start(path)).toThrow('Неизвестная версия')
  } finally {
    future.close()
  }
})

it('формат v2: сохранение, чтение, модерация и публикация поисковой сцены', async () => {
  const { request, login } = start()
  const sid = await login()
  const owlIdea = createGenerator().parse('Лисёнок помогает совёнку вернуться в гнездо в лесу').idea
  const gen = await request('generations', sid, {
    idea: owlIdea,
    requestId: randomUUID(),
    mode: 'rules',
  })
  expect(gen.statusCode, gen.body).toBe(200)
  const draft = gen.json()
  expect(draft.game.schemaVersion).toBe(2)
  expect('items' in draft.game.scenes[0]).toBe(true)
  // чтение черновика и публикация v2
  const read = await request(`drafts/${draft.versionId}`, sid)
  expect(read.statusCode).toBe(200)
  expect(read.json().game.schemaVersion).toBe(2)
  const pub = await request('publications', sid, { versionId: draft.versionId })
  expect(pub.statusCode, pub.body).toBe(200)
  expect(pub.json().game.schemaVersion).toBe(2)
  expect('items' in pub.json().game.scenes[0]).toBe(true)
})

it('формат v2: контент с контактом в поисковых полях отклоняется (422)', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'iskra-'))
  temp.push(dir)
  const path = join(dir, 'test.sqlite')
  const { request, login } = start(path)
  const sid = await login()
  const owlIdea = createGenerator().parse('Лисёнок помогает совёнку вернуться в гнездо в лесу').idea
  const gen = await request('generations', sid, {
    idea: owlIdea,
    requestId: randomUUID(),
    mode: 'rules',
  })
  expect(gen.statusCode, gen.body).toBe(200)
  const draft = gen.json()
  const db = new Database(path)
  const change = db.prepare('UPDATE versions SET body=? WHERE id=?')
  const game = draft.game
  game.scenes[0].items[0].label = 'https://example.invalid'
  change.run(JSON.stringify(game), draft.versionId)
  db.close()
  const read = await request(`drafts/${draft.versionId}`, sid)
  expect(read.statusCode).toBe(422)
})

it('регрессия v1: исторический снимок schemaVersion=1 читается и публикуется без изменений', async () => {
  const path = testDatabase()
  const { request, login } = start(path)
  const sid = await login()
  const gen = await request('generations', sid, input())
  const { versionId } = gen.json()
  const db = new Database(path)
  try {
    // вставляем тело исторической v1-игры из spec/games.json вместо сгенерированного
    db.prepare('UPDATE versions SET body=? WHERE id=?').run(JSON.stringify(games[0]), versionId)
  } finally {
    db.close()
  }
  const read = await request(`drafts/${versionId}`, sid)
  expect(read.statusCode, read.body).toBe(200)
  expect(read.json().game).toEqual(games[0])
  expect(read.json().game.schemaVersion).toBe(1)
  const pub = await request('publications', sid, { versionId })
  expect(pub.statusCode, pub.body).toBe(200)
  expect(pub.json().game).toEqual(games[0])
})

it('HTTP-матрица модерации: отказ на всех точках входа, лента пуста', async () => {
  const { request, login } = start()
  const sid = await login()
  const refused = async (path: string, payload: object, sent: string) => {
    const res = await request(path, sid, payload)
    expect(res.statusCode).toBe(422)
    const body = res.json()
    expect(body.code).toBe('CONTENT')
    expect(Object.keys(body).every((k) => ['code', 'requestId', 'retryAfterSec'].includes(k))).toBe(
      true,
    )
    expect(res.body).not.toContain(sent)
  }
  await refused('ideas/parse', { text: 'Лес и test@example.invalid' }, 'test@example.invalid')
  await refused('ideas/parse', { text: 'Лес и сайт.рф' }, 'сайт.рф')
  await refused('ideas/parse', { text: 'Лес и дурак' }, 'дурак')
  await refused('ideas/parse', { text: 'мой теле грам' }, 'теле грам')
  await refused('ideas/parse', { text: 'Лес и ftp://example.test' }, 'ftp://example.test')
  await refused('ideas/parse', { text: 'Лес и //example.edu' }, '//example.edu')
  const safe = await request('ideas/parse', sid, { text: 'Лисёнок и 3 звезды' })
  expect(safe.statusCode).toBe(200)
  expect(safe.json().idea.heroName).toBe('Лисёнок')
  await refused('generations', { ...input(), idea: { ...idea, world: 'https://example.invalid' } }, 'https://example.invalid')
  await refused('generations', { ...input(), idea: { ...idea, heroName: 'test@example.invalid' } }, 'test@example.invalid')
  await refused('generations', { ...input(), idea: { ...idea, mission: 'дурак' } }, 'дурак')
  await refused('generations', { ...input(), idea: { ...idea, heroName: '<!--Лис-->' } }, '<!--Лис-->')
  expect((await request('feed', sid)).json().items).toEqual([])
})

it('не выводит текст запроса, речь и секреты в журналы', async () => {
  const gen = createGenerator()
  const { request, login } = start(':memory:', gen)
  const sid = await login()
  const spies = (['log', 'error', 'warn', 'info', 'debug'] as const).map((m) =>
    vi.spyOn(console, m).mockImplementation(() => {}),
  )
  const sent = ['test@example.invalid', 'дурак', 'секретная фраза про совёнка']
  let output = ''
  try {
    await request('ideas/parse', sid, { text: `Лес и ${sent[0]}` })
    await request('generations', sid, { ...input(), idea: { ...idea, mission: sent[1] } })
    const build = gen.build
    gen.build = () => new Promise(() => {})
    await request('generations', sid, { ...input(), idea: { ...idea, mission: sent[2] } })
    gen.build = build
    console.log('контрольный вывод шпиона')
  } finally {
    // читать историю ДО mockRestore: восстановление очищает mock.calls
    output = spies
      .flatMap((spy) => spy.mock.calls.flat())
      .map(String)
      .join(' ')
    for (const spy of spies) spy.mockRestore()
  }
  expect(output).toContain('контрольный вывод шпиона') // шпион доказуемо рабочий
  for (const text of sent) expect(output).not.toContain(text)
  expect(output).not.toContain(sid)
  expect(output).not.toContain('Bearer')
})

it('v2-сборка: генерация, чтение, публикация и модерация новых полей', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'iskra-'))
  temp.push(dir)
  const path = join(dir, 'test.sqlite')
  const { request, login } = start(path)
  const sid = await login()
  const bridgeIdea = createGenerator().parse('Лисёнок строит мостик в лесу').idea
  const gen = await request('generations', sid, {
    idea: bridgeIdea,
    requestId: randomUUID(),
    mode: 'rules',
  })
  expect(gen.statusCode, gen.body).toBe(200)
  const draft = gen.json()
  expect(draft.game.schemaVersion).toBe(2)
  expect('pieces' in draft.game.scenes[0]).toBe(true)
  const read = await request(`drafts/${draft.versionId}`, sid)
  expect(read.statusCode).toBe(200)
  const pub = await request('publications', sid, { versionId: draft.versionId })
  expect(pub.statusCode, pub.body).toBe(200)
  expect('pieces' in pub.json().game.scenes[0]).toBe(true)
  // модерация контакта в новых полях
  const db = new Database(path)
  try {
    const change = db.prepare('UPDATE versions SET body=? WHERE id=?')
    const game = draft.game
    game.scenes[0].pieces[0].label = 'https://example.invalid'
    change.run(JSON.stringify(game), draft.versionId)
    expect((await request('publications', sid, { versionId: draft.versionId })).json().code).toBe(
      'CONTENT',
    )
  } finally {
    db.close()
  }
})

it('отдаёт публичную страницу с метаданными снимка, не раскрывая черновик', async () => {
  const staticDir = mkdtempSync(join(tmpdir(), 'iskra-public-'))
  temp.push(staticDir)
  writeFileSync(
    join(staticDir, 'index.html'),
    '<!doctype html><html lang="ru"><head><title>Искра — создай своё приключение</title></head><body><div id="root"></div></body></html>',
  )
  const { app, login, request } = start(':memory:', createGenerator(), Date.now, staticDir)
  const sid = await login()
  const created = await request('generations', sid, input())
  expect(created.statusCode, created.body).toBe(200)
  const draft = created.json()
  const published = await request('publications', sid, { versionId: draft.versionId })
  expect(published.statusCode, published.body).toBe(200)
  const publication = published.json()

  const page = await app.inject({
    method: 'GET',
    url: `/p/${publication.publicationId}`,
    headers: { host: 'attacker.example' },
  })
  expect(page.statusCode, page.body).toBe(200)
  expect(page.headers['content-type']).toBe('text/html; charset=utf-8')
  expect(page.body.match(/<title>/g)).toHaveLength(1)
  expect(page.body).toContain(`<title>${publication.title} — Искра</title>`)
  expect(page.body).toContain(
    `<link rel="canonical" href="${origin}/p/${publication.publicationId}">`,
  )
  expect(page.body).toContain(`<meta property="og:title" content="${publication.title}">`)
  expect(page.body).toContain(`<meta property="og:url" content="${origin}/p/${publication.publicationId}">`)
  expect(page.body).toContain(`<meta property="og:image" content="${origin}/share-card.png">`)
  expect(page.body).toContain(`от ${publication.nickname} в «Искре»`)
  expect(page.body).not.toContain('attacker.example')

  const draftPage = await app.inject({ method: 'GET', url: `/p/${draft.versionId}` })
  expect(draftPage.statusCode).toBe(200)
  expect(draftPage.body).toContain('<title>Искра — создай своё приключение</title>')
  expect(draftPage.body).not.toContain(`<meta property="og:title"`)
  expect(draftPage.body).not.toContain(draft.game.title)

  const missing = await app.inject({ method: 'GET', url: `/p/${randomUUID()}` })
  expect(missing.statusCode).toBe(200)
  expect(missing.body).toContain('<title>Искра — создай своё приключение</title>')
  const invalid = await app.inject({ method: 'GET', url: '/p/not-a-uuid' })
  expect(invalid.statusCode).toBe(200)
  expect(invalid.body).toContain('<title>Искра — создай своё приключение</title>')

  const privateApi = await app.inject({
    method: 'GET',
    url: `/api/v1/publications/${publication.publicationId}`,
  })
  expect(privateApi.statusCode).toBe(401)
})

it('сочетает правку маршрута с библиотекой, публикацией v1 и восстановлением', async () => {
  const { request, login } = start()
  const sid = await login()
  const forestIdea = {
    themeId: 'forest' as const,
    world: 'Лес',
    hero: 'fox' as const,
    heroName: 'Лисёнок',
    goal: 'find' as const,
    mission: 'Найти искры',
  }
  const firstResponse = await request('generations', sid, {
    idea: forestIdea,
    requestId: randomUUID(),
    mode: 'rules',
    format: 'world',
  })
  expect(firstResponse.statusCode, firstResponse.body).toBe(200)
  const first = firstResponse.json()

  const secondResponse = await request('generations', sid, {
    idea: forestIdea,
    requestId: randomUUID(),
    mode: 'rules',
    format: 'world',
    baseVersionId: first.versionId,
    edit: { type: 'route', moduleId: 'pattern' },
  })
  expect(secondResponse.statusCode, secondResponse.body).toBe(200)
  const second = secondResponse.json()
  expect(second).toMatchObject({ gameId: first.gameId, revision: 2 })
  expect(second.versionId).not.toBe(first.versionId)

  const publishedResponse = await request('publications', sid, { versionId: first.versionId })
  expect(publishedResponse.statusCode, publishedResponse.body).toBe(200)
  const publication = publishedResponse.json()

  const list = await request('library', sid)
  expect(list.statusCode, list.body).toBe(200)
  expect(list.json().items).toContainEqual(
    expect.objectContaining({
      gameId: first.gameId,
      title: second.game.title,
      latestRevision: 2,
      revisionCount: 2,
    }),
  )
  const before = await request(`library/${first.gameId}`, sid)
  expect(before.statusCode, before.body).toBe(200)
  expect(before.json().revisions.map((item: { revision: number }) => item.revision)).toEqual([2, 1])
  expect(before.json().revisions[1].publication).toMatchObject({
    publicationId: publication.publicationId,
    publishedAt: publication.publishedAt,
  })

  const restoreRequest = randomUUID()
  const restoredResponse = await request(
    `library/versions/${first.versionId}/restore`,
    sid,
    { requestId: restoreRequest, expectedLatestRevision: 2 },
  )
  expect(restoredResponse.statusCode, restoredResponse.body).toBe(200)
  const restored = restoredResponse.json()
  expect(restored).toMatchObject({ gameId: first.gameId, revision: 3, source: first.source })
  expect(restored.game).toEqual(first.game)

  const replay = await request(`library/versions/${first.versionId}/restore`, sid, {
    requestId: restoreRequest,
    expectedLatestRevision: 2,
  })
  expect(replay.statusCode, replay.body).toBe(200)
  expect(replay.json()).toEqual(restored)

  expect((await request(`drafts/${first.versionId}`, sid)).json()).toEqual(first)
  expect((await request(`drafts/${second.versionId}`, sid)).json()).toEqual(second)
  expect((await request(`publications/${publication.publicationId}`, sid)).json()).toEqual(
    publication,
  )
  const after = await request(`library/${first.gameId}`, sid)
  expect(after.json().revisions.map((item: { revision: number }) => item.revision)).toEqual([
    3, 2, 1,
  ])
  expect(after.json().revisions[0].publication).toBeNull()
  expect(after.json().revisions[2].publication).toMatchObject({
    publicationId: publication.publicationId,
  })
})

it('библиотека изолирует авторов, сохраняет публикации и безопасно восстанавливает ревизию', async () => {
  const { request, login } = start()
  const a = await login()
  const b = await login()

  const firstInput = input()
  const first = (await request('generations', a, firstInput)).json()
  const secondInput = {
    ...input(),
    baseVersionId: first.versionId,
    idea: { ...idea, hero: 'fox', heroName: 'Лисёнок' },
  }
  const second = (await request('generations', a, secondInput)).json()
  expect(second.revision).toBe(2)

  const publicationResponse = await request('publications', a, { versionId: first.versionId })
  expect(publicationResponse.statusCode, publicationResponse.body).toBe(200)
  const publication = publicationResponse.json()

  const before = await request('library', a)
  expect(before.statusCode, before.body).toBe(200)
  expect(before.json().items).toHaveLength(1)
  expect(before.json().items[0]).toMatchObject({
    gameId: first.gameId,
    title: second.game.title,
    latestRevision: 2,
    revisionCount: 2,
  })
  expect((await request('library', b)).json()).toEqual({ items: [] })
  expect((await request(`library/${first.gameId}`, b)).statusCode).toBe(404)

  const firstRequest = randomUUID()
  const secondRequest = randomUUID()
  const restores = await Promise.all([
    request(`library/versions/${first.versionId}/restore`, a, {
      requestId: firstRequest,
      expectedLatestRevision: 2,
    }),
    request(`library/versions/${first.versionId}/restore`, a, {
      requestId: secondRequest,
      expectedLatestRevision: 2,
    }),
  ])
  expect(restores.map((response) => response.statusCode).sort()).toEqual([200, 409])
  const won = restores.find((response) => response.statusCode === 200)
  const wonInput = won === restores[0] ? firstRequest : secondRequest
  const restored = won?.json()
  expect(restored).toMatchObject({ gameId: first.gameId, revision: 3, source: first.source })
  expect(restored.game).toEqual(first.game)

  const replay = await request(`library/versions/${first.versionId}/restore`, a, {
    requestId: wonInput,
    expectedLatestRevision: 2,
  })
  expect(replay.statusCode, replay.body).toBe(200)
  expect(replay.json()).toEqual(restored)
  expect(
    (
      await request(`library/versions/${first.versionId}/restore`, a, {
        requestId: wonInput,
        expectedLatestRevision: 3,
      })
    ).statusCode,
  ).toBe(409)
  expect(
    (
      await request(`library/versions/${second.versionId}/restore`, a, {
        requestId: randomUUID(),
        expectedLatestRevision: 2,
      })
    ).statusCode,
  ).toBe(409)
  expect(
    (
      await request(`library/versions/${restored.versionId}/restore`, a, {
        requestId: randomUUID(),
        expectedLatestRevision: 3,
      })
    ).statusCode,
  ).toBe(409)

  const detail = await request(`library/${first.gameId}`, a)
  expect(detail.statusCode, detail.body).toBe(200)
  expect(detail.json()).toMatchObject({
    gameId: first.gameId,
    title: first.game.title,
    latestRevision: 3,
    revisionCount: 3,
  })
  expect(detail.json().revisions.map((item: { revision: number }) => item.revision)).toEqual([
    3, 2, 1,
  ])
  expect(detail.json().revisions[0].publication).toBeNull()
  expect(detail.json().revisions[1].publication).toBeNull()
  expect(detail.json().revisions[2].publication).toEqual({
    publicationId: publication.publicationId,
    publishedAt: publication.publishedAt,
  })

  expect((await request(`drafts/${first.versionId}`, a)).json()).toEqual(first)
  expect((await request(`drafts/${second.versionId}`, a)).json()).toEqual(second)
  expect((await request(`publications/${publication.publicationId}`, b)).json()).toEqual(
    publication,
  )
  expect(
    (
      await request(`library/versions/${first.versionId}/restore`, b, {
        requestId: randomUUID(),
        expectedLatestRevision: 3,
      })
    ).statusCode,
  ).toBe(404)
  expect((await request(`library/${first.gameId}`, a)).json().revisions).toHaveLength(3)
})

it('восстанавливает вставки v1, v2 и v3 без смены формата', async () => {
  const { request, login } = start()
  const cases = [
    { text: 'Робот ищет звёздную карту в космосе', format: undefined, version: 1 },
    {
      text: 'Лисёнок помогает совёнку вернуться в гнездо в лесу',
      format: undefined,
      version: 2,
    },
    { text: 'Кот ищет жемчужину в океане', format: 'world' as const, version: 3 },
  ]
  const generator = createGenerator()
  for (const sample of cases) {
    const author = await login()
    const parsed = generator.parse(sample.text).idea
    const requestBody = {
      idea: parsed,
      requestId: randomUUID(),
      mode: 'rules' as const,
      ...(sample.format ? { format: sample.format } : {}),
    }
    const firstResponse = await request('generations', author, requestBody)
    expect(firstResponse.statusCode, firstResponse.body).toBe(200)
    const first = firstResponse.json()
    expect(first.game.schemaVersion).toBe(sample.version)
    const nextResponse = await request('generations', author, {
      ...requestBody,
      requestId: randomUUID(),
      baseVersionId: first.versionId,
    })
    expect(nextResponse.statusCode, nextResponse.body).toBe(200)
    expect(nextResponse.json().game.schemaVersion).toBe(sample.version)
    const restoredResponse = await request(
      `library/versions/${first.versionId}/restore`,
      author,
      { requestId: randomUUID(), expectedLatestRevision: 2 },
    )
    expect(restoredResponse.statusCode, restoredResponse.body).toBe(200)
    const restored = restoredResponse.json()
    expect(restored.revision).toBe(3)
    expect(restored.game).toEqual(first.game)
    expect(restored.game.schemaVersion).toBe(sample.version)
    const detail = (await request(`library/${first.gameId}`, author)).json()
    expect(detail.revisions.map((item: { schemaVersion: number }) => item.schemaVersion)).toEqual([
      sample.version,
      sample.version,
      sample.version,
    ])
  }
})
