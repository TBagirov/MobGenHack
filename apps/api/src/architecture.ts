import {
  ArchitectureGenerationRequestSchema,
  ArchitecturePackageSchema,
  canBuildRoute,
  type Draft,
  supportsArchitecture,
} from '@iskra/contracts'
import {
  architectureDigest,
  ArchitectureGenerationError,
  type ArchitectureModel,
  generateArchitecture,
  inheritMood,
} from '@iskra/generator'
import { randomUUID } from 'node:crypto'
import { checkGameContent, Failure } from './policy'
import { digest, type openStore } from './store'

type Context = {
  readonly db: ReturnType<typeof openStore>
  readonly model: ArchitectureModel
  readonly timeoutMs: number
  readonly busy: Set<string>
  readonly limit: (key: string, max: number) => void
}

export async function buildArchitecture(ctx: Context, author: string, body: unknown) {
  const { db, busy, limit, model, timeoutMs } = ctx
  const input = ArchitectureGenerationRequestSchema.parse(body)
  const { idea, requestId, requestText, baseVersionId } = input
  const hash = digest(JSON.stringify({ action: 'architecture', ...input }))
  const response = (draft: Draft) => ({ draft, architecture: db.architecture(author, draft.versionId) })
  const prior = db.replay(author, requestId, hash)
  if (prior) return response(prior)
  limit(`gen:${author}`, 6)
  if (busy.has(author)) throw new Failure(409, 'CONFLICT')
  if (!supportsArchitecture(idea)) throw new Failure(400, 'INVALID')
  const base = baseVersionId ? db.draft(author, baseVersionId) : undefined
  if (base && !canBuildRoute(base.game)) throw new Failure(400, 'INVALID')
  const gameId = base?.gameId ?? randomUUID()
  busy.add(author)
  try {
    const result = await generateArchitecture({
      schemaVersion: 'game-spec/v1', idea, seed: gameId, requestText,
      constraints: {
        locale: 'ru', audience: 'child', minNodes: 2, maxNodes: 4, topology: 'linear', worlds: ['forest'],
      },
    }, model, { timeoutMs })
    const game = inheritMood(base?.game, result.game)
    if (base?.game.schemaVersion === 3 && base.game.map.tiles !== game.map.tiles)
      throw new Failure(502, 'GEN_INVALID')
    checkGameContent(game)
    const gameHash = architectureDigest(game)
    const plan = ArchitecturePackageSchema.parse({
      ...result.package,
      report: { ...result.package.report, compiledGameDigest: gameHash },
      digests: { ...result.package.digests, game: gameHash },
    })
    return response(db.save(author, requestId, hash, {
      gameId, versionId: randomUUID(), revision: (base?.revision ?? 0) + 1,
      game, source: model.descriptor.kind === 'ollama' ? 'ollama' : 'rules',
    }, plan))
  } catch (error) {
    if (!(error instanceof ArchitectureGenerationError)) throw error
    const statuses = { GEN_TIMEOUT: 504, GEN_DOWN: 503, GEN_INVALID: 502 }
    throw new Failure(statuses[error.code], error.code)
  } finally {
    busy.delete(author)
  }
}
