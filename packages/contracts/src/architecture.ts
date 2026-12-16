import { z } from 'zod'
import type { ArchitectureDigest } from '../../../spec/architecture'
import { contentIssue } from './content'
import { IdeaSchema, text, theme } from './idea'

export type * from '../../../spec/architecture'

const digest = z
  .string()
  .regex(/^sha256:[0-9a-f]{64}$/)
  .transform((value) => value as ArchitectureDigest)
const structuredId = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,47}$/)
const semver = z.string().regex(/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/)
const unique = <T>(values: T[]) => new Set(values).size === values.length

const brickIds = [
  'quest.talk',
  'quest.collect',
  'quest.deliver',
  'quest.build',
  'quest.pattern',
] as const
const portType = z.enum([
  'npc',
  'resource',
  'place',
  'sequence',
  'conversation',
  'flag',
  'knowledge',
])
const cardinality = z.enum(['one', 'many'])

const inputPort = z
  .strictObject({
    name: structuredId,
    type: portType,
    cardinality,
    required: z.boolean(),
    consumed: z.boolean(),
    min: z.int().positive().optional(),
    max: z.int().positive().optional(),
  })
  .superRefine((port, ctx) => {
    if (port.min !== undefined && port.max !== undefined && port.min > port.max)
      ctx.addIssue({ code: 'custom', message: 'min больше max' })
    if (port.cardinality === 'one' && (port.min !== undefined || port.max !== undefined))
      ctx.addIssue({ code: 'custom', message: 'Один порт не имеет min/max' })
  })

const outputPort = z
  .strictObject({
    name: structuredId,
    type: portType,
    cardinality,
    min: z.int().positive().optional(),
    max: z.int().positive().optional(),
  })
  .superRefine((port, ctx) => {
    if (port.min !== undefined && port.max !== undefined && port.min > port.max)
      ctx.addIssue({ code: 'custom', message: 'min больше max' })
    if (port.cardinality === 'one' && (port.min !== undefined || port.max !== undefined))
      ctx.addIssue({ code: 'custom', message: 'Один порт не имеет min/max' })
  })

const requirement = z.strictObject({
  kind: z.literal('owns'),
  port: structuredId,
  minimum: z.int().positive().max(8),
})
const effect = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('grant'), port: structuredId }),
  z.strictObject({ kind: z.literal('consume'), port: structuredId }),
])
const compiler = z.strictObject({
  target: z.literal('game-v3'),
  adapter: z.string().regex(/^[a-z][a-z0-9-]{1,31}$/),
  runtime: semver,
})
const limits = z.strictObject({
  maxOccurrences: z.int().positive().max(16),
  maxIncomingEdges: z.int().positive().max(4),
  maxOutgoingEdges: z.int().positive().max(4),
})

export const BrickManifestSchema = z
  .strictObject({
    schemaVersion: z.literal('brick-manifest/v1'),
    id: z.enum(brickIds),
    version: semver,
    capabilities: z.array(z.string().regex(/^[a-z][a-z0-9-]*(?:\.[a-z0-9-]+)+$/)).min(1),
    title: text(3, 80),
    worlds: z.array(theme).min(1),
    inputs: z.array(inputPort).min(1).max(8),
    outputs: z.array(outputPort).max(8),
    requires: z.array(requirement).max(8),
    effects: z.array(effect).max(8),
    compilers: z.array(compiler).min(1).max(4),
    limits,
    contractTests: z.array(text(3, 100)).min(1).max(12),
  })
  .superRefine((manifest, ctx) => {
    const inputs = manifest.inputs.map((port) => port.name)
    const outputs = manifest.outputs.map((port) => port.name)
    if (!unique(inputs) || !unique(outputs))
      ctx.addIssue({ code: 'custom', message: 'Имена портов должны быть уникальны' })
    if (!manifest.capabilities.includes(manifest.id))
      ctx.addIssue({ code: 'custom', message: 'Манифест должен объявлять свою capability' })
    for (const item of [...manifest.requires, ...manifest.effects])
      if (!inputs.includes(item.port))
        ctx.addIssue({ code: 'custom', message: `Неизвестный входной порт ${item.port}` })
  })

