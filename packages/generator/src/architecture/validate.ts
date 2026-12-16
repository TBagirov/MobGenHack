import {
  type ArchitectureDigest,
  type ArchitecturePlanValidation,
  type BrickInputPort,
  type BrickManifest,
  type CatalogSnapshot,
  type GamePlan,
  GamePlanSchema,
  type GameSpec,
  type PlanEdge,
  type PlanNode,
  type ValidationCheck,
  type ValidationCheckId,
  type ValidationDiagnostic,
  type ValidationDiagnosticCode,
  type ValidationReport,
  ValidationReportSchema,
  type ValidationStage,
} from '@iskra/contracts'
import { architectureDigest } from './catalog'

type DiagnosticDetails = {
  nodeId?: string
  edgeId?: string
  resourceId?: string
  expected?: string
  actual?: string
  examplePath?: string[]
  repairableBy?: ValidationDiagnostic['repairableBy']
}

type StageExtra = { visitedStates?: number; actions?: number }

function shorten(value: string, max: number) {
  const chars = [...value]
  return chars.length <= max ? value : `${chars.slice(0, max - 1).join('')}…`
}

function diagnostic(
  code: ValidationDiagnosticCode,
  stage: ValidationStage,
  message: string,
  details: DiagnosticDetails = {},
): ValidationDiagnostic {
  const result: ValidationDiagnostic = {
    code,
    stage,
    message: shorten(message, 240),
    repairableBy: details.repairableBy ?? 'planner',
  }
  if (details.nodeId) result.nodeId = details.nodeId
  if (details.edgeId) result.edgeId = shorten(details.edgeId, 120)
  if (details.resourceId) result.resourceId = details.resourceId
  if (details.expected) result.expected = shorten(details.expected, 160)
  if (details.actual) result.actual = shorten(details.actual, 160)
  if (details.examplePath?.length) result.examplePath = details.examplePath.slice(0, 12)
  return result
}

function edgeId(edge: PlanEdge) {
  return `${edge.from}->${edge.to}`
}

function safeDigest(value: unknown): ArchitectureDigest {
  try {
    return architectureDigest(value)
  } catch {
    return architectureDigest({ unavailable: typeof value })
  }
}

function schemaDetails(value: unknown): ValidationDiagnostic[] {
  const parsed = GamePlanSchema.safeParse(value)
  if (parsed.success) return []
  return parsed.error.issues.slice(0, 20).map((issue) =>
    diagnostic('SCHEMA_INVALID', 'schema', `План не соответствует схеме: ${issue.message}`, {
      expected: 'game-plan/v1',
      actual: `${issue.path.join('.') || '$'}:${issue.code}`,
      repairableBy: 'planner',
    }),
  )
}

function manifestFor(node: PlanNode, snapshot: CatalogSnapshot) {
  return snapshot.bricks.find(
    (manifest) => manifest.id === node.brick.id && manifest.version === node.brick.version,
  )
}

function checkNodeCatalog(
  node: PlanNode,
  snapshot: CatalogSnapshot,
  spec: GameSpec,
  diagnostics: ValidationDiagnostic[],
) {
  const byId = snapshot.bricks.find((manifest) => manifest.id === node.brick.id)
  if (!byId) {
    diagnostics.push(
      diagnostic('UNKNOWN_BRICK', 'catalog', `Неизвестный кирпичик ${node.brick.id}`, {
        nodeId: node.id,
        expected: 'id из снимка каталога',
        actual: node.brick.id,
      }),
    )
    return
  }
  if (byId.version !== node.brick.version) {
    diagnostics.push(
      diagnostic('BRICK_VERSION_MISMATCH', 'catalog', 'Версия кирпичика не совпадает с каталогом', {
        nodeId: node.id,
        expected: byId.version,
        actual: node.brick.version,
      }),
    )
    return
  }
  if (!byId.worlds.includes(spec.idea.themeId)) {
    diagnostics.push(
      diagnostic('BRICK_WORLD_UNSUPPORTED', 'catalog', 'Кирпичик недоступен в этом мире', {
        nodeId: node.id,
        expected: spec.idea.themeId,
        actual: byId.worlds.join(','),
      }),
    )
  }
  if (!byId.compilers.some((compiler) => compiler.runtime === snapshot.runtimeVersion)) {
    diagnostics.push(
      diagnostic('UNSUPPORTED_RUNTIME', 'catalog', 'Нет адаптера для версии runtime', {
        nodeId: node.id,
        expected: snapshot.runtimeVersion,
        actual: byId.compilers.map((compiler) => compiler.runtime).join(','),
      }),
    )
  }
}

