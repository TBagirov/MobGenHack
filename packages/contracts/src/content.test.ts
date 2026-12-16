import { describe, expect, it } from 'vitest'
import {
  ArchitecturePackageSchema,
  ContentBundleSchema,
  contentAllowed,
  contentIssue,
  GameSpecSchema,
} from './index'

const digest = `sha256:${'a'.repeat(64)}` as const
const spec = {
  schemaVersion: 'game-spec/v1' as const,
  idea: {
    themeId: 'forest',
    world: 'Лес',
    hero: 'fox' as const,
    heroName: 'Лисёнок',
    goal: 'build' as const,
    mission: 'Зажечь маяк',
  },
  requestText: 'Лисёнок собирает ветки для моста через ручей',
  seed: 'game-17',
  constraints: {
    locale: 'ru' as const,
    audience: 'child' as const,
    minNodes: 2 as const,
    maxNodes: 4 as const,
    topology: 'linear' as const,
    worlds: ['forest'] as ['forest'],
  },
}

const content = {
  schemaVersion: 'content-bundle/v1' as const,
  planDigest: digest,
  locale: 'ru' as const,
  style: 'calm-fairytale-forest' as const,
  slots: {
    title: 'Мост для лесных друзей',
    intro: 'Лисёнок увидел, что после дождя ручей разлился.',
    win: 'Мост готов, и путь через ручей открыт!',
    nodes: {
      n1: { text: 'Поговори с совой у старой сосны', hint: 'Подойди к сове на тропинке.' },
      n2: { text: 'Собери две крепкие ветки', hint: 'Ищи ветки рядом с мостом.' },
    },
  },
}

const architecturePackage = {
  schemaVersion: 'architecture-package/v1' as const,
  spec,
  catalog: {
    schemaVersion: 'catalog-snapshot/v1' as const,
    catalogVersion: 's1' as const,
    runtimeVersion: '1.0.0',
    digest,
    bricks: [],
  },
  plan: {
    schemaVersion: 'game-plan/v1' as const,
    catalogDigest: digest,
    seed: spec.seed,
    startNodeId: 'n1',
    nodes: [
      {
        id: 'n1',
        textRef: 'n1',
        brick: { id: 'quest.talk', version: '1.0.0' },
        bindings: { npc: 'npc.owl' },
      },
      {
        id: 'n2',
        textRef: 'n2',
        brick: { id: 'quest.collect', version: '1.0.0' },
        bindings: { objects: ['branch.1'] },
      },
    ],
    edges: [{ from: 'n1', to: 'n2', when: { op: 'always' as const } }],
    goals: [{ nodeId: 'n2', outcome: 'win' as const }],
    resources: [{ id: 'branch.1', type: 'resource' as const, initial: 0 as const }],
  },
  content,
  report: {
    schemaVersion: 'validation-report/v1' as const,
    status: 'pass' as const,
    planDigest: digest,
    catalogDigest: digest,
    compiledGameDigest: digest,
    checks: [],
    warnings: [],
    diagnostics: [],
  },
  model: { kind: 'test' as const, name: 'contract-test' },
  digests: {
    spec: digest,
    catalog: digest,
    plan: digest,
    content: digest,
    game: digest,
  },
}

