import { createHash } from 'node:crypto'
import {
  type ArchitectureDigest,
  BrickCatalogSchema,
  type BrickManifest,
  type CatalogSnapshot,
  CatalogSnapshotSchema,
  type GameSpec,
} from '@iskra/contracts'
import rawCatalog from '../../catalog/bricks.json' with { type: 'json' }

export const architectureRuntimeVersion = '1.0.0'
export const brickCatalog = BrickCatalogSchema.parse(rawCatalog)

const compareText = (left: string, right: string) => (left < right ? -1 : left > right ? 1 : 0)

function canonical(value: unknown, seen: WeakSet<object>): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null'
  if (seen.has(value)) throw new Error('Нельзя вычислить digest циклического значения')
  seen.add(value)
  const result = Array.isArray(value)
    ? `[${value.map((item) => canonical(item, seen)).join(',')}]`
    : `{${Object.entries(value)
        .filter(([, item]) => item !== undefined)
        .sort(([left], [right]) => compareText(left, right))
        .map(([key, item]) => `${JSON.stringify(key)}:${canonical(item, seen)}`)
        .join(',')}}`
  seen.delete(value)
  return result
}

/** Стабильный SHA-256 по JSON с сортировкой ключей, чтобы порядок полей не менял идентичность. */
export function architectureDigest(value: unknown): ArchitectureDigest {
  const bytes = new TextEncoder().encode(canonical(value, new WeakSet()))
  return `sha256:${createHash('sha256').update(bytes).digest('hex')}`
}

export function catalogSnapshotDigest(
  snapshot: Omit<CatalogSnapshot, 'digest'>,
): ArchitectureDigest {
  return architectureDigest(snapshot)
}

function supportsSpec(manifest: BrickManifest, spec: GameSpec) {
  const worlds = spec.constraints.worlds.filter((world) => world === spec.idea.themeId)
  return (
    manifest.worlds.some((world) => worlds.includes(world as 'forest')) &&
    manifest.compilers.some((compiler) => compiler.runtime === architectureRuntimeVersion)
  )
}

/** Снимок фиксирует набор кирпичиков и runtime на весь запрос архитектурной сборки. */
export function createCatalogSnapshot(
  spec: GameSpec,
  runtimeVersion = architectureRuntimeVersion,
): CatalogSnapshot {
  const bricks = brickCatalog.bricks
    .filter((manifest) => supportsSpec(manifest, spec))
    .filter((manifest) =>
      manifest.compilers.some((compiler) => compiler.runtime === runtimeVersion),
    )
    .sort((left, right) => compareText(left.id, right.id))
  const unsigned = {
    schemaVersion: 'catalog-snapshot/v1' as const,
    catalogVersion: brickCatalog.catalogVersion,
    runtimeVersion,
    bricks,
  }
  return CatalogSnapshotSchema.parse({ ...unsigned, digest: catalogSnapshotDigest(unsigned) })
}
