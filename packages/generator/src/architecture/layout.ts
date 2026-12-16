import { isWalkable, type Point, reachable, type WorldMap } from '@iskra/contracts'

export type SeededRandom = (limit: number) => number

export type ForestLayout = {
  readonly seed: string
  readonly map: WorldMap
  readonly start: Point
  readonly point: (dx: number, dy: number) => Point
  readonly random: SeededRandom
}

export function seededRandom(seed: string): SeededRandom {
  let hash = 2166136261
  for (const char of seed) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619)
  return function random(limit: number) {
    hash = (Math.imul(hash, 1664525) + 1013904223) >>> 0
    return Math.floor((hash / 4294967296) * limit)
  }
}

export function patternSequence(random: SeededRandom): number[] {
  const first = random(4)
  return [first, (first + 1 + random(3)) % 4, random(4), random(4)]
}

/** Общая детерминированная карта леса для обычной и архитектурной генерации. */
export function createForestLayout(seed: string): ForestLayout {
  const random = seededRandom(seed)
  const width = 48
  const height = 48
  const cx = 20 + random(8)
  const cy = 19 + random(10)
  const mirror = random(2) ? 1 : -1
  const point = (dx: number, dy: number) => ({ x: cx + mirror * dx, y: cy + dy })
  const tiles: string[] = []
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const dx = (x - cx) * mirror
      const dy = y - cy
      const river = 3 + Math.round(Math.sin(dy / 3))
      const road =
        (Math.abs(dx) <= 11 && (dy === 0 || Math.abs(dy) === 7)) ||
        (Math.abs(dy) <= 7 && [-7, 0, 7].includes(dx))
      const edge = x === 0 || y === 0 || x === width - 1 || y === height - 1
      // Препятствия на разреженной сетке не перекрывают подходы к тропам и мостам.
      const obstacle = x % 2 === 0 && y % 2 === 0 && Math.abs(dx - river) > 2
      if (edge) tiles.push('t')
      else if (dx === river || dx === river + 1) tiles.push(road ? 'b' : 'w')
      else if (road) tiles.push('p')
      else if (obstacle && random(5)) tiles.push(random(5) ? 't' : 'r')
      else tiles.push(random(9) ? 'g' : 'f')
    }
  }
  return {
    seed,
    map: { width, height, tiles: tiles.join('') },
    start: point(0, 0),
    point,
    random,
  }
}

function pointKey(point: Point) {
  return `${point.x},${point.y}`
}

/** Свободные достижимые клетки леса в детерминированном порядке; мосты остаются проходимыми. */
export function forestPlacementCells(layout: ForestLayout): Point[] {
  const reachableCells = reachable(layout.map, layout.start)
  const start = pointKey(layout.start)
  const candidates: Array<{ point: Point; priority: number; open: number; road: number }> = []
  for (let y = 0; y < layout.map.height; y++) {
    for (let x = 0; x < layout.map.width; x++) {
      const point = { x, y }
      const key = pointKey(point)
      if (key === start || Math.abs(x - layout.start.x) + Math.abs(y - layout.start.y) <= 1)
        continue
      const tile = layout.map.tiles[y * layout.map.width + x] ?? ''
      if (!reachableCells.has(key) || !isWalkable(tile) || tile === 'b') continue
      let open = 0
      for (const [dx, dy] of [
        [0, -1],
        [0, 1],
        [-1, 0],
        [1, 0],
      ] as const)
        if (reachableCells.has(`${x + dx},${y + dy}`)) open++
      if (open === 0) continue
      candidates.push({
        point,
        priority: seededRandom(`${layout.seed}:cell:${x}:${y}`)(1_000_000),
        open,
        road: tile === 'p' ? 0 : 1,
      })
    }
  }
  return candidates
    .sort(
      (left, right) =>
        Number(right.open >= 2) - Number(left.open >= 2) ||
        left.road - right.road ||
        left.priority - right.priority,
    )
    .map((candidate) => candidate.point)
}
