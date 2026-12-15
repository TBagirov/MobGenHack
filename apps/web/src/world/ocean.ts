import type { WorldMap } from '@iskra/contracts'

// Каждый символ занимает один пиксель в сетке 16×16.
const inks: Record<string, string> = {
  k: '#113753', b: '#2365a8', B: '#4498d6', s: '#88dafa', w: '#fff9df',
  r: '#873e50', p: '#eb645f', P: '#ffac84', a: '#ffe5ae',
  t: '#754632', T: '#ba7540', g: '#13634e', G: '#209266', l: '#8ac952',
}
const whale = [
  '....s..s........',
  '.....ss.........',
  '......s.........',
  '....kkkkkk......',
  '..kkssBBBBk.....',
  '.ksBBBBBBBBk..kk',
  '.kBBBBBBBBBk.kBk',
  'kBBBBBBBBBBkkBbk',
  'kBBkkBBBBBbbkkk.',
  'kBBkwBBbbbbbkbk.',
  'kBBppBbbkbbkkk..',
  '.kwwwwkbkkk.....',
  '..kwwwkkk.......',
  '...kkkkk........',
]
const shell = [
  '.......ww.......',
  '......wwww......',
  '...w.rrrrrr.w...',
  '..wrrPaPPaPrrw..',
  '.wrPaPpPPpPaPrw.',
  '.wrpPaPppPaPprw.',
  '.wrPpPaPPaPpPrw.',
  '.wrPPpaaaaPpPrw.',
  '..wrPpPwwPpPrw..',
  '...wrrPwwPrrw...',
  '.....rppppr.....',
  '....wrPaaPrw....',
  '.....wrrrrw.....',
]
const pearl = [
  '............w...',
  '...........www..',
  '......kkkk..w...',
  '....kkwwwwkk....',
  '...kwwwwwwwsk...',
  '...kwwsswwwsk...',
  '..kwwswwwwssBk..',
  '..kwwwwwwsssBk..',
  '..kswwwssssBBk..',
  '...kssssssBBk...',
  '...kBsssBBBbk...',
  '.w..kkBBbbkk....',
  'www...kkkk......',
  '.w..............',
]
const raftParts = new Map([
  ['chest', [
    '...kkkkkkkkkk...',
    '..kTaaTTTTaaTk..',
    '.kTtaattttaatTk.',
    '.kTtaaTTTTaatTk.',
    '.kkkkkkkkkkkkkk.',
    '.kaaaakwwkaaaak.',
    '.kTtaakkkkaatTk.',
    '.kTtaaTTTTaatTk.',
    '.kttaattttaattk.',
    '.kkkkkkkkkkkkkk.',
  ]],
  ['compass', [
    '......kkkk......',
    '.....kaaaak.....',
    '...kkkttttkkk...',
    '..ktawwwwwwatk..',
    '.ktawwwwwrpwatk.',
    '.kawwwwrrppwwak.',
    '.ktwwwrrppwwwtk.',
    '.ktwwwskpwwwwtk.',
    '.ktwwsBBwwwwwtk.',
    '.kawsBBwwwwwwak.',
    '.ktawBwwwwwwatk.',
    '..ktawwwwwwatk..',
    '...kktaaaatkk...',
    '.....kkkkkk.....',
  ]],
  ['raft-planks', [
    '....ttttttttt...',
    '...tTTTTTTTat..',
    '..ttttttttttt...',
    '.tTTaTTaTTTt....',
    '.ttttttttttt....',
    '...tTaTTTTTTat..',
    '...ttttttttttt..',
  ]],
  ['raft-rope', [
    '.....tttttt.....',
    '...ttaaaaaatt...',
    '..taattttttaat..',
    '..tat......tat..',
    '..tat..ttttaat..',
    '...tattataatt...',
    '....ttatattt....',
    '......tt..taat..',
    '...........ttt..',
  ]],
  ['raft-sail', [
    '........kk......',
    '.......kwwk.....',
    '......kwwsk.....',
    '.....kwwwsk.....',
    '....kwwwwsk.....',
    '...kwwwsssk.....',
    '..ksssssssk.....',
    '..kkkkkkkkk.....',
    '.........tt.....',
  ]],
])
const raftPlace = [
  '................',
  '................',
  '................',
  '................',
  '................',
  '................',
  '..t..........t..',
  '..T..........T..',
  '..t..........t..',
  '..aw.ww.ww.wa...',
  '..w..........w..',
  '..w..........w..',
  '..aw.ww.ww.wa...',
]
const raft = [
  '........t.......',
  '........tppp....',
  '.......tppp.....',
  '......kwtk......',
  '.....kwwtsk.....',
  '....kwwwtssk....',
  '...kwwwwtsssk...',
  '..kkkkkktkkkkk..',
  '........t.......',
  '.tttttttttttttt.',
  '.tTaTaTaTaTaTat.',
  '.tTTTTTTTTTTTTt.',
  '..tttttttttttt..',
  '...ww..ss..ww...',
]
const palm = [
  '...ggg...gggg...',
  '..gllGg.gllGGg..',
  '.gGGGGggGGggggg.',
  '.ggggGgGggg.....',
  '...gllGggGllllg.',
  '..glGGGttgGGGGgg',
  '.glGGgTpttgggGgg',
  '.gGggtTttGg..ggg',
  '.gg..tTt.gGg..g.',
  '..g..tTTt.gg....',
  '......tTt..g....',
  '......tTTt......',
  '......ttTt......',
  '.....tTTTtt.....',
  '....tttttttt....',
]
const coral = [
  '........rr......',
  '...rr..rPpr.....',
  '..rPpr.rppr.....',
  '..rppr.rppr.rr..',
  '..rppr.rpprrPpr.',
  '..rrpprrpprppr..',
  '...rrpppppprr...',
  '.....rrrppr.....',
  '.rr..rrppr..rr..',
  'rPprrpPpprrrPpr.',
  '.rpppppprppppr..',
  '..rrrrpprrrrr...',
  '....rppppr......',
  '...rrrrrrrr.....',
]