export const BrickCatalogSchema = z
  .strictObject({
    schemaVersion: z.literal('brick-catalog/v1'),
    catalogVersion: z.literal('s1'),
    bricks: z.array(BrickManifestSchema).length(brickIds.length),
  })
  .superRefine((catalog, ctx) => {
    const ids = catalog.bricks.map((brick) => brick.id)
    if (!unique(ids)) ctx.addIssue({ code: 'custom', message: 'Повтор кирпичика в каталоге' })
  })

export const CatalogSnapshotSchema = z
  .strictObject({
    schemaVersion: z.literal('catalog-snapshot/v1'),
    catalogVersion: z.literal('s1'),
    runtimeVersion: semver,
    digest,
    bricks: z.array(BrickManifestSchema).max(8),
  })
  .superRefine((snapshot, ctx) => {
    if (!unique(snapshot.bricks.map((brick) => brick.id)))
      ctx.addIssue({ code: 'custom', message: 'Повтор кирпичика в снимке каталога' })
  })

const constraints = z.strictObject({
  locale: z.literal('ru'),
  audience: z.literal('child'),
  minNodes: z.literal(2),
  maxNodes: z.literal(4),
  topology: z.literal('linear'),
  worlds: z.tuple([z.literal('forest')]),
})

export const GameSpecSchema = z
  .strictObject({
    schemaVersion: z.literal('game-spec/v1'),
    idea: IdeaSchema,
    requestText: text(1, 160).optional(),
    seed: z.string().trim().min(1).max(64),
    constraints,
  })
  .superRefine((spec, ctx) => {
    if (!spec.constraints.worlds.includes(spec.idea.themeId as 'forest'))
      ctx.addIssue({ code: 'custom', path: ['idea', 'themeId'], message: 'Мир не поддержан S1' })
    const issue = contentIssue([spec.idea, spec.requestText])
    if (issue)
      ctx.addIssue({ code: 'custom', path: ['idea'], message: `Небезопасный контент: ${issue}` })
  })

const planBindings = z
  .record(
    structuredId,
    z.union([
      structuredId,
      z.int().min(0).max(3),
      z.array(structuredId).max(12),
      z.array(z.int().min(0).max(3)).max(12),
    ]),
  )
  .refine((value) => Object.keys(value).length <= 8)

const planNode = z.strictObject({
  id: structuredId,
  textRef: structuredId,
  brick: z.strictObject({
    id: z.string().regex(/^[a-z][a-z0-9-]*(?:\.[a-z0-9-]+)+$/),
    version: semver,
  }),
  bindings: planBindings,
})

const edgeCondition = z.discriminatedUnion('op', [
  z.strictObject({ op: z.literal('always') }),
  z.strictObject({ op: z.literal('ownsAll'), items: z.array(structuredId).min(1).max(12) }),
])
const planEdge = z.strictObject({
  from: structuredId,
  to: structuredId,
  when: edgeCondition,
})

export const GamePlanSchema = z.strictObject({
  schemaVersion: z.literal('game-plan/v1'),
  catalogDigest: digest,
  seed: z.string().trim().min(1).max(64),
  startNodeId: structuredId,
  nodes: z.array(planNode).min(1).max(8),
  edges: z.array(planEdge).max(16),
  goals: z
    .array(z.strictObject({ nodeId: structuredId, outcome: z.literal('win') }))
    .min(1)
    .max(4),
  resources: z
    .array(
      z.strictObject({
        id: structuredId,
        type: z.literal('resource'),
        initial: z.union([z.literal(0), z.literal(1)]),
      }),
    )
    .max(16),
})

