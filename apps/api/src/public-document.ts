import type { PublicationShare } from '@iskra/contracts'

const escapeHtml = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (character) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character] ??
      character,
  )

const onlyOne = (template: string, pattern: RegExp, marker: string) => {
  const matches = template.match(pattern)
  if (matches?.length !== 1)
    throw new Error(`Шаблон публичной страницы должен содержать ровно один ${marker}`)
  return matches[0]
}

export function renderPublicDocument(template: string, share: PublicationShare): string {
  const titleTag = onlyOne(template, /<title>[\s\S]*?<\/title>/gi, '<title>')
  onlyOne(template, /<\/head>/gi, '</head>')

  const title = escapeHtml(share.title)
  const description = escapeHtml(share.description)
  const url = escapeHtml(share.url)
  const imageUrl = escapeHtml(share.imageUrl)
  const metadata = [
    `<meta name="description" content="${description}">`,
    `<link rel="canonical" href="${url}">`,
    `<meta property="og:title" content="${title}">`,
    '<meta property="og:type" content="website">',
    `<meta property="og:description" content="${description}">`,
    `<meta property="og:url" content="${url}">`,
    '<meta property="og:site_name" content="Искра">',
    '<meta property="og:locale" content="ru_RU">',
    `<meta property="og:image" content="${imageUrl}">`,
    '<meta property="og:image:width" content="1200">',
    '<meta property="og:image:height" content="630">',
  ].join('\n')

  return template
    .replace(titleTag, () => `<title>${title} — Искра</title>`)
    .replace(/<\/head>/i, () => `${metadata}\n</head>`)
}
