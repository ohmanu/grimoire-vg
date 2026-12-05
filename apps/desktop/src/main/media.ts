import { createHash } from 'node:crypto'
import { readFile, readdir, stat, unlink, writeFile } from 'node:fs/promises'
import { extname, join } from 'node:path'
import { nativeImage } from 'electron'
import { DomainError } from '@grimoire/core'

/** Nombre de archivo en la carpeta media: hash del original + sufijo de miniatura. */
export const MEDIA_FILE = /^[a-f0-9]{24}(-t)?\.jpg$/
export const IMAGE_EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp']
const MAX_BYTES = 40 * 1024 * 1024
const MAX_SIDE = 2400
const THUMB_WIDTH = 480

export interface ImportedImage {
  file: string
  width: number
  height: number
}

export interface MediaStore {
  /** Copia una imagen local a la carpeta media (normalizada a JPEG) y crea su miniatura. */
  importFile(path: string): Promise<ImportedImage>
  remove(files: readonly string[]): Promise<void>
  /** Ruta absoluta de un archivo de media, o undefined si el nombre no es válido. */
  resolve(name: string): string | undefined
  /** Borra los archivos que la BBDD ya no conoce. */
  sweep(known: ReadonlySet<string>): Promise<number>
}

export const thumbName = (file: string) => file.replace(/\.jpg$/, '-t.jpg')

export function createMediaStore(dir: string): MediaStore {
  const resolve = (name: string) => (MEDIA_FILE.test(name) ? join(dir, name) : undefined)

  return {
    resolve,

    async importFile(path) {
      const ext = extname(path).slice(1).toLowerCase()
      if (!IMAGE_EXTENSIONS.includes(ext))
        throw new DomainError('unsupported', `Formato no admitido (.${ext || '?'}). Usa JPG o PNG.`)
      const info = await stat(path)
      if (!info.isFile()) throw new DomainError('invalid', 'No es un archivo')
      if (info.size > MAX_BYTES) throw new DomainError('invalid', 'La imagen pasa de 40 MB')

      const buf = await readFile(path)
      let img = nativeImage.createFromBuffer(buf)
      if (img.isEmpty())
        throw new DomainError('unsupported', 'No se pudo leer la imagen. Prueba con JPG o PNG.')
      const size = img.getSize()
      if (Math.max(size.width, size.height) > MAX_SIDE) {
        img =
          size.width >= size.height
            ? img.resize({ width: MAX_SIDE, quality: 'best' })
            : img.resize({ height: MAX_SIDE, quality: 'best' })
      }
      const { width, height } = img.getSize()
      const thumb = width > THUMB_WIDTH ? img.resize({ width: THUMB_WIDTH, quality: 'best' }) : img

      const file = `${createHash('sha256').update(buf).digest('hex').slice(0, 24)}.jpg`
      await writeFile(join(dir, file), img.toJPEG(90))
      await writeFile(join(dir, thumbName(file)), thumb.toJPEG(82))
      return { file, width, height }
    },

    async remove(files) {
      await Promise.all(
        files.flatMap((f) =>
          [f, thumbName(f)].map(async (name) => {
            const p = resolve(name)
            if (p) await unlink(p).catch(() => undefined)
          }),
        ),
      )
    },

    async sweep(known) {
      const names = await readdir(dir).catch(() => [] as string[])
      const stale = names.filter(
        (n) => MEDIA_FILE.test(n) && !known.has(n.replace(/-t\.jpg$/, '.jpg')),
      )
      await Promise.all(stale.map((n) => unlink(join(dir, n)).catch(() => undefined)))
      return stale.length
    },
  }
}
