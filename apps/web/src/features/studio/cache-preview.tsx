import type { Draft } from '@iskra/contracts'
import { Illustration } from '../../art'
import { Button, ErrorNote, Title } from '../../ui'

type Props = {
  readonly base: Draft
  readonly busy: boolean
  readonly error: string
  readonly confirm: () => void
  readonly cancel: () => void
}

export function CachePreview({ base, busy, error, confirm, cancel }: Props) {
  const { game, revision } = base
  if (game.schemaVersion !== 3) return null
  return <div className="book studio">
    <div className="art"><Illustration art={game.art} hero={game.idea.hero} /></div>
    <section className="page stack">
      <Title>Добавить тайник?</Title>
      <p>На той же карте появится сундук. Сначала открой его, а потом начни задание
        «{game.quests[0].text}».</p>
      <p>Сохраним версию {revision + 1}. Версия {revision} останется без изменений.</p>
      <ErrorNote error={error} />
      <Button className="primary" disabled={busy} onClick={confirm}>
        {busy ? 'Сохраняем…' : error ? 'Повторить' : 'Подтвердить правку'}
      </Button>
      <Button disabled={busy} onClick={cancel}>Отменить</Button>
    </section>
  </div>
}
