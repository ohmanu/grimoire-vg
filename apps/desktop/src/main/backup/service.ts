import { randomBytes } from 'node:crypto'
import { basename } from 'node:path'
import {
  DomainError,
  type ArchiveInfo,
  type BackupEntry,
  type BackupStatus,
  type IpcInput,
  type IpcOutput,
} from '@grimoire/core'
import type { Backups } from './backups'
import { inspectArchive, type Manifest } from './library'

/** Lo que piden los canales library:*. Sin Electron: diálogos, carpeta y reinicio llegan de fuera. */
export interface LibraryService {
  status(): Promise<BackupStatus>
  config(c: IpcInput<'library:config'>): Promise<BackupStatus>
  backupNow(): Promise<BackupEntry>
  exportTo(): Promise<IpcOutput<'library:export'>>
  open(file: string | null): Promise<ArchiveInfo | null>
  restore(token: string): Promise<null>
  reveal(): null
  /** El .grimoire con el que se abrió la app, comprobado y listo para restaurar (una sola vez). */
  incoming(): Promise<ArchiveInfo | null>
}

export function createLibraryService(o: {
  backups: Backups
  /** Escribe la biblioteca en la ruta dada. */
  write(out: string): Promise<{ bytes: number; manifest: Manifest }>
  saveDialog(defaultName: string): Promise<string | undefined>
  openDialog(): Promise<string | undefined>
  reveal(dir: string): void
  /** Sustituye la biblioteca por la copia y reinicia la app. */
  restore(path: string): Promise<void>
  /** Ruta del .grimoire recibido al abrir la app (doble clic); se consume al leerla. */
  takeIncoming?(): string | undefined
  now?: () => Date
}): LibraryService {
  const now = o.now ?? (() => new Date())
  // La interfaz nunca manda rutas: recibe un token por cada copia que se ha abierto.
  const opened = new Map<string, string>()

  const entry = (e: BackupEntry): BackupEntry => ({
    file: e.file,
    bytes: e.bytes,
    createdAt: e.createdAt,
  })
  const inspect = async (path: string): Promise<ArchiveInfo> => {
    const { manifest, bytes } = await inspectArchive(path)
    const token = randomBytes(12).toString('hex')
    opened.set(token, path)
    return {
      token,
      name: basename(path),
      bytes,
      items: manifest.items,
      media: manifest.media,
      createdAt: manifest.createdAt,
      app: manifest.app,
    }
  }
  const status = async (): Promise<BackupStatus> => ({
    ...(await o.backups.config()),
    dir: o.backups.dir,
    list: (await o.backups.list()).map(entry),
  })

  return {
    status,
    async config(c) {
      await o.backups.setConfig(c)
      return status()
    },
    async backupNow() {
      return entry(await o.backups.run())
    },
    async exportTo() {
      const d = now()
      const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
      const out = await o.saveDialog(`Grimoire ${day}.grimoire`)
      if (!out) return null
      const path = out.toLowerCase().endsWith('.grimoire') ? out : `${out}.grimoire`
      const r = await o.write(path)
      return { name: basename(path), bytes: r.bytes, items: r.manifest.items }
    },
    async open(file) {
      let path: string | undefined
      if (file == null) path = await o.openDialog()
      else path = (await o.backups.list()).find((e) => e.file === file)?.path
      if (!path) {
        if (file != null) throw new DomainError('not_found', 'Esa copia ya no está')
        return null
      }
      return inspect(path)
    },
    async incoming() {
      const path = o.takeIncoming?.()
      return path ? inspect(path) : null
    },
    async restore(token) {
      const path = opened.get(token)
      if (!path) throw new DomainError('not_found', 'Vuelve a elegir la copia')
      await o.restore(path)
      return null
    },
    reveal() {
      o.reveal(o.backups.dir)
      return null
    },
  }
}
