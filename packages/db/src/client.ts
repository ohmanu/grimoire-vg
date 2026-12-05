import Database from 'better-sqlite3'
import { drizzle, type BetterSQLite3Database } from 'drizzle-orm/better-sqlite3'
import * as schema from './schema'

export type GrimoireDb = BetterSQLite3Database<typeof schema> & { $client: Database.Database }

/**
 * Migraciones SQL generadas por drizzle-kit (y alguna escrita a mano, como el índice FTS5).
 * Se empaquetan dentro del código con import.meta.glob: no hay que copiar carpetas al instalar.
 */
const migrationFiles = import.meta.glob<string>('../drizzle/*.sql', {
  query: '?raw',
  import: 'default',
  eager: true,
})

export const MIGRATIONS = Object.entries(migrationFiles)
  .map(([file, sqlText]) => ({
    name: file
      .split('/')
      .pop()!
      .replace(/\.sql$/, ''),
    sql: sqlText,
  }))
  .sort((a, b) => a.name.localeCompare(b.name))

export function migrate(sqlite: Database.Database): string[] {
  sqlite.exec(`CREATE TABLE IF NOT EXISTS __migrations (
    name TEXT PRIMARY KEY,
    applied_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
  )`)
  const done = new Set(
    sqlite
      .prepare('SELECT name FROM __migrations')
      .all()
      .map((r) => (r as { name: string }).name),
  )
  const applied: string[] = []
  const record = sqlite.prepare('INSERT INTO __migrations (name) VALUES (?)')
  for (const m of MIGRATIONS) {
    if (done.has(m.name)) continue
    sqlite.transaction(() => {
      for (const stmt of m.sql.split('--> statement-breakpoint')) {
        if (stmt.trim()) sqlite.exec(stmt)
      }
      record.run(m.name)
    })()
    applied.push(m.name)
  }
  return applied
}

export interface OpenOptions {
  /** Ruta del archivo .db, o ':memory:' para tests. */
  file: string
  readonly?: boolean
}

export function openDatabase({ file, readonly = false }: OpenOptions): GrimoireDb {
  const sqlite = new Database(file, { readonly })
  sqlite.pragma('journal_mode = WAL')
  sqlite.pragma('synchronous = NORMAL')
  sqlite.pragma('foreign_keys = ON')
  sqlite.pragma('busy_timeout = 5000')
  if (!readonly) migrate(sqlite)
  return drizzle(sqlite, { schema }) as GrimoireDb
}
