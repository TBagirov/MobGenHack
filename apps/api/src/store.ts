import { migrate } from './migrations'
import Database from 'better-sqlite3'
import { randomUUID, createHash } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import {
  type ArchitectureGenerationResult,
  type ArchitecturePackage,
  type ArchitectureView,
  type Author,
  type Draft,
  type Publication,
  type Feed,
  type Library,
  type LibraryGame,
  type LibraryGameSummary,
  type LibraryRevision,
  GameSchema,
  ArchitecturePackageSchema,
  ArchitectureViewSchema,
  PublicationSchema,
  CardSchema,
  LibrarySchema,
  LibraryGameSchema,
} from '@iskra/contracts'
import { checkGameContent, Failure } from './policy'

export const digest = (text: string) => createHash('sha256').update(text).digest('hex')
const missing = () => new Failure(404, 'NOT_FOUND')
const conflict = () => new Failure(409, 'CONFLICT')
export function openStore(path: string) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true })
  const db = new Database(path)
  db.pragma('foreign_keys=ON')
  db.pragma('journal_mode=WAL')
  try {
    migrate(db)
  } catch (err) {
    db.close()
    throw err
  }
  function current(gameId: string) {
    return (
      (
        db.prepare('SELECT max(revision) AS latest FROM versions WHERE gameId=?').get(gameId) as {
          latest: number | null
        }
      ).latest ?? 0
    )
  }
  function parseGame(body: string): Draft['game'] {
    let game: Draft['game']
    try {
      game = GameSchema.parse(JSON.parse(body))
    } catch {
      throw new Failure(500, 'INTERNAL')
    }
    checkGameContent(game)
    return game
  }
  function draft(author: string, id: string): Draft {
    const row = db
      .prepare(
        'SELECT versions.id AS versionId,gameId,revision,source,body FROM versions JOIN games ON games.id=versions.gameId WHERE games.author=? AND versions.id=?',
      )
      .get(author, id) as (Omit<Draft, 'game'> & { body: string }) | undefined
    if (!row) throw missing()
    const { body, ...fields } = row
    return { ...fields, game: parseGame(body) }
  }
  function replayVersion(author: string, key: string, hash: string) {
    const row = db
      .prepare('SELECT hash,version FROM requests WHERE author=? AND key=?')
      .get(author, key) as { hash: string; version: string } | undefined
    if (!row) return
    if (row.hash !== hash) throw conflict()
    return row.version
  }
  function replay(author: string, key: string, hash: string) {
    const version = replayVersion(author, key, hash)
    return version ? draft(author, version) : undefined
  }
  function parseArchitecture(value: unknown): ArchitecturePackage {
    try {
      return ArchitecturePackageSchema.parse(typeof value === 'string' ? JSON.parse(value) : value)
    } catch {
      throw new Failure(500, 'INTERNAL')
    }
  }
  function viewFor(
    packageValue: ArchitecturePackage,
    versionId: string,
    revision: number,
  ): ArchitectureView {
    return ArchitectureViewSchema.parse({
      schemaVersion: 'architecture-view/v1',
      versionId,
      revision,
      model: packageValue.model,
      catalog: packageValue.catalog,
      plan: packageValue.plan,
      report: packageValue.report,
      digests: {
        plan: packageValue.digests.plan,
        content: packageValue.digests.content,
        game: packageValue.digests.game,
      },
    })
  }
  function architectureVersion(author: string, versionId: string): ArchitectureView {
    const row = db
      .prepare(
        'SELECT versions.id AS versionId,versions.revision,architectures.body FROM architectures JOIN versions ON versions.id=architectures.versionId JOIN games ON games.id=versions.gameId WHERE games.author=? AND versions.id=?',
      )
      .get(author, versionId) as { versionId: string; revision: number; body: string } | undefined
    if (!row) throw missing()
    return viewFor(parseArchitecture(row.body), row.versionId, row.revision)
  }
  function architectureReplay(
    author: string,
    key: string,
    hash: string,
  ): ArchitectureGenerationResult | undefined {
    const version = replayVersion(author, key, hash)
    if (!version) return
    return { draft: draft(author, version), architecture: architectureVersion(author, version) }
  }
  function latestDraft(author: string, gameId: string): Draft {
    const row = db
      .prepare(
        'SELECT versions.id AS versionId FROM versions JOIN games ON games.id=versions.gameId WHERE games.author=? AND games.id=? ORDER BY versions.revision DESC LIMIT 1',
      )
      .get(author, gameId) as { versionId: string } | undefined
    if (!row) throw missing()
    return draft(author, row.versionId)
  }
  function decode(row: unknown) {
    if (!row) throw missing()
    return PublicationSchema.parse(JSON.parse((row as { body: string }).body))
  }
  return {
    close: () => db.close(),
    login: db.transaction((a: Author, hash: string, now: number) => {
      db.prepare('DELETE FROM sessions WHERE expires<=?').run(now)
      db.prepare('INSERT INTO authors VALUES (?,?)').run(a.id, a.nickname)
      db.prepare('INSERT INTO sessions VALUES (?,?,?)').run(hash, a.id, now + 604800000)
    }),
    session(hash: string, now: number) {
      return db
        .prepare(
          'SELECT id,nickname FROM authors JOIN sessions ON authors.id=sessions.author WHERE hash=? AND expires>?',
        )
        .get(hash, now) as Author | undefined
    },
    logout(hash: string) {
      db.prepare('DELETE FROM sessions WHERE hash=?').run(hash)
    },
    draft,
    latestDraft,
    replay,
    architectureReplay,
    architectureVersion,
    library(author: string): Library {
      const rows = db
        .prepare(
          `WITH ranked AS (
             SELECT gameId, revision, body,
                    ROW_NUMBER() OVER (PARTITION BY gameId ORDER BY revision DESC) AS place,
                    COUNT(*) OVER (PARTITION BY gameId) AS revisionCount
             FROM versions
           )
           SELECT games.id AS gameId, ranked.body, ranked.revision AS latestRevision,
                  ranked.revisionCount
           FROM games
           JOIN ranked ON ranked.gameId=games.id AND ranked.place=1
           WHERE games.author=?`,
        )
        .all(author) as {
        gameId: string
        body: string
        latestRevision: number
        revisionCount: number
      }[]
      const items: LibraryGameSummary[] = rows.map((row) => {
        const game = parseGame(row.body)
        return {
          gameId: row.gameId,
          title: game.title,
          art: game.art,
          hero: game.idea.hero,
          latestRevision: row.latestRevision,
          revisionCount: row.revisionCount,
        }
      })
      items.sort((a, b) => a.title.localeCompare(b.title, 'ru') || a.gameId.localeCompare(b.gameId))
      return LibrarySchema.parse({ items })
    },
    libraryGame(author: string, gameId: string): LibraryGame {
      const rows = db
        .prepare(
          `SELECT versions.id AS versionId, versions.revision, versions.source, versions.body,
                  publications.id AS publicationId, publications.publishedAt
           FROM versions
           JOIN games ON games.id=versions.gameId
           LEFT JOIN publications ON publications.version=versions.id
           WHERE games.author=? AND versions.gameId=?
           ORDER BY versions.revision DESC`,
        )
        .all(author, gameId) as {
        versionId: string
        revision: number
        source: string
        body: string
        publicationId: string | null
        publishedAt: string | null
      }[]
      if (!rows.length) throw missing()
      const revisions: LibraryRevision[] = rows.map((row) => {
        const game = parseGame(row.body)
        return {
          versionId: row.versionId,
          revision: row.revision,
          title: game.title,
          schemaVersion: game.schemaVersion,
          source: row.source as LibraryRevision['source'],
          publication:
            row.publicationId && row.publishedAt
              ? { publicationId: row.publicationId, publishedAt: row.publishedAt }
              : null,
        }
      })
      const latest = rows[0]
      const game = parseGame(latest.body)
      return LibraryGameSchema.parse({
        gameId,
        title: game.title,
        art: game.art,
        hero: game.idea.hero,
        latestRevision: latest.revision,
        revisionCount: revisions.length,
        revisions,
      })
    },
    restore: db.transaction(
      (author: string, key: string, hash: string, versionId: string, expectedLatestRevision: number) => {
        const existing = replay(author, key, hash)
        if (existing) return existing
        const target = draft(author, versionId)
        const sidecar = db
          .prepare('SELECT body FROM architectures WHERE versionId=?')
          .get(versionId) as { body: string } | undefined
        const latest = current(target.gameId)
        if (latest !== expectedLatestRevision || target.revision === latest) throw conflict()
        const restored: Draft = {
          ...target,
          versionId: randomUUID(),
          revision: latest + 1,
        }
        db.prepare('INSERT INTO versions VALUES (?,?,?,?,?)').run(
          restored.versionId,
          restored.gameId,
          restored.revision,
          restored.source,
          JSON.stringify(restored.game),
        )
        if (sidecar)
          db.prepare('INSERT INTO architectures VALUES (?,?)').run(
            restored.versionId,
            sidecar.body,
          )
        db.prepare('INSERT INTO requests VALUES (?,?,?,?)').run(
          author,
          key,
          hash,
          restored.versionId,
        )
        return restored
      },
    ),
    save: db.transaction((author: string, key: string, hash: string, d: Draft) => {
      const existing = replay(author, key, hash)
      if (existing) return existing
      if (current(d.gameId) !== d.revision - 1) throw conflict()
      if (d.revision === 1) db.prepare('INSERT INTO games VALUES (?,?)').run(d.gameId, author)
      db.prepare('INSERT INTO versions VALUES (?,?,?,?,?)').run(
        d.versionId,
        d.gameId,
        d.revision,
        d.source,
        JSON.stringify(d.game),
      )
      db.prepare('INSERT INTO requests VALUES (?,?,?,?)').run(author, key, hash, d.versionId)
      return d
    }),
    saveArchitecture: db.transaction(
      (
        author: string,
        key: string,
        hash: string,
        d: Draft,
        value: ArchitecturePackage,
      ): ArchitectureGenerationResult => {
        const existing = architectureReplay(author, key, hash)
        if (existing) return existing
        if (d.game.schemaVersion !== 3) throw new Failure(500, 'INTERNAL')
        const packageValue = parseArchitecture(value)
        if (current(d.gameId) !== d.revision - 1) throw conflict()
        if (d.revision === 1) db.prepare('INSERT INTO games VALUES (?,?)').run(d.gameId, author)
        db.prepare('INSERT INTO versions VALUES (?,?,?,?,?)').run(
          d.versionId,
          d.gameId,
          d.revision,
          d.source,
          JSON.stringify(d.game),
        )
        db.prepare('INSERT INTO architectures VALUES (?,?)').run(
          d.versionId,
          JSON.stringify(packageValue),
        )
        db.prepare('INSERT INTO requests VALUES (?,?,?,?)').run(author, key, hash, d.versionId)
        return { draft: d, architecture: viewFor(packageValue, d.versionId, d.revision) }
      },
    ),
    publish: db.transaction((author: Author, version: string, now: number): Publication => {
      const { game, revision } = draft(author.id, version)
      const existing = db.prepare('SELECT body FROM publications WHERE version=?').get(version)
      if (existing) return decode(existing)
      const snapshot = PublicationSchema.parse({
        game,
        revision,
        nickname: author.nickname,
        title: game.title,
        hero: game.idea.hero,
        art: game.art,
        publicationId: randomUUID(),
        publishedAt: new Date(now).toISOString(),
      })
      db.prepare('INSERT INTO publications VALUES (?,?,?,?)').run(
        snapshot.publicationId,
        version,
        JSON.stringify(snapshot),
        snapshot.publishedAt,
      )
      return snapshot
    }),
    publication(id: string) {
      return decode(db.prepare('SELECT body FROM publications WHERE id=?').get(id))
    },
    feed(cursor?: string): Feed {
      const anchor = cursor
        ? (db.prepare('SELECT publishedAt FROM publications WHERE id=?').get(cursor) as
            | { publishedAt: string }
            | undefined)
        : undefined
      if (cursor && !anchor) throw new Failure(400, 'INVALID')
      const rows = db
        .prepare(
          'SELECT body FROM publications WHERE (publishedAt,id)<(?,?) ORDER BY publishedAt DESC,id DESC LIMIT 21',
        )
        .all(anchor?.publishedAt ?? 'Z', cursor ?? '')
      const items = rows.slice(0, 20).map((row) => CardSchema.parse(stripGame(decode(row))))
      return { items, nextCursor: rows.length > 20 ? items[19].publicationId : null }
    },
  }
}
function stripGame({ game: _game, ...card }: Publication) {
  return card
}
