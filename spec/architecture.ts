import type { Idea } from './v1'

export type ArchitectureDigest = `sha256:${string}`
export type StructuredId = string
export type BrickId =
  'quest.talk' | 'quest.collect' | 'quest.deliver' | 'quest.build' | 'quest.pattern'
export type BrickPortType =
  'npc' | 'resource' | 'place' | 'sequence' | 'conversation' | 'flag' | 'knowledge'

export type GameSpecV1 = {
  schemaVersion: 'game-spec/v1'
  idea: Idea
  requestText?: string
  seed: string
  constraints: {
    locale: 'ru'
    audience: 'child'
    minNodes: 2
    maxNodes: 4
    topology: 'linear'
    worlds: ['forest']
  }
}
export type GameSpec = GameSpecV1

export type BrickInputPort = {
  name: string
  type: BrickPortType
  cardinality: 'one' | 'many'
  required: boolean
  consumed: boolean
  min?: number
  max?: number
}

export type BrickOutputPort = {
  name: string
  type: BrickPortType
  cardinality: 'one' | 'many'
  min?: number
  max?: number
}

export type BrickRequirement = {
  kind: 'owns'
  port: string
  minimum: number
}

export type BrickEffect = { kind: 'grant'; port: string } | { kind: 'consume'; port: string }

export type BrickCompiler = {
  target: 'game-v3'
  adapter: string
  runtime: string
}

export type BrickLimits = {
  maxOccurrences: number
  maxIncomingEdges: number
  maxOutgoingEdges: number
}

export type BrickManifestV1 = {
  schemaVersion: 'brick-manifest/v1'
  id: BrickId
  version: string
  capabilities: string[]
  title: string
  worlds: string[]
  inputs: BrickInputPort[]
  outputs: BrickOutputPort[]
  requires: BrickRequirement[]
  effects: BrickEffect[]
  compilers: BrickCompiler[]
  limits: BrickLimits
  contractTests: string[]
}
export type BrickManifest = BrickManifestV1

export type BrickCatalogV1 = {
  schemaVersion: 'brick-catalog/v1'
  catalogVersion: 's1'
  bricks: BrickManifestV1[]
}

export type CatalogSnapshotV1 = {
  schemaVersion: 'catalog-snapshot/v1'
  catalogVersion: 's1'
  runtimeVersion: string
  digest: ArchitectureDigest
  bricks: BrickManifestV1[]
}
export type CatalogSnapshot = CatalogSnapshotV1

export type PlanBindingValue = string | number | string[] | number[]
export type PlanBindings = Record<string, PlanBindingValue>

export type PlanEdgeCondition = { op: 'always' } | { op: 'ownsAll'; items: string[] }

export type PlanNode = {
  id: StructuredId
  textRef: StructuredId
  brick: { id: string; version: string }
  bindings: PlanBindings
}

export type PlanEdge = {
  from: StructuredId
  to: StructuredId
  when: PlanEdgeCondition
}

export type PlanGoal = { nodeId: StructuredId; outcome: 'win' }
export type ResourceLedgerEntry = { id: StructuredId; type: 'resource'; initial: 0 | 1 }

export type GamePlanV1 = {
  schemaVersion: 'game-plan/v1'
  catalogDigest: ArchitectureDigest
  seed: string
  startNodeId: StructuredId
  nodes: PlanNode[]
  edges: PlanEdge[]
  goals: PlanGoal[]
  resources: ResourceLedgerEntry[]
}
export type GamePlan = GamePlanV1

export type NodeContent = { text: string; hint: string }
export type ContentSlots = {
  title: string
  intro: string
  win: string
  nodes: Record<StructuredId, NodeContent>
}

export type ContentBundleV1 = {
  schemaVersion: 'content-bundle/v1'
  planDigest: ArchitectureDigest
  locale: 'ru'
  style: 'calm-fairytale-forest'
  slots: ContentSlots
}
export type ContentBundle = ContentBundleV1

