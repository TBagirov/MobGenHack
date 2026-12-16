import {
  type ArchitecturePackage,
  ArchitecturePackageSchema,
  type CatalogSnapshot,
  CatalogSnapshotSchema,
  ContentBundleSchema,
  type GameSpec,
  GameSpecSchema,
  type GameV3,
  type ValidationDiagnostic,
} from '@iskra/contracts'
import { architectureDigest, createCatalogSnapshot } from './catalog'
import { compileArchitecture } from './compile'
import type { ArchitectureModel } from './model'
import { callModel, createDeadline, failure } from './pipeline-runtime'
import { validateArchitecturePlan } from './validate'

export type GenerateArchitectureOptions = {
  catalog?: CatalogSnapshot
  signal?: AbortSignal
  timeoutMs?: number
}

export type GeneratedArchitecture = {
  package: ArchitecturePackage
  game: GameV3
}

const invalidReport = (message: string, diagnostics: ValidationDiagnostic[] = []) =>
  failure('GEN_INVALID', message, diagnostics)

function parsedSpec(value: unknown): GameSpec {
  const parsed = GameSpecSchema.safeParse(value)
  if (!parsed.success)
    throw invalidReport(parsed.error.issues[0]?.message ?? 'Недопустимая спецификация')
  return parsed.data
}

function parsedCatalog(value: unknown): CatalogSnapshot {
  const parsed = CatalogSnapshotSchema.safeParse(value)
  if (!parsed.success)
    throw invalidReport(parsed.error.issues[0]?.message ?? 'Недопустимый каталог')
  if (!parsed.data.bricks.length) throw invalidReport('В снимке каталога нет доступных кирпичиков')
  return parsed.data
}

async function selectPlan(
  spec: GameSpec,
  catalog: CatalogSnapshot,
  model: ArchitectureModel,
  signal: AbortSignal,
) {
  const first = await callModel(() => model.plan({ spec, catalog }, signal), signal)
  let validation = validateArchitecturePlan(first, catalog, spec)
  if (validation.ok) return { plan: validation.plan, validation }
  const diagnostics = validation.report.diagnostics.filter(
    (item) => item.repairableBy === 'planner',
  )
  if (!diagnostics.length)
    throw invalidReport('План нельзя исправить ответом планировщика', validation.report.diagnostics)
  const repaired = await callModel(
    () => model.plan({ spec, catalog, repair: { diagnostics } }, signal),
    signal,
  )
  validation = validateArchitecturePlan(repaired, catalog, spec)
  if (!validation.ok)
    throw invalidReport(
      'План остался недопустимым после единственного repair',
      validation.report.diagnostics,
    )
  return { plan: validation.plan, validation }
}

/** Ограниченный pipeline: plan → validation → repair ≤1 → content → compile. */
export async function generateArchitecture(
  inputSpec: GameSpec,
  model: ArchitectureModel,
  options: GenerateArchitectureOptions = {},
): Promise<GeneratedArchitecture> {
  const spec = parsedSpec(inputSpec)
  const catalog = parsedCatalog(options.catalog ?? createCatalogSnapshot(spec))
  const limit = createDeadline(options.signal, options.timeoutMs)
  try {
    const selected = await selectPlan(spec, catalog, model, limit.signal)
    const { plan } = selected.validation
    const planDigest = architectureDigest(plan)
    const rawContent = await callModel(
      () =>
        model.content(
          {
            spec,
            catalog,
            planDigest,
            slots: {
              title: true,
              intro: true,
              win: true,
              nodes: plan.nodes.map((node) => node.textRef),
            },
          },
          limit.signal,
        ),
      limit.signal,
    )
    const parsedContent = ContentBundleSchema.safeParse(rawContent)
    if (!parsedContent.success)
      throw invalidReport(parsedContent.error.issues[0]?.message ?? 'Недопустимый текстовый пакет')
    const compiled = compileArchitecture(plan, parsedContent.data, spec.seed, {
      spec,
      catalog,
      validation: selected.validation,
    })
    if (!compiled.ok) throw invalidReport(compiled.message, compiled.report?.diagnostics ?? [])
    const result = ArchitecturePackageSchema.safeParse({
      schemaVersion: 'architecture-package/v1',
      spec,
      catalog,
      plan,
      content: parsedContent.data,
      report: compiled.report,
      model: model.descriptor,
      digests: { spec: architectureDigest(spec), catalog: catalog.digest, ...compiled.digests },
    })
    if (!result.success)
      throw invalidReport(
        result.error.issues[0]?.message ?? 'Архитектурный пакет не прошёл проверку',
      )
    return { package: result.data, game: compiled.game }
  } finally {
    limit.cleanup()
  }
}
