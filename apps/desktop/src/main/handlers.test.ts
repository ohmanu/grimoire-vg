import { describe, expect, it, vi } from 'vitest'
import { ipcContract } from '@grimoire/core'
import { openDatabase, seedSample } from '@grimoire/db'
import { createHandlers, type HandlerDeps } from './handlers'
import type { MetaService } from './metadata/service'

const info = { version: '0.0.0-test', dataDir: ':memory:', electron: 'test', platform: 'test' }

function setup(pick?: string) {
  const db = openDatabase({ file: ':memory:' })
  seedSample(db)
  let n = 0
  const deps = {
    media: {
      importFile: vi.fn(async () => ({
        file: `${String(++n).padStart(24, '0')}.jpg`,
        width: 600,
        height: 840,
      })),
      remove: vi.fn(async () => undefined),
    },
    pickImage: vi.fn(async () => pick),
    meta: {} as MetaService,
    scribe: {} as HandlerDeps['scribe'],
    setTheme: vi.fn(),
    temp: {
      resolve: vi.fn((n: string) => (/^[a-f0-9]{24}.jpg$/.test(n) ? `C:/tmp/${n}` : undefined)),
      remove: vi.fn(async () => undefined),
    },
    library: {} as HandlerDeps['library'],
  } satisfies HandlerDeps
  return { h: createHandlers(db, info, deps), deps }
}

describe('handlers IPC', () => {
  it('cada respuesta cumple el esquema de salida del contrato', async () => {
    const { h } = setup()
    ipcContract['app:info'].output.parse(await h['app:info']())
    ipcContract['stats:summary'].output.parse(await h['stats:summary']())
    ipcContract['sigils:list'].output.parse(await h['sigils:list']())
    ipcContract['items:facets'].output.parse(await h['items:facets']())
    const items = ipcContract['items:list'].output.parse(await h['items:list']({ sort: 'title' }))
    expect(items).toHaveLength(50)
    ipcContract['items:get'].output.parse(await h['items:get'](items[0]!.id))
  })

  it('alta, edición y borrado de punta a punta', async () => {
    const { h } = setup()
    const created = await h['items:create']({ title: 'Rez', platform: 'ps2', year: 2001 })
    ipcContract['items:create'].output.parse(created)
    expect(created.registry).toBe('GRM-0051')
    const updated = await h['items:update']({
      id: created.id,
      data: { ...created, edition: 'Platinum', personalRating: 9 },
    })
    expect(updated).toMatchObject({ edition: 'Platinum', personalRating: 9, year: 2001 })
    expect(await h['items:delete']([created.id])).toBe(1)
    expect(await h['items:get'](created.id)).toBeNull()
  })

  it('las imágenes se importan, sustituyen y borran del disco', async () => {
    const { h, deps } = setup('C:/fotos/portada.png')
    const [first] = await h['items:list']({})
    const a = await h['media:pick']({ itemId: first!.id, kind: 'front' })
    expect(a).toMatchObject({ kind: 'front', width: 600 })
    const b = await h['media:import']({ itemId: first!.id, kind: 'front', path: 'C:/x.jpg' })
    // La portada anterior ya no la usa nadie: se borra del disco.
    expect(deps.media.remove).toHaveBeenLastCalledWith([a!.file])
    expect((await h['items:list']({})).find((i) => i.id === first!.id)?.cover).toBe(b.file)
    await h['media:delete'](b.id)
    expect(deps.media.remove).toHaveBeenLastCalledWith([b.file])
    await expect(
      h['media:import']({ itemId: 99999, kind: 'front', path: 'C:/x.jpg' }),
    ).rejects.toThrow(/ya no existe/)
  })

  it('guarda la pared y la calibración de cajas', async () => {
    const { h } = setup()
    const before = ipcContract['settings:get'].output.parse(await h['settings:get']())
    expect(before.wall.rack).toBe('black')
    await h['settings:wall']({ ...before.wall, rack: 'sage', order: 'columns' })
    await h['settings:boxFormats']({ switch: { widthMm: 105, heightMm: 171, spineMm: 11.5 } })
    const after = await h['settings:get']()
    expect(after.wall).toMatchObject({ rack: 'sage', order: 'columns' })
    const zelda = (await h['items:list']({ platforms: ['switch'] }))[0]!
    expect(zelda).toMatchObject({ heightMm: 171, spineMm: 11.5 })
  })

  it('las imágenes descargadas se guardan desde la carpeta temporal y se borran de ella', async () => {
    const { h, deps } = setup()
    const [first] = await h['items:list']({})
    const tmp = 'a'.repeat(24) + '.jpg'
    const m = await h['media:importTemp']({ itemId: first!.id, kind: 'back', tmp })
    expect(m.kind).toBe('back')
    expect(deps.media.importFile).toHaveBeenLastCalledWith(`C:/tmp/${tmp}`)
    expect(deps.temp.remove).toHaveBeenCalledWith(tmp)
    expect(
      ipcContract['media:importTemp'].input.safeParse({ itemId: 1, kind: 'back', tmp: '../x.jpg' })
        .success,
    ).toBe(false)
  })

  it('el id de IGDB se guarda en la obra y no se duplica', async () => {
    const { h } = setup()
    const a = await h['items:create']({ title: 'Rez', platform: 'ps2', igdbId: 1234 })
    expect(a.igdbId).toBe(1234)
    // Otro ejemplar con la misma ficha de IGDB comparte la obra aunque el título se escriba distinto.
    const b = await h['items:create']({ title: 'Rez (PAL)', platform: 'dc', igdbId: 1234 })
    expect(b.gameId).toBe(a.gameId)
  })

  it('cancelar el selector no importa nada', async () => {
    const { h, deps } = setup(undefined)
    expect(await h['media:pick']({ itemId: 1, kind: 'back' })).toBeNull()
    expect(deps.media.importFile).not.toHaveBeenCalled()
  })

  it('la entrada inválida no pasa la validación del contrato', () => {
    expect(ipcContract['items:list'].input.safeParse({ sort: 'precio' }).success).toBe(false)
    expect(ipcContract['items:list'].input.safeParse({ search: 'x'.repeat(201) }).success).toBe(
      false,
    )
    expect(ipcContract['items:delete'].input.safeParse([]).success).toBe(false)
    expect(
      ipcContract['sigils:update'].input.safeParse({ id: 1, data: { name: '  ' } }).success,
    ).toBe(false)
  })
})
