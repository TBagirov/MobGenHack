import { useEffect, useRef, useState } from 'react'
import { Copy, Share2 } from 'lucide-react'
import type { PublicationShare } from '@iskra/contracts'
import { Button } from '../../ui'
import './share.css'

type Props = {
  details: PublicationShare
  variant: 'book' | 'world'
}

const isAbortError = (error: unknown) =>
  typeof error === 'object' && error !== null && 'name' in error && error.name === 'AbortError'

export function ShareAction({ details, variant }: Props) {
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')
  const [manualUrl, setManualUrl] = useState<string | null>(null)
  const [focusNonce, setFocusNonce] = useState(0)
  const operating = useRef(false)
  const urlInput = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!manualUrl || focusNonce === 0) return
    urlInput.current?.focus({ preventScroll: true })
    urlInput.current?.select()
  }, [manualUrl, focusNonce])

  async function copyWithFallback() {
    try {
      if (typeof navigator.clipboard?.writeText !== 'function') throw new Error('Clipboard unavailable')
      await navigator.clipboard.writeText(details.url)
      setManualUrl(null)
      setStatus('Ссылка скопирована')
    } catch {
      setManualUrl(details.url)
      setStatus('Скопируйте ссылку вручную')
      setFocusNonce((value) => value + 1)
    }
  }

  function finish() {
    operating.current = false
    setBusy(false)
  }

  async function share() {
    if (operating.current) return
    operating.current = true
    setBusy(true)
    setStatus('')
    setManualUrl(null)
    setFocusNonce(0)

    const data = { title: details.title, text: details.text, url: details.url }
    const hasShare = typeof navigator.share === 'function'
    let canShare = true
    if (hasShare && typeof navigator.canShare === 'function') {
      try {
        canShare = navigator.canShare(data)
      } catch {
        canShare = false
      }
    }

    try {
      if (hasShare && canShare) {
        try {
          await navigator.share(data)
          setStatus('Ссылка передана')
          return
        } catch (error) {
          if (isAbortError(error)) {
            setStatus('Системное меню не завершило отправку')
            setManualUrl(details.url)
            setFocusNonce(0)
            return
          }
        }
      }
      await copyWithFallback()
    } finally {
      finish()
    }
  }

  async function copy() {
    if (operating.current) return
    operating.current = true
    setBusy(true)
    try {
      await copyWithFallback()
    } finally {
      finish()
    }
  }

  return (
    <section className={`share-action share-action--${variant}`} aria-label="Поделиться игрой">
      <Button
        className="share-button"
        aria-disabled={busy}
        aria-busy={busy}
        onClick={() => void share()}
      >
        <Share2 />
        Поделиться
      </Button>
      <p className="share-status" aria-live="polite">
        {status}
      </p>
      {manualUrl && (
        <div className="share-fallback">
          <input
            ref={urlInput}
            readOnly
            aria-label="Ссылка на игру"
            value={manualUrl}
            onClick={(event) => event.currentTarget.select()}
          />
          <Button disabled={busy} onClick={() => void copy()}>
            <Copy />
            Скопировать ссылку
          </Button>
        </div>
      )}
    </section>
  )
}
