import { canAddCache, reachable, type GameV3 } from '@iskra/contracts'

export function addCache(game: GameV3): GameV3 {
  if (!canAddCache(game)) throw Error('GEN_INVALID')
  const entities = [...game.npcs, ...game.objects]
  const tiles = [...game.map.tiles]
  for (const entity of entities) {
    if (!('kind' in entity) || entity.kind === 'gate')
      tiles[entity.y * game.map.width + entity.x] = 't'
  }
  const area = reachable({ ...game.map, tiles: tiles.join('') }, game.hero)
  let id = 'cache'
  while (entities.some(o => o.id === id)) id += '1'
  for (const cell of area) {
    const [x, y] = cell.split(',').map(Number)
    if (Math.abs(x - game.hero.x) + Math.abs(y - game.hero.y) < 3 ||
      (x === game.start.x && y === game.start.y) || entities.some(o => o.x === x && o.y === y)) continue
    return {
      ...game,
      objects: [...game.objects, { x, y, id, kind: 'target', label: 'Тайник' }],
      quests: [{
        type: 'cache', targetId: id, star: 0, text: 'Открой тайник',
        hint: 'Иди по стрелке. Встань рядом с сундуком и нажми на его рисунок.',
      }, ...game.quests],
    }
  }
  throw Error('GEN_INVALID')
}
