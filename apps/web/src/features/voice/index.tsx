import { useCallback, useEffect, useRef, useState } from 'react'
import { Mic, Square } from 'lucide-react'
import type { VoiceProps } from '@iskra/contracts'
import { Button, ErrorNote } from '../../ui'
import { message, RequestError } from '../../api/client'
import { record } from './record'

export function VoiceInput({
  api,
  onText,
  enabled,
  onBusy,
}: VoiceProps & { onBusy: (busy: boolean) => void }) {
  const session = useRef<AbortController | null>(null)
  const stop = useRef<() => void>(() => {})
  const [phase, setPhase] = useState<'ready' | 'permission' | 'recording' | 'waiting'>('ready')
  const [error, setError] = useState('')
  const [seconds, setSeconds] = useState(8)
  useEffect(() => () => session.current?.abort(), [])
  useEffect(() => {
    if (phase !== 'recording') return
    const id = window.setInterval(() => setSeconds((n) => Math.max(0, n - 1)), 1000)
    return () => window.clearInterval(id)
  }, [phase])
  const cancel = useCallback(() => {
    session.current?.abort()
    session.current = null
    setPhase('ready')
    onBusy(false)
  }, [onBusy])
  useEffect(() => {
    function onVisibilityChange() {
      if (document.visibilityState === 'hidden' && session.current) {
        cancel()
        setError('Запись остановлена. Скажи идею ещё раз или напиши её.')
      }
    }
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => document.removeEventListener('visibilitychange', onVisibilityChange)
  }, [cancel])
  async function start() {
    if (session.current) return
    const controller = new AbortController()
    session.current = controller
    onBusy(true)
    setError('')
    setPhase('permission')
    setSeconds(8)
    const { signal } = controller
    try {
      const audio = await record(signal, (finish) => {
        stop.current = finish
        setPhase('recording')
      })
      signal.throwIfAborted()
      setPhase('waiting')
      const { text } = await api.transcribe(audio, signal)
      if (!signal.aborted) onText(text)
    } catch (e) {
      if (!signal.aborted)
        setError(
          e instanceof RequestError
            ? message(e)
            : e instanceof DOMException
              ? 'Не удалось включить микрофон. Напиши идею или выбери её.'
              : 'Не удалось записать идею. Напиши или выбери её.',
        )
    } finally {
      if (!signal.aborted) cancel()
    }
  }
  return (
    <div className="voice">
      {phase === 'ready' ? (
        <Button disabled={!enabled} onClick={start}>
          <Mic />
          Сказать идею
        </Button>
      ) : (
        <div className="stack">
          <span role="status">
            {phase === 'recording'
              ? 'Слушаю…'
              : phase === 'waiting'
                ? 'Разбираю слова…'
                : 'Разреши доступ к микрофону'}
          </span>
          <div className="row">
            {phase === 'recording' && (
              <Button onClick={() => stop.current()}>
                <Square />
                Стоп · {seconds} с
              </Button>
            )}
            <Button onClick={cancel}>Отменить</Button>
          </div>
        </div>
      )}
      <ErrorNote error={error} />
    </div>
  )
}
