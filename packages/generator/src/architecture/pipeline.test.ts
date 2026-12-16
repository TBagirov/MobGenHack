import { GameV3Schema, type ValidationDiagnostic } from '@iskra/contracts'
import { describe, expect, it } from 'vitest'
import { canWin } from '../pilot'
import { architectureDigest, createCatalogSnapshot } from './catalog'
import { generateArchitecture } from './pipeline'
import {
  architectureTestCatalog as catalog,
  createArchitectureTestContent as contentFor,
  createArchitectureTestModel,
  createArchitectureTestPlan,
  architectureTestSpec as spec,
} from './testing'

const validPlan = () => createArchitectureTestPlan()
const invalidPlan = () => createArchitectureTestPlan('invalid')

function expectErrorCode(error: unknown, code: string) {
  expect(error).toMatchObject({ code })
}

describe('architecture generation pipeline', () => {
  it('делает отдельные вызовы плана и текста, затем возвращает проверенный пакет', async () => {
    const plan = validPlan()
    const content = contentFor(plan)
    const model = createArchitectureTestModel({
      name: 'scripted-test',
      plan: () => plan,
      content: () => content,
    })

    const result = await generateArchitecture(spec, model)
    const parsedGame = GameV3Schema.parse(result.game)

    expect(parsedGame).toEqual(result.game)
    expect(result.package).toMatchObject({ spec, catalog, plan, content, model: { kind: 'test' } })
    expect(result.package.report.status).toBe('pass')
    expect(canWin(result.game)).toBe(true)
    expect(architectureDigest(result.game)).toBe(result.package.digests.game)
    expect(result.package.digests).toEqual({
      spec: architectureDigest(spec),
      catalog: catalog.digest,
      plan: architectureDigest(plan),
      content: architectureDigest(content),
      game: result.package.report.compiledGameDigest,
    })
    expect(model.calls.plan).toHaveLength(1)
    expect(model.calls.plan[0].repair).toBeUndefined()
    expect(model.calls.content).toHaveLength(1)
    expect(Object.keys(model.calls.content[0])).toEqual(['spec', 'catalog', 'planDigest', 'slots'])
    expect(model.calls.content[0].slots.nodes).toEqual(['n1', 'n2', 'n3'])
    expect(JSON.stringify(model.calls.content[0])).not.toContain('branch.1')
  })

  it('использует один repair только с диагностиками planning-стадии', async () => {
    const plan = validPlan()
    const model = createArchitectureTestModel({
      plan: (request) => (request.repair ? plan : invalidPlan()),
      content: () => contentFor(plan),
    })

    await expect(generateArchitecture(spec, model)).resolves.toMatchObject({ package: { plan } })
    expect(model.calls.plan).toHaveLength(2)
    expect(model.calls.plan[0].repair).toBeUndefined()
    expect(model.calls.plan[1].repair?.diagnostics.map((item) => item.code)).toContain(
      'BUILD_REQUIRES_UNOWNED_RESOURCES',
    )
    expect(
      model.calls.plan[1].repair?.diagnostics.every((item) => item.repairableBy === 'planner'),
    ).toBe(true)
    expect(model.calls.content).toHaveLength(1)
  })

  it('не делает третий вызов после repair и не принимает неизвестный кирпичик', async () => {
    const rejected = invalidPlan()
    rejected.nodes[0].brick.id = 'quest.fly'
    const model = createArchitectureTestModel({
      plan: () => rejected,
      content: () => contentFor(validPlan()),
    })

    const error = await generateArchitecture(spec, model).catch((value: unknown) => value)
    expectErrorCode(error, 'GEN_INVALID')
    expect(
      (error as { diagnostics: ValidationDiagnostic[] }).diagnostics.map((item) => item.code),
    ).toContain('UNKNOWN_BRICK')
    expect(model.calls.plan).toHaveLength(2)
    expect(model.calls.content).toHaveLength(0)
  })

  it('отклоняет неполный контент без repair и fallback', async () => {
    const plan = validPlan()
    const content = contentFor(plan)
    const model = createArchitectureTestModel({
      plan: () => plan,
      content: () => ({ ...content, slots: { ...content.slots, nodes: {} } }),
    })

    await expect(generateArchitecture(spec, model)).rejects.toMatchObject({ code: 'GEN_INVALID' })
    expect(model.calls.plan).toHaveLength(1)
    expect(model.calls.content).toHaveLength(1)
  })

  it('до модели отклоняет пустой каталог', async () => {
    const model = createArchitectureTestModel({
      plan: validPlan,
      content: () => contentFor(validPlan()),
    })
    const empty = createCatalogSnapshot(spec, '2.0.0')

    await expect(generateArchitecture(spec, model, { catalog: empty })).rejects.toMatchObject({
      code: 'GEN_INVALID',
    })
    expect(model.calls.plan).toHaveLength(0)
    expect(model.calls.content).toHaveLength(0)
  })

  it('сохраняет GEN_DOWN и не подменяет недоступную модель правилами', async () => {
    const model = createArchitectureTestModel({
      plan: () => Promise.reject(Object.assign(new Error('offline'), { code: 'GEN_DOWN' })),
      content: () => contentFor(validPlan()),
    })

    await expect(generateArchitecture(spec, model)).rejects.toMatchObject({ code: 'GEN_DOWN' })
    expect(model.calls.plan).toHaveLength(1)
    expect(model.calls.content).toHaveLength(0)
  })
})
