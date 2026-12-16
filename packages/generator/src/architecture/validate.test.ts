import type {
  BrickId,
  CatalogSnapshot,
  GamePlan,
  GameSpec,
  PlanBindingValue,
  PlanEdge,
  PlanNode,
  ResourceLedgerEntry,
} from '@iskra/contracts'
import { describe, expect, it } from 'vitest'
import { brickCatalog, createCatalogSnapshot } from './catalog'
import { validateArchitecturePlan } from './validate'

const spec: GameSpec = {
  schemaVersion: 'game-spec/v1',
  idea: {
    themeId: 'forest',
    world: 'Лес',
    hero: 'fox',
    heroName: 'Лисёнок',
    goal: 'build',
    mission: 'Зажечь маяк',
  },
  requestText: 'Лисёнок собирает ветки для моста через ручей',
  seed: 'game-17',
  constraints: {
    locale: 'ru',
    audience: 'child',
    minNodes: 2,
    maxNodes: 4,
    topology: 'linear',
    worlds: ['forest'],
  },
}

const snapshot = createCatalogSnapshot(spec)

function resources(...ids: string[]): ResourceLedgerEntry[] {
  return ids.map((id) => ({ id, type: 'resource', initial: 0 }))
}

function node(id: string, brick: BrickId, bindings: Record<string, PlanBindingValue>): PlanNode {
  return {
    id,
    textRef: id,
    brick: { id: brick, version: '1.0.0' },
    bindings,
  }
}

const talk = (id: string, npc = 'npc.owl') => node(id, 'quest.talk', { npc })
const collect = (id: string, items = ['branch.1', 'branch.2']) =>
  node(id, 'quest.collect', { objects: items })
const build = (id: string, materials = ['branch.1', 'branch.2'], placeId = 'place.bridge') =>
  node(id, 'quest.build', { materials, placeId })
const deliver = (id: string, item = 'feather') =>
  node(id, 'quest.deliver', { npc: 'npc.owl', item })
const pattern = (id: string, sequence = [0, 1, 2, 0]) => node(id, 'quest.pattern', { sequence })

function chain(
  nodes: PlanNode[],
  ledger: ResourceLedgerEntry[],
  finalCondition: PlanEdge['when'] = { op: 'always' },
): GamePlan {
  const edges: PlanEdge[] = nodes.slice(1).map((current, index) => ({
    from: nodes[index].id,
    to: current.id,
    when: index === nodes.length - 2 ? finalCondition : { op: 'always' },
  }))
  return {
    schemaVersion: 'game-plan/v1',
    catalogDigest: snapshot.digest,
    seed: spec.seed,
    startNodeId: nodes[0].id,
    nodes,
    edges,
    goals: [{ nodeId: nodes.at(-1)?.id ?? nodes[0].id, outcome: 'win' }],
    resources: ledger,
  }
}

const mainPlan = () =>
  chain([talk('n1'), collect('n2'), build('n3')], resources('branch.1', 'branch.2'), {
    op: 'ownsAll',
    items: ['branch.1', 'branch.2'],
  })

const deliverPlan = () => chain([collect('n1', ['feather']), deliver('n2')], resources('feather'))
const patternPlan = () => chain([talk('n1'), pattern('n2')], [])

function validate(plan: unknown, catalog = snapshot, gameSpec = spec) {
  return validateArchitecturePlan(plan, catalog, gameSpec)
}

function expectCode(plan: unknown, code: string) {
  const result = validate(plan)
  expect(result.ok).toBe(false)
  expect(result.report.diagnostics.map((item) => item.code)).toContain(code)
  return result
}

