import type { GameV3 } from '@iskra/contracts'
import type { WorldState } from '@iskra/engine'
import { paintDeck, paintLanding, paintOceanTile, paintPearl, paintRaftObject, paintShell, paintWhale } from './ocean'

const TILE = 16
const COLORS = {
  grass: '#6f9d55',
  grassLight: '#86ad61',
  grassDark: '#527b48',
  path: '#c4a36a',
  pathLight: '#dfc486',
  water: '#4e9eaa',
  waterLight: '#81c9c4',
  wood: '#805437',
  woodLight: '#bb8750',
  leaf: '#356d4b',
  leafLight: '#548c55',
  stone: '#8b9690',
  stoneLight: '#c1c6ad',
  cream: '#fff0bd',
  ink: '#293d36',
  gold: '#ffd66e',
} as const

type Point = { x: number; y: number }

function box(ctx: CanvasRenderingContext2D, color: string, x: number, y: number, w: number, h: number): void {
  ctx.fillStyle = color
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h))
}

function tileAt(game: GameV3, x: number, y: number): string {
  if (x < 0 || y < 0 || x >= game.map.width || y >= game.map.height) return 'g'
  return game.map.tiles[y * game.map.width + x] ?? 'g'
}

function paintTile(ctx: CanvasRenderingContext2D, tile: string, x: number, y: number, seed: number, time: number): void {
  const px = x * TILE
  const py = y * TILE
  const fleck = (seed * 17) % 7
  if (tile === 'w') {
    box(ctx, COLORS.water, px, py, TILE, TILE)
    box(ctx, COLORS.waterLight, px + ((x + Math.floor(time / 500)) % 3) * 5 + 1, py + 4 + fleck % 6, 3, 1)
    box(ctx, '#347b8a', px + ((x + y) % 2) * 8 + 4, py + 12, 4, 1)
    return
  }
  box(ctx, tile === 'p' ? COLORS.path : COLORS.grass, px, py, TILE, TILE)
  box(ctx, tile === 'p' ? COLORS.pathLight : COLORS.grassLight, px + 2 + fleck, py + 3 + (fleck % 5), 2, 1)
  if (tile === 'p') {
    box(ctx, '#a98b59', px + ((x * 3 + y) % 9) + 2, py + 11, 2, 1)
    return
  }
  if (tile === 'b') {
    box(ctx, COLORS.wood, px, py + 1, TILE, 14)
    for (let plank = 0; plank < 4; plank += 1) {
      box(ctx, plank % 2 ? COLORS.woodLight : '#9d7046', px + plank * 4, py + 2, 3, 12)
      box(ctx, '#694832', px + plank * 4 + 3, py + 2, 1, 12)
    }
    return
  }
  if (tile === 'f') {
    box(ctx, COLORS.grassDark, px + 3, py + 12, 2, 2)
    box(ctx, '#f4d36d', px + 5, py + 9, 3, 3)
    box(ctx, '#f7f0c4', px + 6, py + 10, 1, 1)
    box(ctx, '#e78f9a', px + 11, py + 5, 2, 2)
    box(ctx, COLORS.grassDark, px + 11, py + 7, 1, 3)
    return
  }
  if (tile === 't') {
    box(ctx, '#684a37', px + 7, py + 8, 3, 8)
    box(ctx, COLORS.leaf, px + 2, py + 3, 12, 8)
    box(ctx, COLORS.leafLight, px + 4, py + 1, 8, 6)
    box(ctx, '#729d58', px + 5, py + 2, 3, 2)
    box(ctx, '#294f3b', px + 1, py + 8, 3, 3)
    return
  }
  if (tile === 'r') {
    box(ctx, '#64796c', px + 3, py + 9, 10, 5)
    box(ctx, COLORS.stone, px + 4, py + 6, 8, 6)
    box(ctx, COLORS.stoneLight, px + 6, py + 5, 4, 2)
    box(ctx, '#64796c', px + 8, py + 9, 3, 1)
    return
  }
  if (tile === 'h') {
    box(ctx, '#684b3e', px + 2, py + 7, 12, 9)
    box(ctx, '#bb7655', px + 1, py + 4, 14, 5)
    box(ctx, '#e5a56e', px + 3, py + 2, 10, 4)
    box(ctx, '#f1cc86', px + 4, py + 8, 3, 3)
    box(ctx, '#374c43', px + 9, py + 10, 3, 6)
  }
}

