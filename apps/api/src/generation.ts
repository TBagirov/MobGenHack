import {
  canAddCache,
  canBuildRoute,
  GameSchema,
  sameIdea,
  type Draft,
  type GameV3,
  type GenerationRequest,
  type Generator,
} from '@iskra/contracts'
import { addCache, buildRoute, canWin } from '@iskra/generator'
import { checkContent, Failure } from './policy'

export async function generateChecked(
  generator: Generator,
  input: GenerationRequest,
  gameId: string,
  timeout: number,
  base?: GameV3,
): Promise<Pick<Draft, 'game' | 'source'>> {
  const routeEdit = input.edit && input.edit !== 'addCache' ? input.edit : undefined
  if (routeEdit && (!base || input.format !== 'world' || !canBuildRoute(base) ||
    !sameIdea(input.idea, base.idea))) throw new Failure(400, 'INVALID')
  if (input.edit === 'addCache' && (!base || input.format !== 'world' || !canAddCache(base) ||
    !sameIdea(input.idea, base.idea))) throw new Failure(400, 'INVALID')
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeout)
  try {
    const result = routeEdit && base
      ? { game: buildRoute(base, routeEdit.moduleId), source: 'rules' as const }
      : input.edit === 'addCache' && base
        ? { game: addCache(base), source: 'rules' as const }
        : await Promise.race([
      generator.build(input.idea, input.mode, gameId, controller.signal, input.format, base?.map),
      new Promise<never>((_, reject) =>
        controller.signal.addEventListener('abort', () => reject(new Failure(504, 'GEN_TIMEOUT')), {
          once: true,
        }),
      ),
    ])
    const game = GameSchema.parse(result.game)
    if (
      (input.format === 'world') !== (game.schemaVersion === 3) ||
      (game.schemaVersion === 3 && !canWin(game)) ||
      !sameIdea(game.idea, input.idea) ||
      !['rules', 'ollama'].includes(result.source)
    )
      throw new Failure(502, 'GEN_INVALID')
    checkContent(game)
    return { game, source: result.source }
  } catch (err) {
    const code = (err as { code?: string })?.code
    if (controller.signal.aborted || code === 'GEN_TIMEOUT') throw new Failure(504, 'GEN_TIMEOUT')
    if (code === 'GEN_DOWN') throw new Failure(503, 'GEN_DOWN')
    throw new Failure(502, 'GEN_INVALID')
  } finally {
    clearTimeout(timer)
  }
}
