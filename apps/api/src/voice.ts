import type { FastifyInstance, FastifyRequest } from 'fastify'
import { TranscriptSchema } from '@iskra/contracts'
import { checkContent, Failure } from './policy'

export type Recognize = (data: Buffer, contentType: string, signal: AbortSignal) => Promise<unknown>
export function localRecognizer(url: string): Recognize {
  const endpoint = new URL('/transcribe', url)
  if (
    !['127.0.0.1', 'localhost', '[::1]'].includes(endpoint.hostname) ||
    endpoint.protocol !== 'http:'
  )
    throw Error('Для STT нужен локальный HTTP-адрес')
  return async (data, contentType, signal) => {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': contentType },
      body: new Uint8Array(data),
      redirect: 'error',
      signal,
    })
    if (res.status === 413) throw new Failure(413, 'TOO_LARGE')
    if (res.status === 415) throw new Failure(415, 'BAD_AUDIO')
    if (res.status === 422) throw new Failure(422, 'NO_SPEECH')
    if (!res.ok) throw new Failure(503, 'VOICE_DOWN')
    return res.json()
  }
}

type Options = {
  authorize: (request: FastifyRequest) => string
  limit: (id: string) => void
  recognize?: Recognize
  timeout?: number
}
export function registerVoice(
  api: FastifyInstance,
  { authorize, limit, recognize, timeout = 10000 }: Options,
) {
  const active = new Set<string>()
  const mime = /^audio\/(?:webm|mp4|ogg)(?:;|$)/i
  api.addContentTypeParser(
    mime,
    { parseAs: 'buffer', bodyLimit: 2097152 },
    (_request, data, done) => done(null, data),
  )
  api.post(
    '/voice',
    {
      bodyLimit: 2097152,
      onRequest: async (req) => {
        const id = authorize(req)
        if (!recognize) throw new Failure(503, 'VOICE_DOWN')
        if (active.has(id)) throw new Failure(429, 'LIMIT', 1)
        limit(id)
        if (!mime.test(req.headers['content-type'] ?? '')) throw new Failure(415, 'BAD_AUDIO')
      },
    },
    async (req, reply) => {
      if (!recognize) throw new Failure(503, 'VOICE_DOWN')
      const author = authorize(req)
      if (active.has(author)) throw new Failure(429, 'LIMIT', 1)
      if (!Buffer.isBuffer(req.body) || !req.body.length) throw new Failure(415, 'BAD_AUDIO')
      active.add(author)
      const controller = new AbortController()
      const cancel = () => controller.abort()
      reply.raw.once('close', cancel)
      const timer = setTimeout(cancel, timeout)
      try {
        const result = await Promise.race([
          recognize(req.body, req.headers['content-type'] ?? '', controller.signal),
          new Promise<never>((_, reject) =>
            controller.signal.addEventListener(
              'abort',
              () => reject(new Failure(503, 'VOICE_DOWN')),
              { once: true },
            ),
          ),
        ])
        const transcript = TranscriptSchema.safeParse(result)
        if (!transcript.success) throw new Failure(422, 'NO_SPEECH')
        checkContent(transcript.data.text)
        return transcript.data
      } catch (err) {
        if (err instanceof Failure) throw err
        throw new Failure(503, 'VOICE_DOWN')
      } finally {
        clearTimeout(timer)
        reply.raw.off('close', cancel)
        active.delete(author)
      }
    },
  )
}