describe('content filter', () => {
  it.each([
    'Тихий Лис',
    'Лисёнок и 3 звезды',
    'Робот на Луне',
    'Сосчитай до 10. Мечтай!',
    'Любить и дружить',
    'Найти рукавицу',
    'Сова летит в Телегу',
    'Волшебная почта',
    'Найди знак // на карте',
    '12 // 3 = 4',
    'Сказка кончилась. Началась новая',
  ])('пропускает безопасную фразу %s', (value) => {
    expect(contentIssue(value)).toBeUndefined()
    expect(contentAllowed(value)).toBe(true)
  })

  it.each([
    ['Друг ＠nickname', 'contact'],
    ['site 。 com', 'contact'],
    ['пример.рф', 'contact'],
    ['123-456-7890', 'contact'],
    ['сайт . р у', 'contact'],
    ['теле\u200bграм', 'contact'],
    ['Напиши мне в ватсап', 'contact'],
    ['заходи на t.me/пример', 'contact'],
    ['д у р а к', 'unsuitable'],
    ['www.пример', 'contact'],
    ['https://example.invalid', 'contact'],
    ['друг@example.invalid', 'contact'],
    ['вот мой номер +7 (000) 000 00 00', 'contact'],
    ['убить дракона', 'unsuitable'],
    ['<script>текст</script>', 'contact'],
    ['ftp://example.test', 'contact'],
    ['//example.edu/путь', 'contact'],
    ['example.xn--p1ai', 'domain'],
    ['пример.भारत', 'domain'],
    ['example。edu', 'domain'],
    ['example . edu', 'domain'],
  ])('отклоняет %s как %s', (value, issue) => {
    expect(contentIssue(value)).toBe(issue)
    expect(contentAllowed(value)).toBe(false)
  })

  it('видит контакт, разнесённый по вложенным полям', () => {
    expect(contentIssue({ text: '123 45', nested: [{ answer: '67 89' }] })).toBe('contact')
  })
})

describe('architecture contracts', () => {
  it('принимает строгую спецификацию и ContentBundle', () => {
    expect(GameSpecSchema.safeParse(spec).success).toBe(true)
    expect(ContentBundleSchema.safeParse(content).success).toBe(true)
  })

  it('не пропускает небезопасный текст в спецификацию и слоты', () => {
    expect(
      GameSpecSchema.safeParse({ ...spec, requestText: 'Пиши на www.example.com' }).success,
    ).toBe(false)
    expect(
      ContentBundleSchema.safeParse({
        ...content,
        slots: { ...content.slots, intro: 'Напиши мне в телеграм прямо сейчас' },
      }).success,
    ).toBe(false)
  })

  it('не позволяет текстовому контракту объявлять переходы', () => {
    expect(ContentBundleSchema.safeParse({ ...content, from: 'n1', to: 'n2' }).success).toBe(false)
    expect(
      ContentBundleSchema.safeParse({
        ...content,
        slots: { ...content.slots, nodes: { ...content.slots.nodes, n3: { from: 'n1' } } },
      }).success,
    ).toBe(false)
  })

  it('принимает архитектурный пакет с точным набором текстовых слотов', () => {
    expect(ArchitecturePackageSchema.safeParse(architecturePackage).success).toBe(true)
  })

  it('отклоняет пакет без слота, объявленного планом', () => {
    const missing = {
      ...architecturePackage,
      content: {
        ...content,
        slots: {
          ...content.slots,
          nodes: { n1: content.slots.nodes.n1 },
        },
      },
    }
    expect(ArchitecturePackageSchema.safeParse(missing).success).toBe(false)
  })

  it('отклоняет пакет с лишним текстовым слотом', () => {
    const unexpected = {
      ...architecturePackage,
      content: {
        ...content,
        slots: {
          ...content.slots,
          nodes: {
            ...content.slots.nodes,
            n3: { text: 'Лишний текст для маршрута', hint: 'Такого узла в плане нет.' },
          },
        },
      },
    }
    expect(ArchitecturePackageSchema.safeParse(unexpected).success).toBe(false)
  })

  it('отклоняет пакет, где два узла ссылаются на один текстовый слот', () => {
    const duplicate = {
      ...architecturePackage,
      plan: {
        ...architecturePackage.plan,
        nodes: [
          architecturePackage.plan.nodes[0],
          { ...architecturePackage.plan.nodes[1], textRef: 'n1' },
        ],
      },
      content: {
        ...content,
        slots: { ...content.slots, nodes: { n1: content.slots.nodes.n1 } },
      },
    }
    expect(ArchitecturePackageSchema.safeParse(duplicate).success).toBe(false)
  })
})