function checkCatalog(
  plan: GamePlan,
  snapshot: CatalogSnapshot,
  spec: GameSpec,
  diagnostics: ValidationDiagnostic[],
) {
  if (plan.catalogDigest !== snapshot.digest)
    diagnostics.push(
      diagnostic('CATALOG_DIGEST_MISMATCH', 'catalog', 'План относится к другому снимку каталога', {
        expected: snapshot.digest,
        actual: plan.catalogDigest,
      }),
    )
  if (plan.seed !== spec.seed)
    diagnostics.push(
      diagnostic('SEED_MISMATCH', 'catalog', 'Seed плана не совпадает со спецификацией', {
        expected: spec.seed,
        actual: plan.seed,
      }),
    )
  if (!snapshot.bricks.length) {
    diagnostics.push(
      diagnostic('EMPTY_CATALOG', 'catalog', 'В снимке нет доступных кирпичиков', {
        expected: '>=1',
        actual: '0',
        repairableBy: 'author',
      }),
    )
    return
  }
  const ids = new Set<string>()
  const refs = new Set<string>()
  for (const node of plan.nodes) {
    if (ids.has(node.id))
      diagnostics.push(
        diagnostic('DUPLICATE_NODE', 'catalog', 'Повтор идентификатора узла', { nodeId: node.id }),
      )
    ids.add(node.id)
    if (refs.has(node.textRef))
      diagnostics.push(
        diagnostic('DUPLICATE_TEXT_REF', 'catalog', 'Повтор текстового слота', { nodeId: node.id }),
      )
    refs.add(node.textRef)
    checkNodeCatalog(node, snapshot, spec, diagnostics)
  }
  const counts = new Map<string, number>()
  for (const node of plan.nodes) counts.set(node.brick.id, (counts.get(node.brick.id) ?? 0) + 1)
  for (const [id, count] of counts) {
    const manifest = snapshot.bricks.find((item) => item.id === id)
    if (manifest && count > manifest.limits.maxOccurrences) {
      const node = plan.nodes.find((item) => item.brick.id === id)
      diagnostics.push(
        diagnostic('BRICK_LIMIT_EXCEEDED', 'catalog', 'Кирпичик встречается слишком часто', {
          nodeId: node?.id,
          expected: `<=${manifest.limits.maxOccurrences}`,
          actual: String(count),
        }),
      )
    }
  }
}

function bindingTypeFits(port: BrickInputPort, value: unknown) {
  const values = Array.isArray(value) ? value : [value]
  if (port.type === 'sequence') return values.every((item) => typeof item === 'number')
  return values.every((item) => typeof item === 'string')
}

function bindingIds(value: PlanNode['bindings'][string]) {
  if (typeof value === 'string') return [value]
  if (Array.isArray(value)) return value.filter((item): item is string => typeof item === 'string')
  return []
}

function checkCardinality(
  port: BrickInputPort,
  value: unknown,
  node: PlanNode,
  diagnostics: ValidationDiagnostic[],
) {
  const isMany = Array.isArray(value)
  if ((port.cardinality === 'many') !== isMany) {
    diagnostics.push(
      diagnostic('BINDING_CARDINALITY', 'bindings', 'Неверная кратность привязки', {
        nodeId: node.id,
        expected: port.cardinality,
        actual: isMany ? 'many' : 'one',
      }),
    )
    return
  }
  if (!isMany) return
  const count = value.length
  if ((port.min !== undefined && count < port.min) || (port.max !== undefined && count > port.max))
    diagnostics.push(
      diagnostic('BINDING_CARDINALITY', 'bindings', 'Число элементов привязки вне лимита порта', {
        nodeId: node.id,
        expected: `${port.min ?? 1}..${port.max ?? 12}`,
        actual: String(count),
      }),
    )
}