function paintObject(ctx: CanvasRenderingContext2D, kind: string, x: number, y: number, active: boolean, time: number): void {
  const px = x * TILE
  const py = y * TILE
  if (active) {
    box(ctx, 'rgba(255, 221, 110, 0.26)', px + 1, py + 1, 14, 14)
    box(ctx, COLORS.gold, px + 3, py + 1, 2, 1)
    box(ctx, COLORS.gold, px + 11, py + 14, 2, 1)
  }
  if (kind === 'resource') {
    box(ctx, '#70492e', px + 4, py + 9, 8, 4)
    box(ctx, '#a86d3e', px + 3, py + 7, 9, 4)
    box(ctx, '#d39a55', px + 6, py + 6, 5, 3)
  } else if (kind === 'target' || kind === 'gate') {
    box(ctx, '#6d4933', px + 4, py + 7, 8, 8)
    box(ctx, '#ba7950', px + 5, py + 8, 6, 6)
    box(ctx, '#f6d67a', px + 7, py + 9, 2, 3)
  } else if (kind === 'sparkle' || kind === 'item') {
    const twinkle = Math.floor(time / 160) % 2
    box(ctx, '#f3a749', px + 5, py + 7, 6, 6)
    box(ctx, '#fff0a5', px + 6, py + 5 + twinkle, 4, 6)
    box(ctx, '#fff9d6', px + 7, py + 6 + twinkle, 2, 3)
    box(ctx, '#fff0a5', px + 3, py + 4, 1, 2)
    box(ctx, '#fff0a5', px + 12, py + 10, 2, 1)
  } else {
    box(ctx, '#78593d', px + 5, py + 8, 6, 5)
    box(ctx, '#e3c88a', px + 6, py + 6, 4, 4)
  }
}

function paintCharacter(ctx: CanvasRenderingContext2D, hero: string, facing: string, x: number, y: number, frame: number, npc = false, onSand = false): void {
  const px = x * TILE
  const py = y * TILE
  box(ctx, 'rgba(31, 55, 42, 0.25)', px + 3, py + 13, 10, 2)
  const bob = frame ? 1 : 0
  const body = npc ? '#b97955' : hero === 'fox' ? '#e9894e' : hero === 'owl' ? '#a97949' : hero === 'robot' ? '#8bb7ad' : '#d6a77a'
  const head = hero === 'fox' && !npc ? '#ed9853' : body
  if (onSand) {
    // Светлый мех кота и лисёнка на песке отделяем от тропы контуром.
    box(ctx, COLORS.ink, px + 3, py + 2 - bob, 10, 13)
    if (hero === 'cat' || hero === 'fox') {
      box(ctx, COLORS.ink, px + 2, py - bob, 5, 6)
      box(ctx, COLORS.ink, px + 9, py - bob, 5, 6)
    }
  }
  box(ctx, body, px + 4, py + 8 - bob, 8, 6)
  box(ctx, head, px + 4, py + 3 - bob, 8, 7)
  if (hero === 'fox' && !npc) {
    box(ctx, head, px + 3, py + 1 - bob, 3, 5)
    box(ctx, head, px + 10, py + 1 - bob, 3, 5)
    box(ctx, '#663f37', px + 4, py + 2 - bob, 2, 2)
    box(ctx, '#663f37', px + 10, py + 2 - bob, 2, 2)
    box(ctx, '#477a56', px + 4, py + 8 - bob, 8, 2)
  } else if (hero === 'owl' && !npc) {
    box(ctx, '#d6b77a', px + 4, py + 4 - bob, 8, 5)
    box(ctx, '#fff0bd', px + 5, py + 5 - bob, 2, 2)
    box(ctx, '#fff0bd', px + 9, py + 5 - bob, 2, 2)
  } else if (hero === 'robot' && !npc) {
    box(ctx, '#d4e5d6', px + 5, py + 5 - bob, 6, 3)
    box(ctx, '#477a72', px + 6, py + 6 - bob, 1, 1)
    box(ctx, '#477a72', px + 9, py + 6 - bob, 1, 1)
    box(ctx, '#668e83', px + 7, py + 1 - bob, 2, 2)
  } else if (hero === 'cat' && !npc) {
    box(ctx, head, px + 3, py + 1 - bob, 3, 4)
    box(ctx, head, px + 10, py + 1 - bob, 3, 4)
    box(ctx, '#f4e3bf', px + 5, py + 5 - bob, 1, 1)
    box(ctx, '#f4e3bf', px + 10, py + 5 - bob, 1, 1)
  }
  const eyeY = (facing === 'up' ? 4 : 7) - bob
  if (facing === 'left') {
    box(ctx, '#3b3e34', px + 5, py + eyeY, 1, 1)
  } else if (facing === 'right') {
    box(ctx, '#3b3e34', px + 10, py + eyeY, 1, 1)
  } else {
    box(ctx, '#3b3e34', px + 6, py + eyeY, 1, 1)
    box(ctx, '#3b3e34', px + 9, py + eyeY, 1, 1)
  }
  const step = frame ? 1 : 0
  box(ctx, '#61483a', px + 4, py + 13 - step, 3, 2)
  box(ctx, '#61483a', px + 9, py + 13 - (1 - step), 3, 2)
}

