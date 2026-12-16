import { registerVoice, type Recognize } from './voice'
import Fastify, { type FastifyRequest } from 'fastify'
import cookie from '@fastify/cookie'
import assets from '@fastify/static'
import { randomBytes, randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { z } from 'zod'
import {
  type Generator,
  GenerationRequestSchema,
  RestoreRequestSchema,
  supportsWorld,
  sameIdea,
  CatalogSchema,
  InterpretationSchema,
  publicationShare,
} from '@iskra/contracts'
import { createGenerator, heroes, type ArchitectureModel } from '@iskra/generator'
import { Failure, createLimiter, checkContent } from './policy'
import { generateChecked } from './generation'
import { generateArchitectureChecked, parseArchitectureInput } from './architecture'
import { openStore, digest } from './store'
import { renderPublicDocument } from './public-document'

type Options = {
  dbPath: string
  origin: string
  staticDir?: string
  now?: () => number
  generator?: Generator
  architectureModel?: ArchitectureModel
  timeout?: number
  recognize?: Recognize
  voiceTimeout?: number
  limitScale?: number
}
const id = z.uuidv4()
const params = z.object({ id })
const gameParams = z.object({ gameId: id })
const versionParams = z.object({ versionId: id })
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
    voiceEnabled: Boolean(options.recognize),
  })
  const limiter = createLimiter(now)
  const scale = options.limitScale ?? 1
  const limit = (key: string, max: number) => limiter(key, Math.ceil(max * scale))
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
      registerVoice(api, {
        authorize: (req) => auth(req).id,
        limit: (id) => limit(`voice:${id}`, 6),
        recognize: options.recognize,
        timeout: options.voiceTimeout,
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
        const { idea, requestId, baseVersionId } = input
        const hash = digest(JSON.stringify(input))
        const prior = db.replay(author, requestId, hash)
        if (prior) return prior
        limit(`gen:${author}`, 6)
        if (busy.has(author)) throw new Failure(409, 'CONFLICT')
        checkContent(idea)
        if (input.format === 'world' && !supportsWorld(idea))
          throw new Failure(400, 'INVALID')
        if (
          idea.themeId !== 'custom' &&
          !catalog.themes.some((t) => t.id === idea.themeId && t.title === idea.world)
        )
          throw new Failure(400, 'INVALID')
        const base = baseVersionId ? db.draft(author, baseVersionId) : undefined
        const gameId = base?.gameId ?? randomUUID()
        busy.add(author)
        try {
          const generated = await generateChecked(
            generator,
            input,
            gameId,
            options.timeout ?? 12000,
            base?.game.schemaVersion === 3 && base.game.idea.themeId === idea.themeId
              ? base.game : undefined,
          )
          return db.save(author, requestId, hash, {
            gameId,
            versionId: randomUUID(),
            revision: (base?.revision ?? 0) + 1,
            ...generated,
          })
        } finally {
          busy.delete(author)
        }
      })
      api.post('/architecture/generations', async (req) => {
        const author = auth(req).id
        const input = parseArchitectureInput(req.body)
        if (catalog.themes.find((theme) => theme.id === input.idea.themeId)?.title !== input.idea.world)
          throw new Failure(400, 'INVALID')
        const hash = digest(JSON.stringify({ action: 'architecture-generate', ...input }))
        const prior = db.architectureReplay(author, input.requestId, hash)
        if (prior) return prior
        limit(`architecture:${author}`, 6)
        if (busy.has(author)) throw new Failure(409, 'CONFLICT')
        const base = input.baseVersionId ? db.draft(author, input.baseVersionId) : undefined
        if (base && !sameIdea(base.game.idea, input.idea)) throw new Failure(400, 'INVALID')
        const gameId = base?.gameId ?? randomUUID()
        busy.add(author)
        try {
          const generated = await generateArchitectureChecked(
            options.architectureModel,
            input,
            gameId,
            options.timeout ?? 12000,
          )
          return db.saveArchitecture(
            author,
            input.requestId,
            hash,
            {
              gameId,
              versionId: randomUUID(),
              revision: (base?.revision ?? 0) + 1,
              source: 'ollama',
              game: generated.game,
            },
            generated.package,
          )
        } finally {
          busy.delete(author)
        }
      })
      api.get('/architecture/versions/:versionId', async (req) =>
        db.architectureVersion(auth(req).id, versionParams.parse(req.params).versionId),
      )
      api.get('/drafts/:id', async (req) => db.draft(auth(req).id, params.parse(req.params).id))
      api.get('/games/:id/latest-draft', async (req) =>
        db.latestDraft(auth(req).id, params.parse(req.params).id),
      )
      api.get('/library', async (req) => db.library(auth(req).id))
      api.get('/library/:gameId', async (req) =>
        db.libraryGame(auth(req).id, gameParams.parse(req.params).gameId),
      )
      api.post('/library/versions/:versionId/restore', async (req) => {
        const actor = auth(req)
        const versionId = versionParams.parse(req.params).versionId
        const input = RestoreRequestSchema.parse(req.body)
        const hash = digest(JSON.stringify({ action: 'library-restore', versionId, ...input }))
        const prior = db.replay(actor.id, input.requestId, hash)
        if (prior) return prior
        limit(`restore:${actor.id}`, 10)
        return db.restore(
          actor.id,
          input.requestId,
          hash,
          versionId,
          input.expectedLatestRevision,
        )
      })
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
  if (options.staticDir) {
    const staticDir = options.staticDir
    const template = () => readFileSync(join(staticDir, 'index.html'), 'utf8')
    app.get('/p/:id', async (req, reply) => {
      const parsed = params.safeParse(req.params)
      if (!parsed.success) return reply.type('text/html; charset=utf-8').send(template())
      try {
        const publication = db.publication(parsed.data.id)
        return reply
          .type('text/html; charset=utf-8')
          .send(renderPublicDocument(template(), publicationShare(publication, options.origin)))
      } catch (error) {
        if (error instanceof Failure && error.status === 404)
          return reply.type('text/html; charset=utf-8').send(template())
        throw error
      }
    })
    app.register(assets, { root: staticDir })
  }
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