const nodeContent = z.strictObject({ text: text(6, 160), hint: text(3, 90) })
export const ContentBundleSchema = z
  .strictObject({
    schemaVersion: z.literal('content-bundle/v1'),
    planDigest: digest,
    locale: z.literal('ru'),
    style: z.literal('calm-fairytale-forest'),
    slots: z.strictObject({
      title: text(3, 48),
      intro: text(6, 160),
      win: text(4, 130),
      nodes: z.record(structuredId, nodeContent).refine((value) => Object.keys(value).length <= 12),
    }),
  })
  .superRefine((content, ctx) => {
    const issue = contentIssue(content.slots)
    if (issue)
      ctx.addIssue({ code: 'custom', path: ['slots'], message: `Небезопасный контент: ${issue}` })
  })

const diagnosticCodes = [
  'SCHEMA_INVALID',
  'EMPTY_CATALOG',
  'CATALOG_DIGEST_MISMATCH',
  'SEED_MISMATCH',
  'PLAN_LIMIT',
  'DUPLICATE_NODE',
  'DUPLICATE_TEXT_REF',
  'UNKNOWN_BRICK',
  'BRICK_VERSION_MISMATCH',
  'BRICK_WORLD_UNSUPPORTED',
  'UNSUPPORTED_RUNTIME',
  'BRICK_LIMIT_EXCEEDED',
  'DUPLICATE_RESOURCE',
  'INITIAL_RESOURCE_FORBIDDEN',
  'MISSING_BINDING',
  'UNEXPECTED_BINDING',
  'BINDING_TYPE_MISMATCH',
  'BINDING_CARDINALITY',
  'DUPLICATE_BINDING_VALUE',
  'UNKNOWN_RESOURCE',
  'DUPLICATE_COLLECT_OBJECT',
  'INVALID_START',
  'INVALID_GOAL',
  'INVALID_EDGE',
  'DUPLICATE_EDGE',
  'EDGE_CONDITION_INVALID',
  'EDGE_CONDITION_UNSATISFIED',
  'RESOURCE_UNOWNED',
  'BUILD_REQUIRES_UNOWNED_RESOURCES',
  'DELIVER_REQUIRES_UNOWNED_RESOURCE',
  'RESOURCE_CONSUMED_TWICE',
] as const
const validationStages = [
  'schema',
  'catalog',
  'bindings',
  'graph',
  'state-space',
  'layout',
  'compile',
  'runtime-witness',
  'content',
] as const
const checkIds = validationStages

export const ValidationDiagnosticSchema = z.strictObject({
  code: z.enum(diagnosticCodes),
  stage: z.enum(validationStages),
  message: text(1, 240),
  nodeId: structuredId.optional(),
  edgeId: text(1, 120).optional(),
  resourceId: structuredId.optional(),
  expected: text(1, 160).optional(),
  actual: text(1, 160).optional(),
  examplePath: z.array(structuredId).max(12).optional(),
  repairableBy: z.enum(['planner', 'compiler', 'author']),
})
const validationCheck = z.strictObject({
  id: z.enum(checkIds),
  status: z.enum(['pass', 'fail', 'skipped']),
  visitedStates: z.int().nonnegative().optional(),
  actions: z.int().nonnegative().optional(),
})

export const ValidationReportSchema = z
  .strictObject({
    schemaVersion: z.literal('validation-report/v1'),
    status: z.enum(['pass', 'fail']),
    planDigest: digest,
    catalogDigest: digest.optional(),
    compiledGameDigest: digest.optional(),
    checks: z.array(validationCheck).max(checkIds.length),
    warnings: z.array(ValidationDiagnosticSchema).max(20),
    diagnostics: z.array(ValidationDiagnosticSchema).max(100),
  })
  .superRefine((report, ctx) => {
    if ((report.status === 'pass') !== (report.diagnostics.length === 0))
      ctx.addIssue({ code: 'custom', message: 'status не совпадает с diagnostics' })
  })

export const ArchitectureModelSchema = z.strictObject({
  kind: z.enum(['ollama', 'rules', 'test']),
  name: text(1, 80),
})
const architectureDigests = z.strictObject({
  spec: digest,
  catalog: digest,
  plan: digest,
  content: digest,
  game: digest,
})

