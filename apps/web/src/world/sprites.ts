export const TILE = 16
export const COLORS = {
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

export function box(ctx: CanvasRenderingContext2D, color: string, x: number, y: number, w: number, h: number): void {
  ctx.fillStyle = color
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h))
}

export function paintCharacter(ctx: CanvasRenderingContext2D, hero: string, facing: string, x: number, y: number, frame: number, npc = false, onSand = false): void {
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
