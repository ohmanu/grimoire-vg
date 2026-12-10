import { existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { addMedia, listItems, openDatabase, seedSample } from '@grimoire/db'
import { createBackups } from './backups'
import { createLibraryService } from './service'
import { exportLibrary, extractArchive, inspectArchive, swapDataDir } from './library'
import { readZipIndex, writeZip } from './zip'

const tmp = () => mkdtempSync(join(tmpdir(), 'grm-bak-'))
const FILE = 'a'.repeat(24) + '.jpg'
const THUMB = 'a'.repeat(24) + '-t.jpg'

/** Una biblioteca de verdad en disco: BBDD con la colección de ejemplo y una portada. */
async function library() {
  const root = tmp()
  const dataDir = join(root, 'data')
  await mkdir(join(dataDir, 'media'), { recursive: true })
  const db = openDatabase({ file: join(dataDir, 'grimoire.db') })
  seedSample(db)
  const [first] = listItems(db, { sort: 'registry' })
  writeFileSync(join(dataDir, 'media', FILE), 'portada')
  writeFileSync(join(dataDir, 'media', THUMB), 'mini')
  writeFileSync(join(dataDir, 'media', 'b'.repeat(24) + '.jpg'), 'huérfana')
  addMedia(db, { itemId: first!.id, kind: 'front', file: FILE, width: 10, height: 10 })
  return { root, dataDir, db, count: listItems(db, {}).length }
}

describe('zip', () => {
  it('escribe y lee de vuelta, con nombres UTF-8', async () => {
    const dir = tmp()
    const out = join(dir, 'x.zip')
    writeFileSync(join(dir, 'f.txt'), 'desde disco')
    await writeZip(out, [
      { name: 'año.txt', data: Buffer.from('ñ') },
      { name: 'sub/f.txt', data: { path: join(dir, 'f.txt') } },
      { name: 'vacío', data: Buffer.alloc(0) },
    ])
    const index = await readZipIndex(out)
    expect(index.map((e) => [e.name, e.size])).toEqual([
      ['año.txt', 2],
      ['sub/f.txt', 11],
      ['vacío', 0],
    ])
  })

  it('rechaza lo que no es un ZIP', async () => {
    const dir = tmp()
    writeFileSync(join(dir, 'no.zip'), 'hola')
    await expect(readZipIndex(join(dir, 'no.zip'))).rejects.toThrow(/ZIP/)
  })
})

describe('archivos .grimoire', () => {
  it('exporta la BBDD y solo las imágenes que usa, y se restaura igual', async () => {
    const lib = await library()
    const out = join(lib.root, 'copia.grimoire')
    const { manifest } = await exportLibrary({
      db: lib.db,
      mediaDir: join(lib.dataDir, 'media'),
      out,
      appVersion: '1.2.3',
      tmpDir: join(lib.root, 'tmp'),
    })
    expect(manifest).toMatchObject({
      format: 'grimoire.vg',
      app: '1.2.3',
      items: lib.count,
      media: 1,
    })
    const names = (await readZipIndex(out)).map((e) => e.name)
    expect(names).toEqual(['manifest.json', 'grimoire.db', `media/${FILE}`, `media/${THUMB}`])
    expect(existsSync(`${out}.part`)).toBe(false)

    expect((await inspectArchive(out)).manifest.items).toBe(lib.count)

    const staged = join(lib.root, 'staged')
    await extractArchive(out, staged)
    expect(readFileSync(join(staged, 'media', FILE), 'utf8')).toBe('portada')
    const copy = openDatabase({ file: join(staged, 'grimoire.db') })
    expect(listItems(copy, {})).toHaveLength(lib.count)
    copy.$client.close()

    lib.db.$client.close()
    const old = await swapDataDir(lib.dataDir, staged, new Date(2026, 11, 9, 10, 30))
    expect(old.endsWith('data-antes-20261209-1030')).toBe(true)
    expect(existsSync(join(lib.dataDir, 'grimoire.db'))).toBe(true)
    // La biblioteca de antes sigue al lado, entera.
    expect(readdirSync(join(old, 'media'))).toHaveLength(3)
  })

  it('no acepta un archivo que no es una copia ni una copia dañada', async () => {
    const dir = tmp()
    const zip = join(dir, 'otro.grimoire')
    await writeZip(zip, [{ name: 'hola.txt', data: Buffer.from('hola') }])
    await expect(inspectArchive(zip)).rejects.toThrow(/no es una copia/)

    const bad = join(dir, 'mala.grimoire')
    await writeZip(bad, [
      { name: 'manifest.json', data: Buffer.from('{"format":"otra"}') },
      { name: 'grimoire.db', data: Buffer.from('x') },
    ])
    await expect(inspectArchive(bad)).rejects.toThrow(/versión/)

    const db = join(dir, 'bbdd.grimoire')
    await writeZip(db, [
      {
        name: 'manifest.json',
        data: Buffer.from(
          JSON.stringify({
            format: 'grimoire.vg',
            version: 1,
            app: '1',
            createdAt: 'x',
            items: 0,
            media: 0,
          }),
        ),
      },
      { name: 'grimoire.db', data: Buffer.from('esto no es sqlite') },
      { name: '../fuera.txt', data: Buffer.from('no') },
    ])
    await expect(extractArchive(db, join(dir, 'out'))).rejects.toThrow(/dañada/)
    expect(existsSync(join(dir, 'fuera.txt'))).toBe(false)
    expect(existsSync(join(dir, 'out'))).toBe(false)
  })
})

describe('copias automáticas', () => {
  it('hace una al día como mucho y guarda solo las últimas', async () => {
    const dir = tmp()
    let clock = new Date(2026, 11, 1, 9, 0)
    const backups = createBackups({
      dir: join(dir, 'copias'),
      configFile: join(dir, 'copias.json'),
      write: async (out) => writeFileSync(out, String(clock.getTime())),
      now: () => clock,
    })
    await backups.setConfig({ auto: true, keep: 3 })
    expect((await backups.runIfDue())?.file).toBe('grimoire-20261201-0900.grimoire')
    // Una hora después no toca.
    clock = new Date(2026, 11, 1, 10, 0)
    expect(await backups.runIfDue(new Date(Date.now()))).toBeNull()
    for (let d = 2; d <= 5; d++) {
      clock = new Date(2026, 11, d, 9, 0)
      await backups.run()
    }
    const files = (await backups.list()).map((e) => e.file)
    expect(files).toEqual([
      'grimoire-20261205-0900.grimoire',
      'grimoire-20261204-0900.grimoire',
      'grimoire-20261203-0900.grimoire',
    ])
    // Dos en el mismo minuto no se pisan.
    expect((await backups.run()).file).toBe('grimoire-20261205-0900-2.grimoire')
    await backups.setConfig({ auto: false, keep: 1 })
    expect(await backups.list()).toHaveLength(1)
    expect(await backups.runIfDue(new Date(2030, 0, 1))).toBeNull()
  })
})

describe('servicio de copias', () => {
  it('el .grimoire del doble clic se ofrece una sola vez y se restaura por token', async () => {
    const lib = await library()
    const out = join(lib.root, 'doble-clic.grimoire')
    const write = (p: string) =>
      exportLibrary({
        db: lib.db,
        mediaDir: join(lib.dataDir, 'media'),
        out: p,
        appVersion: '1',
        tmpDir: join(lib.root, 'tmp'),
      })
    await write(out)
    let incoming: string | undefined = out
    const restored: string[] = []
    const svc = createLibraryService({
      backups: createBackups({
        dir: join(lib.root, 'copias'),
        configFile: join(lib.root, 'c.json'),
        write,
      }),
      write,
      saveDialog: async () => undefined,
      openDialog: async () => undefined,
      reveal: () => undefined,
      restore: async (p) => void restored.push(p),
      takeIncoming: () => {
        const p = incoming
        incoming = undefined
        return p
      },
    })
    const info = await svc.incoming()
    expect(info).toMatchObject({ name: 'doble-clic.grimoire', items: lib.count })
    expect(await svc.incoming()).toBeNull()
    await svc.restore(info!.token)
    expect(restored).toEqual([out])
    await expect(svc.restore('otro')).rejects.toThrow(/elegir/)
  })
})
