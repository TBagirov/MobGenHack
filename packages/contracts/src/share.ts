import type { Publication } from './index'

export type PublicationShareSource = Pick<Publication, 'publicationId' | 'title' | 'nickname'>

export type PublicationShare = {
  url: string
  title: string
  text: string
  description: string
  imageUrl: string
}

/** Единая формула публичной ссылки и текста для серверных метаданных и Web Share. */
export function publicationShare(publication: PublicationShareSource, origin: string): PublicationShare {
  const base = new URL(origin)
  const url = new URL(`/p/${encodeURIComponent(publication.publicationId)}`, base).toString()
  const imageUrl = new URL('/share-card.png', base).toString()
  const title = publication.title
  return {
    url,
    title,
    text: `Пройди приключение «${title}» от ${publication.nickname} в «Искре».`,
    description: `Приключение «${title}» от ${publication.nickname} в «Искре».`,
    imageUrl,
  }
}
