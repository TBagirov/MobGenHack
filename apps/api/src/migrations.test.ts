import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import Database from 'better-sqlite3'
import { afterEach, expect, it } from 'vitest'
import { migrate } from './migrations'

const temp: string[] = []

afterEach(() => {
  for (const path of temp.splice(0)) rmSync(path, { recursive: true, force: true })
})

function pathForTest() {
  const dir = mkdtempSync(join(tmpdir(), 'iskra-migrations-'))
  temp.push(dir)
  return join(dir, 'test.sqlite')
}

function hasArchitectureTable(db: Database.Database) {
  return Boolean(
    db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='architectures'").get(),
  )
}

it('создаёт схему v2 на пустой базе и повторный запуск ничего не меняет', () => {
  const db = new Database(':memory:')
  try {
    migrate(db)
    expect(db.pragma('user_version', { simple: true })).toBe(2)
    expect(hasArchitectureTable(db)).toBe(true)
    migrate(db)
    expect(db.pragma('user_version', { simple: true })).toBe(2)
  } finally {
    db.close()
  }
})

it('переводит существующую v1-базу в v2 без потери данных', () => {
  const path = pathForTest()
  const legacy = new Database(path)
  legacy.exec(`
    CREATE TABLE authors(id TEXT PRIMARY KEY, nickname TEXT NOT NULL);
    CREATE TABLE sessions(hash TEXT PRIMARY KEY, author TEXT REFERENCES authors(id), expires INTEGER);
    CREATE TABLE games(id TEXT PRIMARY KEY, author TEXT REFERENCES authors(id));
    CREATE TABLE versions(id TEXT PRIMARY KEY, gameId TEXT REFERENCES games(id), revision INTEGER NOT NULL, source TEXT, body TEXT, UNIQUE(gameId,revision));
    CREATE TABLE requests(author TEXT REFERENCES authors(id), key TEXT, hash TEXT, version TEXT REFERENCES versions(id), PRIMARY KEY(author,key));
    CREATE TABLE publications(id TEXT PRIMARY KEY, version TEXT UNIQUE REFERENCES versions(id), body TEXT NOT NULL, publishedAt TEXT);
    CREATE INDEX timeline ON publications(publishedAt DESC,id DESC);
    INSERT INTO authors VALUES ('author-1','Тихий Лис');
    INSERT INTO games VALUES ('game-1','author-1');
    INSERT INTO versions VALUES ('version-1','game-1',1,'rules','{"schemaVersion":1}');
    PRAGMA user_version=1;
  `)
  legacy.close()

  const upgraded = new Database(path)
  try {
    migrate(upgraded)
    expect(upgraded.pragma('user_version', { simple: true })).toBe(2)
    expect(hasArchitectureTable(upgraded)).toBe(true)
    expect(upgraded.prepare('SELECT id FROM versions').all()).toEqual([{ id: 'version-1' }])
  } finally {
    upgraded.close()
  }
})

it('отказывается открывать неизвестную будущую версию схемы', () => {
  const db = new Database(':memory:')
  try {
    db.pragma('user_version=3')
    expect(() => migrate(db)).toThrow('Неизвестная версия базы данных')
  } finally {
    db.close()
  }
})
