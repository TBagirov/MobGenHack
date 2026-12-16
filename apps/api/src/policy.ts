import { contentAllowed, contentIssue, type ErrorCode, type Game } from '@iskra/contracts'

export class Failure extends Error {
  constructor(
    readonly status: number,
    readonly code: ErrorCode,
    readonly retryAfterSec?: number,
  ) {
    super(code)
  }
}

export function checkContent(value: unknown) {
  if (contentIssue(value)) throw new Failure(422, 'CONTENT')
}

function visibleScene(scene: object) {
  const value = scene as {
    text: string
    hint: string
    complete?: string
    skip?: string
    choices?: { label: string; feedback: string }[]
    items?: { label: string }[]
    pieces?: { label: string }[]
    places?: { label: string }[]
  }
  return {
    text: value.text,
    hint: value.hint,
    complete: value.complete,
    skip: value.skip,
    choices: value.choices?.map(({ label, feedback }) => ({ label, feedback })),
    items: value.items?.map(({ label }) => ({ label })),
    pieces: value.pieces?.map(({ label }) => ({ label })),
    places: value.places?.map(({ label }) => ({ label })),
  }
}

/** Проверяет только видимый текст; технические id и координаты не являются контентом. */
export function gameContentAllowed(game: Game): boolean {
  if (game.schemaVersion === 3)
    return contentAllowed({
      idea: game.idea,
      title: game.title,
      intro: game.intro,
      winText: game.winText,
      npcs: game.npcs.map(({ name, lines }) => ({ name, lines })),
      objects: game.objects.map(({ label }) => ({ label })),
      quests: game.quests.map(({ text, hint }) => ({ text, hint })),
    })
  return contentAllowed({
    idea: game.idea,
    title: game.title,
    scenes: game.scenes.map(visibleScene),
    endings: game.endings,
  })
}

export function checkGameContent(game: Game) {
  if (!gameContentAllowed(game)) throw new Failure(422, 'CONTENT')
}

export function createLimiter(now: () => number) {
  const counts = new Map<string, number[]>()
  let sweep = 0
  return (key: string, max: number) => {
    const time = now()
    if (time >= sweep) {
      for (const [id, times] of counts)
        if (times[times.length - 1] <= time - 60000) counts.delete(id)
      sweep = time + 60000
    }
    const calls = (counts.get(key) ?? []).filter((n) => n > time - 60000)
    if (calls.length >= max)
      throw new Failure(429, 'LIMIT', Math.ceil((calls[0] + 60000 - time) / 1000))
    counts.set(key, [...calls, time])
  }
}
