import { mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { z } from 'zod'
import { stamp } from './library'

/**
 * Copias automáticas: un .grimoire al día como mucho, en una carpeta fuera de la de datos (si se
 * estropea o se borra la biblioteca, las copias siguen ahí). Se guardan las últimas `keep`.
 */

export const BackupConfigSchema = z.object({
  auto: z.boolean().default(true),
  keep: z.number().int().min(1).max(60).default(7),
})
export type BackupConfig = z.infer<typeof BackupConfigSchema>

export interface BackupEntry {
  file: string
  path: string
  bytes: number
  createdAt: string
}

const NAME = /^grimoire-(\d{8}-\d{4})(?:-\d+)?\.grimoire$/
/** Pasado este tiempo desde la última, toca otra. */
const EVERY_MS = 20 * 60 * 60 * 1000

export interface Backups {
  dir: string
  config(): Promise<BackupConfig>
  setConfig(c: BackupConfig): Promise<BackupConfig>
  list(): Promise<BackupEntry[]>
  /** Hace una copia ahora y borra las que sobran. */
  run(): Promise<BackupEntry>
  /** Hace una copia solo si la última es de hace casi un día (o no hay ninguna) y están activadas. */
  runIfDue(now?: Date): Promise<BackupEntry | null>
}

export function createBackups(o: {
  dir: string
  configFile: string
  /** Escribe la biblioteca en la ruta dada (exportLibrary). */
  write: (out: string) => Promise<unknown>
  now?: () => Date
}): Backups {
  const now = o.now ?? (() => new Date())
  let running: Promise<BackupEntry> | null = null

  const config = async () => {
    const raw = await readFile(o.configFile, 'utf8').catch(() => '{}')
    let parsed: unknown
    try {
      parsed = JSON.parse(raw)
    } catch {
      parsed = {}
    }
    const r = BackupConfigSchema.safeParse(parsed)
    return r.success ? r.data : BackupConfigSchema.parse({})
  }

  const list = async (): Promise<BackupEntry[]> => {
    const names = await readdir(o.dir).catch(() => [] as string[])
    const out: BackupEntry[] = []
    for (const file of names) {
      if (!NAME.test(file)) continue
      const s = await stat(join(o.dir, file)).catch(() => null)
      if (s?.isFile())
        out.push({ file, path: join(o.dir, file), bytes: s.size, createdAt: s.mtime.toISOString() })
    }
    return out.sort((a, b) => b.file.localeCompare(a.file))
  }

  const prune = async (keep: number) => {
    for (const e of (await list()).slice(keep)) await rm(e.path, { force: true })
  }

  const run = () => {
    running ??= (async () => {
      try {
        await mkdir(o.dir, { recursive: true })
        const base = `grimoire-${stamp(now())}`
        const taken = new Set((await list()).map((e) => e.file))
        let file = `${base}.grimoire`
        for (let n = 2; taken.has(file); n++) file = `${base}-${n}.grimoire`
        await o.write(join(o.dir, file))
        await prune((await config()).keep)
        const s = await stat(join(o.dir, file))
        return {
          file,
          path: join(o.dir, file),
          bytes: s.size,
          createdAt: s.mtime.toISOString(),
        }
      } finally {
        running = null
      }
    })()
    return running
  }

  return {
    dir: o.dir,
    config,
    async setConfig(c) {
      const v = BackupConfigSchema.parse(c)
      await mkdir(o.dir, { recursive: true })
      await writeFile(o.configFile, JSON.stringify(v, null, 2))
      await prune(v.keep)
      return v
    },
    list,
    run,
    async runIfDue(at = now()) {
      if (!(await config()).auto) return null
      const last = (await list())[0]
      if (last && at.getTime() - Date.parse(last.createdAt) < EVERY_MS) return null
      return run()
    },
  }
}
