import type { BrickId, GamePlan, PlanBindings, PlanNode } from '@iskra/contracts'
import { patternSequence, seededRandom } from './layout'
import { ArchitectureGenerationError, type ArchitectureModel } from './model'

const endings = {
  find: 'Искры вернулись в фонари и осветили тропинку.',
  build: 'Маяк зажёгся! Теперь лесные жители видят дорогу домой.',
  rescue: 'Совёнок осветил тропинку фонарём и вернулся в гнездо.',
}

export function createRulesArchitectureModel(): ArchitectureModel {
  return {
    descriptor: { kind: 'rules', name: 'forest-s1' },
    async plan({ spec, catalog }): Promise<GamePlan> {
      function node(id: string, kind: BrickId, bindings: PlanBindings): PlanNode {
        const brick = catalog.bricks.find((entry) => entry.id === kind)
        if (!brick) throw new ArchitectureGenerationError('GEN_INVALID', 'Нет действия в каталоге')
        return { id, textRef: id, brick: { id: kind, version: brick.version }, bindings }
      }
      const { goal } = spec.idea
      const items = goal === 'build' ? ['wood', 'glass']
        : goal === 'rescue' ? ['lamp'] : ['star', 'glow', 'light']
      const talk = node('talk', 'quest.talk', { npc: 'owl' })
      const collect = node('collect', 'quest.collect', { objects: items })
      const nodes = [talk]
      switch (goal) {
        case 'find':
          nodes.push(node('pattern', 'quest.pattern', {
            sequence: patternSequence(seededRandom(spec.seed)),
          }), collect)
          break
        case 'build':
          nodes.push(collect, node('build', 'quest.build', { materials: items, placeId: 'beacon' }))
          break
        case 'rescue':
          nodes.push(collect, node('deliver', 'quest.deliver', { npc: 'owl', item: 'lamp' }))
          break
      }
      return {
        schemaVersion: 'game-plan/v1',
        catalogDigest: catalog.digest,
        seed: spec.seed,
        startNodeId: talk.id,
        nodes,
        edges: nodes.slice(0, -1).map(({ id }, index) => ({
          from: id,
          to: nodes[index + 1].id,
          when: id === collect.id ? { op: 'ownsAll', items } : { op: 'always' },
        })),
        goals: [{ nodeId: nodes[nodes.length - 1].id, outcome: 'win' }],
        resources: items.map((id) => ({ id, type: 'resource', initial: 0 })),
      }
    },
    async content({ spec: { idea }, planDigest, slots }) {
      const collect = {
        find: 'Собери три искры',
        build: 'Найди дерево и стекло',
        rescue: 'Найди фонарь для совёнка',
      }
      const texts = new Map([
        ['talk', { text: 'Поговори с совой', hint: 'Следуй за стрелкой до совы на тропинке.' }],
        ['pattern', { text: 'Повтори узор светлячков', hint: 'Нажимай фигуры слева направо.' }],
        ['collect', { text: collect[idea.goal], hint: 'Подойди к подсвеченной находке и возьми её.' }],
        ['build', { text: 'Зажги лесной маяк', hint: 'Отнеси материалы к месту постройки.' }],
        ['deliver', { text: 'Передай фонарь сове', hint: 'Вернись к сове с фонарём для совёнка.' }],
      ])
      return {
        schemaVersion: 'content-bundle/v1',
        planDigest,
        locale: 'ru',
        style: 'calm-fairytale-forest',
        slots: {
          title: idea.mission,
          intro: `${idea.heroName} идёт за советом к сове. Цель: ${idea.mission}.`,
          win: endings[idea.goal],
          nodes: Object.fromEntries(slots.nodes.map((id) => [id, texts.get(id)])),
        },
      }
    },
  }
}
