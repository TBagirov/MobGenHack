import type {
  ContentBundle,
  GamePlan,
  GameSpec,
  PlanBindingValue,
  PlanEdge,
  PlanNode,
  ResourceLedgerEntry,
} from '@iskra/contracts'
import { describe, expect, it } from 'vitest'
import { architectureDigest, createCatalogSnapshot } from './catalog'
import { compileArchitecture } from './compile'
import { projectTransitions, runtimeResourceId } from './projection'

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
  seed: 'projection-plan-1',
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

function node(id: string, brick: string, bindings: Record<string, PlanBindingValue>): PlanNode {
  return {
    id,
    textRef: id,
    brick: { id: brick, version: '1.0.0' },
    bindings,
  }
}

function plan(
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

function mainPlan(): GamePlan {
  return plan(
    [
      node('n1', 'quest.talk', { npc: 'npc.owl' }),
      node('n2', 'quest.collect', { objects: ['branch.1', 'branch.2'] }),
      node('n3', 'quest.build', { materials: ['branch.1', 'branch.2'], placeId: 'place.bridge' }),
    ],
    resources('branch.1', 'branch.2'),
    { op: 'ownsAll', items: ['branch.1', 'branch.2'] },
  )
}

function contentFor(value: GamePlan): ContentBundle {
  return {
    schemaVersion: 'content-bundle/v1',
    planDigest: architectureDigest(value),
    locale: 'ru',
    style: 'calm-fairytale-forest',
    slots: {
      title: 'Тихая лесная тропа',
      intro: 'Герой выходит на поляну и готов помочь лесу.',
      win: 'Мост готов, и лесной путь снова открыт.',
      nodes: Object.fromEntries(
        value.nodes.map((item) => [
          item.textRef,
          {
            text: `Спокойная задача для узла ${item.textRef}`,
            hint: 'Подойди к цели и выполни действие.',
          },
        ]),
      ),
    },
  }
}

describe('architecture structural projection', () => {
  it('совпадает у плана и скомпилированной игры, включая условия и эффекты', () => {
    const value = mainPlan()
    const compiled = compileArchitecture(value, contentFor(value), spec.seed, {
      spec,
      catalog: snapshot,
    })
    if (!compiled.ok) throw new Error(`${compiled.code}: ${compiled.message}`)
    const projected = projectTransitions(compiled.game)
    expect(projected).toEqual(projectTransitions(value))
    expect(projected.nodes.map((item) => item.brick)).toEqual([
      'quest.talk',
      'quest.collect',
      'quest.build',
    ])
    expect(projected.nodes[1].effects).toEqual([
      {
        resourceId: runtimeResourceId('branch.1'),
        operation: 'grant',
        quantity: 1,
      },
      {
        resourceId: runtimeResourceId('branch.2'),
        operation: 'grant',
        quantity: 1,
      },
    ])
    expect(projected.transitions[1].condition).toEqual({
      op: 'ownsAll',
      items: [runtimeResourceId('branch.1'), runtimeResourceId('branch.2')].sort(),
    })
  })

  it('игнорирует весь текст игры и меняется при изменении привязки', () => {
    const value = mainPlan()
    const compiled = compileArchitecture(value, contentFor(value), spec.seed, {
      spec,
      catalog: snapshot,
    })
    if (!compiled.ok) throw new Error(`${compiled.code}: ${compiled.message}`)
    const rewritten = {
      ...compiled.game,
      title: 'Совсем другая история',
      intro: 'Новый текст вступления не меняет устройство маршрута.',
      winText: 'Новый финал меняет только слова победы.',
      npcs: compiled.game.npcs.map((npc) => ({
        ...npc,
        name: 'Другой лесной друг',
        lines: ['Совершенно другая реплика персонажа.'],
      })),
      objects: compiled.game.objects.map((object) => ({ ...object, label: 'Другая метка' })),
      quests: compiled.game.quests.map((quest) => ({
        ...quest,
        text: 'Другое описание задачи для героя',
        hint: 'Другая короткая подсказка.',
      })),
    }
    expect(projectTransitions(rewritten)).toEqual(projectTransitions(compiled.game))

    const altered = mainPlan()
    altered.nodes[2].bindings.placeId = 'place.mill'
    expect(projectTransitions(altered)).not.toEqual(projectTransitions(value))
  })

  it('включает порядок переходов, последовательность и ресурсный ledger', () => {
    const patternPlan = plan(
      [
        node('n1', 'quest.talk', { npc: 'npc.owl' }),
        node('n2', 'quest.pattern', { sequence: [0, 1, 2, 0] }),
      ],
      [],
    )
    const changedSequence = plan(
      [
        node('n1', 'quest.talk', { npc: 'npc.owl' }),
        node('n2', 'quest.pattern', { sequence: [0, 1, 3, 0] }),
      ],
      [],
    )
    expect(projectTransitions(patternPlan)).not.toEqual(projectTransitions(changedSequence))

    const reversed = plan(
      [
        node('n1', 'quest.collect', { objects: ['branch.1'] }),
        node('n2', 'quest.build', { materials: ['branch.1'], placeId: 'place.bridge' }),
        node('n3', 'quest.talk', { npc: 'npc.owl' }),
      ],
      resources('branch.1'),
    )
    const baseline = mainPlan()
    expect(projectTransitions(reversed)).not.toEqual(projectTransitions(baseline))
    expect(projectTransitions(reversed).transitions.map((item) => [item.from, item.to])).toEqual([
      [0, 1],
      [1, 2],
    ])

    const withUnused = plan(
      [
        node('n1', 'quest.talk', { npc: 'npc.owl' }),
        node('n2', 'quest.pattern', { sequence: [0, 1, 3, 0] }),
      ],
      resources('spare.1'),
    )
    expect(projectTransitions(withUnused).resources).toContainEqual({
      id: runtimeResourceId('spare.1'),
      initial: 0,
    })
  })

  it('проецирует объявленное условие ребра, сортирует ресурсы и не подменяет его эффектами', () => {
    const nodes = () => [
      node('n1', 'quest.collect', { objects: ['branch.1', 'branch.2'] }),
      node('n2', 'quest.build', {
        materials: ['branch.1', 'branch.2'],
        placeId: 'place.bridge',
      }),
    ]
    const ledger = resources('branch.1', 'branch.2')
    const always = plan(nodes(), ledger, { op: 'always' })
    const subset = plan(nodes(), ledger, { op: 'ownsAll', items: ['branch.1'] })
    const canonical = plan(nodes(), ledger, {
      op: 'ownsAll',
      items: ['branch.2', 'branch.1'],
    })

    expect(projectTransitions(always)).not.toEqual(projectTransitions(subset))
    expect(projectTransitions(always).transitions[0].condition).toEqual({ op: 'always' })
    expect(projectTransitions(subset).transitions[0].condition).toEqual({
      op: 'ownsAll',
      items: [runtimeResourceId('branch.1')],
    })
    expect(projectTransitions(canonical).transitions[0].condition).toEqual({
      op: 'ownsAll',
      items: [runtimeResourceId('branch.1'), runtimeResourceId('branch.2')].sort(),
    })
  })
})