function checkPortBinding(
  port: BrickInputPort,
  value: PlanNode['bindings'][string],
  resources: Set<string>,
  node: PlanNode,
  diagnostics: ValidationDiagnostic[],
) {
  if (!bindingTypeFits(port, value)) {
    diagnostics.push(
      diagnostic('BINDING_TYPE_MISMATCH', 'bindings', 'Тип привязки не совпадает с портом', {
        nodeId: node.id,
        expected: port.type,
        actual: Array.isArray(value) ? 'array' : typeof value,
      }),
    )
    return
  }
  checkCardinality(port, value, node, diagnostics)
  if (port.type !== 'resource') return
  const ids = bindingIds(value)
  if (ids.length > 1 && new Set(ids).size !== ids.length)
    diagnostics.push(
      diagnostic('DUPLICATE_BINDING_VALUE', 'bindings', 'Ресурс привязан несколько раз', {
        nodeId: node.id,
        actual: ids.join(','),
      }),
    )
  for (const id of ids)
    if (!resources.has(id))
      diagnostics.push(
        diagnostic('UNKNOWN_RESOURCE', 'bindings', 'Ресурса нет в ledger плана', {
          nodeId: node.id,
          resourceId: id,
          expected: 'id из resources',
          actual: id,
        }),
      )
}

function checkNodeBindings(
  node: PlanNode,
  manifest: BrickManifest,
  resources: Set<string>,
  diagnostics: ValidationDiagnostic[],
) {
  const inputs = new Map(manifest.inputs.map((port) => [port.name, port]))
  for (const port of manifest.inputs) {
    if (!Object.hasOwn(node.bindings, port.name)) {
      if (port.required)
        diagnostics.push(
          diagnostic('MISSING_BINDING', 'bindings', 'Не заполнен обязательный порт', {
            nodeId: node.id,
            expected: port.name,
            actual: 'missing',
          }),
        )
      continue
    }
    checkPortBinding(port, node.bindings[port.name], resources, node, diagnostics)
  }
  for (const name of Object.keys(node.bindings))
    if (!inputs.has(name))
      diagnostics.push(
        diagnostic('UNEXPECTED_BINDING', 'bindings', 'Порт отсутствует в манифесте кирпичика', {
          nodeId: node.id,
          expected: [...inputs.keys()].join(','),
          actual: name,
        }),
      )
}

function checkEdgeConditions(
  plan: GamePlan,
  resources: Set<string>,
  diagnostics: ValidationDiagnostic[],
) {
  for (const edge of plan.edges) {
    if (edge.when.op !== 'ownsAll') continue
    if (new Set(edge.when.items).size !== edge.when.items.length)
      diagnostics.push(
        diagnostic('EDGE_CONDITION_INVALID', 'bindings', 'Условие ребра содержит повтор ресурса', {
          edgeId: edgeId(edge),
          actual: edge.when.items.join(','),
        }),
      )
    for (const id of edge.when.items)
      if (!resources.has(id))
        diagnostics.push(
          diagnostic(
            'EDGE_CONDITION_INVALID',
            'bindings',
            'Условие ссылается на неизвестный ресурс',
            {
              edgeId: edgeId(edge),
              resourceId: id,
              expected: 'id из resources',
              actual: id,
            },
          ),
        )
  }
}

function checkCollectedObjectUniqueness(
  plan: GamePlan,
  diagnostics: ValidationDiagnostic[],
) {
  const owners = new Map<string, string[]>()
  for (const node of plan.nodes.filter((item) => item.brick.id === 'quest.collect')) {
    for (const id of itemBindingIds(node, 'objects')) {
      const nodes = owners.get(id) ?? []
      if (!nodes.includes(node.id)) nodes.push(node.id)
      owners.set(id, nodes)
    }
  }
  for (const [resourceId, nodes] of owners) {
    if (nodes.length < 2) continue
    diagnostics.push(
      diagnostic(
        'DUPLICATE_COLLECT_OBJECT',
        'bindings',
        'Один объект собирается несколькими узлами',
        {
          nodeId: nodes[1],
          resourceId,
          expected: 'unique collect objectId',
          actual: nodes.join(','),
        },
      ),
    )
  }
}

