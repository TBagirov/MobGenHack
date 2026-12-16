import { contentIssue, type ErrorCode, type Game } from '@iskra/contracts'

export class Failure extends Error {
  constructor(
    readonly status: number,
    readonly code: ErrorCode,
    readonly retryAfterSec?: number,
  ) {
    super(code)
  }
}

export function checkContent(value: unknown) {
  if (contentIssue(value)) throw new Failure(422, 'CONTENT')
}

// Только после GameSchema: геометрия и ссылки движка не являются репликами.
// Цифры в хешах привязок не должны распознаваться как номера телефонов.
function worldText(value: unknown, key = ''): string[] {
  if (typeof value === 'string') {
    if (/^(id|npcId|objectIds?|placeIds?)$/.test(key) && /^(npc|res|place)-[0-9a-f]{32}$/.test(value))
      return []
    return [value]
  }
  if (Array.isArray(value)) return value.flatMap((item) => worldText(item, key))
  if (!value || typeof value !== 'object') return []
  return Object.entries(value).flatMap(([field, item]) => worldText(item, field))
}

export function checkGameContent(game: Game) {
  if (game.schemaVersion !== 3) return checkContent(game)
  const { map: _geometry, ...world } = game
  checkContent(worldText(world))
}

export function createLimiter(now: () => number) {
  const counts = new Map<string, number[]>()
  let sweep = 0
  return (key: string, max: number) => {
    const time = now()
    if (time >= sweep) {
      for (const [id, times] of counts)
        if (times[times.length - 1] <= time - 60000) counts.delete(id)
      sweep = time + 60000
    }
    const calls = (counts.get(key) ?? []).filter((n) => n > time - 60000)
    if (calls.length >= max)
      throw new Failure(429, 'LIMIT', Math.ceil((calls[0] + 60000 - time) / 1000))
    counts.set(key, [...calls, time])
  }
}
