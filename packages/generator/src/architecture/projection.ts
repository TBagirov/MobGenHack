import { createHash } from 'node:crypto'
import type { BrickId, GamePlan, GameV3, PlanNode } from '@iskra/contracts'

const NPC_PREFIX = 'npc-'
const RESOURCE_PREFIX = 'res-'
const PLACE_PREFIX = 'place-'
const RESOURCE_RUNTIME_ID = /^res-[0-9a-f]{32}$/

function hashedId(prefix: string, value: string) {
  const hash = createHash('sha256').update(value).digest('hex').slice(0, 32)
  return `${prefix}${hash}`
}

export function runtimeNpcId(bindingId: string) {
  return hashedId(NPC_PREFIX, bindingId)
}

export function runtimeResourceId(resourceId: string) {
  return hashedId(RESOURCE_PREFIX, resourceId)
}

/** Привязка места включает узел: два build-узла с одной текстовой привязкой всё равно получают свои цели. */
export function runtimePlaceId(nodeId: string, placeId: string) {
  return hashedId(PLACE_PREFIX, `${nodeId}\u0000${placeId}`)
}

export type ProjectionBindings = {
  npc?: string
  items?: string[]
  item?: string
  materials?: string[]
  place?: string
  sequence?: number[]
}

export type ProjectionEffect = {
  resourceId: string
  operation: 'grant' | 'consume'
  quantity: number
}

export type ProjectionNode = {
  position: number
  brick: BrickId
  bindings: ProjectionBindings
  effects: ProjectionEffect[]
}

export type ProjectionTransition = {
  from: number
  to: number
  condition: { op: 'always' } | { op: 'ownsAll'; items: string[] }
}

export type ArchitectureProjection = {
  nodes: ProjectionNode[]
  transitions: ProjectionTransition[]
  goals: Array<{ node: number; outcome: 'win' }>
  resources: Array<{ id: string; initial: 0 }>
}

function expectString(value: unknown, field: string): string {
  if (typeof value !== 'string') throw new Error(`INVALID_PLAN:${field}`)
  return value
}

function expectStrings(value: unknown, field: string): string[] {
  if (!Array.isArray(value) || value.some((item) => typeof item !== 'string'))
    throw new Error(`INVALID_PLAN:${field}`)
  return [...value] as string[]
}

function expectNumbers(value: unknown, field: string): number[] {
  if (!Array.isArray(value) || value.some((item) => typeof item !== 'number'))
    throw new Error(`INVALID_PLAN:${field}`)
  return [...value] as number[]
}

function resourceEffects(
  grants: Array<{ id: string; quantity: number }> = [],
  consumes: Array<{ id: string; quantity: number }> = [],
): ProjectionEffect[] {
  const merged = new Map<string, ProjectionEffect>()
  for (const [operation, entries] of [
    ['grant', grants],
    ['consume', consumes],
  ] as const) {
    for (const entry of entries) {
      const key = `${operation}:${entry.id}`
      const current = merged.get(key)
      if (current) current.quantity += entry.quantity
      else
        merged.set(key, {
          resourceId: entry.id,
          operation,
          quantity: entry.quantity,
        })
    }
  }
  return [...merged.values()]
}

/** Проводит инвентарь через эффекты, чтобы условие перехода отражало реальное состояние GameV3. */
function effectiveTransitionConditions(nodes: ProjectionNode[]): ProjectionTransition[] {
  const transitions: ProjectionTransition[] = []
  const inventory = new Map<string, number>()
  for (let index = 0; index < nodes.length - 1; index++) {
    for (const effect of nodes[index].effects) {
      const current = inventory.get(effect.resourceId) ?? 0
      inventory.set(
        effect.resourceId,
        effect.operation === 'grant' ? current + effect.quantity : current - effect.quantity,
      )
    }
    const owned = [...inventory.entries()]
      .filter(([, quantity]) => quantity > 0)
      .map(([id]) => id)
      .sort()
    transitions.push({
      from: index,
      to: index + 1,
      condition: owned.length ? { op: 'ownsAll', items: owned } : { op: 'always' },
    })
  }
  return transitions
}

/** Условие плана задано автором явно; runtime-идентификаторы сортируются для стабильной проекции. */
function declaredTransitionConditions(plan: GamePlan, nodes: PlanNode[]): ProjectionTransition[] {
  return nodes.slice(0, -1).map((node, index) => {
    const next = nodes[index + 1]
    const edge = plan.edges.find((item) => item.from === node.id && item.to === next.id)
    if (!edge) throw new Error(`INVALID_PLAN:missing-edge:${node.id}->${next.id}`)
    return {
      from: index,
      to: index + 1,
      condition:
        edge.when.op === 'always'
          ? { op: 'always' }
          : { op: 'ownsAll', items: edge.when.items.map(runtimeResourceId).sort() },
    }
  })
}

function projectionResources(ids: Iterable<string>): Array<{ id: string; initial: 0 }> {
  return [...new Set(ids)].sort().map((id) => ({ id, initial: 0 as const }))
}