function checkBindings(
  plan: GamePlan,
  snapshot: CatalogSnapshot,
  diagnostics: ValidationDiagnostic[],
) {
  const resources = new Set<string>()
  for (const resource of plan.resources) {
    if (resources.has(resource.id))
      diagnostics.push(
        diagnostic('DUPLICATE_RESOURCE', 'bindings', 'Повтор ресурса в ledger', {
          resourceId: resource.id,
        }),
      )
    resources.add(resource.id)
    if (resource.initial > 0)
      diagnostics.push(
        diagnostic(
          'INITIAL_RESOURCE_FORBIDDEN',
          'bindings',
          'Стартовый инвентарь должен быть пустым',
          {
            resourceId: resource.id,
            expected: 'initial=0',
            actual: `initial=${resource.initial}`,
          },
        ),
      )
  }
  for (const node of plan.nodes) {
    const manifest = manifestFor(node, snapshot)
    if (manifest) checkNodeBindings(node, manifest, resources, diagnostics)
  }
  checkCollectedObjectUniqueness(plan, diagnostics)
  checkEdgeConditions(plan, resources, diagnostics)
}

function itemBindingIds(node: PlanNode, port: string) {
  const value = node.bindings[port]
  return value === undefined ? [] : bindingIds(value)
}

function outgoingIndex(plan: GamePlan) {
  const map = new Map<string, PlanEdge[]>()
  for (const edge of plan.edges) map.set(edge.from, [...(map.get(edge.from) ?? []), edge])
  return map
}

function incomingIndex(plan: GamePlan) {
  const map = new Map<string, PlanEdge[]>()
  for (const edge of plan.edges) map.set(edge.to, [...(map.get(edge.to) ?? []), edge])
  return map
}

function cycleNode(ids: string[], outgoing: Map<string, PlanEdge[]>) {
  const state = new Map<string, 1 | 2>()
  function visit(id: string): string | undefined {
    if (state.get(id) === 1) return id
    if (state.get(id) === 2) return undefined
    state.set(id, 1)
    for (const edge of outgoing.get(id) ?? []) {
      const cycle = visit(edge.to)
      if (cycle) return cycle
    }
    state.set(id, 2)
    return undefined
  }
  for (const id of ids) {
    const cycle = visit(id)
    if (cycle) return cycle
  }
  return undefined
}

function graphFailure(diagnostics: ValidationDiagnostic[], actual: string, nodeId?: string) {
  diagnostics.push(
    diagnostic('UNSUPPORTED_RUNTIME', 'graph', `Топология не поддержана: ${actual}`, {
      nodeId,
      expected: 'linear-chain',
      actual,
      repairableBy: 'planner',
    }),
  )
}