function nearestEdge(ctx: CanvasRenderingContext2D, hero: Point, targets: readonly Point[], left: number, top: number, cols: number, rows: number): void {
  const visible = targets.filter((point) => point.x >= left && point.x < left + cols && point.y >= top && point.y < top + rows)
  if (visible.length || targets.length === 0) return
  const target = targets.reduce((nearest, point) =>
    Math.hypot(point.x - hero.x, point.y - hero.y) < Math.hypot(nearest.x - hero.x, nearest.y - hero.y) ? point : nearest,
  )
  const angle = Math.atan2(target.y - hero.y, target.x - hero.x)
  const centerX = cols * TILE / 2
  const centerY = rows * TILE / 2
  const scale = Math.min((centerX - 10) / Math.abs(Math.cos(angle) || 0.001), (centerY - 10) / Math.abs(Math.sin(angle) || 0.001))
  const x = centerX + Math.cos(angle) * scale
  const y = centerY + Math.sin(angle) * scale
  box(ctx, COLORS.ink, x - 3, y - 3, 7, 7)
  box(ctx, COLORS.cream, x - 2, y - 2, 5, 5)
  box(ctx, COLORS.gold, x - Math.cos(angle) * 3, y - Math.sin(angle) * 3, 3, 3)
}

const positions = new WeakMap<HTMLCanvasElement, Point & { time: number }>()

