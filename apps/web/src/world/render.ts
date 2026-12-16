import type { ClueMark, GameV3, Point } from '@iskra/contracts'
import type { WorldState } from '@iskra/engine'
import { paintDeck, paintLanding, paintOceanTile, paintPearl, paintRaftObject, paintShell, paintWhale } from './ocean'

import { box, COLORS, paintCharacter, TILE } from './sprites'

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
  } else if (kind === 'gate' || kind === 'open') {
    for (const y of [0, 13]) box(ctx, COLORS.ink, px + 6, py + y, 4, 3)
    if (kind === 'gate') {
      box(ctx, COLORS.ink, px + 6, py + 2, 4, 12)
      for (const y of [3, 7, 11]) box(ctx, '#f08052', px + 7, py + y, 2, 2)
    } else {
      box(ctx, COLORS.gold, px, py + 7, 16, 2)
    }
  } else if (kind === 'nest') {
    box(ctx, COLORS.wood, px + 1, py + 6, 14, 6)
    box(ctx, COLORS.woodLight, px + 3, py + 9, 10, 5)
    box(ctx, COLORS.cream, px + 4, py + 5, 8, 3)
    box(ctx, COLORS.gold, px + 11, py + 4, 3, 2)
  } else if (kind === 'target') {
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

export type ClueVisual = {
  readonly mark: ClueMark
  readonly tone: 'active' | 'visited' | 'idle'
  readonly showCheck: boolean
  readonly opacity: number
}

export function clueVisual(mark: ClueMark, active: boolean, observed: boolean): ClueVisual {
  return {
    mark,
    tone: observed ? 'visited' : active ? 'active' : 'idle',
    showCheck: observed,
    opacity: observed ? 0.52 : 1,
  }
}

function paintClue(
  ctx: CanvasRenderingContext2D,
  mark: ClueMark,
  x: number,
  y: number,
  active: boolean,
  observed: boolean,
  time: number,
): void {
  const visual = clueVisual(mark, active, observed)
  const px = x * TILE
  const py = y * TILE
  ctx.save()
  ctx.globalAlpha = visual.opacity
  if (visual.tone === 'active') {
    box(ctx, 'rgba(255, 221, 110, 0.46)', px, py, TILE, TILE)
    ctx.strokeStyle = COLORS.gold
    ctx.lineWidth = 1.5
    ctx.strokeRect(px + 1, py + 1, TILE - 2, TILE - 2)
  }
  box(ctx, observed ? '#d7e7d4' : '#fff4cf', px + 2, py + 2, 12, 12)
  box(ctx, COLORS.ink, px + 2, py + 2, 12, 1)
  box(ctx, COLORS.ink, px + 2, py + 13, 12, 1)
  box(ctx, COLORS.ink, px + 2, py + 2, 1, 12)
  box(ctx, COLORS.ink, px + 13, py + 2, 1, 12)
  if (mark === 'footprint') {
    box(ctx, '#694832', px + 5, py + 8, 5, 3)
    box(ctx, '#694832', px + 4, py + 5, 2, 2)
    box(ctx, '#694832', px + 7, py + 4, 2, 2)
    box(ctx, '#694832', px + 10, py + 6, 2, 2)
  } else if (mark === 'tuft') {
    box(ctx, '#b96a39', px + 4, py + 7, 7, 4)
    box(ctx, '#e8a764', px + 5, py + 5, 6, 3)
    box(ctx, '#f5cf8b', px + 7, py + 4, 3, 2)
  } else {
    box(ctx, '#b96a39', px + 4, py + 6, 7, 2)
    box(ctx, '#b96a39', px + 10, py + 7, 2, 4)
    box(ctx, '#e8a764', px + 10, py + 10 + (Math.floor(time / 400) % 2), 2, 2)
  }
  if (visual.showCheck) {
    ctx.strokeStyle = '#235a43'
    ctx.lineWidth = 2.4
    ctx.beginPath()
    ctx.moveTo(px + 10, py + 10)
    ctx.lineTo(px + 14, py + 14)
    ctx.lineTo(px + 21, py + 5)
    ctx.stroke()
  }
  ctx.restore()
}

function paintCoralSprout(ctx: CanvasRenderingContext2D, x: number, y: number, active: boolean, time: number): void {
  const px = Math.round(x * TILE)
  const py = Math.round(y * TILE)
  if (active) {
    box(ctx, 'rgba(255, 221, 110, 0.28)', px + 1, py + 1, 14, 14)
  }
  const twinkle = Math.floor(time / 520) % 2
  box(ctx, '#7a5035', px + 5, py + 11, 6, 2)
  box(ctx, '#2f7f5e', px + 7, py + 5, 2, 7)
  box(ctx, '#75c66f', px + 4, py + 7, 4, 2)
  box(ctx, '#75c66f', px + 9, py + 6, 3, 2)
  box(ctx, '#fa7958', px + 7, py + 3 + twinkle, 3, 3)
  box(ctx, '#ffe4a3', px + 8, py + 4 + twinkle, 1, 1)
}

function paintCoralBed(ctx: CanvasRenderingContext2D, x: number, y: number,
  planted: boolean, active: boolean, time: number): void {
  const px = Math.round(x * TILE)
  const py = Math.round(y * TILE)
  if (active) {
    box(ctx, 'rgba(255, 221, 110, 0.28)', px + 1, py + 1, 14, 14)
  }
  if (!planted) {
    // У пустой грядки низкий силуэт с тёмной выемкой: отличие сохраняется без цвета и движения.
    box(ctx, '#70492e', px + 2, py + 8, 12, 2)
    box(ctx, '#4c2f28', px + 3, py + 10, 10, 4)
    box(ctx, '#d99258', px + 4, py + 11, 8, 2)
    return
  }
  const bloom = Math.floor(time / 560) % 2
  box(ctx, '#70492e', px + 2, py + 12, 12, 2)
  box(ctx, '#3d8c67', px + 7, py + 7, 2, 6)
  box(ctx, '#fa7958', px + 4, py + 8, 3, 3)
  box(ctx, '#fa7958', px + 10, py + 6, 3, 5)
  box(ctx, '#ffb17d', px + 7, py + 3 + bloom, 3, 4)
  box(ctx, '#ffe06f', px + 8, py + 2 + bloom, 1, 2)
  box(ctx, '#76d5ae', px + 5, py + 10, 2, 2)
  box(ctx, '#76d5ae', px + 10, py + 11, 2, 1)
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
  const trail = game.quests.find(q => q.type === 'trail')
  const cache = game.quests.find(q => q.type === 'cache')
  const investigation = game.quests.find(q => q.type === 'investigate')
  const garden = game.quests.find(q => q.type === 'garden')
  for (const object of game.objects) {
    if (crossing && object.id === 'raft' && state.raft) {
      if (state.raft === 'landed') paintRaftObject(context, {
        id: object.id, x: crossing.mooring.x - left, y: crossing.mooring.y - top,
      }, { active: false, built: true })
      continue
    }
    const built = state.flags[object.id] === true
    const active = targets.includes(object.id)
    if (object.kind === 'clue') {
      const clue = investigation?.type === 'investigate'
        ? investigation.clues.find(({ objectId }) => objectId === object.id) : undefined
      paintClue(context, clue?.mark ?? 'footprint', object.x - left, object.y - top, active, built, time)
      continue
    }
    if (garden?.objectIds.includes(object.id)) {
      if (!built) paintCoralSprout(context, object.x - left, object.y - top, active, time)
      continue
    }
    if (garden?.placeIds.includes(object.id)) {
      paintCoralBed(context, object.x - left, object.y - top, built, active, time)
      continue
    }
    if (cache && object.id === cache.targetId) {
      if (!built) paintRaftObject(context, {
        id: 'chest', x: object.x - left, y: object.y - top,
      }, { active, built })
      continue
    }
    if (trail && (object.id === trail.gateId || object.id === trail.targetId)) {
      const kind = object.id === trail.targetId ? 'nest' : built ? 'open' : 'gate'
      paintObject(context, kind, object.x - left, object.y - top, active, time)
      continue
    }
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
    const companion = state.follower
    if (companion && npc.id === companion.id) {
      paintCharacter(context, 'owl', state.hero.facing, companion.x - left, companion.y - top, 0)
      paintObject(context, 'sparkle', companion.x - left, companion.y - top - .8, true, time)
      continue
    }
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
    const points = [...game.objects, ...game.npcs].filter(object => targets.includes(object.id))
    nearestEdge(context, hero, points, left, top, cols, rows)
  }
  context.restore()
}