function checkGraph(plan: GamePlan, diagnostics: ValidationDiagnostic[]): string[] {
  if (plan.nodes.length < 2 || plan.nodes.length > 4) {
    diagnostics.push(
      diagnostic('PLAN_LIMIT', 'graph', 'План должен содержать от 2 до 4 узлов', {
        expected: '2..4',
        actual: String(plan.nodes.length),
      }),
    )
    return []
  }
  const ids = new Set(plan.nodes.map((node) => node.id))
  if (!ids.has(plan.startNodeId)) {
    diagnostics.push(
      diagnostic('INVALID_START', 'graph', 'Стартовый узел отсутствует в плане', {
        expected: [...ids].join(','),
        actual: plan.startNodeId,
      }),
    )
    return []
  }
  if (plan.goals.length !== 1 || !ids.has(plan.goals[0].nodeId)) {
    diagnostics.push(
      diagnostic('INVALID_GOAL', 'graph', 'Нужна ровно одна существующая финальная цель', {
        expected: '1 goal',
        actual: String(plan.goals.length),
      }),
    )
    return []
  }
  const goalId = plan.goals[0].nodeId
  const invalidEdges = plan.edges.filter((edge) => !ids.has(edge.from) || !ids.has(edge.to))
  if (invalidEdges.length) {
    for (const edge of invalidEdges)
      diagnostics.push(
        diagnostic('INVALID_EDGE', 'graph', 'Ребро ссылается на отсутствующий узел', {
          edgeId: edgeId(edge),
          expected: [...ids].join(','),
          actual: `${edge.from}->${edge.to}`,
        }),
      )
    return []
  }
  const keys = plan.edges.map(edgeId)
  if (new Set(keys).size !== keys.length) {
    diagnostics.push(
      diagnostic('DUPLICATE_EDGE', 'graph', 'Повтор ребра между узлами', {
        actual: keys.join(','),
      }),
    )
    return []
  }
  const outgoing = outgoingIndex(plan)
  const incoming = incomingIndex(plan)
  const branch = [...ids].find(
    (id) => (outgoing.get(id)?.length ?? 0) > 1 || (incoming.get(id)?.length ?? 0) > 1,
  )
  if (branch) {
    graphFailure(diagnostics, 'branching', branch)
    return []
  }
  const cycle = cycleNode([...ids], outgoing)
  if (cycle) {
    graphFailure(diagnostics, 'cycle', cycle)
    return []
  }
  if ((incoming.get(plan.startNodeId)?.length ?? 0) > 0) {
    diagnostics.push(
      diagnostic('INVALID_START', 'graph', 'У стартового узла не должно быть входящих рёбер', {
        nodeId: plan.startNodeId,
        expected: 'incoming=0',
        actual: String(incoming.get(plan.startNodeId)?.length ?? 0),
      }),
    )
    return []
  }
  if ((outgoing.get(goalId)?.length ?? 0) > 0) {
    graphFailure(diagnostics, 'goal-not-last', goalId)
    return []
  }
  const deadEnd = [...ids].find((id) => id !== goalId && (outgoing.get(id)?.length ?? 0) !== 1)
  if (deadEnd) {
    graphFailure(diagnostics, 'dead-end', deadEnd)
    return []
  }
  const order: string[] = []
  let current: string | undefined = plan.startNodeId
  while (current && !order.includes(current)) {
    order.push(current)
    if (current === goalId) break
    current = outgoing.get(current)?.[0]?.to
  }
  if (order.length !== plan.nodes.length || order.at(-1) !== goalId) {
    graphFailure(diagnostics, 'disconnected')
    return []
  }
  return order
}

function requiresFor(node: PlanNode, manifest: BrickManifest) {
  return manifest.requires.flatMap((requirement) =>
    itemBindingIds(node, requirement.port).map((resourceId) => ({ requirement, resourceId })),
  )
}

function unownedCode(node: PlanNode, resourceId: string, consumed: Set<string>) {
  if (consumed.has(resourceId)) return 'RESOURCE_CONSUMED_TWICE' as const
  if (node.brick.id === 'quest.build') return 'BUILD_REQUIRES_UNOWNED_RESOURCES' as const
  if (node.brick.id === 'quest.deliver') return 'DELIVER_REQUIRES_UNOWNED_RESOURCE' as const
  return 'RESOURCE_UNOWNED' as const
}

