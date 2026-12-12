import Fastify, { type FastifyRequest } from 'fastify'
import cookie from '@fastify/cookie'
import assets from '@fastify/static'
import { randomBytes, randomUUID } from 'node:crypto'
import { z } from 'zod'
import {
  type Generator,
  GenerationRequestSchema,
  CatalogSchema,
  GameSchema,
  InterpretationSchema,
} from '@iskra/contracts'
import { createGenerator, heroes } from '@iskra/generator'
import { Failure, createLimiter, checkContent } from './policy'
import { openStore, digest } from './store'

type Options = {
  dbPath: string
  origin: string
  staticDir?: string
  now?: () => number
  generator?: Generator
  timeout?: number
}
const id = z.uuidv4()
const params = z.object({ id })
export function buildApp(options: Options) {
  const app = Fastify({ bodyLimit: 16384, genReqId: () => randomUUID(), requestIdHeader: false })
  const now = options.now ?? Date.now
  const db = openStore(options.dbPath)
  const generator = options.generator ?? createGenerator()
  const catalog = CatalogSchema.parse({
    heroes,
    themes: generator.themes(),
    nicknames: [
      'Тихий Лис',
      'Лунный Кит',
      'Сонная Сова',
      'Мятный Кот',
      'Рыжий Шмель',
      'Звёздный Ёж',
    ],
    voiceEnabled: false,
  })
  const limit = createLimiter(now)
  const busy = new Set<string>()
  const session = (req: FastifyRequest) => db.session(digest(req.cookies.sid ?? ''), now())
  function auth(req: FastifyRequest) {
    const actor = session(req)
    if (!actor) throw new Failure(401, 'NO_SESSION')
    return actor
  }
  app.register(cookie)
  app.addHook('onClose', async () => db.close())
  app.setErrorHandler((err, req, reply) => {
    const status = (err as { statusCode?: number }).statusCode
    const problem =
      err instanceof Failure
        ? err
        : err instanceof z.ZodError || status === 400
          ? new Failure(400, 'INVALID')
          : status === 413
            ? new Failure(413, 'TOO_LARGE')
            : new Failure(500, 'INTERNAL')
    if (problem.retryAfterSec) reply.header('Retry-After', problem.retryAfterSec)
    reply
      .code(problem.status)
      .send({ code: problem.code, requestId: req.id, retryAfterSec: problem.retryAfterSec })
  })
  app.register(
    async (api) => {
      api.addHook('onRequest', async (req, reply) => {
        reply.header('Cache-Control', 'no-store')
        if (req.method !== 'GET' && req.headers.origin && req.headers.origin !== options.origin)
          throw new Failure(400, 'INVALID')
      })
      api.get('/catalog', async () => catalog)
      api.get('/session', async (req) => auth(req))
      api.post('/session', async (req, reply) => {
        const { nickname } = z.strictObject({ nickname: z.enum(catalog.nicknames) }).parse(req.body)
        const prior = session(req)
        if (prior) return prior
        limit(`login:${req.ip}`, 20)
        const author = { id: randomUUID(), nickname }
        const secret = randomBytes(32).toString('hex')
        db.login(author, digest(secret), now())
        reply.setCookie('sid', secret, {
          httpOnly: true,
          sameSite: 'lax',
          path: '/',
          secure: options.origin.startsWith('https:'),
          maxAge: 604800,
        })
        return author
      })
      api.delete('/session', async (req, reply) => {
        db.logout(digest(req.cookies.sid ?? ''))
        return reply.clearCookie('sid', { path: '/' }).code(204).send()
      })
      api.post('/ideas/parse', async (req) => {
        limit(`parse:${auth(req).id}`, 20)
        const { text } = z.strictObject({ text: z.string().trim().min(3).max(160) }).parse(req.body)
        checkContent(text)
        const result = InterpretationSchema.parse(generator.parse(text))
        checkContent(result.idea)
        return result
      })
      api.post('/generations', async (req) => {
        const { id: author } = auth(req)
        const input = GenerationRequestSchema.parse(req.body)
        const { idea, requestId, mode, baseVersionId } = input
        const hash = digest(JSON.stringify(input))
        const prior = db.replay(author, requestId, hash)
        if (prior) return prior
        limit(`gen:${author}`, 6)
        if (busy.has(author)) throw new Failure(409, 'CONFLICT')
        checkContent(idea)
        if (
          idea.themeId !== 'custom' &&
          !catalog.themes.some((t) => t.id === idea.themeId && t.title === idea.world)
        )
          throw new Failure(400, 'INVALID')
        const base = baseVersionId ? db.draft(author, baseVersionId) : undefined
        const gameId = base?.gameId ?? randomUUID()
        busy.add(author)
        const controller = new AbortController()
        const timer = setTimeout(() => controller.abort(), options.timeout ?? 12000)
        try {
          const result = await Promise.race([
            generator.build(idea, mode, gameId, controller.signal),
            new Promise<never>((_, reject) =>
              controller.signal.addEventListener(
                'abort',
                () => reject(new Failure(504, 'GEN_TIMEOUT')),
                { once: true },
              ),
            ),
          ])
          const game = GameSchema.parse(result.game)
          if (JSON.stringify(game.idea) !== JSON.stringify(idea))
            throw new Failure(502, 'GEN_INVALID')
          checkContent(game)
          return db.save(author, requestId, hash, {
            gameId,
            versionId: randomUUID(),
            revision: (base?.revision ?? 0) + 1,
            game,
            source: result.source,
          })
        } catch (err) {
          if (controller.signal.aborted) throw new Failure(504, 'GEN_TIMEOUT')
          if (err instanceof Failure && err.code === 'CONFLICT') throw err
          if ((err as { code?: string })?.code === 'GEN_DOWN') throw new Failure(503, 'GEN_DOWN')
          throw new Failure(502, 'GEN_INVALID')
        } finally {
          clearTimeout(timer)
          busy.delete(author)
        }
      })
      api.get('/drafts/:id', async (req) => db.draft(auth(req).id, params.parse(req.params).id))
      api.post('/publications', async (req) => {
        const actor = auth(req)
        limit(`pub:${actor.id}`, 10)
        return db.publish(actor, z.strictObject({ versionId: id }).parse(req.body).versionId, now())
      })
      api.get('/publications/:id', async (req) => {
        auth(req)
        return db.publication(params.parse(req.params).id)
      })
      api.get('/feed', async (req) => {
        auth(req)
        return db.feed(z.strictObject({ cursor: id.optional() }).parse(req.query).cursor)
      })
    },
    { prefix: '/api/v1' },
  )
  if (options.staticDir) app.register(assets, { root: options.staticDir })
  app.setNotFoundHandler((req, reply) => {
    if (
      options.staticDir &&
      req.method === 'GET' &&
      !req.url.startsWith('/api/') &&
      req.headers.accept?.includes('text/html')
    )
      return reply.sendFile('index.html')
    throw new Failure(404, 'NOT_FOUND')
  })
  return app
}
