import { expect, it } from 'vitest'
import { publicationShare } from './share'

const publication = {
  publicationId: '6d6a7dc9-d4d4-4fc5-8b82-b78b6cdc8f75',
  title: 'Лесная тропа',
  nickname: 'Тихий Лис',
}

it('строит публичную ссылку и общий текст из одного источника', () => {
  const share = publicationShare(publication, 'https://iskra.example/base/')
  expect(share).toEqual({
    url: `https://iskra.example/p/${publication.publicationId}`,
    title: publication.title,
    text: `Пройди приключение «${publication.title}» от ${publication.nickname} в «Искре».`,
    description: `Приключение «${publication.title}» от ${publication.nickname} в «Искре».`,
    imageUrl: 'https://iskra.example/share-card.png',
  })
})

it('не подменяет публичный адрес адресом черновика и кодирует id', () => {
  const share = publicationShare(
    { ...publication, publicationId: 'id/with spaces' as typeof publication.publicationId },
    'http://localhost:3000',
  )
  expect(share.url).toBe('http://localhost:3000/p/id%2Fwith%20spaces')
  expect(share.url).not.toContain('/edit/')
  expect(share.url).not.toContain('/play/')
})
