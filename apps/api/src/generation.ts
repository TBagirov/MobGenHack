import {
  canAddCache,
  canBuildRoute,
  GameSchema,
  sameIdea,
  type Draft,
  type Game,
  type GameV3,
  type GenerationRequest,
  type Generator,
} from '@iskra/contracts'
import { addCache, applyMood, buildRoute, canWin, inheritMood } from '@iskra/generator'
import { checkGameContent, Failure } from './policy'

function validateResult(
  game: Game,
  input: GenerationRequest,
  source: Draft['source'],
): Pick<Draft, 'game' | 'source'> {
  if (
    (input.format === 'world') !== (game.schemaVersion === 3) ||
    (game.schemaVersion === 3 && !canWin(game)) ||
    !sameIdea(game.idea, input.idea) ||
    !['rules', 'ollama'].includes(source)
  )
    throw new Failure(502, 'GEN_INVALID')
  checkGameContent(game)
  return { game, source }
}

export async function generateChecked(
  generator: Generator,
  input: GenerationRequest,
  gameId: string,
  timeout: number,
  base?: Game,
): Promise<Pick<Draft, 'game' | 'source'>> {
  const baseV3: GameV3 | undefined = base?.schemaVersion === 3 ? base : undefined
  const routeEdit = input.edit && typeof input.edit === 'object' && input.edit.type === 'route'
    ? input.edit : undefined
  const moodEdit = input.edit && typeof input.edit === 'object' && input.edit.type === 'mood'
    ? input.edit : undefined
  if (routeEdit && (!baseV3 || input.format !== 'world' || !canBuildRoute(baseV3) ||
    !sameIdea(input.idea, baseV3.idea))) throw new Failure(400, 'INVALID')
  if (input.edit === 'addCache' && (!baseV3 || input.format !== 'world' || !canAddCache(baseV3) ||
    !sameIdea(input.idea, baseV3.idea))) throw new Failure(400, 'INVALID')
  if (moodEdit) {
    if (!base) throw new Failure(400, 'INVALID')
    const format = base.schemaVersion === 3 ? 'world' : 'book'
    if (input.format !== format || !sameIdea(input.idea, base.idea))
      throw new Failure(400, 'INVALID')
    const game = GameSchema.parse(applyMood(base, moodEdit.moodId))
    return validateResult(game, input, 'rules')
  }
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeout)
  try {
    const baseMap = input.format === 'world' && baseV3 && baseV3.idea.themeId === input.idea.themeId
      ? baseV3.map : undefined
    const result = routeEdit && baseV3
      ? { game: buildRoute(baseV3, routeEdit.moduleId), source: 'rules' as const }
      : input.edit === 'addCache' && baseV3
        ? { game: addCache(baseV3), source: 'rules' as const }
        : await Promise.race([
      generator.build(input.idea, input.mode, gameId, controller.signal, input.format, baseMap),
      new Promise<never>((_, reject) =>
        controller.signal.addEventListener('abort', () => reject(new Failure(504, 'GEN_TIMEOUT')), {
          once: true,
        }),
      ),
    ])
    const game = GameSchema.parse(inheritMood(base, result.game))
    return validateResult(game, input, result.source)
  } catch (err) {
    const code = (err as { code?: string })?.code
    if (controller.signal.aborted || code === 'GEN_TIMEOUT') throw new Failure(504, 'GEN_TIMEOUT')
    if (code === 'GEN_DOWN') throw new Failure(503, 'GEN_DOWN')
    throw new Failure(502, 'GEN_INVALID')
  } finally {
    clearTimeout(timer)
  }
}
