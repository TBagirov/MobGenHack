import type { ValidationDiagnostic } from '@iskra/contracts'
import { ArchitectureGenerationError } from './model'

export type Deadline = { signal: AbortSignal; cleanup(): void }

const timeoutMessage = 'Архитектурная сборка не уложилась в общий лимит'

export function failure(
  code: 'GEN_TIMEOUT' | 'GEN_INVALID' | 'GEN_DOWN',
  message: string,
  diagnostics: ValidationDiagnostic[] = [],
) {
  return new ArchitectureGenerationError(code, message, diagnostics)
}

/** Один таймер и общий AbortSignal для всех model-вызовов запроса. */
export function createDeadline(signal?: AbortSignal, timeoutMs?: number): Deadline {
  if (timeoutMs !== undefined && (!Number.isFinite(timeoutMs) || timeoutMs < 0))
    throw new RangeError('timeoutMs должен быть неотрицательным конечным числом')
  const controller = new AbortController()
  const abort = () => controller.abort()
  if (signal?.aborted) abort()
  else signal?.addEventListener('abort', abort, { once: true })
  const timer =
    timeoutMs === 0 ? undefined : timeoutMs === undefined ? undefined : setTimeout(abort, timeoutMs)
  if (timeoutMs === 0) abort()
  return {
    signal: controller.signal,
    cleanup: () => {
      if (timer !== undefined) clearTimeout(timer)
      signal?.removeEventListener('abort', abort)
    },
  }
}

function abortable<T>(operation: () => Promise<T> | T, signal: AbortSignal): Promise<T> {
  if (signal.aborted) return Promise.reject(failure('GEN_TIMEOUT', timeoutMessage))
  return new Promise<T>((resolve, reject) => {
    let settled = false
    const finish = (callback: () => void) => {
      if (settled) return
      settled = true
      signal.removeEventListener('abort', abort)
      callback()
    }
    const abort = () => finish(() => reject(failure('GEN_TIMEOUT', timeoutMessage)))
    signal.addEventListener('abort', abort, { once: true })
    Promise.resolve()
      .then(operation)
      .then(
        (value) => finish(() => resolve(value)),
        (error) => finish(() => reject(error)),
      )
  })
}

/** Поздний ответ после отмены не публикуется; ошибки провайдера становятся кодами pipeline. */
export async function callModel<T>(
  operation: () => Promise<T> | T,
  signal: AbortSignal,
): Promise<T> {
  try {
    return await abortable(operation, signal)
  } catch (error) {
    if (signal.aborted) throw failure('GEN_TIMEOUT', timeoutMessage)
    if (error instanceof ArchitectureGenerationError) throw error
    if ((error as { code?: unknown } | null)?.code === 'GEN_INVALID')
      throw failure('GEN_INVALID', 'Модель вернула недопустимый JSON')
    throw failure('GEN_DOWN', 'Архитектурная модель недоступна')
  }
}
