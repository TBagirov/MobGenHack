import {
  type ArchitectureDigests,
  type ArchitecturePlanValidation,
  type CatalogSnapshot,
  type ContentBundle,
  ContentBundleSchema,
  type GamePlan,
  GamePlanSchema,
  type GameSpec,
  GameSpecSchema,
  type GameV3,
  GameV3Schema,
  type Idea,
  type PlanNode,
  type Point,
  type ValidationCheck,
  type ValidationCheckId,
  type ValidationReport,
  ValidationReportSchema,
} from '@iskra/contracts'
import { canWin } from '../pilot'
import { architectureDigest, createCatalogSnapshot } from './catalog'
import { createForestLayout, type ForestLayout, forestPlacementCells } from './layout'
import {
  linearPlanNodes,
  projectTransitions,
  runtimeNpcId,
  runtimePlaceId,
  runtimeResourceId,
} from './projection'
import { validateArchitecturePlan } from './validate'

export type CompileArchitectureOptions = {
  spec?: GameSpec
  catalog?: CatalogSnapshot
  validation?: ArchitecturePlanValidation
  /** Для проверки нехватки места; production-путь всегда берёт общий forest layout. */
  layout?: ForestLayout
}

export type CompileArchitectureFailureCode =
  | 'INVALID_PLAN'
  | 'SEED_MISMATCH'
  | 'INVALID_CONTENT'
  | 'PLAN_CONTENT_MISMATCH'
  | 'NO_LAYOUT'
  | 'INVALID_GAME'
  | 'PROJECTION_MISMATCH'
  | 'RUNTIME_WITNESS_FAILED'

export type CompileArchitectureResult =
  | {
      ok: true
      game: GameV3
      report: ValidationReport
      digests: Pick<ArchitectureDigests, 'plan' | 'content' | 'game'>
    }
  | {
      ok: false
      code: CompileArchitectureFailureCode
      message: string
      report?: ValidationReport
    }

type RuntimeObject = {
  id: string
  kind: 'resource' | 'target' | 'sign'
  label: string
}

type RuntimeNpc = {
  id: string
  name: string
  lines: string[]
}

function defaultIdea(plan: GamePlan): Idea {
  const bricks = new Set(plan.nodes.map((node) => node.brick.id))
  if (bricks.has('quest.deliver'))
    return {
      themeId: 'forest',
      world: 'Лес',
      hero: 'fox',
      heroName: 'Лисёнок',
      goal: 'rescue',
      mission: 'Помочь совёнку вернуться в гнездо',
    }
  if (bricks.has('quest.build'))
    return {
      themeId: 'forest',
      world: 'Лес',
      hero: 'fox',
      heroName: 'Лисёнок',
      goal: 'build',
      mission: 'Зажечь маяк',
    }
  return {
    themeId: 'forest',
    world: 'Лес',
    hero: 'fox',
    heroName: 'Лисёнок',
    goal: 'find',
    mission: 'Найти искры',
  }
}

function defaultSpec(plan: GamePlan): GameSpec {
  return {
    schemaVersion: 'game-spec/v1',
    idea: defaultIdea(plan),
    seed: plan.seed,
    constraints: {
      locale: 'ru',
      audience: 'child',
      minNodes: 2,
      maxNodes: 4,
      topology: 'linear',
      worlds: ['forest'],
    },
  }
}

function bindingString(node: PlanNode, port: string): string {
  const value = node.bindings[port]
  if (typeof value !== 'string') throw new Error(`INVALID_PLAN:${node.id}.${port}`)
  return value
}

function bindingStrings(node: PlanNode, port: string): string[] {
  const value = node.bindings[port]
  if (!Array.isArray(value) || value.some((item) => typeof item !== 'string'))
    throw new Error(`INVALID_PLAN:${node.id}.${port}`)
  return [...value] as string[]
}