export type ValidationDiagnosticCode =
  | 'SCHEMA_INVALID'
  | 'EMPTY_CATALOG'
  | 'CATALOG_DIGEST_MISMATCH'
  | 'SEED_MISMATCH'
  | 'PLAN_LIMIT'
  | 'DUPLICATE_NODE'
  | 'DUPLICATE_TEXT_REF'
  | 'UNKNOWN_BRICK'
  | 'BRICK_VERSION_MISMATCH'
  | 'BRICK_WORLD_UNSUPPORTED'
  | 'UNSUPPORTED_RUNTIME'
  | 'BRICK_LIMIT_EXCEEDED'
  | 'DUPLICATE_RESOURCE'
  | 'INITIAL_RESOURCE_FORBIDDEN'
  | 'MISSING_BINDING'
  | 'UNEXPECTED_BINDING'
  | 'BINDING_TYPE_MISMATCH'
  | 'BINDING_CARDINALITY'
  | 'DUPLICATE_BINDING_VALUE'
  | 'UNKNOWN_RESOURCE'
  | 'DUPLICATE_COLLECT_OBJECT'
  | 'INVALID_START'
  | 'INVALID_GOAL'
  | 'INVALID_EDGE'
  | 'DUPLICATE_EDGE'
  | 'EDGE_CONDITION_INVALID'
  | 'EDGE_CONDITION_UNSATISFIED'
  | 'RESOURCE_UNOWNED'
  | 'BUILD_REQUIRES_UNOWNED_RESOURCES'
  | 'DELIVER_REQUIRES_UNOWNED_RESOURCE'
  | 'RESOURCE_CONSUMED_TWICE'

export type ValidationStage =
  | 'schema'
  | 'catalog'
  | 'bindings'
  | 'graph'
  | 'state-space'
  | 'layout'
  | 'compile'
  | 'runtime-witness'
  | 'content'

export type ValidationCheckId =
  | 'schema'
  | 'catalog'
  | 'bindings'
  | 'graph'
  | 'state-space'
  | 'layout'
  | 'compile'
  | 'runtime-witness'
  | 'content'

export type ValidationDiagnostic = {
  code: ValidationDiagnosticCode
  stage: ValidationStage
  message: string
  nodeId?: string
  edgeId?: string
  resourceId?: string
  expected?: string
  actual?: string
  examplePath?: string[]
  repairableBy: 'planner' | 'compiler' | 'author'
}

export type ValidationCheck = {
  id: ValidationCheckId
  status: 'pass' | 'fail' | 'skipped'
  visitedStates?: number
  actions?: number
}

export type ValidationReportV1 = {
  schemaVersion: 'validation-report/v1'
  status: 'pass' | 'fail'
  planDigest: ArchitectureDigest
  catalogDigest?: ArchitectureDigest
  compiledGameDigest?: ArchitectureDigest
  checks: ValidationCheck[]
  warnings: ValidationDiagnostic[]
  diagnostics: ValidationDiagnostic[]
}
export type ValidationReport = ValidationReportV1

export type ArchitectureModelDescriptor = {
  kind: 'ollama' | 'rules' | 'test'
  name: string
}

export type ArchitectureDigests = {
  spec: ArchitectureDigest
  catalog: ArchitectureDigest
  plan: ArchitectureDigest
  content: ArchitectureDigest
  game: ArchitectureDigest
}

export type ArchitecturePackageV1 = {
  schemaVersion: 'architecture-package/v1'
  spec: GameSpecV1
  catalog: CatalogSnapshotV1
  plan: GamePlanV1
  content: ContentBundleV1
  report: ValidationReportV1
  model: ArchitectureModelDescriptor
  digests: ArchitectureDigests
}
export type ArchitecturePackage = ArchitecturePackageV1

export type ArchitectureViewV1 = {
  schemaVersion: 'architecture-view/v1'
  versionId: string
  revision: number
  model: ArchitectureModelDescriptor
  catalog: CatalogSnapshotV1
  plan: GamePlanV1
  report: ValidationReportV1
  digests: Pick<ArchitectureDigests, 'plan' | 'content' | 'game'>
}
export type ArchitectureView = ArchitectureViewV1

export type ArchitectureGenerationRequest = {
  idea: Idea
  requestText?: string
  requestId: string
  baseVersionId?: string
}

export type ArchitecturePlanValidation =
  | { ok: true; plan: GamePlanV1; report: ValidationReportV1 }
  | { ok: false; report: ValidationReportV1 }
