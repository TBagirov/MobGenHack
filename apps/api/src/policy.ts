import type { ErrorCode } from '@iskra/contracts'

export class Failure extends Error {
  constructor(
    readonly status: number,
    readonly code: ErrorCode,
    readonly retryAfterSec?: number,
  ) {
    super(code)
  }
}

const unsafe =
  /https?\s*:|www\.|@|(?:[\p{L}\d-]+\.)+(?:com|ru|рф|org|net|me|io|invalid|xyz|app|su|online|info|dev|gg|by|kz)\b|(?:\d[ ()+.\-]*){7}|телеграм|ватсап|whatsapp|порн|наркот|убей|убить|суицид|идиот|дурак|бляд|хуй|секс|ненавижу/iu
export function checkContent(value: unknown) {
  const collect = (item: unknown): string[] =>
    typeof item === 'string'
      ? [item]
      : item && typeof item === 'object'
        ? Object.values(item).flatMap(collect)
        : []
  const text = collect(value)
    .join(' ')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\p{Cf}/gu, '')
    .replace(/\s*\.\s*/gu, '.')
  if (
    unsafe.test(text) ||
    unsafe.test(text.replace(/\s+/gu, '')) ||
    /\.(?:рф|ру)(?![а-яё])/iu.test(text)
  )
    throw new Failure(422, 'CONTENT')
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
