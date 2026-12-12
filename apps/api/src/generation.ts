import type { Draft, GenerationRequest, Generator } from '@iskra/contracts'
import { GameSchema } from '@iskra/contracts'
import { checkContent, Failure } from './policy'

export async function generateChecked(
  generator: Generator,
  input: GenerationRequest,
  gameId: string,
  timeout: number,
): Promise<Pick<Draft, 'game' | 'source'>> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeout)
  try {
    const result = await Promise.race([
      generator.build(input.idea, input.mode, gameId, controller.signal),
      new Promise<never>((_, reject) =>
        controller.signal.addEventListener('abort', () => reject(new Failure(504, 'GEN_TIMEOUT')), {
          once: true,
        }),
      ),
    ])
    const game = GameSchema.parse(result.game)
    if (
      JSON.stringify(game.idea) !== JSON.stringify(input.idea) ||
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
