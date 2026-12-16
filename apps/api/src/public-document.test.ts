import { expect, it } from 'vitest'
import { renderPublicDocument } from './public-document'

const template = `<!doctype html><html lang="ru"><head><title>Искра</title></head><body><div id="root"></div></body></html>`
const share = {
  url: 'https://iskra.example/p/6d6a7dc9-d4d4-4fc5-8b82-b78b6cdc8f75',
  title: 'Тропа <друга> & "кота"',
  text: 'Текст ссылки',
  description: 'Описание <друга> & "кота"',
  imageUrl: 'https://iskra.example/share-card.png',
}

it('заменяет заголовок и добавляет обязательные метаданные публикации', () => {
  const html = renderPublicDocument(template, share)
  expect(html.match(/<title>/g)).toHaveLength(1)
  expect(html).toContain('<title>Тропа &lt;друга&gt; &amp; &quot;кота&quot; — Искра</title>')
  expect(html).toContain('<meta name="description" content="Описание &lt;друга&gt; &amp; &quot;кота&quot;">')
  expect(html).toContain('<link rel="canonical" href="https://iskra.example/p/6d6a7dc9-d4d4-4fc5-8b82-b78b6cdc8f75">')
  expect(html).toContain('<meta property="og:title" content="Тропа &lt;друга&gt; &amp; &quot;кота&quot;">')
  expect(html).toContain('<meta property="og:type" content="website">')
  expect(html).toContain('<meta property="og:url" content="https://iskra.example/p/6d6a7dc9-d4d4-4fc5-8b82-b78b6cdc8f75">')
  expect(html).toContain('<meta property="og:image" content="https://iskra.example/share-card.png">')
  expect(html).toContain('<meta property="og:image:width" content="1200">')
  expect(html).toContain('<meta property="og:image:height" content="630">')
  expect(html).not.toContain('<друга>')
})

it('отклоняет неоднозначный или неполный HTML-шаблон', () => {
  expect(() => renderPublicDocument('<head></head>', share)).toThrow('<title>')
  expect(() =>
    renderPublicDocument('<head><title>Один</title><title>Два</title></head>', share),
  ).toThrow('<title>')
  expect(() => renderPublicDocument('<title>Один</title>', share)).toThrow('</head>')
  expect(() =>
    renderPublicDocument('<head><title>Один</title></head></head>', share),
  ).toThrow('</head>')
})

it('сохраняет последовательности замены в данных публикации буквально', () => {
  const html = renderPublicDocument(template, {
    ...share,
    title: 'Тропа $& $` $\'',
    description: 'Описание $& $` $\'',
  })
  expect(html).toContain('<title>Тропа $&amp; $` $&#39; — Искра</title>')
  expect(html).toContain('content="Описание $&amp; $` $&#39;"')
  expect(html).toContain('<meta property="og:title" content="Тропа $&amp; $` $&#39;">')
})
