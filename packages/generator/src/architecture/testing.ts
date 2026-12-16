import type {
  ContentBundle,
  GamePlan,
  GameSpec,
  PlanEdge,
  PlanNode,
  ResourceLedgerEntry,
} from '@iskra/contracts'
import { architectureDigest, createCatalogSnapshot } from './catalog'

export const architectureTestSpec: GameSpec = {
  schemaVersion: 'game-spec/v1',
  idea: {
    themeId: 'forest',
    world: 'Лес',
    hero: 'fox',
    heroName: 'Лисёнок',
    goal: 'build',
    mission: 'Собрать мостик через ручей',
  },
  requestText: 'Лисёнок собирает ветки для мостика через ручей',
  seed: 'pipeline-test',
  constraints: {
    locale: 'ru',
    audience: 'child',
    minNodes: 2,
    maxNodes: 4,
    topology: 'linear',
    worlds: ['forest'],
  },
}

export const architectureTestCatalog = createCatalogSnapshot(architectureTestSpec)

function resourceLedger(...ids: string[]): ResourceLedgerEntry[] {
  return ids.map((id) => ({ id, type: 'resource', initial: 0 }))
}

function planNode(id: string, brick: string, bindings: PlanNode['bindings']): PlanNode {
  return { id, textRef: id, brick: { id: brick, version: '1.0.0' }, bindings }
}

function linearPlan(
  nodes: PlanNode[],
  ledger: ResourceLedgerEntry[],
  conditions: PlanEdge['when'][],
): GamePlan {
  return {
    schemaVersion: 'game-plan/v1',
    catalogDigest: architectureTestCatalog.digest,
    seed: architectureTestSpec.seed,
    startNodeId: nodes[0].id,
    nodes,
    edges: nodes.slice(1).map((current, index) => ({
      from: nodes[index].id,
      to: current.id,
      when: conditions[index] ?? { op: 'always' },
    })),
    goals: [{ nodeId: nodes.at(-1)?.id ?? nodes[0].id, outcome: 'win' }],
    resources: ledger,
  }
}

/** Тестовые планы фиксируют допустимую причинность и ошибочный порядок build → collect. */
export function createArchitectureTestPlan(kind: 'valid' | 'invalid' = 'valid'): GamePlan {
  const resources = resourceLedger('branch.1', 'branch.2')
  if (kind === 'invalid')
    return linearPlan(
      [
        planNode('n1', 'quest.build', {
          materials: ['branch.1', 'branch.2'],
          placeId: 'place.bridge',
        }),
        planNode('n2', 'quest.collect', { objects: ['branch.1', 'branch.2'] }),
        planNode('n3', 'quest.talk', { npc: 'npc.owl' }),
      ],
      resources,
      [{ op: 'always' }, { op: 'always' }],
    )
  return linearPlan(
    [
      planNode('n1', 'quest.talk', { npc: 'npc.owl' }),
      planNode('n2', 'quest.collect', { objects: ['branch.1', 'branch.2'] }),
      planNode('n3', 'quest.build', {
        materials: ['branch.1', 'branch.2'],
        placeId: 'place.bridge',
      }),
    ],
    resources,
    [{ op: 'always' }, { op: 'ownsAll', items: ['branch.1', 'branch.2'] }],
  )
}

export function createArchitectureTestContent(
  plan: GamePlan,
  text = 'Тихая лесная задача',
): ContentBundle {
  return {
    schemaVersion: 'content-bundle/v1',
    planDigest: architectureDigest(plan),
    locale: 'ru',
    style: 'calm-fairytale-forest',
    slots: {
      title: 'Мостик через ручей',
      intro: 'Лисёнок выходит на тихую поляну и готовит добрую помощь.',
      win: 'Мостик готов, и лесная тропа снова открыта.',
      nodes: Object.fromEntries(
        plan.nodes.map((item) => [
          item.textRef,
          { text: `${text} для шага ${item.textRef}`, hint: 'Подойди ближе и выбери действие.' },
        ]),
      ),
    },
  }
}

export {
  type ArchitectureTestModel,
  createArchitectureTestModel,
} from './testing-model'
