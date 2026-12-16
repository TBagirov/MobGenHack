import { afterEach, describe, expect, it, vi } from 'vitest'
import { generateArchitecture } from './pipeline'
import {
  createArchitectureTestContent as contentFor,
  createArchitectureTestModel,
  createArchitectureTestPlan,
  architectureTestSpec as spec,
} from './testing'

afterEach(() => vi.useRealTimers())

describe('architecture pipeline runtime', () => {
  it('применяет один deadline ко всей цепочке и игнорирует поздний ответ', async () => {
    vi.useFakeTimers()
    const plan = createArchitectureTestPlan()
    let resolveContent: ((value: unknown) => void) | undefined
    const model = createArchitectureTestModel({
      plan: () => plan,
      content: () =>
        new Promise((resolve) => {
          resolveContent = resolve
        }),
    })

    const rejected = expect(
      generateArchitecture(spec, model, { timeoutMs: 25 }),
    ).rejects.toMatchObject({ code: 'GEN_TIMEOUT' })
    await vi.advanceTimersByTimeAsync(25)
    await rejected

    expect(model.calls.plan).toHaveLength(1)
    expect(model.calls.content).toHaveLength(1)
    resolveContent?.(contentFor(plan))
    await Promise.resolve()
    expect(model.calls.content).toHaveLength(1)
  })

  it('не вызывает модель, если общий signal уже отменён', async () => {
    const controller = new AbortController()
    controller.abort()
    const model = createArchitectureTestModel({
      plan: () => createArchitectureTestPlan(),
      content: () => contentFor(createArchitectureTestPlan()),
    })

    await expect(
      generateArchitecture(spec, model, { signal: controller.signal }),
    ).rejects.toMatchObject({ code: 'GEN_TIMEOUT' })
    expect(model.calls.plan).toHaveLength(0)
  })

  it.each([
    [Object.assign(new Error('offline'), { code: 'GEN_DOWN' }), 'GEN_DOWN'],
    [Object.assign(new Error('bad json'), { code: 'GEN_INVALID' }), 'GEN_INVALID'],
    [new Error('unknown failure'), 'GEN_DOWN'],
  ])('переводит сбой model-вызова в стабильный код pipeline', async (error, code) => {
    const model = createArchitectureTestModel({
      plan: () => Promise.reject(error),
      content: () => contentFor(createArchitectureTestPlan()),
    })

    await expect(generateArchitecture(spec, model)).rejects.toMatchObject({ code })
    expect(model.calls.plan).toHaveLength(1)
    expect(model.calls.content).toHaveLength(0)
  })
})
