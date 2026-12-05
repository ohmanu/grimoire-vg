import { randomBytes } from 'node:crypto'
import { readdir, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { DomainError, TEMP_IMAGE } from '@grimoire/core'

export type Fetch = typeof fetch

const TIMEOUT_MS = 15_000
const MAX_IMAGE_BYTES = 15 * 1024 * 1024

/** Hosts desde los que se aceptan imágenes: nada de descargar de cualquier URL. */
const IMAGE_HOSTS = [/^images\.igdb\.com$/, /^([a-z0-9-]+\.)?screenscraper\.fr$/]
export const isImageHost = (url: string) => {
  try {
    const u = new URL(url)
    return u.protocol === 'https:' && IMAGE_HOSTS.some((h) => h.test(u.hostname))
  } catch {
    return false
  }
}

/** Error de red legible para la interfaz. */
export function networkError(source: string, err: unknown): DomainError {
  if (err instanceof DomainError) return err
  const name = err instanceof Error ? err.name : ''
  if (name === 'TimeoutError' || name === 'AbortError')
    return new DomainError('unavailable', `${source} no responde. Prueba de nuevo en un momento.`)
  return new DomainError('unavailable', `No se pudo conectar con ${source}. ¿Hay conexión?`)
}

export async function request(
  f: Fetch,
  source: string,
  url: string,
  init: RequestInit = {},
): Promise<Response> {
  try {
    return await f(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) })
  } catch (err) {
    throw networkError(source, err)
  }
}

export interface TempStore {
  /** Guarda bytes de imagen y devuelve el nombre temporal (hex + extensión). */
  save(bytes: Uint8Array, ext: 'jpg' | 'png' | 'webp'): Promise<string>
  resolve(name: string): string | undefined
  remove(name: string): Promise<void>
  clear(): Promise<void>
}

/** Carpeta temporal para las imágenes descargadas que aún no se han guardado en un ejemplar. */
export function createTempStore(dir: string): TempStore {
  const resolve = (name: string) => (TEMP_IMAGE.test(name) ? join(dir, name) : undefined)
  return {
    resolve,
    async save(bytes, ext) {
      const name = `${randomBytes(12).toString('hex')}.${ext}`
      await writeFile(join(dir, name), bytes)
      return name
    },
    async remove(name) {
      const p = resolve(name)
      if (p) await unlink(p).catch(() => undefined)
    },
    async clear() {
      const names = await readdir(dir).catch(() => [] as string[])
      await Promise.all(
        names.filter((n) => TEMP_IMAGE.test(n)).map((n) => unlink(join(dir, n)).catch(() => {})),
      )
    },
  }
}

const EXT_OF: Record<string, 'jpg' | 'png' | 'webp'> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
}

/** Descarga una imagen de un host permitido a la carpeta temporal. */
export async function downloadImage(
  f: Fetch,
  temp: TempStore,
  source: string,
  url: string,
): Promise<string> {
  if (!isImageHost(url)) throw new DomainError('invalid', 'Origen de imagen no permitido')
  const res = await request(f, source, url)
  if (!res.ok)
    throw new DomainError('unavailable', `${source}: imagen no disponible (${res.status})`)
  if (res.url && !isImageHost(res.url))
    throw new DomainError('invalid', 'La imagen redirige a un origen no permitido')
  const type = (res.headers.get('content-type') ?? '').split(';')[0]!.trim().toLowerCase()
  const ext = EXT_OF[type] ?? (/\.png(\?|$)/i.test(url) ? 'png' : 'jpg')
  const buf = new Uint8Array(await res.arrayBuffer())
  if (buf.byteLength === 0 || buf.byteLength > MAX_IMAGE_BYTES)
    throw new DomainError('invalid', `${source}: imagen vacía o demasiado grande`)
  return temp.save(buf, ext)
}