describe('brick catalog', () => {
  it('содержит пять закрытых manifest-записей и стабильный digest', () => {
    expect(brickCatalog.bricks.map((item) => item.id)).toEqual([
      'quest.talk',
      'quest.collect',
      'quest.deliver',
      'quest.build',
      'quest.pattern',
    ])
    expect(snapshot.bricks).toHaveLength(5)
    expect(snapshot.digest).toMatch(/^sha256:[0-9a-f]{64}$/)
    expect(createCatalogSnapshot(spec)).toEqual(snapshot)
    expect(
      snapshot.bricks.every((item) =>
        item.compilers.some((compiler) => compiler.target === 'game-v3'),
      ),
    ).toBe(true)
  })

  it('фильтрует каталог по доступной версии runtime', () => {
    expect(createCatalogSnapshot(spec, '2.0.0').bricks).toEqual([])
  })

  it('объявляет запрет повторного сбора и отклоняет общий objectId', () => {
    const manifest = snapshot.bricks.find((item) => item.id === 'quest.collect')
    expect(manifest?.contractTests).toContain('collect-rejects-duplicates')

    const plan = chain(
      [collect('n1', ['branch.1']), collect('n2', ['branch.1']), talk('n3')],
      resources('branch.1'),
    )
    const result = expectCode(plan, 'DUPLICATE_COLLECT_OBJECT')
    expect(
      result.report.diagnostics.find((item) => item.code === 'DUPLICATE_COLLECT_OBJECT'),
    ).toMatchObject({
      nodeId: 'n2',
      resourceId: 'branch.1',
      expected: 'unique collect objectId',
    })
  })
})

describe('valid architecture plans', () => {
  it('принимает все пять кирпичиков и причинную цепочку collect → build', () => {
    const plans = [mainPlan(), deliverPlan(), patternPlan()]
    expect(new Set(plans.flatMap((plan) => plan.nodes.map((item) => item.brick.id))).size).toBe(5)
    for (const plan of plans) {
      const result = validate(plan)
      expect(result.report.diagnostics).toEqual([])
      expect(result.ok).toBe(true)
      expect(result.report.status).toBe('pass')
      expect(result.report.checks.map((item) => item.status).slice(0, 5)).toEqual([
        'pass',
        'pass',
        'pass',
        'pass',
        'pass',
      ])
    }
  })

  it('отклоняет непустой стартовый инвентарь даже при deliver первым узлом', () => {
    const plan = chain(
      [deliver('n1'), talk('n2')],
      [{ id: 'feather', type: 'resource', initial: 1 }],
    )
    const result = expectCode(plan, 'INITIAL_RESOURCE_FORBIDDEN')
    expect(
      result.report.diagnostics.find((item) => item.code === 'INITIAL_RESOURCE_FORBIDDEN'),
    ).toMatchObject({
      resourceId: 'feather',
      expected: 'initial=0',
      actual: 'initial=1',
    })
  })
})

