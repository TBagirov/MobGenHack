import { useEffect, useRef, useState } from 'react'
import type { Api, Draft, GenerationRequest, Id } from '@iskra/contracts'
import { message, RequestError } from '../../api/client'

export type RevisionPhase =
  | 'idle'
  | 'pending'
  | 'retryable'
  | 'conflict-checking'
  | 'conflict-newer'
  | 'occupied'
  | 'check-failed'

type Options = {
  readonly api: Api
  readonly base: Pick<Draft, 'gameId' | 'versionId'>
  readonly onReady: (draft: Draft) => void
  readonly onOpenDraft?: (versionId: Id) => void
}

export function useRevisionRequest({ api, base, onReady, onOpenDraft }: Options) {
  const [phase, setPhase] = useState<RevisionPhase>('idle')
  const [pending, setPending] = useState<GenerationRequest>()
  const [error, setError] = useState('')
  const [latestVersionId, setLatestVersionId] = useState<Id>()
  const controller = useRef<AbortController | null>(null)
  const pendingRef = useRef<GenerationRequest | undefined>(undefined)
  const locked = useRef(false)
  const mounted = useRef(false)

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      controller.current?.abort()
    }
  }, [])

  async function verifyLatest() {
    setPhase('conflict-checking')
    setError('')
    try {
      const latest = await api.latestDraft(base.gameId)
      if (!mounted.current) return
      if (latest.versionId !== base.versionId) {
        setLatestVersionId(latest.versionId)
        setPhase('conflict-newer')
      } else {
        setPhase('occupied')
      }
    } catch (cause) {
      if (!mounted.current) return
      setError(message(cause))
      setPhase('check-failed')
    }
  }

  async function send(body: GenerationRequest) {
    if (locked.current) return
    locked.current = true
    pendingRef.current = body
    setPending(body)
    setError('')
    setPhase('pending')
    const request = new AbortController()
    controller.current = request
    try {
      const draft = await api.generate(body, request.signal)
      if (!request.signal.aborted && mounted.current) onReady(draft)
    } catch (cause) {
      if (request.signal.aborted || !mounted.current) return
      if (cause instanceof RequestError && cause.code === 'CONFLICT') {
        await verifyLatest()
        return
      }
      setError(message(cause))
      setPhase('retryable')
    } finally {
      locked.current = false
      if (controller.current === request) controller.current = null
    }
  }

  async function checkLatest() {
    if (locked.current) return
    locked.current = true
    try {
      await verifyLatest()
    } finally {
      locked.current = false
    }
  }

  function retry() {
    if (phase !== 'retryable' || !pendingRef.current) return
    void send(pendingRef.current)
  }

  function reset() {
    controller.current?.abort()
    controller.current = null
    pendingRef.current = undefined
    locked.current = false
    setPending(undefined)
    setError('')
    setLatestVersionId(undefined)
    setPhase('idle')
  }

  function openLatest() {
    if (!latestVersionId) return
    if (onOpenDraft) onOpenDraft(latestVersionId)
    else window.location.assign(`/edit/${encodeURIComponent(latestVersionId)}`)
  }

  return { phase, pending, error, latestVersionId, send, retry, reset, checkLatest, openLatest }
}
