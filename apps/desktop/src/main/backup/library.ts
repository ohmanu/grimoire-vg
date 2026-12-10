import { randomBytes } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, open, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { z } from 'zod'
import { DomainError } from '@grimoire/core'
import { allMediaFiles, openDatabase, type GrimoireDb } from '@grimoire/db'
import { MEDIA_FILE, thumbName } from '../media-names'
import { readZipEntry, readZipIndex, writeZip, type ZipSource } from './zip'

/**
 * Archivos .grimoire: la biblioteca entera en un ZIP (grimoire.db + media/ + manifest.json), para
 * llevarla a otro equipo o guardarla como copia. Las claves de las conexiones no van dentro: se
 * guardan cifradas por Windows en cada equipo.
 */

export const ManifestSchema = z.object({
  format: z.literal('grimoire.vg'),
  version: z.literal(1),
  app: z.string().max(40),
  createdAt: z.string().max(40),
  items: z.number().int().min(0),
  media: z.number().int().min(0),
})
export type Manifest = z.infer<typeof ManifestSchema>

const DB_NAME = 'grimoire.db'
const MEDIA_ENTRY = /^media\/([a-f0-9]{24}(?:-t)?\.jpg)$/

const countItems = (sqlite: GrimoireDb['$client']) =>
  (sqlite.prepare('SELECT count(*) AS n FROM items').get() as { n: number }).n

export interface ExportOptions {
  db: GrimoireDb
  mediaDir: string
  /** Archivo .grimoire que se escribe. */
  out: string
  appVersion: string
  /** Carpeta para la copia temporal de la BBDD. */
  tmpDir: string
}

/** Escribe la biblioteca en un .grimoire. Se escribe aparte y se renombra al final: nunca queda a medias. */
export async function exportLibrary(
  o: ExportOptions,
): Promise<{ bytes: number; manifest: Manifest }> {
  await mkdir(o.tmpDir, { recursive: true })
  await mkdir(dirname(o.out), { recursive: true })
  const snap = join(o.tmpDir, `export-${randomBytes(6).toString('hex')}.db`)
  const part = `${o.out}.part`
  try {
    // Copia coherente de la BBDD aunque la app la esté usando.
    await o.db.$client.backup(snap)
    const files = [...allMediaFiles(o.db)].flatMap((f) => [f, thumbName(f)])
    const present = files.filter((f) => MEDIA_FILE.test(f) && existsSync(join(o.mediaDir, f)))
    const manifest: Manifest = {
      format: 'grimoire.vg',
      version: 1,
      app: o.appVersion,
      createdAt: new Date().toISOString(),
      items: countItems(o.db.$client),
      media: present.filter((f) => !f.endsWith('-t.jpg')).length,
    }
    const sources: ZipSource[] = [
      { name: 'manifest.json', data: Buffer.from(JSON.stringify(manifest, null, 2)) },
      { name: DB_NAME, data: { path: snap } },
      ...present.map((f) => ({ name: `media/${f}`, data: { path: join(o.mediaDir, f) } })),
    ]
    const bytes = await writeZip(part, sources)
    await rename(part, o.out)
    return { bytes, manifest }
  } catch (err) {
    await rm(part, { force: true })
    throw err
  } finally {
    await rm(snap, { force: true })
  }
}

/** Lee el manifiesto de un .grimoire sin abrir nada más. */
export async function inspectArchive(path: string): Promise<{ manifest: Manifest; bytes: number }> {
  let index
  try {
    index = await readZipIndex(path)
  } catch {
    throw new DomainError('invalid', 'Este archivo no es una copia de Grimoire.vg')
  }
  const man = index.find((e) => e.name === 'manifest.json')
  if (!man || !index.some((e) => e.name === DB_NAME))
    throw new DomainError('invalid', 'Este archivo no es una copia de Grimoire.vg')
  const fh = await open(path, 'r')
  try {
    const raw = (await readZipEntry(fh, man)).toString('utf8')
    const r = ManifestSchema.safeParse(JSON.parse(raw))
    if (!r.success)
      throw new DomainError(
        'invalid',
        'La copia es de una versión de Grimoire.vg que no se reconoce',
      )
    return { manifest: r.data, bytes: (await stat(path)).size }
  } catch (err) {
    if (err instanceof DomainError) throw err
    throw new DomainError('invalid', 'La copia está dañada')
  } finally {
    await fh.close()
  }
}

/**
 * Saca un .grimoire a una carpeta nueva y comprueba que la BBDD está sana. Solo se escriben
 * grimoire.db y las imágenes con nombre válido: nada fuera de la carpeta.
 */
export async function extractArchive(path: string, dest: string): Promise<Manifest> {
  const { manifest } = await inspectArchive(path)
  await rm(dest, { recursive: true, force: true })
  await mkdir(join(dest, 'media'), { recursive: true })
  const index = await readZipIndex(path)
  const fh = await open(path, 'r')
  try {
    for (const e of index) {
      const m = MEDIA_ENTRY.exec(e.name)
      const target =
        e.name === DB_NAME ? join(dest, DB_NAME) : m ? join(dest, 'media', m[1]!) : null
      if (target) await writeFile(target, await readZipEntry(fh, e))
    }
  } catch (err) {
    await rm(dest, { recursive: true, force: true })
    throw new DomainError('invalid', `La copia está dañada: ${(err as Error).message}`)
  } finally {
    await fh.close()
  }
  let sqlite: GrimoireDb['$client'] | undefined
  try {
    // Sin la cabecera de SQLite ni se abre: un archivo cualquiera dejaría el handle bloqueado.
    const head = await readFile(join(dest, DB_NAME)).then((b) =>
      b.subarray(0, 16).toString('latin1'),
    )
    if (head !== 'SQLite format 3\0') throw new Error('no es SQLite')
    sqlite = openDatabase({ file: join(dest, DB_NAME), readonly: true }).$client
    const ok = sqlite.pragma('integrity_check', { simple: true })
    if (ok !== 'ok') throw new Error(String(ok))
    countItems(sqlite)
  } catch {
    sqlite?.close()
    await rm(dest, { recursive: true, force: true })
    throw new DomainError('invalid', 'La base de datos de la copia está dañada')
  }
  sqlite.close()
  return manifest
}

/**
 * Pone una carpeta ya sacada en el lugar de la de datos. La de antes no se borra: queda al lado
 * como «data-antes-AAAAMMDD-HHMM» (y solo se guardan las dos últimas). La BBDD tiene que estar cerrada.
 */
export async function swapDataDir(
  dataDir: string,
  staged: string,
  now = new Date(),
): Promise<string> {
  const old = `${dataDir}-antes-${stamp(now)}`
  if (existsSync(dataDir)) await rename(dataDir, old)
  await rename(staged, dataDir)
  const parent = dirname(dataDir)
  const prefix = `${basename(dataDir)}-antes-`
  const olds = (await readdir(parent)).filter((n) => n.startsWith(prefix)).sort()
  for (const n of olds.slice(0, -2)) await rm(join(parent, n), { recursive: true, force: true })
  return old
}

const pad = (n: number) => String(n).padStart(2, '0')
/** AAAAMMDD-HHMM en hora local. */
export const stamp = (d: Date) =>
  `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`