describe('schema, catalog and bindings diagnostics', () => {
  it('отклоняет лишние поля schema-level', () => {
    expectCode({ ...mainPlan(), extra: true }, 'SCHEMA_INVALID')
  })

  it('отклоняет неизвестный кирпичик и несовместимую версию', () => {
    const unknown = mainPlan()
    unknown.nodes[0].brick.id = 'quest.fly'
    expectCode(unknown, 'UNKNOWN_BRICK')

    const wrongVersion = mainPlan()
    wrongVersion.nodes[0].brick.version = '2.0.0'
    expectCode(wrongVersion, 'BRICK_VERSION_MISMATCH')
  })

  it('проверяет digest, seed, мир и runtime каталога', () => {
    const wrongDigest = mainPlan()
    wrongDigest.catalogDigest = `sha256:${'f'.repeat(64)}`
    expectCode(wrongDigest, 'CATALOG_DIGEST_MISMATCH')

    const wrongSeed = mainPlan()
    wrongSeed.seed = 'other-seed'
    expectCode(wrongSeed, 'SEED_MISMATCH')

    const oceanSpec: GameSpec = { ...spec, idea: { ...spec.idea, themeId: 'ocean' } }
    expect(validate(mainPlan(), snapshot, oceanSpec).report.diagnostics[0]?.code).toBe(
      'BRICK_WORLD_UNSUPPORTED',
    )

    const futureCatalog: CatalogSnapshot = { ...snapshot, runtimeVersion: '2.0.0' }
    expect(validate(mainPlan(), futureCatalog).report.diagnostics[0]?.code).toBe(
      'UNSUPPORTED_RUNTIME',
    )
  })

  it('сообщает пустой каталог отдельным кодом', () => {
    const empty = createCatalogSnapshot(spec, '2.0.0')
    const plan = { ...mainPlan(), catalogDigest: empty.digest }
    expect(validate(plan, empty).report.diagnostics.map((item) => item.code)).toContain(
      'EMPTY_CATALOG',
    )
  })

  it('ограничивает число повторов одного кирпичика его manifest-лимитом', () => {
    const plan = chain([talk('n1'), talk('n2'), talk('n3'), talk('n4'), talk('n5')], [])
    const result = expectCode(plan, 'BRICK_LIMIT_EXCEEDED')
    expect(
      result.report.diagnostics.find((item) => item.code === 'BRICK_LIMIT_EXCEEDED'),
    ).toMatchObject({ nodeId: 'n1', expected: '<=4', actual: '5' })
  })

  it('валидирует обязательные и типизированные привязки', () => {
    const missing = mainPlan()
    delete missing.nodes[1].bindings.objects
    expectCode(missing, 'MISSING_BINDING')

    const wrongType = mainPlan()
    wrongType.nodes[1].bindings.objects = [1, 2]
    expectCode(wrongType, 'BINDING_TYPE_MISMATCH')

    const unexpected = mainPlan()
    unexpected.nodes[0].bindings.extra = 'value'
    expectCode(unexpected, 'UNEXPECTED_BINDING')

    const duplicates = mainPlan()
    duplicates.nodes[1].bindings.objects = ['branch.1', 'branch.1']
    expectCode(duplicates, 'DUPLICATE_BINDING_VALUE')

    const scalarForMany = mainPlan()
    scalarForMany.nodes[1].bindings.objects = 'branch.1'
    expectCode(scalarForMany, 'BINDING_CARDINALITY')

    const tooFew = patternPlan()
    tooFew.nodes[1].bindings.sequence = [0, 1]
    const tooFewResult = expectCode(tooFew, 'BINDING_CARDINALITY')
    expect(
      tooFewResult.report.diagnostics.find((item) => item.code === 'BINDING_CARDINALITY'),
    ).toMatchObject({ nodeId: 'n2', expected: '3..6', actual: '2' })
  })

  it('связывает ресурсные привязки с ledger', () => {
    const unknown = mainPlan()
    unknown.nodes[1].bindings.objects = ['branch.1', 'branch.9']
    expectCode(unknown, 'UNKNOWN_RESOURCE')

    const duplicate = mainPlan()
    duplicate.resources.push({ id: 'branch.1', type: 'resource', initial: 0 })
    expectCode(duplicate, 'DUPLICATE_RESOURCE')

    const initial = mainPlan()
    initial.resources[0].initial = 1
    const result = expectCode(initial, 'INITIAL_RESOURCE_FORBIDDEN')
    expect(
      result.report.diagnostics.find((item) => item.code === 'INITIAL_RESOURCE_FORBIDDEN'),
    ).toMatchObject({ resourceId: 'branch.1', expected: 'initial=0' })
  })

  it('отклоняет неизвестный ресурс в условии ребра', () => {
    const plan = mainPlan()
    plan.edges[1].when = { op: 'ownsAll', items: ['branch.1', 'branch.9'] }
    expectCode(plan, 'EDGE_CONDITION_INVALID')
  })
})

