export type ContentIssue = 'contact' | 'domain' | 'unsuitable'

const contact =
  /(?:https?|ftp):|www\.|@|[\p{L}\d-]+\.(?:com|ru|рф|ру|org|net|me|io|invalid|xyz|app|su|online|info|dev|gg|by|kz|site|top|link|club|pro)(?![\p{L}\d-])|(?:\d[ ()+.-]*){7}|телеграм|ватсап|whatsapp|telegram|<!--|\/\/(?:\[[0-9a-f:]+\]|\d{1,3}(?:\.\d{1,3}){3}|[a-z0-9-]*[a-z][a-z0-9-]+|[a-z][a-z0-9-]*\.[a-z0-9.-]*|[\p{L}][\p{L}\d-]+\/)|<\/?[a-z][^>]*>/iu
const unsuitable = /порн|наркот|убей|убить|суицид|идиот|дурак|бляд|хуй|секс|ненавижу/iu
const domain =
  /\p{L}[\p{L}\d-]*(?:\.[\p{L}\p{M}\d-]{2,24}(?![\p{L}\p{M}\d-])|\s*[。｡]\s*[\p{L}\p{M}\d-]{2,24}|\s+\.\s+[\p{L}\p{M}\d-]{2,24})/u

function collect(item: unknown): string[] {
  if (typeof item === 'string') return [item]
  if (item && typeof item === 'object') return Object.values(item).flatMap(collect)
  return []
}

// Единый доменный фильтр для пользовательского ввода, ответа модели и финальной игры.
export function contentIssue(value: unknown): ContentIssue | undefined {
  const raw = collect(value)
    .join(' ')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\p{Cf}/gu, '')
  const text = raw.replace(/[。｡]/gu, '.').replace(/\s*\.\s*/gu, '.')
  const compact = text.replace(/\s+/gu, '')
  if (contact.test(text) || contact.test(compact)) return 'contact'
  if (domain.test(raw)) return 'domain'
  if (unsuitable.test(compact)) return 'unsuitable'
  return undefined
}

export function contentAllowed(value: unknown): boolean {
  return contentIssue(value) === undefined
}
