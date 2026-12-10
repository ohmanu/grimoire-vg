import { open, readFile, type FileHandle } from 'node:fs/promises'
import { crc32 } from 'node:zlib'

/**
 * ZIP mínimo, sin comprimir (las imágenes ya son JPEG y la BBDD pesa poco): lo justo para que un
 * archivo .grimoire se pueda abrir con cualquier programa de ZIP y para leerlo de vuelta sin
 * dependencias. Sin ZIP64: hasta 4 GB y 65 535 archivos.
 */

export interface ZipSource {
  /** Ruta dentro del ZIP, con «/». */
  name: string
  /** Contenido en memoria o ruta de un archivo local. */
  data: Uint8Array | { path: string }
}

export interface ZipEntry {
  name: string
  size: number
  crc: number
  /** Dónde empiezan los datos dentro del archivo. */
  offset: number
}

const LIMIT = 0xffff_ffff
const MAX_ENTRIES = 0xffff

/** Fecha y hora en formato DOS. */
function dosTime(d: Date): { time: number; date: number } {
  return {
    time: (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2),
    date: (Math.max(0, d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(),
  }
}

export async function writeZip(path: string, sources: readonly ZipSource[]): Promise<number> {
  if (sources.length > MAX_ENTRIES) throw new Error('Demasiados archivos para un ZIP')
  const fh = await open(path, 'w')
  const central: Buffer[] = []
  const { time, date } = dosTime(new Date())
  let pos = 0
  const write = async (b: Uint8Array) => {
    await fh.write(b)
    pos += b.length
  }
  try {
    for (const s of sources) {
      const data = s.data instanceof Uint8Array ? s.data : await readFile(s.data.path)
      const name = Buffer.from(s.name, 'utf8')
      const crc = crc32(data)
      if (pos + data.length + 30 + name.length > LIMIT)
        throw new Error('La copia pasa de 4 GB: no cabe en un .grimoire')
      const head = Buffer.alloc(30)
      head.writeUInt32LE(0x04034b50, 0)
      head.writeUInt16LE(20, 4) // versión necesaria
      head.writeUInt16LE(0x0800, 6) // nombres en UTF-8
      head.writeUInt16LE(0, 8) // sin comprimir
      head.writeUInt16LE(time, 10)
      head.writeUInt16LE(date, 12)
      head.writeUInt32LE(crc, 14)
      head.writeUInt32LE(data.length, 18)
      head.writeUInt32LE(data.length, 22)
      head.writeUInt16LE(name.length, 26)
      head.writeUInt16LE(0, 28)
      const offset = pos
      await write(head)
      await write(name)
      await write(data)

      const c = Buffer.alloc(46)
      c.writeUInt32LE(0x02014b50, 0)
      c.writeUInt16LE(20, 4)
      c.writeUInt16LE(20, 6)
      c.writeUInt16LE(0x0800, 8)
      c.writeUInt16LE(0, 10)
      c.writeUInt16LE(time, 12)
      c.writeUInt16LE(date, 14)
      c.writeUInt32LE(crc, 16)
      c.writeUInt32LE(data.length, 20)
      c.writeUInt32LE(data.length, 24)
      c.writeUInt16LE(name.length, 28)
      c.writeUInt32LE(offset, 42)
      central.push(c, name)
    }
    const dir = Buffer.concat(central)
    const dirOffset = pos
    await write(dir)
    const end = Buffer.alloc(22)
    end.writeUInt32LE(0x06054b50, 0)
    end.writeUInt16LE(sources.length, 8)
    end.writeUInt16LE(sources.length, 10)
    end.writeUInt32LE(dir.length, 12)
    end.writeUInt32LE(dirOffset, 16)
    await write(end)
    return pos
  } finally {
    await fh.close()
  }
}

/** Lista lo que hay dentro de un ZIP (solo los sin comprimir que escribe writeZip). */
export async function readZipIndex(path: string): Promise<ZipEntry[]> {
  const fh = await open(path, 'r')
  try {
    const { size } = await fh.stat()
    const tailLen = Math.min(size, 22 + 0xffff)
    const tail = Buffer.alloc(tailLen)
    await fh.read(tail, 0, tailLen, size - tailLen)
    let at = -1
    for (let i = tailLen - 22; i >= 0; i--)
      if (tail.readUInt32LE(i) === 0x06054b50) {
        at = i
        break
      }
    if (at < 0) throw new Error('No es un archivo ZIP')
    const count = tail.readUInt16LE(at + 10)
    const dirSize = tail.readUInt32LE(at + 12)
    const dirOffset = tail.readUInt32LE(at + 16)
    if (dirOffset + dirSize > size) throw new Error('El archivo está cortado')
    const dir = Buffer.alloc(dirSize)
    await fh.read(dir, 0, dirSize, dirOffset)
    const out: ZipEntry[] = []
    let p = 0
    for (let n = 0; n < count; n++) {
      if (dir.readUInt32LE(p) !== 0x02014b50) throw new Error('Índice del ZIP dañado')
      const method = dir.readUInt16LE(p + 10)
      const crc = dir.readUInt32LE(p + 16)
      const packed = dir.readUInt32LE(p + 20)
      const len = dir.readUInt32LE(p + 24)
      const nameLen = dir.readUInt16LE(p + 28)
      const extra = dir.readUInt16LE(p + 30)
      const comment = dir.readUInt16LE(p + 32)
      const local = dir.readUInt32LE(p + 42)
      const name = dir.toString('utf8', p + 46, p + 46 + nameLen)
      if (method !== 0 || packed !== len)
        throw new Error(`«${name}» está comprimido: este archivo no lo ha hecho Grimoire.vg`)
      const lh = Buffer.alloc(30)
      await fh.read(lh, 0, 30, local)
      if (lh.readUInt32LE(0) !== 0x04034b50) throw new Error('ZIP dañado')
      const offset = local + 30 + lh.readUInt16LE(26) + lh.readUInt16LE(28)
      if (offset + len > size) throw new Error('El archivo está cortado')
      out.push({ name, size: len, crc, offset })
      p += 46 + nameLen + extra + comment
    }
    return out
  } finally {
    await fh.close()
  }
}

/** Lee una entrada y comprueba su CRC. */
export async function readZipEntry(fh: FileHandle, e: ZipEntry): Promise<Buffer> {
  const b = Buffer.alloc(e.size)
  if (e.size) await fh.read(b, 0, e.size, e.offset)
  if (crc32(b) >>> 0 !== e.crc >>> 0) throw new Error(`«${e.name}» está dañado`)
  return b
}
