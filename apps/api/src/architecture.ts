import {
  type ArchitectureGenerationRequest,
  ArchitectureGenerationRequestSchema,
  ArchitecturePackageSchema,
  type GameSpec,
  GameSpecSchema,
  GameV3Schema,
  sameIdea,
} from '@iskra/contracts'
import {
  ArchitectureGenerationError,
  type ArchitectureModel,
  canWin,
  type GeneratedArchitecture,
  generateArchitecture,
} from '@iskra/generator'
import { checkContent, Failure, gameContentAllowed } from './policy'

export function parseArchitectureInput(body: unknown): ArchitectureGenerationRequest {
  const source = body && typeof body === 'object' ? (body as Record<string, unknown>) : {}
  checkContent([source.idea, source.requestText])
  const input = ArchitectureGenerationRequestSchema.parse(body)
  if (input.idea.themeId !== 'forest') throw new Failure(400, 'INVALID')
  return input
}

export function createArchitectureSpec(
  input: ArchitectureGenerationRequest,
  gameId: string,
): GameSpec {
  const requestText =
    input.requestText ?? `${input.idea.heroName}: ${input.idea.mission} (${input.idea.world})`
  return GameSpecSchema.parse({
    schemaVersion: 'game-spec/v1',
    idea: input.idea,
    requestText,
    seed: `architecture-${gameId}`,
    constraints: {
      locale: 'ru',
      audience: 'child',
      minNodes: 2,
      maxNodes: 4,
      topology: 'linear',
      worlds: ['forest'],
    },
  })
}

/** Общий дедлайн покрывает оба вызова модели; до возврата проверяется его истечение. */
export async function generateArchitectureChecked(
  model: ArchitectureModel | undefined,
  input: ArchitectureGenerationRequest,
  gameId: string,
  timeout: number,
): Promise<GeneratedArchitecture> {
  if (!model) throw new Failure(503, 'GEN_DOWN')
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeout)
  try {
    const spec = createArchitectureSpec(input, gameId)
    const generated = await generateArchitecture(spec, model, { signal: controller.signal })
    if (controller.signal.aborted) throw new Failure(504, 'GEN_TIMEOUT')
    const game = GameV3Schema.safeParse(generated.game)
    const packageValue = ArchitecturePackageSchema.safeParse(generated.package)
    if (
      !game.success ||
      !packageValue.success ||
      packageValue.data.spec.seed !== spec.seed ||
      !sameIdea(game.data.idea, input.idea) ||
      !canWin(game.data) ||
      !gameContentAllowed(game.data)
    )
      throw new Failure(502, 'GEN_INVALID')
    return { package: packageValue.data, game: game.data }
  } catch (error) {
    if (controller.signal.aborted) throw new Failure(504, 'GEN_TIMEOUT')
    if (error instanceof Failure) throw error
    if (error instanceof ArchitectureGenerationError) {
      if (error.code === 'GEN_TIMEOUT') throw new Failure(504, 'GEN_TIMEOUT')
      if (error.code === 'GEN_DOWN') throw new Failure(503, 'GEN_DOWN')
      throw new Failure(502, 'GEN_INVALID')
    }
    throw new Failure(502, 'GEN_INVALID')
  } finally {
    clearTimeout(timer)
  }
}