/** Возвращает узлы линейного плана в фактическом порядке переходов. */
export function linearPlanNodes(plan: GamePlan): PlanNode[] {
  const byId = new Map(plan.nodes.map((node) => [node.id, node]))
  const outgoing = new Map<string, string[]>()
  for (const edge of plan.edges)
    outgoing.set(edge.from, [...(outgoing.get(edge.from) ?? []), edge.to])
  const ordered: PlanNode[] = []
  const seen = new Set<string>()
  let current: string | undefined = plan.startNodeId
  while (current && !seen.has(current)) {
    const node = byId.get(current)
    if (!node) throw new Error('INVALID_PLAN:missing-node')
    const next: string[] = outgoing.get(current) ?? []
    if (next.length > 1) throw new Error('INVALID_PLAN:branching')
    ordered.push(node)
    seen.add(current)
    current = next[0]
  }
  if (ordered.length !== plan.nodes.length) throw new Error('INVALID_PLAN:disconnected')
  const goal = plan.goals[0]
  if (plan.goals.length !== 1 || goal?.nodeId !== ordered.at(-1)?.id)
    throw new Error('INVALID_PLAN:goal')
  return ordered
}

function projectPlanNode(node: PlanNode, position: number): ProjectionNode {
  switch (node.brick.id) {
    case 'quest.talk': {
      const npc = runtimeNpcId(expectString(node.bindings.npc, 'npc'))
      return { position, brick: 'quest.talk', bindings: { npc }, effects: [] }
    }
    case 'quest.collect': {
      const items = expectStrings(node.bindings.objects, 'objects').map(runtimeResourceId)
      return {
        position,
        brick: 'quest.collect',
        bindings: { items },
        effects: resourceEffects(items.map((id) => ({ id, quantity: 1 }))),
      }
    }
    case 'quest.deliver': {
      const npc = runtimeNpcId(expectString(node.bindings.npc, 'npc'))
      const item = runtimeResourceId(expectString(node.bindings.item, 'item'))
      return {
        position,
        brick: 'quest.deliver',
        bindings: { npc, item },
        effects: resourceEffects([], [{ id: item, quantity: 1 }]),
      }
    }
    case 'quest.build': {
      const materials = expectStrings(node.bindings.materials, 'materials').map(runtimeResourceId)
      const place = runtimePlaceId(node.id, expectString(node.bindings.placeId, 'placeId'))
      return {
        position,
        brick: 'quest.build',
        bindings: { materials, place },
        effects: resourceEffects(
          [],
          materials.map((id) => ({ id, quantity: 1 })),
        ),
      }
    }
    case 'quest.pattern': {
      const sequence = expectNumbers(node.bindings.sequence, 'sequence')
      return { position, brick: 'quest.pattern', bindings: { sequence }, effects: [] }
    }
    default:
      throw new Error(`INVALID_PLAN:${node.brick.id}`)
  }
}

function projectPlan(plan: GamePlan): ArchitectureProjection {
  const planNodes = linearPlanNodes(plan)
  const nodes = planNodes.map(projectPlanNode)
  return {
    nodes,
    transitions: declaredTransitionConditions(plan, planNodes),
    goals: [{ node: nodes.length - 1, outcome: 'win' }],
    resources: projectionResources(
      plan.resources.map((resource) => runtimeResourceId(resource.id)),
    ),
  }
}

function projectGame(game: GameV3): ArchitectureProjection {
  const nodes = game.quests.map<ProjectionNode>((quest, position) => {
    switch (quest.type) {
      case 'talk':
        return {
          position,
          brick: 'quest.talk',
          bindings: { npc: quest.npcId },
          effects: [],
        }
      case 'collect': {
        const items = [...quest.objectIds]
        return {
          position,
          brick: 'quest.collect',
          bindings: { items },
          effects: resourceEffects(items.map((id) => ({ id, quantity: 1 }))),
        }
      }
      case 'deliver':
        return {
          position,
          brick: 'quest.deliver',
          bindings: { npc: quest.npcId, item: quest.objectId },
          effects: resourceEffects([], [{ id: quest.objectId, quantity: 1 }]),
        }
      case 'build': {
        if (quest.placeIds.length !== 1) throw new Error('INVALID_GAME:placeIds')
        const materials = quest.needs.map((need) => need.objectId)
        return {
          position,
          brick: 'quest.build',
          bindings: { materials, place: quest.placeIds[0] },
          effects: resourceEffects(
            [],
            quest.needs.map((need) => ({ id: need.objectId, quantity: need.count })),
          ),
        }
      }
      case 'pattern':
        return {
          position,
          brick: 'quest.pattern',
          bindings: { sequence: [...quest.sequence] },
          effects: [],
        }
      default:
        throw new Error(`INVALID_GAME:${quest.type}`)
    }
  })
  const effectResources = nodes.flatMap((node) => node.effects.map((effect) => effect.resourceId))
  const ledgerObjects = game.objects
    .map((object) => object.id)
    .filter((id) => RESOURCE_RUNTIME_ID.test(id))
  return {
    nodes,
    transitions: effectiveTransitionConditions(nodes),
    goals: [{ node: nodes.length - 1, outcome: 'win' }],
    resources: projectionResources([...ledgerObjects, ...effectResources]),
  }
}

/** Текст игры не читается: проекция зависит только от переходов, привязок и эффектов. */
export function projectTransitions(source: GamePlan | GameV3): ArchitectureProjection {
  return source.schemaVersion === 'game-plan/v1' ? projectPlan(source) : projectGame(source)
}