function checkState(
  plan: GamePlan,
  snapshot: CatalogSnapshot,
  order: string[],
  diagnostics: ValidationDiagnostic[],
) {
  const nodes = new Map(plan.nodes.map((node) => [node.id, node]))
  const outgoing = outgoingIndex(plan)
  const inventory = new Map<string, number>(
    plan.resources.map((resource) => [resource.id, resource.initial]),
  )
  const consumed = new Set<string>()
  for (let index = 0; index < order.length; index++) {
    const node = nodes.get(order[index])
    if (!node) continue
    const manifest = manifestFor(node, snapshot)
    if (!manifest) continue
    const needed = requiresFor(node, manifest)
    const missing = new Set(needed.filter(({ resourceId }) => (inventory.get(resourceId) ?? 0) < 1))
    for (const { resourceId } of missing)
      diagnostics.push(
        diagnostic(
          unownedCode(node, resourceId, consumed),
          'state-space',
          'Причинное действие раньше владения ресурсом',
          {
            nodeId: node.id,
            resourceId,
            expected: 'inventory>=1',
            actual: String(inventory.get(resourceId) ?? 0),
            examplePath: order.slice(0, index + 1),
          },
        ),
      )
    for (const effect of manifest.effects) {
      const ids = itemBindingIds(node, effect.port)
      if (effect.kind === 'grant')
        for (const id of ids) inventory.set(id, (inventory.get(id) ?? 0) + 1)
      if (effect.kind === 'consume' && ids.every((id) => (inventory.get(id) ?? 0) > 0)) {
        for (const id of ids) inventory.set(id, (inventory.get(id) ?? 0) - 1)
        for (const id of ids) consumed.add(id)
      }
    }
    for (const edge of outgoing.get(node.id) ?? []) {
      if (edge.when.op !== 'ownsAll') continue
      const missingItems = edge.when.items.filter((id) => (inventory.get(id) ?? 0) < 1)
      if (missingItems.length)
        diagnostics.push(
          diagnostic('EDGE_CONDITION_UNSATISFIED', 'state-space', 'Условие перехода не выполнено', {
            nodeId: node.id,
            edgeId: edgeId(edge),
            expected: edge.when.items.join(','),
            actual: `missing:${missingItems.join(',')}`,
            examplePath: order.slice(0, index + 1),
          }),
        )
    }
  }
}

const checkOrder: ValidationCheckId[] = [
  'schema',
  'catalog',
  'bindings',
  'graph',
  'state-space',
  'layout',
  'compile',
  'runtime-witness',
  'content',
]

function report(
  planDigest: ArchitectureDigest,
  catalogDigest: ArchitectureDigest,
  checks: ValidationCheck[],
  diagnostics: ValidationDiagnostic[],
): ValidationReport {
  return ValidationReportSchema.parse({
    schemaVersion: 'validation-report/v1',
    status: diagnostics.length ? 'fail' : 'pass',
    planDigest,
    catalogDigest,
    checks,
    warnings: [],
    diagnostics,
  })
}

/** Проверяет закрытую семантику S1 до компиляции и возвращает пригодные для repair коды. */
export function validateArchitecturePlan(
  value: unknown,
  snapshot: CatalogSnapshot,
  spec: GameSpec,
): ArchitecturePlanValidation {
  let plan: GamePlan | undefined
  let planDigest = safeDigest(value)
  let order: string[] = []
  const diagnostics: ValidationDiagnostic[] = []
  const checks: ValidationCheck[] = []
  let failed = false

  function runStage(id: ValidationCheckId, stage: () => StageExtra | undefined) {
    if (failed) {
      checks.push({ id, status: 'skipped' })
      return
    }
    const before = diagnostics.length
    const extra = stage()
    const passed = diagnostics.length === before
    checks.push({ id, status: passed ? 'pass' : 'fail', ...extra })
    if (!passed) failed = true
  }

  runStage('schema', () => {
    const parsed = GamePlanSchema.safeParse(value)
    if (!parsed.success) diagnostics.push(...schemaDetails(value))
    else {
      plan = parsed.data
      planDigest = architectureDigest(parsed.data)
    }
    return undefined
  })
  runStage('catalog', () => {
    if (plan) checkCatalog(plan, snapshot, spec, diagnostics)
    return undefined
  })
  runStage('bindings', () => {
    if (plan) checkBindings(plan, snapshot, diagnostics)
    return undefined
  })
  runStage('graph', () => {
    if (plan) order = checkGraph(plan, diagnostics)
    return undefined
  })
  runStage('state-space', () => {
    if (plan) checkState(plan, snapshot, order, diagnostics)
    return { visitedStates: order.length + 1 }
  })
  for (const id of checkOrder.slice(5)) checks.push({ id, status: 'skipped' })

  const result = report(planDigest, snapshot.digest, checks, diagnostics)
  return plan && diagnostics.length === 0
    ? { ok: true, plan, report: result }
    : { ok: false, report: result }
}
