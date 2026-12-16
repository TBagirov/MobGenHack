import type Database from 'better-sqlite3'

export function migrate(db: Database.Database) {
  const version = db.pragma('user_version', { simple: true })
  if (version !== 0 && version !== 1) throw new Error('Неизвестная версия базы данных')
  db.transaction(() => {
    db.exec(`
 CREATE TABLE IF NOT EXISTS authors(id TEXT PRIMARY KEY, nickname TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS sessions(hash TEXT PRIMARY KEY, author TEXT REFERENCES authors(id), expires INTEGER);
 CREATE TABLE IF NOT EXISTS games(id TEXT PRIMARY KEY, author TEXT REFERENCES authors(id));
 CREATE TABLE IF NOT EXISTS versions(id TEXT PRIMARY KEY, gameId TEXT REFERENCES games(id), revision INTEGER NOT NULL, source TEXT, body TEXT, UNIQUE(gameId,revision));
 CREATE TABLE IF NOT EXISTS requests(author TEXT REFERENCES authors(id), key TEXT, hash TEXT, version TEXT REFERENCES versions(id), PRIMARY KEY(author,key));
 CREATE TABLE IF NOT EXISTS publications(id TEXT PRIMARY KEY, version TEXT UNIQUE REFERENCES versions(id), body TEXT NOT NULL, publishedAt TEXT);
 CREATE INDEX IF NOT EXISTS timeline ON publications(publishedAt DESC,id DESC);
 CREATE TABLE IF NOT EXISTS architectures(version TEXT PRIMARY KEY REFERENCES versions(id), body TEXT NOT NULL);
 CREATE INDEX IF NOT EXISTS games_by_author ON games(author,id);
 `)

    if (version === 0) db.pragma('user_version=1')
  })()
}