describe('graph diagnostics', () => {
  it('ограничивает план двумя-четырьмя узлами', () => {
    const one = chain([talk('n1')], [])
    expectCode(one, 'PLAN_LIMIT')

    const five = chain(
      [
        talk('n1'),
        collect('n2', ['branch.1']),
        pattern('n3'),
        build('n4', ['branch.1'], 'place.bridge'),
        deliver('n5', 'branch.1'),
      ],
      resources('branch.1'),
    )
    const result = expectCode(five, 'PLAN_LIMIT')
    expect(result.report.diagnostics.find((item) => item.code === 'PLAN_LIMIT')?.actual).toBe('5')
  })

  it('проверяет уникальность узлов, слотов и рёбер', () => {
    const duplicateNode = mainPlan()
    duplicateNode.nodes[1].id = duplicateNode.nodes[0].id
    expectCode(duplicateNode, 'DUPLICATE_NODE')

    const duplicateRef = mainPlan()
    duplicateRef.nodes[1].textRef = duplicateRef.nodes[0].textRef
    expectCode(duplicateRef, 'DUPLICATE_TEXT_REF')

    const duplicateEdge = mainPlan()
    duplicateEdge.edges.push({ ...duplicateEdge.edges[0] })
    expectCode(duplicateEdge, 'DUPLICATE_EDGE')
  })

  it('отклоняет неверные старт, цель и ссылки рёбер', () => {
    const start = mainPlan()
    start.startNodeId = 'missing'
    expectCode(start, 'INVALID_START')

    const goal = mainPlan()
    goal.goals[0].nodeId = 'missing'
    expectCode(goal, 'INVALID_GOAL')

    const edge = mainPlan()
    edge.edges.push({ from: 'missing', to: 'n1', when: { op: 'always' } })
    expectCode(edge, 'INVALID_EDGE')
  })

  it('возвращает UNSUPPORTED_RUNTIME с видом неподдержанной топологии', () => {
    const branched = mainPlan()
    branched.nodes.push(pattern('n4'))
    branched.edges = [
      { from: 'n1', to: 'n2', when: { op: 'always' } },
      { from: 'n1', to: 'n4', when: { op: 'always' } },
      { from: 'n2', to: 'n3', when: { op: 'always' } },
      { from: 'n4', to: 'n3', when: { op: 'always' } },
    ]
    expect(validate(branched).report.diagnostics[0]).toMatchObject({
      code: 'UNSUPPORTED_RUNTIME',
      actual: 'branching',
      nodeId: 'n1',
    })

    const cyclic = chain([collect('n1', ['branch.1']), talk('n2')], resources('branch.1'))
    cyclic.edges.push({ from: 'n2', to: 'n1', when: { op: 'always' } })
    expect(validate(cyclic).report.diagnostics[0]).toMatchObject({
      code: 'UNSUPPORTED_RUNTIME',
      actual: 'cycle',
    })

    const goalNotLast = mainPlan()
    goalNotLast.goals[0].nodeId = 'n2'
    expect(validate(goalNotLast).report.diagnostics[0]).toMatchObject({
      code: 'UNSUPPORTED_RUNTIME',
      actual: 'goal-not-last',
    })

    const deadEnd = chain([talk('n1'), talk('n2'), talk('n3')], [])
    deadEnd.edges = [{ from: 'n1', to: 'n2', when: { op: 'always' } }]
    expect(validate(deadEnd).report.diagnostics[0]).toMatchObject({
      code: 'UNSUPPORTED_RUNTIME',
      actual: 'dead-end',
      nodeId: 'n2',
    })
  })
})

describe('causal state-space diagnostics', () => {
  it('не принимает build или deliver раньше владения ресурсом', () => {
    const beforeCollect = chain(
      [build('n1', ['branch.1'], 'place.bridge'), collect('n2', ['branch.1']), talk('n3')],
      resources('branch.1'),
    )
    const buildResult = expectCode(beforeCollect, 'BUILD_REQUIRES_UNOWNED_RESOURCES')
    expect(buildResult.report.diagnostics[0]).toMatchObject({
      nodeId: 'n1',
      resourceId: 'branch.1',
      examplePath: ['n1'],
    })

    const beforeDelivery = chain([deliver('n1'), talk('n2')], resources('feather'))
    expectCode(beforeDelivery, 'DELIVER_REQUIRES_UNOWNED_RESOURCE')
  })

  it('не даёт потребить один ресурс дважды', () => {
    const plan = chain(
      [collect('n1', ['branch.1']), build('n2', ['branch.1']), build('n3', ['branch.1'])],
      resources('branch.1'),
    )
    const result = expectCode(plan, 'RESOURCE_CONSUMED_TWICE')
    expect(
      result.report.diagnostics.find((item) => item.code === 'RESOURCE_CONSUMED_TWICE'),
    ).toMatchObject({ nodeId: 'n3', resourceId: 'branch.1' })
  })

  it('проверяет ownsAll на реальном состоянии после эффекта узла', () => {
    const plan = chain(
      [talk('n1'), collect('n2'), build('n3')],
      resources('branch.1', 'branch.2', 'branch.3'),
      { op: 'ownsAll', items: ['branch.1', 'branch.3'] },
    )
    const result = expectCode(plan, 'EDGE_CONDITION_UNSATISFIED')
    expect(
      result.report.diagnostics.find((item) => item.code === 'EDGE_CONDITION_UNSATISFIED'),
    ).toMatchObject({ edgeId: 'n2->n3', actual: 'missing:branch.3' })
  })
})