function bindingNumbers(node: PlanNode, port: string): number[] {
  const value = node.bindings[port]
  if (!Array.isArray(value) || value.some((item) => typeof item !== 'number'))
    throw new Error(`INVALID_PLAN:${node.id}.${port}`)
  return [...value] as number[]
}

function clip(value: string, max: number) {
  const text = value.trim()
  const chars = [...text]
  return chars.length <= max ? text : chars.slice(0, max).join('').trimEnd()
}

function placedPoint(positions: Map<string, Point>, id: string): Point {
  const point = positions.get(id)
  if (!point) throw new Error(`INVALID_LAYOUT:${id}`)
  return point
}

function collectResourceIds(plan: GamePlan, nodes: PlanNode[]) {
  const ids: string[] = []
  const seen = new Set<string>()
  const add = (id: string) => {
    if (seen.has(id)) return
    seen.add(id)
    ids.push(id)
  }
  for (const resource of plan.resources) add(resource.id)
  for (const node of nodes) {
    if (node.brick.id === 'quest.collect') for (const id of bindingStrings(node, 'objects')) add(id)
    if (node.brick.id === 'quest.deliver') add(bindingString(node, 'item'))
    if (node.brick.id === 'quest.build') for (const id of bindingStrings(node, 'materials')) add(id)
  }
  return ids
}

function npcBindings(nodes: PlanNode[]) {
  const result: Array<{ raw: string; first: PlanNode }> = []
  const seen = new Set<string>()
  for (const node of nodes) {
    if (node.brick.id !== 'quest.talk' && node.brick.id !== 'quest.deliver') continue
    const raw = bindingString(node, 'npc')
    if (seen.has(raw)) continue
    seen.add(raw)
    result.push({ raw, first: node })
  }
  return result
}

function createRuntimeEntities(
  plan: GamePlan,
  nodes: PlanNode[],
  content: ContentBundle,
): { objects: RuntimeObject[]; npcs: RuntimeNpc[] } {
  const collected = new Set(
    nodes
      .filter((node) => node.brick.id === 'quest.collect')
      .flatMap((node) => bindingStrings(node, 'objects')),
  )
  const objects: RuntimeObject[] = collectResourceIds(plan, nodes).map((raw) => {
    const collectNode = nodes.find(
      (node) => node.brick.id === 'quest.collect' && bindingStrings(node, 'objects').includes(raw),
    )
    const source = collectNode
      ? (content.slots.nodes[collectNode.textRef]?.text ?? content.slots.title)
      : content.slots.title
    return {
      id: runtimeResourceId(raw),
      kind: collected.has(raw) ? 'resource' : 'sign',
      label: clip(source, 44),
    }
  })
  for (const node of nodes) {
    if (node.brick.id !== 'quest.build') continue
    objects.push({
      id: runtimePlaceId(node.id, bindingString(node, 'placeId')),
      kind: 'target',
      label: clip(content.slots.nodes[node.textRef]?.text ?? content.slots.title, 44),
    })
  }
  if (!objects.length)
    objects.push({
      id: runtimePlaceId('decor', plan.seed),
      kind: 'sign',
      label: clip(content.slots.title, 44),
    })

  const npcs = npcBindings(nodes).map<RuntimeNpc>(({ raw, first }) => {
    const talkNodes = nodes.filter(
      (node) => node.brick.id === 'quest.talk' && bindingString(node, 'npc') === raw,
    )
    const sourceNodes = talkNodes.length ? talkNodes : [first]
    return {
      id: runtimeNpcId(raw),
      name: clip(content.slots.nodes[first.textRef]?.text ?? content.slots.title, 32),
      lines: sourceNodes.map((node) =>
        clip(content.slots.nodes[node.textRef]?.text ?? content.slots.intro, 120),
      ),
    }
  })
  return { objects, npcs }
}

