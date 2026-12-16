import type {
  ArchitectureContentRequest,
  ArchitectureModel,
  ArchitecturePlanRequest,
} from './model'

type ResultHandler<Request> = (request: Request, signal: AbortSignal) => unknown | Promise<unknown>

export type ArchitectureTestModel = ArchitectureModel & {
  readonly calls: {
    plan: ArchitecturePlanRequest[]
    content: ArchitectureContentRequest[]
  }
}

/** Синтетический порт только для unit/component-тестов; production его не использует. */
export function createArchitectureTestModel(handlers: {
  plan: ResultHandler<ArchitecturePlanRequest>
  content: ResultHandler<ArchitectureContentRequest>
  name?: string
}): ArchitectureTestModel {
  const calls = {
    plan: [] as ArchitecturePlanRequest[],
    content: [] as ArchitectureContentRequest[],
  }
  return {
    descriptor: { kind: 'test', name: handlers.name ?? 'test-model' },
    calls,
    async plan(request, signal) {
      calls.plan.push(request)
      return handlers.plan(request, signal)
    },
    async content(request, signal) {
      calls.content.push(request)
      return handlers.content(request, signal)
    },
  }
}
