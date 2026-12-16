export type OllamaChatConfig = {
  model: string
  url?: string
}

export type OllamaJsonRequest = {
  format: Record<string, unknown>
  system: string
  data: unknown
  temperature?: number
  maxTokens?: number
}

export type OllamaJsonClient = (request: OllamaJsonRequest, signal: AbortSignal) => Promise<unknown>

type OllamaFailureCode = 'GEN_DOWN' | 'GEN_INVALID'

function failure(code: OllamaFailureCode) {
  return Object.assign(new Error(code), { code })
}

function localEndpoint(config: OllamaChatConfig) {
  const endpoint = new URL('/api/chat', config.url ?? 'http://127.0.0.1:11434')
  if (
    endpoint.protocol !== 'http:' ||
    !['localhost', '127.0.0.1', '[::1]'].includes(endpoint.hostname) ||
    endpoint.username ||
    endpoint.password
  )
    throw Error('Для Ollama требуется локальный HTTP-адрес')
  if (!config.model.trim()) throw Error('Укажи OLLAMA_MODEL или выбери GEN_PROVIDER=rules')
  return endpoint
}

function messageContent(envelope: unknown): string {
  if (!envelope || typeof envelope !== 'object') throw failure('GEN_INVALID')
  const message = (envelope as { message?: unknown }).message
  if (!message || typeof message !== 'object') throw failure('GEN_INVALID')
  const content = (message as { content?: unknown }).content
  if (typeof content !== 'string') throw failure('GEN_INVALID')
  return content
}

/** Один HTTP-конверт Ollama для всех JSON-провайдеров без доменных проверок ответа. */
export function createOllamaJsonClient(config: OllamaChatConfig): OllamaJsonClient {
  const endpoint = localEndpoint(config)
  return async (request, signal) => {
    let response: Response
    try {
      response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        redirect: 'error',
        signal,
        body: JSON.stringify({
          model: config.model,
          stream: false,
          format: request.format,
          messages: [
            { role: 'system', content: request.system },
            { role: 'user', content: JSON.stringify(request.data) },
          ],
          options: {
            temperature: request.temperature ?? 0.35,
            num_predict: request.maxTokens ?? 1500,
          },
        }),
      })
    } catch {
      signal.throwIfAborted()
      throw failure('GEN_DOWN')
    }
    if (!response.ok) throw failure('GEN_DOWN')

    let raw: string
    try {
      raw = await response.text()
    } catch {
      signal.throwIfAborted()
      throw failure('GEN_DOWN')
    }
    try {
      return JSON.parse(messageContent(JSON.parse(raw)))
    } catch (error) {
      signal.throwIfAborted()
      if ((error as { code?: string }).code === 'GEN_INVALID') throw error
      throw failure('GEN_INVALID')
    }
  }
}
