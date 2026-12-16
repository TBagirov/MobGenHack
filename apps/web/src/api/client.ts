import {
  AuthorSchema,
  ArchitectureGenerationResultSchema,
  ArchitectureViewSchema,
  TranscriptSchema,
  CatalogSchema,
  InterpretationSchema,
  DraftSchema,
  PublicationSchema,
  FeedSchema,
  LibrarySchema,
  LibraryGameSchema,
  ApiErrorSchema,
  type Api,
  type ErrorCode,
} from '@iskra/contracts'

export class RequestError extends Error {
  constructor(
    readonly code: ErrorCode | 'NETWORK',
    readonly wait = 0,
  ) {
    super(code)
  }
}
export function message(e: unknown) {
  const code = e instanceof RequestError ? e.code : 'NETWORK'
  if (e instanceof RequestError && code === 'LIMIT')
    return `Подожди ещё ${e.wait} с и попробуй снова.`
  const messages: Partial<Record<ErrorCode, string>> = {
    INVALID: 'Проверь поля и попробуй ещё раз.',
    CONTENT: 'Убери контакты, ссылки или обидные слова.',
    NOT_FOUND: 'Игра недоступна. Вернись в ленту.',
    CONFLICT: 'Версия уже изменилась. Открой последнюю игру.',
    GEN_TIMEOUT: 'Не успели собрать игру. Идея сохранилась.',
    GEN_INVALID: 'Не получилось собрать игру. Попробуй ещё раз.',
    GEN_DOWN: 'Сейчас игра не собирается. Выбери шаблон.',
    NO_SPEECH: 'Не удалось разобрать слова. Скажи ещё раз или напиши.',
    BAD_AUDIO: 'Не получилось прочитать запись. Напиши идею.',
    TOO_LARGE: 'Запись слишком длинная. Скажи короткую фразу.',
    VOICE_DOWN: 'Сейчас не слышу тебя. Напиши или выбери идею.',
    NO_SESSION: 'Выбери ник, чтобы продолжить.',
  }
  return code === 'NETWORK'
    ? 'Проверь связь и попробуй ещё раз.'
    : (messages[code] ?? 'Попробуй ещё раз.')
}
export function createApi(onExpired: () => void = () => {}): Api {
  async function request<T>(
    path: string,
    schema: { parse: (s: unknown) => T },
    body?: unknown,
    signal?: AbortSignal,
    method = body ? 'POST' : 'GET',
  ): Promise<T> {
    const audio = body instanceof Blob
    const timeout = AbortSignal.timeout(audio ? 13000 : 15000)
    const res = await fetch(`/api/v1/${path}`, {
      method,
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      headers: body ? { 'Content-Type': audio ? body.type : 'application/json' } : {},
      body: audio ? body : body ? JSON.stringify(body) : undefined,
    })
    const result = res.status === 204 ? undefined : await res.json()
    if (!res.ok) {
      const problem = ApiErrorSchema.parse(result)
      if (problem.code === 'NO_SESSION' && path !== 'session') onExpired()
      throw new RequestError(problem.code, problem.retryAfterSec)
    }
    return schema.parse(result)
  }
  return {
    catalog: () => request('catalog', CatalogSchema),
    me: () => request('session', AuthorSchema),
    login: (nickname) => request('session', AuthorSchema, { nickname }),
    logout: () => request('session', { parse: () => undefined }, undefined, undefined, 'DELETE'),
    parse: (input) => request('ideas/parse', InterpretationSchema, input),
    generate: (input, signal) => request('generations', DraftSchema, input, signal),
    architectureGenerate: (input, signal) =>
      request('architecture/generations', ArchitectureGenerationResultSchema, input, signal),
    architectureView: (id) =>
      request(`architecture/versions/${encodeURIComponent(id)}`, ArchitectureViewSchema),
    draft: (id) => request(`drafts/${encodeURIComponent(id)}`, DraftSchema),
    latestDraft: (gameId) => request(`games/${encodeURIComponent(gameId)}/latest-draft`, DraftSchema),
    publish: (versionId) => request('publications', PublicationSchema, { versionId }),
    feed: (cursor) =>
      request(cursor ? `feed?cursor=${encodeURIComponent(cursor)}` : 'feed', FeedSchema),
    publication: (id) => request(`publications/${encodeURIComponent(id)}`, PublicationSchema),
    library: () => request('library', LibrarySchema),
    libraryGame: (gameId) =>
      request(`library/${encodeURIComponent(gameId)}`, LibraryGameSchema),
    restore: (versionId, input) =>
      request(
        `library/versions/${encodeURIComponent(versionId)}/restore`,
        DraftSchema,
        input,
      ),
    transcribe: (audio, signal) => request('voice', TranscriptSchema, audio, signal),
  }
}
