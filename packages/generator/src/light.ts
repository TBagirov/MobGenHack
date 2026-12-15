import type { GameV3, Point } from '@iskra/contracts'

export function lightPlan(point: (x: number, y: number) => Point):
  Pick<GameV3, 'title' | 'winText' | 'npcs' | 'objects' | 'quests'> {
  return {
    title: 'Один огонёк на двоих',
    winText: 'В лесу стало светлее!',
    npcs: [{
      ...point(0, 3), id: 'owlet', name: 'Совёнок Шуршик', facing: 'up',
      lines: ['Маяк откроет тропу для всех. А с огоньком я смогу дойти с тобой до гнезда.'],
    }],
    objects: [
      { ...point(0, -3), id: 'light', kind: 'item', label: 'Лесной огонёк' },
      { ...point(1, 0), id: 'beacon', kind: 'target', label: 'Маяк' },
      { ...point(3, 0), id: 'bridge', kind: 'gate', label: 'Ворота на мосту' },
      { ...point(-7, 0), id: 'nest', kind: 'target', label: 'Гнездо' },
    ],
    quests: [
      { type: 'collect', objectIds: ['light'], star: 1, text: 'Найди лесной огонёк',
        hint: 'Иди вверх по тропинке до светящейся искры.' },
      { type: 'fork', npcId: 'owlet', objectId: 'light', beaconId: 'beacon', star: 1,
        text: 'Спроси совёнка про огонёк', hint: 'Спустись по тропинке и поговори с Шуршиком.' },
      { type: 'trail', gateId: 'bridge', targetId: 'nest', star: 1,
        text: 'Проводи совёнка к гнезду', hint: 'Шуршик идёт за тобой. У гнезда помоги ему забраться домой.',
        beaconEnd: 'Маяк зажёгся! Ворота открылись, и все звери нашли тропу через ручей.',
        owlEnd: 'Шуршик донёс огонёк до гнезда. Теперь у совят есть ночник!' },
    ],
  }
}
