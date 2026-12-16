import { useState } from 'react'
import {
  moodPresets,
  type Api,
  type Draft,
  type GenerationRequest,
  type Id,
  type MoodId,
} from '@iskra/contracts'
import { Illustration } from '../../art'
import { MoodNarrator } from '../../mood'
import { Button, ErrorNote, Title } from '../../ui'
import { useRevisionRequest } from './revision-request'

type Props = {
  readonly base: Draft
  readonly api: Api
  readonly onReady: (draft: Draft) => void
  readonly onCancel: () => void
  readonly onOpenDraft?: (versionId: Id) => void
}

export function MoodWorkshop({ base, api, onReady, onCancel, onOpenDraft }: Props) {
  const [selected, setSelected] = useState<MoodId | undefined>(base.game.mood)
  const request = useRevisionRequest({ api, base, onReady, onOpenDraft })
  const { phase, error } = request
  const selectedPreset = moodPresets.find((preset) => preset.id === selected)
  const busy = phase === 'pending' || phase === 'conflict-checking'
  const selectionLocked = phase !== 'idle' && phase !== 'retryable'

  function choose(moodId: MoodId) {
    if (selectionLocked) return
    if (phase === 'retryable' && moodId === selected) return
    setSelected(moodId)
    request.reset()
  }

  function confirm() {
    if (!selected || busy) return
    if (phase === 'retryable' && request.pending) {
      request.retry()
      return
    }
    if (phase !== 'idle' && phase !== 'retryable') return
    const body: GenerationRequest = {
      idea: base.game.idea,
      edit: { type: 'mood', moodId: selected },
      baseVersionId: base.versionId,
      requestId: crypto.randomUUID(),
      mode: 'rules',
      format: base.game.schemaVersion === 3 ? 'world' : 'book',
    }
    void request.send(body)
  }

  return (
    <div className="book studio mood-workshop" aria-busy={busy}>
      <div className="art" data-mood={selectedPreset?.cssKey}>
        <Illustration hero={base.game.idea.hero} heroName={base.game.idea.heroName} art={base.game.art} />
      </div>
      <section className="page stack">
        <Title>Мастерская настроения</Title>
        <p className="mood-lead">
          Выбери, как звучит знакомая история. Механика, карта и задания не изменятся.
        </p>
        <p className="mood-revision">
          Сохраним версию {base.revision + 1}. Версия {base.revision} останется без изменений.
        </p>

        <fieldset disabled={selectionLocked}>
          <legend>Подача истории</legend>
          <div className="mood-options">
            {moodPresets.map((preset) => (
              <button
                key={preset.id}
                type="button"
                className="mood-option"
                data-mood={preset.cssKey}
                aria-pressed={selected === preset.id}
                disabled={selectionLocked}
                onClick={() => choose(preset.id)}
              >
                <span className="mood-option-head">
                  <strong>{preset.title}</strong>
                  <span className="mood-palette" aria-hidden="true" />
                </span>
                <span className="mood-option-copy">{preset.description}</span>
              </button>
            ))}
          </div>
        </fieldset>

        <section
          className="mood-preview"
          aria-label="Предпросмотр настроения"
          data-mood={selectedPreset?.cssKey}
        >
          <span className="mood-preview-label">Предпросмотр</span>
          {selectedPreset ? (
            <>
              <strong>{selectedPreset.title}</strong>
              <p>{selectedPreset.description}</p>
              <MoodNarrator mood={selectedPreset.id} />
            </>
          ) : (
            <p>Выбери подачу, чтобы увидеть палитру и строку рассказчика.</p>
          )}
        </section>

        <div className="mood-status stack">
          {phase === 'pending' && <p role="status">Сохраняем настроение и новую версию…</p>}
          {phase === 'conflict-checking' && <p role="status">Проверяем актуальную версию…</p>}
          {phase === 'retryable' && (
            <p role="status">Настроение не сохранено. Можно повторить это же действие.</p>
          )}
          {phase === 'occupied' && (
            <p role="status">
              Другая операция ещё выполняется. Настроение не сохранено; проверь версию ещё раз.
            </p>
          )}
          {phase === 'conflict-newer' && (
            <p role="status">
              Настроение не сохранено: игра уже изменилась. Открой актуальную версию и выбери подачу заново.
            </p>
          )}
          {phase === 'check-failed' && (
            <p role="status">Не удалось проверить последнюю версию. Настроение не сохранено.</p>
          )}
          <ErrorNote error={error} />
        </div>

        <div className="mood-controls stack" data-mood={selectedPreset?.cssKey}>
          {(phase === 'idle' || phase === 'retryable' || phase === 'pending') && (
            <Button
              className="primary"
              disabled={!selected || phase === 'pending'}
              onClick={confirm}
            >
              {phase === 'pending'
                ? 'Сохраняем…'
                : phase === 'retryable'
                  ? 'Повторить'
                  : 'Подтвердить настроение'}
            </Button>
          )}
          {phase === 'conflict-checking' && <Button disabled>Проверяем версию…</Button>}
          {phase === 'conflict-newer' && (
            <Button className="primary" onClick={request.openLatest}>
              Открыть актуальную версию
            </Button>
          )}
          {(phase === 'occupied' || phase === 'check-failed') && (
            <Button className="primary" onClick={() => void request.checkLatest()}>
              Проверить снова
            </Button>
          )}
          <Button disabled={busy} onClick={onCancel}>
            {phase === 'conflict-newer' || phase === 'occupied' || phase === 'check-failed'
              ? 'Вернуться'
              : 'Отменить'}
          </Button>
        </div>
      </section>
    </div>
  )
}
