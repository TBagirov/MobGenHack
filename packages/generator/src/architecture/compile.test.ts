import {
  type ContentBundle,
  type GamePlan,
  type GameSpec,
  GameV3Schema,
  type PlanBindingValue,
  type PlanEdge,
  type PlanNode,
  type ResourceLedgerEntry,
} from '@iskra/contracts'
import { initial, route, step } from '@iskra/engine'
import { describe, expect, it } from 'vitest'
import { canWin } from '../pilot'
import { architectureDigest, createCatalogSnapshot } from './catalog'
import { compileArchitecture } from './compile'
import { createForestLayout } from './layout'
import { projectTransitions } from './projection'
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
  seed: 'architect-plan-1',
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
  conditions: PlanEdge['when'][] = [],
): GamePlan {
  const edges: PlanEdge[] = nodes.slice(1).map((current, index) => ({
    from: nodes[index].id,
    to: current.id,
    when: conditions[index] ?? { op: 'always' },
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
  return chain(
    [talk('n1'), collect('n2'), build('n3')],
    resources('branch.1', 'branch.2'),
    [{ op: 'always' }, { op: 'ownsAll', items: ['branch.1', 'branch.2'] }],
  )
}

function contentFor(plan: GamePlan, variant: 'calm' | 'other' = 'calm'): ContentBundle {
  return {
    schemaVersion: 'content-bundle/v1',
    planDigest: architectureDigest(plan),
    locale: 'ru',
    style: 'calm-fairytale-forest',
    slots: {
      title: variant === 'calm' ? 'Тихая лесная тропа' : 'Другая лесная тропа',
      intro:
        variant === 'calm'
          ? 'Герой выходит на поляну и видит добрую задачу.'
          : 'Герой входит в рощу и встречает новый спокойный путь.',
      win:
        variant === 'calm'
          ? 'Задача выполнена, путь снова открыт.'
          : 'Лесной путь готов, друзья рядом.',
      nodes: Object.fromEntries(
        plan.nodes.map((planNode) => [
          planNode.textRef,
          {
            text:
              variant === 'calm'
                ? `Тихая задача для узла ${planNode.textRef}`
                : `Другой спокойный шаг для узла ${planNode.textRef}`,
            hint:
              variant === 'calm'
                ? 'Подойди к цели и выполни действие.'
                : 'Осмотрись рядом с целью и действуй.',
          },
        ]),
      ),
    },
  }
}

function provePlayable(game: Parameters<typeof canWin>[0]) {
  let state = initial(game)
  let guard = 0
  while (state.phase !== 'end' && guard++ < 400) {
    const quest = game.quests[state.questIndex]
    if (state.phase === 'dialogue') {
      state = step(game, state, { type: 'choose', i: 0 })
      continue
    }
    if (state.phase === 'challenge') {
      if (quest.type !== 'pattern' || !state.challenge) throw new Error('Неожиданное испытание')
      state = step(game, state, {
        type: 'challenge',
        input: quest.sequence[state.challenge.position],
      })
      continue
    }
    const path = route(game, state)
    if (!path) throw new Error('Нет маршрута к текущей цели')
    for (const dir of path) state = step(game, state, { type: 'move', dir })
    state = step(game, state, { type: 'interact' })
  }
  expect(guard).toBeLessThan(400)
  expect(state).toMatchObject({ phase: 'end', result: 'win' })
}

describe('architecture compiler', () => {
  it('компилирует все пять кирпичиков и подтверждает победу реальным route/step', () => {
    const plans = [
      chain([talk('n1'), pattern('n2')], []),
      chain([collect('n1', ['feather']), deliver('n2')], resources('feather'), [
        { op: 'ownsAll', items: ['feather'] },
      ]),
      mainPlan(),
    ]
    const compiledBricks = new Set<string>()
    for (const plan of plans) {
      const validation = validateArchitecturePlan(plan, snapshot, spec)
      if (!validation.ok) throw new Error('Тестовый план должен быть валидным')
      const compiled = compileArchitecture(plan, contentFor(plan), spec.seed, {
        spec,
        catalog: snapshot,
        validation,
      })
      if (!compiled.ok) throw new Error(`${compiled.code}: ${compiled.message}`)
      expect(compiled.ok).toBe(true)
      expect(GameV3Schema.safeParse(compiled.game).success).toBe(true)
      expect(compiled.report.status).toBe('pass')
      expect(compiled.report.checks.map((check) => check.status)).toEqual(Array(9).fill('pass'))
      expect(compiled.digests.plan).toBe(architectureDigest(plan))
      expect(compiled.digests.game).toBe(architectureDigest(compiled.game))
      expect(projectTransitions(compiled.game)).toEqual(projectTransitions(plan))
      expect(canWin(compiled.game)).toBe(true)
      provePlayable(compiled.game)
      for (const planNode of plan.nodes) compiledBricks.add(planNode.brick.id)
    }
    expect([...compiledBricks].sort()).toEqual([
      'quest.build',
      'quest.collect',
      'quest.deliver',
      'quest.pattern',
      'quest.talk',
    ])
  })

  it('детерминирован и сохраняет структурную проекцию при замене текста', () => {
    const plan = mainPlan()
    const first = compileArchitecture(plan, contentFor(plan, 'calm'), spec.seed, {
      spec,
      catalog: snapshot,
    })
    const repeated = compileArchitecture(plan, contentFor(plan, 'calm'), spec.seed, {
      spec,
      catalog: snapshot,
    })
    const other = compileArchitecture(plan, contentFor(plan, 'other'), spec.seed, {
      spec,
      catalog: snapshot,
    })
    if (!first.ok || !other.ok) throw new Error('Компиляция должна пройти')
    expect(repeated).toEqual(first)
    expect(other.game).not.toEqual(first.game)
    expect(projectTransitions(other.game)).toEqual(projectTransitions(first.game))
    expect(projectTransitions(other.game)).toEqual(projectTransitions(plan))
    expect(canWin(first.game)).toBe(true)
    expect(canWin(other.game)).toBe(true)
  })

  it('принимает допустимый контент максимальной длины и не переполняет NPC-реплику', () => {
    const plan = mainPlan()
    const content = contentFor(plan)
    content.slots.title = 'Т'.repeat(48)
    content.slots.intro = 'В'.repeat(160)
    content.slots.win = 'П'.repeat(130)
    content.slots.nodes.n1 = { text: 'З'.repeat(160), hint: 'И'.repeat(90) }
    const compiled = compileArchitecture(plan, content, spec.seed, {
      spec,
      catalog: snapshot,
    })
    if (!compiled.ok) throw new Error(`${compiled.code}: ${compiled.message}`)
    expect(compiled.ok).toBe(true)
    expect(compiled.game.npcs[0]?.lines[0]).toHaveLength(120)
    expect(canWin(compiled.game)).toBe(true)
  })

  it('даёт два build-узла с одной привязкой отдельные runtime-цели', () => {
    const plan = chain(
      [
        collect('n1', ['branch.1', 'branch.2']),
        build('n2', ['branch.1'], 'place.bridge'),
        build('n3', ['branch.2'], 'place.bridge'),
      ],
      resources('branch.1', 'branch.2'),
      [
        { op: 'ownsAll', items: ['branch.1', 'branch.2'] },
        { op: 'ownsAll', items: ['branch.2'] },
      ],
    )
    const compiled = compileArchitecture(plan, contentFor(plan), spec.seed, {
      spec,
      catalog: snapshot,
    })
    if (!compiled.ok) throw new Error(`${compiled.code}: ${compiled.message}`)
    const targets = compiled.game.objects.filter((object) => object.kind === 'target')
    expect(targets).toHaveLength(2)
    expect(new Set(targets.map((target) => target.id)).size).toBe(2)
    expect(projectTransitions(compiled.game)).toEqual(projectTransitions(plan))
    expect(canWin(compiled.game)).toBe(true)
    provePlayable(compiled.game)
  })

  it('отклоняет невалидный план и нехватку места отдельными кодами', () => {
    const invalid = chain([build('n1')], resources('branch.1'))
    const rejected = compileArchitecture(invalid, contentFor(invalid), spec.seed, {
      spec,
      catalog: snapshot,
    })
    expect(rejected).toMatchObject({ ok: false, code: 'INVALID_PLAN' })
    if (!rejected.ok && rejected.report) expect(rejected.report.status).toBe('fail')

    const plan = mainPlan()
    const base = createForestLayout(spec.seed)
    const blockedLayout = {
      ...base,
      map: { width: 24, height: 24, tiles: 'w'.repeat(24 * 24) },
      start: { x: 12, y: 12 },
      point: () => ({ x: 12, y: 12 }),
    }
    const missing = compileArchitecture(plan, contentFor(plan), spec.seed, {
      spec,
      catalog: snapshot,
      layout: blockedLayout,
    })
    expect(missing).toMatchObject({ ok: false, code: 'NO_LAYOUT' })
  })

  it('требует эквивалентное условие ребра и отклоняет несовпадающую проекцию', () => {
    const nodes = () => [
      collect('n1', ['branch.1', 'branch.2']),
      build('n2', ['branch.1', 'branch.2']),
    ]
    const ledger = resources('branch.1', 'branch.2')
    const always = chain(nodes(), ledger, [{ op: 'always' }])
    const subset = chain(nodes(), ledger, [{ op: 'ownsAll', items: ['branch.1'] }])
    const canonical = chain(nodes(), ledger, [
      { op: 'ownsAll', items: ['branch.2', 'branch.1'] },
    ])

    expect(validateArchitecturePlan(always, snapshot, spec).ok).toBe(true)
    expect(validateArchitecturePlan(subset, snapshot, spec).ok).toBe(true)
    expect(projectTransitions(always)).not.toEqual(projectTransitions(subset))

    for (const invalid of [always, subset]) {
      const rejected = compileArchitecture(invalid, contentFor(invalid), spec.seed, {
        spec,
        catalog: snapshot,
      })
      expect(rejected).toMatchObject({ ok: false, code: 'PROJECTION_MISMATCH' })
      expect(rejected).not.toHaveProperty('game')
    }

    const compiled = compileArchitecture(canonical, contentFor(canonical), spec.seed, {
      spec,
      catalog: snapshot,
    })
    if (!compiled.ok) throw new Error(`${compiled.code}: ${compiled.message}`)
    expect(projectTransitions(compiled.game)).toEqual(projectTransitions(canonical))
  })
})