export function drawWorld(canvas: HTMLCanvasElement, game: GameV3, state: WorldState, time: number, targets: string[]): void {
  const bounds = canvas.getBoundingClientRect()
  const width = Math.max(1, bounds.width)
  const height = Math.max(1, bounds.height)
  const ratio = window.devicePixelRatio || 1
  const pixelWidth = Math.round(width * ratio)
  const pixelHeight = Math.round(height * ratio)
  if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
    canvas.width = pixelWidth
    canvas.height = pixelHeight
  }
  const context = canvas.getContext('2d')
  if (!context) return
  const crossing = game.quests.some(q => q.type === 'voyage') ? game.map.crossing : undefined
  // На узком экране у места сборки видны оба причала и сундук за водой.
  const focus = crossing && state.questIndex > 0 ? crossing : undefined
  const scale = focus ? Math.min(3, width / (10 * TILE)) : 3
  context.setTransform(ratio * scale, 0, 0, ratio * scale, 0, 0)
  context.imageSmoothingEnabled = false
  const cols = width / (TILE * scale)
  const rows = height / (TILE * scale)
  const prev = positions.get(canvas)
  const speed = prev && time ? Math.min(1, (time - prev.time) / 42) : 1
  const hero = { ...state.hero }
  if (prev && Math.hypot(hero.x - prev.x, hero.y - prev.y) < 2) {
    hero.x = prev.x + (hero.x - prev.x) * speed
    hero.y = prev.y + (hero.y - prev.y) * speed
  }
  positions.set(canvas, { ...hero, time })
  const maxLeft = Math.max(0, game.map.width - cols)
  const maxTop = Math.max(0, game.map.height - rows)
  const chest = focus && game.objects.find(o => o.id === 'chest')
  const middle = focus && chest ? (focus.pier.x + chest.x) / 2 : hero.x
  const offset = focus && Math.abs(hero.y - focus.pier.y) <= 2 && !state.raft
    ? Math.max(-3, Math.min(3, middle - hero.x)) : 0
  const left = Math.max(0, Math.min(maxLeft, hero.x + offset + .5 - cols / 2))
  const top = Math.max(0, Math.min(maxTop, hero.y + .5 - rows / 2))
  const firstX = Math.floor(left)
  const firstY = Math.floor(top)
  context.save()
  context.beginPath()
  context.rect(0, 0, width / scale, height / scale)
  context.clip()
  for (let row = 0; row <= Math.ceil(rows); row += 1) {
    for (let col = 0; col <= Math.ceil(cols); col += 1) {
      const x = firstX + col
      const y = firstY + row
      if (game.art === 'ocean') paintOceanTile(context, game.map, x, y, left, top, time)
      else paintTile(context, tileAt(game, x, y), x - left, y - top, y * game.map.width + x, time)
    }
  }
  if (crossing) paintLanding(context, crossing.landing.x - left, crossing.landing.y - top)
  for (const object of game.objects) {
    if (crossing && object.id === 'raft' && state.raft) {
      if (state.raft === 'landed') paintRaftObject(context, {
        id: object.id, x: crossing.mooring.x - left, y: crossing.mooring.y - top,
      }, { active: false, built: true })
      continue
    }
    const built = state.flags[object.id] === true
    const active = targets.includes(object.id)
    if (game.art === 'ocean' && (!built || object.kind === 'target') &&
      paintRaftObject(context, { id: object.id, x: object.x - left, y: object.y - top }, { active, built }))
      continue
    if (built) {
      if (object.kind === 'target') {
        paintObject(context, 'target', object.x - left, object.y - top, true, time)
        paintObject(context, 'item', object.x - left, object.y - top - .5, false, time)
      }
      continue
    }
    if (game.art === 'ocean' && object.id === 'pearl') {
      if (active) paintPearl(context, object.x - left, object.y - top)
    } else if (game.art === 'ocean' && object.id === 'shell') paintShell(context, object.x - left, object.y - top)
    else paintObject(context, object.kind, object.x - left, object.y - top, active, time)
  }
  for (const npc of game.npcs) {
    if (targets.includes(npc.id)) paintObject(context, 'sparkle', npc.x - left, npc.y - top - 1, true, time)
    if (game.art === 'ocean' && npc.id === 'whale')
      paintWhale(context, npc.x - left, npc.y - top, npc.facing === 'right', time)
    else paintCharacter(context, 'owl', npc.facing, npc.x - left, npc.y - top, Math.floor(time / 300) % 2, true)
  }
  const walking = Math.hypot(hero.x - state.hero.x, hero.y - state.hero.y) > .08 ? 1 : 0
  const sailing = state.raft === 'sailing'
  if (sailing) paintDeck(context, hero.x - left, hero.y - top)
  paintCharacter(context, game.idea.hero, hero.facing, hero.x - left, hero.y - top - (sailing ? .25 : 0), walking, false, game.art === 'ocean')
  if (targets.length) {
    const points = [...game.objects, ...game.npcs].filter((object) => targets.includes(object.id) && state.flags[object.id] !== true)
    nearestEdge(context, hero, points, left, top, cols, rows)
  }
  context.restore()
}
