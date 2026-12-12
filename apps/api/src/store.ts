import Database from 'better-sqlite3'
import { randomUUID, createHash } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import {
  type Author,
  type Draft,
  type Publication,
  type Feed,
  GameSchema,
  PublicationSchema,
  CardSchema,
} from '@iskra/contracts'
import { checkContent, Failure } from './policy'

export const digest = (text: string) => createHash('sha256').update(text).digest('hex')
const missing = () => new Failure(404, 'NOT_FOUND')
const conflict = () => new Failure(409, 'CONFLICT')
export function openStore(path: string) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true })
  const db = new Database(path)
  db.pragma('foreign_keys=ON')
  db.pragma('journal_mode=WAL')
  db.exec(`
 CREATE TABLE IF NOT EXISTS authors(id TEXT PRIMARY KEY, nickname TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS sessions(hash TEXT PRIMARY KEY, author TEXT REFERENCES authors(id), expires INTEGER);
 CREATE TABLE IF NOT EXISTS games(id TEXT PRIMARY KEY, author TEXT REFERENCES authors(id));
 CREATE TABLE IF NOT EXISTS versions(id TEXT PRIMARY KEY, gameId TEXT REFERENCES games(id), revision INTEGER NOT NULL, source TEXT, body TEXT, UNIQUE(gameId,revision));
 CREATE TABLE IF NOT EXISTS requests(author TEXT REFERENCES authors(id), key TEXT, hash TEXT, version TEXT REFERENCES versions(id), PRIMARY KEY(author,key));
 CREATE TABLE IF NOT EXISTS publications(id TEXT PRIMARY KEY, version TEXT UNIQUE REFERENCES versions(id), body TEXT NOT NULL, publishedAt TEXT);
 CREATE INDEX IF NOT EXISTS timeline ON publications(publishedAt DESC,id DESC);
 `)
  function current(gameId: string) {
    return (
      (
        db.prepare('SELECT max(revision) AS latest FROM versions WHERE gameId=?').get(gameId) as {
          latest: number | null
        }
      ).latest ?? 0
    )
  }
  function draft(author: string, id: string): Draft {
    const row = db
      .prepare(
        'SELECT versions.id AS versionId,gameId,revision,source,body FROM versions JOIN games ON games.id=versions.gameId WHERE games.author=? AND versions.id=?',
      )
      .get(author, id) as (Omit<Draft, 'game'> & { body: string }) | undefined
    if (!row) throw missing()
    const { body, ...fields } = row
    return { ...fields, game: GameSchema.parse(JSON.parse(body)) }
  }
  function replay(author: string, key: string, hash: string) {
    const row = db
      .prepare('SELECT hash,version FROM requests WHERE author=? AND key=?')
      .get(author, key) as { hash: string; version: string } | undefined
    if (!row) return
    if (row.hash !== hash) throw conflict()
    return draft(author, row.version)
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
    replay,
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
    publish: db.transaction((author: Author, version: string, now: number): Publication => {
      const { game, revision } = draft(author.id, version)
      checkContent(game)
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