function finalChecks(validation: ArchitecturePlanValidation): ValidationCheck[] {
  const prior = new Map(validation.report.checks.map((check) => [check.id, check]))
  const ids: ValidationCheckId[] = [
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
  return ids.map((id) => {
    if (id === 'layout' || id === 'compile' || id === 'runtime-witness' || id === 'content')
      return { id, status: 'pass' }
    return prior.get(id) ?? { id, status: 'pass' }
  })
}

/** Компилирует уже проверенный линейный план и текст в исполняемый лесной GameV3. */
export function compileArchitecture(
  inputPlan: GamePlan,
  inputContent: ContentBundle,
  seed: string,
  options: CompileArchitectureOptions = {},
): CompileArchitectureResult {
  const parsedPlan = GamePlanSchema.safeParse(inputPlan)
  if (!parsedPlan.success)
    return {
      ok: false,
      code: 'INVALID_PLAN',
      message: parsedPlan.error.issues[0]?.message ?? 'План не соответствует схеме',
    }
  const plan: GamePlan = parsedPlan.data
  const parsedContent = ContentBundleSchema.safeParse(inputContent)
  if (!parsedContent.success)
    return {
      ok: false,
      code: 'INVALID_CONTENT',
      message: parsedContent.error.issues[0]?.message ?? 'Контент не соответствует схеме',
    }
  const content: ContentBundle = parsedContent.data

  if (plan.seed !== seed)
    return {
      ok: false,
      code: 'SEED_MISMATCH',
      message: 'Seed компиляции не совпадает с планом',
    }

  const parsedSpec = options.spec ? GameSpecSchema.safeParse(options.spec) : undefined
  if (parsedSpec && !parsedSpec.success)
    return {
      ok: false,
      code: 'INVALID_PLAN',
      message: parsedSpec.error.issues[0]?.message ?? 'Спецификация не соответствует схеме',
    }
  const spec: GameSpec = parsedSpec?.success ? parsedSpec.data : defaultSpec(plan)
  if (spec.seed !== plan.seed)
    return {
      ok: false,
      code: 'SEED_MISMATCH',
      message: 'Seed спецификации не совпадает с планом',
    }
  const catalog = options.catalog ?? createCatalogSnapshot(spec)
  const planDigest = architectureDigest(plan)
  const reusableValidation =
    options.validation?.ok === true &&
    options.validation.report.status === 'pass' &&
    options.validation.report.catalogDigest === catalog.digest &&
    architectureDigest(options.validation.plan) === planDigest
  const validation =
    reusableValidation && options.validation
      ? options.validation
      : validateArchitecturePlan(plan, catalog, spec)
  if (!validation.ok)
    return {
      ok: false,
      code: 'INVALID_PLAN',
      message: validation.report.diagnostics[0]?.message ?? 'План не прошёл валидацию',
      report: validation.report,
    }

  if (content.planDigest !== planDigest)
    return {
      ok: false,
      code: 'PLAN_CONTENT_MISMATCH',
      message: 'Контент относится к другому плану',
    }

  let orderedNodes: PlanNode[]
  try {
    orderedNodes = linearPlanNodes(plan)
  } catch (error) {
    return {
      ok: false,
      code: 'INVALID_PLAN',
      message: error instanceof Error ? error.message : 'План не является линейной цепочкой',
    }
  }
  const expectedSlots = orderedNodes.map((node) => node.textRef)
  const actualSlots = Object.keys(content.slots.nodes)
  if (
    expectedSlots.length !== actualSlots.length ||
    expectedSlots.some((slot) => !Object.hasOwn(content.slots.nodes, slot)) ||
    actualSlots.some((slot) => !expectedSlots.includes(slot))
  )
    return {
      ok: false,
      code: 'PLAN_CONTENT_MISMATCH',
      message: 'Слоты контента не совпадают с узлами плана',
    }

  const { objects, npcs } = createRuntimeEntities(plan, orderedNodes, content)
  const layout = options.layout ?? createForestLayout(seed)
  const cells = forestPlacementCells(layout)
  const entityCount = objects.length + npcs.length
  if (cells.length < entityCount)
    return {
      ok: false,
      code: 'NO_LAYOUT',
      message: 'Для сущностей плана не хватает достижимых свободных клеток',
    }

  const objectPositions = new Map<string, Point>()
  const npcPositions = new Map<string, Point>()
  let cellIndex = 0
  for (const object of objects) objectPositions.set(object.id, cells[cellIndex++])
  for (const npc of npcs) npcPositions.set(npc.id, cells[cellIndex++])

  const quests = orderedNodes.map<GameV3['quests'][number]>((node) => {
    const nodeContent = content.slots.nodes[node.textRef]
    if (!nodeContent) throw new Error(`INVALID_CONTENT:${node.textRef}`)
    const common = { star: 1 as const, text: nodeContent.text, hint: nodeContent.hint }
    switch (node.brick.id) {
      case 'quest.talk':
        return { ...common, type: 'talk', npcId: runtimeNpcId(bindingString(node, 'npc')) }
      case 'quest.collect':
        return {
          ...common,
          type: 'collect',
          objectIds: bindingStrings(node, 'objects').map(runtimeResourceId),
        }
      case 'quest.deliver':
        return {
          ...common,
          type: 'deliver',
          npcId: runtimeNpcId(bindingString(node, 'npc')),
          objectId: runtimeResourceId(bindingString(node, 'item')),
        }
      case 'quest.build':
        return {
          ...common,
          type: 'build',
          placeIds: [runtimePlaceId(node.id, bindingString(node, 'placeId'))],
          needs: bindingStrings(node, 'materials').map((id) => ({
            objectId: runtimeResourceId(id),
            count: 1,
          })),
        }
      case 'quest.pattern':
        return { ...common, type: 'pattern', sequence: bindingNumbers(node, 'sequence') }
      default:
        throw new Error(`INVALID_PLAN:${node.brick.id}`)
    }
  })

  const gameValue: GameV3 = {
    schemaVersion: 3,
    idea: spec.idea,
    art: 'forest',
    title: content.slots.title,
    intro: content.slots.intro,
    winText: content.slots.win,
    map: layout.map,
    start: { ...layout.start },
    hero: { ...layout.start },
    npcs: npcs.map((npc) => ({
      ...placedPoint(npcPositions, npc.id),
      id: npc.id,
      name: npc.name,
      facing: 'down' as const,
      lines: npc.lines,
    })),
    objects: objects.map((object) => ({
      ...placedPoint(objectPositions, object.id),
      id: object.id,
      kind: object.kind,
      label: object.label,
    })),
    quests,
  }
  const parsedGame = GameV3Schema.safeParse(gameValue)
  if (!parsedGame.success)
    return {
      ok: false,
      code: 'INVALID_GAME',
      message:
        parsedGame.error.issues[0]?.message ?? 'Скомпилированная игра не соответствует GameV3',
    }
  const game: GameV3 = parsedGame.data

  const planProjection = projectTransitions(plan)
  const gameProjection = projectTransitions(game)
  if (architectureDigest(planProjection) !== architectureDigest(gameProjection))
    return {
      ok: false,
      code: 'PROJECTION_MISMATCH',
      message: 'Структурная проекция игры не совпала с планом',
    }
  if (!canWin(game))
    return {
      ok: false,
      code: 'RUNTIME_WITNESS_FAILED',
      message: 'Скомпилированная игра не проходит runtime-проверку до победы',
    }

  const gameDigest = architectureDigest(game)
  const report = ValidationReportSchema.parse({
    schemaVersion: 'validation-report/v1',
    status: 'pass',
    planDigest,
    catalogDigest: catalog.digest,
    compiledGameDigest: gameDigest,
    checks: finalChecks(validation),
    warnings: validation.report.warnings,
    diagnostics: [],
  })
  return {
    ok: true,
    game,
    report,
    digests: {
      plan: planDigest,
      content: architectureDigest(content),
      game: gameDigest,
    },
  }
}
