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

const contact =
  /(?:https?|ftp):|www\.|@|[\p{L}\d-]+\.(?:com|ru|рф|ру|org|net|me|io|invalid|xyz|app|su|online|info|dev|gg|by|kz|site|top|link|club|pro)(?![\p{L}\d-])|(?:\d[ ()+.-]*){7}|телеграм|ватсап|whatsapp|telegram|<!--|\/\/(?:\[[0-9a-f:]+\]|\d{1,3}(?:\.\d{1,3}){3}|[a-z0-9-]*[a-z][a-z0-9-]+|[a-z][a-z0-9-]*\.[a-z0-9.-]*|[\p{L}][\p{L}\d-]+\/)|<\/?[a-z][^>]*>/iu
const unsuitable = /порн|наркот|убей|убить|суицид|идиот|дурак|бляд|хуй|секс|ненавижу/iu

function collect(item: unknown): string[] {
  if (typeof item === 'string') return [item]
  if (item && typeof item === 'object') return Object.values(item).flatMap(collect)
  return []
}
// Общий признак домена по исходному тексту: слева есть буква, справа зона из букв/знаков
// (любая зона, punycode и нелатинские письма включены). Три формы точки: обычная без пробела,
// иероглифическая и обычная с пробелами вокруг. Обычное предложение «кончилась. Началась»
// не ловится: после точки стоит пробел, а слева перед точкой пробела нет.
// Для поиска достаточно начать с первой буквы: цифры и дефисы перед ней
// не влияют на совпадение. Два перекрывающихся повтора на длинной карте
// заставляли перебрать все разбиения строки, даже когда в ней нет точки.
const domain =
  /\p{L}[\p{L}\d-]*(?:\.[\p{L}\p{M}\d-]{2,24}(?![\p{L}\p{M}\d-])|\s*[。｡]\s*[\p{L}\p{M}\d-]{2,24}|\s+\.\s+[\p{L}\p{M}\d-]{2,24})/u
export function checkContent(value: unknown) {
  const raw = collect(value).join(' ').normalize('NFKC').toLowerCase().replace(/\p{Cf}/gu, '')
  const text = raw.replace(/[。｡]/gu, '.').replace(/\s*\.\s*/gu, '.')
  const compact = text.replace(/\s+/gu, '')
  if (
    contact.test(text) ||
    contact.test(compact) ||
    domain.test(raw) ||
    unsuitable.test(compact)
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
