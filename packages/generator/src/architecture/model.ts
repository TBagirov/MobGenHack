import type {
  ArchitectureDigest,
  ArchitectureModelDescriptor,
  BrickInputPort,
  BrickManifest,
  CatalogSnapshot,
  GameSpec,
  ValidationDiagnostic,
} from '@iskra/contracts'

export type ArchitectureGenerationCode = 'GEN_DOWN' | 'GEN_INVALID' | 'GEN_TIMEOUT'

/** Терминальная ошибка архитектурного pipeline; API переводит код в HTTP-ответ. */
export class ArchitectureGenerationError extends Error {
  constructor(
    readonly code: ArchitectureGenerationCode,
    message: string,
    readonly diagnostics: ValidationDiagnostic[] = [],
  ) {
    super(message)
    this.name = 'ArchitectureGenerationError'
  }
}

export type ArchitecturePlanRequest = {
  spec: GameSpec
  catalog: CatalogSnapshot
  repair?: { diagnostics: ValidationDiagnostic[] }
}

export type ArchitectureContentRequest = {
  spec: GameSpec
  catalog: CatalogSnapshot
  planDigest: ArchitectureDigest
  /** Только имена слотов: текст, переходы и привязки модели здесь не передаются. */
  slots: { title: true; intro: true; win: true; nodes: string[] }
}

/** Два независимых вызова модели: структура игры и только объявленный текст. */
export type ArchitectureModel = {
  readonly descriptor: ArchitectureModelDescriptor
  plan(request: ArchitecturePlanRequest, signal: AbortSignal): Promise<unknown>
  content(request: ArchitectureContentRequest, signal: AbortSignal): Promise<unknown>
}

const idPattern = '^[a-zA-Z0-9][a-zA-Z0-9._-]{0,47}$'
type JsonSchema = Record<string, unknown>

function strictObject(properties: Record<string, JsonSchema>, required = Object.keys(properties)) {
  return { type: 'object', properties, required, additionalProperties: false } satisfies JsonSchema
}

function array(items: JsonSchema, minItems: number, maxItems: number) {
  return { type: 'array', items, minItems, maxItems } satisfies JsonSchema
}

function bindingSchema(port: BrickInputPort) {
  if (port.type === 'sequence')
    return array({ type: 'integer', minimum: 0, maximum: 3 }, port.min ?? 0, port.max ?? 12)
  if (port.cardinality === 'many')
    return array({ type: 'string', pattern: idPattern }, port.min ?? 0, port.max ?? 12)
  return { type: 'string', pattern: idPattern } satisfies JsonSchema
}

function nodeVariant(manifest: BrickManifest) {
  const properties = Object.fromEntries(
    manifest.inputs.map((port) => [port.name, bindingSchema(port)]),
  )
  const required = manifest.inputs.filter((port) => port.required).map((port) => port.name)
  return strictObject({
    id: { type: 'string', pattern: idPattern },
    textRef: { type: 'string', pattern: idPattern },
    brick: strictObject({
      id: { const: manifest.id },
      version: { const: manifest.version },
    }),
    bindings: strictObject(properties, required),
  })
}

const edgeCondition = {
  oneOf: [
    strictObject({ op: { const: 'always' } }),
    strictObject({
      op: { const: 'ownsAll' },
      items: array({ type: 'string', pattern: idPattern }, 1, 12),
    }),
  ],
} satisfies JsonSchema

/** Закрытая JSON-схема плана: поставщик не может добавить координаты или произвольные поля. */
export function planJsonSchema(request: ArchitecturePlanRequest): JsonSchema {
  return strictObject({
    schemaVersion: { const: 'game-plan/v1' },
    catalogDigest: { const: request.catalog.digest },
    seed: { const: request.spec.seed },
    startNodeId: { type: 'string', pattern: idPattern },
    nodes: array({ oneOf: request.catalog.bricks.map(nodeVariant) }, 2, 4),
    edges: array(
      strictObject({
        from: { type: 'string', pattern: idPattern },
        to: { type: 'string', pattern: idPattern },
        when: edgeCondition,
      }),
      1,
      3,
    ),
    goals: array(
      strictObject({ nodeId: { type: 'string', pattern: idPattern }, outcome: { const: 'win' } }),
      1,
      1,
    ),
    resources: array(
      strictObject({
        id: { type: 'string', pattern: idPattern },
        type: { const: 'resource' },
        initial: { const: 0 },
      }),
      0,
      16,
    ),
  })
}

/** Закрытая JSON-схема контента: модель видит только объявленные текстовые слоты. */
export function contentJsonSchema(request: ArchitectureContentRequest): JsonSchema {
  const node = strictObject({
    text: { type: 'string', minLength: 6, maxLength: 160 },
    hint: { type: 'string', minLength: 3, maxLength: 90 },
  })
  const nodes = Object.fromEntries(
    [...new Set(request.slots.nodes)].map((textRef) => [textRef, node]),
  )
  return strictObject({
    schemaVersion: { const: 'content-bundle/v1' },
    planDigest: { const: request.planDigest },
    locale: { const: 'ru' },
    style: { const: 'calm-fairytale-forest' },
    slots: strictObject({
      title: { type: 'string', minLength: 3, maxLength: 48 },
      intro: { type: 'string', minLength: 6, maxLength: 160 },
      win: { type: 'string', minLength: 4, maxLength: 130 },
      nodes: strictObject(nodes),
    }),
  })
}
