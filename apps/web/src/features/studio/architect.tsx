import type { Api, ArchitectureGenerationResult, Draft, Idea } from '@iskra/contracts'
import { useEffect, useRef, useState } from 'react'
import { message, RequestError } from '../../api/client'
import { Illustration } from '../../art'
import { Button, ErrorNote, Title } from '../../ui'

type Props = {
  readonly generate: NonNullable<Api['architectureGenerate']>
  readonly view: Api['architectureView']
  readonly base?: Draft
  readonly idea: Idea
  readonly requestText?: string
  readonly onReady: (draft: Draft) => void
  readonly onCancel: () => void
}

export function Architect({ generate, view, base, idea, requestText, onReady, onCancel }: Props) {
  const [requestId] = useState(() => crypto.randomUUID())
  const [result, setResult] = useState<ArchitectureGenerationResult>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const active = useRef<AbortController | null>(null)
  useEffect(() => () => active.current?.abort(), [])

  async function run(readOnly: boolean) {
    if (active.current) return
    const controller = new AbortController()
    active.current = controller
    setBusy(true)
    setError('')
    try {
      const saved = readOnly && base && view
        ? { draft: base, architecture: await view(base.versionId) }
        : await generate({ idea, requestText, requestId, baseVersionId: base?.versionId }, controller.signal)
      if (!controller.signal.aborted) setResult(saved)
    } catch (cause) {
      if (!controller.signal.aborted)
        setError(readOnly && cause instanceof RequestError && cause.code === 'NOT_FOUND'
          ? 'У этой версии нет сохранённого плана. Можно собрать новую.'
          : message(cause))
    } finally {
      active.current = null
      if (!controller.signal.aborted) setBusy(false)
    }
  }
  return (
    <div className="book studio route-builder">
      <div className="art">
        <Illustration hero={idea.hero} heroName={idea.heroName} art="forest" />
      </div>
      <section className="page stack" aria-busy={busy}>
        <Title>Архитектор леса</Title>
        {result && result.draft.game.schemaVersion === 3 ? (
          <>
            <h2>{result.draft.game.title} · v{result.draft.revision}</h2>
            <ol className="stack">
              {result.draft.game.quests.map((quest, index) =>
                <li key={result.architecture.plan.nodes[index].id}>{quest.text}</li>)}
            </ol>
            <p role="status">
              Путь до победы проверен. {result.architecture.model.kind === 'ollama'
                ? 'План предложила локальная модель.' : 'План собран по правилам.'}
            </p>
            <Button className="primary" onClick={() => onReady(result.draft)}>Играть по плану</Button>
            {result.draft === base && <Button onClick={() => setResult(undefined)}>Назад</Button>}
          </>
        ) : (
          <>
            <p>{idea.heroName} · {idea.mission}</p>
            <p>Соберём задания и проверим, можно ли дойти до победы.
              {base ? ` Сохраним новую версию v${base.revision + 1}.` : ' Сохраним игру в «Моих играх».'}</p>
            <ErrorNote error={error} />
            {busy && <p role="status">Проверяем план…</p>}
            <Button className="primary" disabled={busy} onClick={() => void run(false)}>
              Собрать и сохранить план
            </Button>
            {base && view && <Button disabled={busy} onClick={() => void run(true)}>
              Показать план версии v{base.revision}
            </Button>}
            <Button disabled={busy} onClick={onCancel}>Вернуться в студию</Button>
          </>
        )}
      </section>
    </div>
  )
}