function sprite(ctx: CanvasRenderingContext2D, pixels: string[], x: number, y: number, flip = false) {
  for (const [row, line] of pixels.entries()) {
    for (let col = 0; col < line.length; col++) {
      if (line[col] === '.') continue
      ctx.fillStyle = inks[line[col]]
      ctx.fillRect(x + (flip ? 15 - col : col), y + row, 1, 1)
    }
  }
}

export function paintWhale(ctx: CanvasRenderingContext2D, x: number, y: number, right: boolean, time: number) {
  sprite(ctx, whale, Math.round(x * 16), Math.round(y * 16) + Math.floor(time / 560) % 2, right)
}

const pennant = ['kk......', 'kkrppppk', 'kkwpppk.', 'kkrppppk', 'kk......', 'kk......', 'kk......']
export function paintLanding(ctx: CanvasRenderingContext2D, x: number, y: number) {
  sprite(ctx, pennant, Math.round(x * 16) + 4, Math.round(y * 16) - 6)
}

const deck = ['kkkkkkkkkkkkkkkk', 'kTaaTTTTTTTTaaTk', 'kTaaTTTTTTTTaaTk', 'kttttttttttttttk',
  'kTaaTTTTTTTTaaTk', 'kkkkkkkkkkkkkkkk', '..ww..ss..ww....']
export function paintDeck(ctx: CanvasRenderingContext2D, x: number, y: number) {
  sprite(ctx, deck, Math.round(x * 16), Math.round(y * 16) + 9)
}

export function paintShell(ctx: CanvasRenderingContext2D, x: number, y: number) {
  sprite(ctx, shell, Math.round(x * 16), Math.round(y * 16) + 1)
}

export function paintPearl(ctx: CanvasRenderingContext2D, x: number, y: number) {
  sprite(ctx, pearl, Math.round(x * 16), Math.round(y * 16) + 1)
}

export function paintRaftObject(ctx: CanvasRenderingContext2D,
  { id, x, y }: { id: string; x: number; y: number },
  { active, built }: { active: boolean; built: boolean }) {
  const pixels = id === 'raft' ? (built ? raft : raftPlace) : raftParts.get(id)
  if (!pixels) return false
  const px = Math.round(x * 16)
  const py = Math.round(y * 16)
  if (active) {
    ctx.fillStyle = 'rgba(255, 221, 110, 0.26)'
    ctx.fillRect(px + 1, py + 1, 14, 14)
  }
  sprite(ctx, pixels, px, py + (id === 'raft' || id === 'compass' ? 0 : 4))
  return true
}

export function paintOceanTile(ctx: CanvasRenderingContext2D, map: WorldMap, x: number, y: number,
  left: number, top: number, time: number) {
  const index = y * map.width + x
  const tile = map.tiles[index]
  const px = Math.round((x - left) * 16)
  const py = Math.round((y - top) * 16)
  function rect(color: string, dx: number, dy: number, w: number, h: number) {
    ctx.fillStyle = color
    ctx.fillRect(px + dx, py + dy, w, h)
  }
  const fleck = (x * 7 + y * 11 + x * y) % 13
  if (tile === 'w' || tile === 'f') {
    rect(tile === 'f' ? '#47c9c4' : '#167eac', 0, 0, 16, 16)
    if (fleck % 3) {
      const dx = (fleck + Math.floor(time / 680)) % 4
      rect('#45b9d1', 2 + dx, 3 + fleck % 8, 4, 1)
      rect('#45b9d1', 6 + dx, 2 + fleck % 8, 3, 1)
    }
    if (tile === 'f') return
    // У тёмной воды рядом с берегом есть бирюзовая кромка с полосой пены.
    const shore = (i: number) => map.tiles[i] && !'wb'.includes(map.tiles[i])
    for (let d = 0; d < 3; d++) {
      const color = ['#d1fff2', '#4ccbc6', '#29a8bf'][d]
      if (shore(index - map.width)) rect(color, 0, d, 16, 1)
      if (shore(index + map.width)) rect(color, 0, 15 - d, 16, 1)
      if (x > 0 && shore(index - 1)) rect(color, d, 0, 1, 16)
      if (x + 1 < map.width && shore(index + 1)) rect(color, 15 - d, 0, 1, 16)
    }
    return
  }
  if (tile === 'b') {
    const vertical = map.tiles[index - map.width] === 'b' || map.tiles[index + map.width] === 'b'
    rect('#76472e', 0, 0, 16, 16)
    for (let n = 0; n < 16; n += 4) {
      const wood = n % 8 ? '#ecad67' : '#d79353'
      if (vertical) rect(wood, 1, n, 14, 3)
      else rect(wood, n, 1, 3, 14)
      for (const edge of [2, 13]) rect('#805238', vertical ? edge : n + 1, vertical ? n + 1 : edge, 1, 1)
    }
    return
  }
  rect(tile === 'p' ? '#ffe4a3' : '#f6cb83', 0, 0, 16, 16)
  rect('#dc9c65', 1 + fleck, 3 + fleck % 5, 2, 1)
  rect('#fff1bd', 13 - fleck, 12, 2, 1)
  if (tile === 't' || tile === 'r') {
    rect('#d2925b', 2, 13, 12, 2)
    sprite(ctx, tile === 't' ? palm : coral, px, py, x % 2 === 0)
  }
}