export const ArchitecturePackageSchema = z
  .strictObject({
    schemaVersion: z.literal('architecture-package/v1'),
    spec: GameSpecSchema,
    catalog: CatalogSnapshotSchema,
    plan: GamePlanSchema,
    content: ContentBundleSchema,
    report: ValidationReportSchema,
    model: ArchitectureModelSchema,
    digests: architectureDigests,
  })
  .superRefine((value, ctx) => {
    const mismatch = (condition: boolean, message: string) =>
      !condition && ctx.addIssue({ code: 'custom', message })
    mismatch(value.catalog.digest === value.digests.catalog, 'digest каталога не совпадает')
    mismatch(value.plan.catalogDigest === value.digests.catalog, 'план создан по другому каталогу')
    mismatch(value.content.planDigest === value.digests.plan, 'контент создан для другого плана')
    mismatch(value.report.planDigest === value.digests.plan, 'отчёт относится к другому плану')
    mismatch(
      value.report.catalogDigest === value.digests.catalog,
      'отчёт относится к другому каталогу',
    )
    mismatch(
      value.report.compiledGameDigest === value.digests.game,
      'отчёт относится к другой игре',
    )
    mismatch(value.report.status === 'pass', 'архитектурный пакет должен быть проверен')
    const planSlots = value.plan.nodes.map((node) => node.textRef)
    const contentSlots = Object.keys(value.content.slots.nodes)
    const planSlotSet = new Set(planSlots)
    const contentSlotSet = new Set(contentSlots)
    const missingSlots = [...planSlotSet].filter((slot) => !contentSlotSet.has(slot))
    const unexpectedSlots = [...contentSlotSet].filter((slot) => !planSlotSet.has(slot))
    if (
      planSlotSet.size !== planSlots.length ||
      contentSlotSet.size !== contentSlots.length ||
      planSlots.length !== contentSlots.length ||
      missingSlots.length ||
      unexpectedSlots.length
    ) {
      const missing = missingSlots.length ? `missing=${missingSlots.join(',')}` : ''
      const unexpected = unexpectedSlots.length ? `unexpected=${unexpectedSlots.join(',')}` : ''
      const counts = `plan=${planSlots.length} content=${contentSlots.length}`
      ctx.addIssue({
        code: 'custom',
        path: ['content', 'slots', 'nodes'],
        message: `Слоты контента не совпадают с планом один-к-одному: ${[counts, missing, unexpected].filter(Boolean).join(' ')}`,
      })
    }
  })

export const ArchitectureViewSchema = z
  .strictObject({
    schemaVersion: z.literal('architecture-view/v1'),
    versionId: z.uuidv4(),
    revision: z.int().positive(),
    model: ArchitectureModelSchema,
    catalog: CatalogSnapshotSchema,
    plan: GamePlanSchema,
    report: ValidationReportSchema,
    digests: architectureDigests.pick({ plan: true, content: true, game: true }),
  })
  .superRefine((view, ctx) => {
    if (view.plan.catalogDigest !== view.catalog.digest)
      ctx.addIssue({ code: 'custom', message: 'План создан по другому каталогу' })
    if (view.report.planDigest !== view.digests.plan)
      ctx.addIssue({ code: 'custom', message: 'Отчёт относится к другому плану' })
    if (view.report.catalogDigest !== view.catalog.digest)
      ctx.addIssue({ code: 'custom', message: 'Отчёт относится к другому каталогу' })
    if (view.report.compiledGameDigest !== view.digests.game)
      ctx.addIssue({ code: 'custom', message: 'Отчёт относится к другой игре' })
    if (view.report.status !== 'pass')
      ctx.addIssue({ code: 'custom', message: 'Сохранённый снимок должен быть проверен' })
  })

export const ArchitectureGenerationRequestSchema = z
  .strictObject({
    idea: IdeaSchema,
    requestText: text(1, 160).optional(),
    requestId: z.uuidv4(),
    baseVersionId: z.uuidv4().optional(),
  })
  .superRefine((request, ctx) => {
    const issue = contentIssue([request.idea, request.requestText])
    if (issue)
      ctx.addIssue({ code: 'custom', path: ['idea'], message: `Небезопасный контент: ${issue}` })
  })
