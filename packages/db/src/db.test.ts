import { beforeEach, describe, expect, it } from 'vitest'
import { PLATFORMS } from '@grimoire/core'
import {
  MIGRATIONS,
  addMedia,
  addValuation,
  bulkUpdate,
  createItem,
  createSigil,
  deleteItems,
  deleteMedia,
  deleteSigil,
  getItem,
  getWall,
  itemFacets,
  listItems,
  listSigils,
  listValuations,
  migrate,
  openDatabase,
  priceBasis,
  refreshSortTitles,
  seedSample,
  statsSummary,
  toFtsQuery,
  setBoxFormats,
  setManualValue,
  setWall,
  updateItem,
  updateSigil,
  type GrimoireDb,
} from './index'

let db: GrimoireDb
beforeEach(() => {
  db = openDatabase({ file: ':memory:' })
})

describe('migraciones', () => {
  it('hay migraciones y se aplican una sola vez', () => {
    expect(MIGRATIONS.length).toBeGreaterThan(0)
    expect(migrate(db.$client)).toEqual([])
    const tables = db.$client
      .prepare("SELECT name FROM sqlite_master WHERE type IN ('table') ORDER BY name")
      .all()
      .map((r) => (r as { name: string }).name)
    for (const t of [
      'games',
      'items',
      'media',
      'sigils',
      'item_sigils',
      'play_logs',
      'settings',
      'item_search',
    ]) {
      expect(tables).toContain(t)
    }
  })

  it('las claves foráneas están activas', () => {
    expect(db.$client.pragma('foreign_keys', { simple: true })).toBe(1)
  })
})

const sigil = (name: string) => listSigils(db).find((s) => s.name === name)!

describe('colección de ejemplo', () => {
  beforeEach(() => {
    seedSample(db)
  })

  it('siembra 50 ejemplares y no duplica al repetir', () => {
    expect(statsSummary(db)).toEqual({ items: 50, games: 50, platforms: 12 })
    expect(seedSample(db)).toBe(0)
    // Los sigils se crean al usarlos y se listan por orden alfabético.
    expect(listSigils(db).map((s) => s.name)).toEqual([
      'Coleccionista',
      'Joya',
      'Jugando',
      'Noche',
      'Pendiente',
    ])
  })

  it('rehace los títulos para ordenar guardados con la regla anterior', () => {
    db.$client
      .prepare("UPDATE games SET sort_title = 'viejo' WHERE title = 'Final Fantasy VII'")
      .run()
    expect(refreshSortTitles(db.$client)).toBe(1)
    expect(refreshSortTitles(db.$client)).toBe(0)
    const sort = db.$client
      .prepare("SELECT sort_title FROM games WHERE title = 'Final Fantasy VII'")
      .pluck()
      .get()
    expect(sort).toBe('final fantasy 00007')
  })

  it('ordena por plataforma y, dentro de cada una, por título', () => {
    const list = listItems(db)
    const rank = (id: string) => PLATFORMS.findIndex((p) => p.id === id)
    for (let i = 1; i < list.length; i++)
      expect(rank(list[i]!.platform)).toBeGreaterThanOrEqual(rank(list[i - 1]!.platform))
    expect(list[0]?.platform).toBe('ps1')
    for (let i = 1; i < list.length; i++)
      if (list[i]!.platform === list[i - 1]!.platform)
        expect(list[i]!.sortTitle >= list[i - 1]!.sortTitle).toBe(true)
    expect(list.slice(0, 2).map((i) => i.title)).toEqual([
      'Castlevania: Symphony of the Night',
      'Final Fantasy VII',
    ])
    const byTitle = listItems(db, { sort: 'title' })
    expect(byTitle[0]?.title).toBe('Alan Wake')
    expect(byTitle.find((i) => i.title === 'The Last of Us')).toBeDefined()
  })

  it('resuelve las medidas de caja por formato', () => {
    const sh3 = listItems(db).find((i) => i.title === 'Silent Hill 3')!
    expect(sh3).toMatchObject({
      widthMm: 135,
      heightMm: 190,
      spineMm: 14,
      region: 'PAL',
      registry: 'GRM-0001',
    })
  })

  it('filtra por plataforma y por sigils, con todos o con alguno', () => {
    expect(listItems(db, { platforms: ['gc'] })).toHaveLength(5)
    const joya = sigil('Joya')
    const coleccionista = sigil('Coleccionista')
    const both = listItems(db, { sigilIds: [joya.id, sigil('Noche').id] }).map((i) => i.title)
    expect(both.sort()).toEqual(['Bloodborne', 'Silent Hill 2', 'Silent Hill 3'])
    const any = listItems(db, { sigilIds: [joya.id, coleccionista.id], sigilMode: 'any' })
    expect(any).toHaveLength(joya.count + coleccionista.count - 1) // Ocarina tiene los dos
    expect(listItems(db, { sigilIds: [joya.id, joya.id] })).toHaveLength(joya.count)
  })

  it('busca por texto con prefijos', () => {
    expect(listItems(db, { search: 'silent' }).map((i) => i.title)).toHaveLength(4)
    expect(listItems(db, { search: 'zel oca' }).map((i) => i.title)).toEqual([
      'Zelda: Ocarina of Time',
    ])
    expect(listItems(db, { search: '"); DROP TABLE items; --' })).toEqual([])
  })
})

describe('consulta FTS', () => {
  it('escapa la entrada del usuario', () => {
    expect(toFtsQuery('silent hill')).toBe('"silent"* "hill"*')
    expect(toFtsQuery('  ')).toBeUndefined()
    expect(toFtsQuery('a"b')).toBe('"a"* "b"*')
  })
})

describe('alta, edición y borrado', () => {
  const base = { title: 'Silent Hill 2', platform: 'ps2' as const }

  it('crea un ejemplar con valores por defecto y lo lee entero', () => {
    const id = createItem(db, { ...base, edition: '  Platinum ', developers: ['Konami', 'Konami'] })
    const it = getItem(db, id)!
    expect(it).toMatchObject({
      registry: 'GRM-0001',
      title: 'Silent Hill 2',
      edition: 'Platinum',
      developers: ['Konami'],
      status: 'backlog',
      boxFormatId: 'dvd',
      acquiredCurrency: 'EUR',
      siblings: 0,
      media: [],
    })
    expect(getItem(db, 999)).toBeNull()
  })

  it('reutiliza la obra con el mismo título y solo rellena lo vacío', () => {
    const a = createItem(db, { ...base, summary: 'Niebla.' })
    const b = createItem(db, { ...base, title: 'silent hill 2', platform: 'xbox', summary: 'Otro' })
    expect(getItem(db, a)!.gameId).toBe(getItem(db, b)!.gameId)
    expect(getItem(db, b)!.summary).toBe('Niebla.')
    expect(getItem(db, a)!.siblings).toBe(1)
    expect(statsSummary(db)).toMatchObject({ items: 2, games: 1 })
  })

  it('al renombrar un ejemplar compartido se separa de la obra', () => {
    const a = createItem(db, base)
    const b = createItem(db, { ...base, platform: 'xbox' })
    updateItem(db, b, { ...base, title: 'Silent Hill 2: Restless Dreams', platform: 'xbox' })
    expect(getItem(db, a)!.title).toBe('Silent Hill 2')
    expect(getItem(db, b)!.title).toBe('Silent Hill 2: Restless Dreams')
    expect(statsSummary(db).games).toBe(2)
    // Renombrar uno solo: la obra se renombra y la búsqueda lo encuentra por el nombre nuevo.
    updateItem(db, a, { ...base, title: 'Silent Hill II' })
    expect(statsSummary(db).games).toBe(2)
    expect(listItems(db, { search: 'II' }).map((i) => i.id)).toEqual([a])
  })

  it('valida la entrada y crea los sigils que no existen', () => {
    expect(() => createItem(db, { ...base, title: '  ' })).toThrow()
    expect(() => createItem(db, { ...base, personalRating: 11 })).toThrow()
    expect(() => createItem(db, { ...base, releaseDate: '2001-13' })).toThrow()
    const id = createItem(db, { ...base, sigils: ['Terror', 'terrór', 'Rareza'] })
    expect(getItem(db, id)!.sigils).toEqual(['Terror', 'Rareza'])
    // Al editar, el mismo sigil con otras mayúsculas no crea otro.
    updateItem(db, id, { ...base, sigils: ['TERROR'] })
    expect(getItem(db, id)!.sigils).toEqual(['Terror'])
    expect(listSigils(db).map((s) => s.name)).toEqual(['Rareza', 'Terror'])
    expect(() => updateItem(db, 77, base)).toThrow(/ya no existe/)
  })

  it('borra ejemplares, obras huérfanas e índice de búsqueda', () => {
    const a = createItem(db, base)
    const b = createItem(db, { ...base, title: 'ICO' })
    const r = deleteItems(db, [a, 9999])
    expect(r.count).toBe(1)
    expect(statsSummary(db)).toMatchObject({ items: 1, games: 1 })
    expect(listItems(db, { search: 'silent' })).toEqual([])
    expect(listItems(db).map((i) => i.id)).toEqual([b])
  })
})

describe('filtros, facetas y bloque', () => {
  beforeEach(() => {
    seedSample(db)
  })

  it('filtra por estado y ordena al revés', () => {
    const finished = listItems(db, { statuses: ['finished'] })
    expect(finished.length).toBeGreaterThan(0)
    expect(finished.every((i) => i.status === 'finished')).toBe(true)
    const desc = listItems(db, { sort: 'registry', desc: true })
    expect(desc[0]!.registry).toBe('GRM-0050')
  })

  it('cuenta facetas de toda la colección', () => {
    const f = itemFacets(db)
    expect(Object.values(f.platforms).reduce((a, b) => a + b, 0)).toBe(50)
    expect(f.platforms['gc']).toBe(5)
    expect(Object.keys(f.statuses)).toContain('backlog')
  })

  it('añade y quita sigils y cambia el estado en bloque', () => {
    const list = listItems(db, { platforms: ['gc'] }).map((i) => i.id)
    expect(bulkUpdate(db, { ids: list, addSigils: ['joya', 'Cubo'], status: 'playing' })).toBe(5)
    const joya = sigil('Joya')
    const after = listItems(db, { platforms: ['gc'] })
    expect(after.every((i) => i.sigilIds.includes(joya.id) && i.status === 'playing')).toBe(true)
    expect(sigil('Cubo').count).toBe(5)
    bulkUpdate(db, { ids: list, removeSigils: [joya.id] })
    expect(listItems(db, { platforms: ['gc'], sigilIds: [joya.id] })).toEqual([])
  })

  it('el trofeo platino solo cabe en PS3, PS4 y PS5', () => {
    const ps4 = createItem(db, { title: 'Bloodborne', platform: 'ps4', status: 'platinum' })
    expect(getItem(db, ps4)!.status).toBe('platinum')
    expect(() => createItem(db, { title: 'Ico', platform: 'ps2', status: 'platinum' })).toThrow(
      /PS3, PS4 y PS5/,
    )
    const gc = listItems(db, { platforms: ['gc'] }).map((i) => i.id)
    bulkUpdate(db, { ids: [...gc, ps4], status: 'completed' })
    bulkUpdate(db, { ids: [...gc, ps4], status: 'platinum' })
    expect(listItems(db, { platforms: ['gc'] }).every((i) => i.status === 'completed')).toBe(true)
    expect(getItem(db, ps4)!.status).toBe('platinum')
  })

  it('guarda el plástico especial de la caja solo si la plataforma lo tiene', () => {
    const red = createItem(db, { title: 'Ico', platform: 'ps2', caseColor: 'red' })
    expect(getItem(db, red)!.caseColor).toBe('red')
    expect(listItems(db).find((i) => i.id === red)!.caseColor).toBe('red')
    const ps4 = createItem(db, { title: 'Bloodborne', platform: 'ps4', caseColor: 'red' })
    expect(getItem(db, ps4)!.caseColor).toBeNull()
  })

  it('responde en menos de 50 ms con 2.000 ejemplares', () => {
    const plats = ['ps2', 'ps1', 'gc', 'switch', 'ps4'] as const
    db.$client.transaction(() => {
      for (let n = 0; n < 1950; n++)
        createItem(db, { title: `Juego ${n} de prueba`, platform: plats[n % plats.length]! })
    })()
    const joya = sigil('Joya')
    listItems(db) // calienta la caché de sentencias
    const t0 = performance.now()
    listItems(db, { platforms: ['ps2', 'gc'], sigilIds: [joya.id] })
    listItems(db, { search: 'prueba 12', sort: 'title' })
    const all = listItems(db, { sort: 'year', desc: true })
    const ms = (performance.now() - t0) / 3
    expect(all).toHaveLength(2000)
    expect(ms).toBeLessThan(process.env['CI'] ? 150 : 50)
  })
})

describe('sigils', () => {
  it('se crean por nombre, se renombran, se funden y se borran', () => {
    const s = createSigil(db, { name: ' Platino ' })
    expect(s.name).toBe('Platino')
    // El mismo nombre sin mirar mayúsculas ni acentos es el mismo sigil.
    expect(createSigil(db, { name: 'PLATINO' }).id).toBe(s.id)
    expect(() => createSigil(db, { name: '   ' })).toThrow()
    const a = createItem(db, { title: 'ICO', platform: 'ps2', sigils: ['Platino', 'Joya'] })
    const b = createItem(db, { title: 'Rez', platform: 'ps2', sigils: ['Oro'] })
    expect(sigil('Platino').count).toBe(1)
    expect(updateSigil(db, s.id, { name: 'Platino PAL' }).name).toBe('Platino PAL')
    // Renombrar a uno que ya existe los funde.
    const oro = sigil('Oro')
    expect(updateSigil(db, s.id, { name: 'oro' })).toEqual({ id: oro.id, name: 'Oro' })
    expect(getItem(db, a)!.sigils).toEqual(['Joya', 'Oro'])
    expect(sigil('Oro').count).toBe(2)
    expect(listSigils(db).some((x) => x.id === s.id)).toBe(false)
    deleteSigil(db, oro.id)
    expect(getItem(db, b)!.sigils).toEqual([])
    expect(() => updateSigil(db, 9999, { name: 'X' })).toThrow(/ya no existe/)
  })
})

describe('imágenes', () => {
  it('la portada nueva sustituye a la anterior y aparece en la lista', () => {
    const id = createItem(db, { title: 'ICO', platform: 'ps2' })
    const one = addMedia(db, { itemId: id, kind: 'front', file: 'a.jpg', width: 10, height: 20 })
    expect(one.orphaned).toEqual([])
    const two = addMedia(db, { itemId: id, kind: 'front', file: 'b.jpg', width: 10, height: 20 })
    expect(two.orphaned).toEqual(['a.jpg'])
    addMedia(db, { itemId: id, kind: 'photo', file: 'p.jpg', width: 1, height: 1 })
    expect(listItems(db)[0]!.cover).toBe('b.jpg')
    expect(getItem(db, id)!.media.map((m) => m.kind)).toEqual(['front', 'photo'])
    expect(deleteMedia(db, two.media.id)).toEqual(['b.jpg'])
    expect(listItems(db)[0]!.cover).toBeNull()
  })

  it('un archivo compartido no se borra mientras otro ejemplar lo use', () => {
    const a = createItem(db, { title: 'ICO', platform: 'ps2' })
    const b = createItem(db, { title: 'ICO', platform: 'ps3' })
    addMedia(db, { itemId: a, kind: 'front', file: 'x.jpg', width: 1, height: 1 })
    addMedia(db, { itemId: b, kind: 'front', file: 'x.jpg', width: 1, height: 1 })
    expect(deleteItems(db, [a]).files).toEqual([])
    expect(deleteItems(db, [b]).files).toEqual(['x.jpg'])
    expect(() =>
      addMedia(db, { itemId: a, kind: 'front', file: 'y.jpg', width: 1, height: 1 }),
    ).toThrow(/ya no existe/)
  })
})

describe('ajustes', () => {
  it('guarda la pared y vuelve a los valores por defecto si lo guardado no vale', () => {
    expect(getWall(db).rack).toBe('black')
    setWall(db, { rack: 'white', shelf: 'oak', shelvesPerModule: 4 })
    expect(getWall(db)).toMatchObject({
      rack: 'white',
      shelf: 'oak',
      shelvesPerModule: 4,
      gapMm: 1.5,
    })
    db.$client.prepare('UPDATE settings SET value = \'{"rack":"oro"}\' WHERE key = \'wall\'').run()
    expect(getWall(db).rack).toBe('black')
    // El paso provisional de 62,5 mm pasa al de la String Pocket (50) y las baldas fijas se repiten.
    setWall(db, { rungPitchMm: 62.5, shelfPositionsMm: [0, 500], rack: 'sage' })
    expect(getWall(db)).toMatchObject({ rungPitchMm: 50, shelfPositionsMm: [], rack: 'sage' })
  })

  it('las medidas calibradas de un formato cambian las cajas que lo usan', () => {
    const id = createItem(db, { title: 'ICO', platform: 'ps2' })
    expect(listItems(db)[0]).toMatchObject({ heightMm: 190, spineMm: 14 })
    setBoxFormats(db, { dvd: { widthMm: 136, heightMm: 191, spineMm: 13.5 } })
    expect(listItems(db)[0]).toMatchObject({ widthMm: 136, heightMm: 191, spineMm: 13.5 })
    // Las medidas propias del ejemplar siguen mandando.
    updateItem(db, id, { title: 'ICO', platform: 'ps2', spineMm: 20 })
    expect(listItems(db)[0]).toMatchObject({ heightMm: 191, spineMm: 20 })
  })
})

describe('versión por país', () => {
  it('sin decir nada es PAL España, y la región sale de la versión', () => {
    const get = (input: object) =>
      getItem(db, createItem(db, { title: 'Ico', platform: 'ps2', ...input }))
    expect(get({})).toMatchObject({ market: 'pal-es', region: 'PAL' })
    expect(get({ region: 'NTSC-J' })).toMatchObject({ market: 'ntsc-jp', region: 'NTSC-J' })
    expect(get({ market: 'ntsc-us', region: 'PAL' })).toMatchObject({ region: 'NTSC-U' })
  })

  it('la migración pone PAL España a lo que ya había y respeta las otras regiones', () => {
    const raw = db.$client
    const a = createItem(db, { title: 'Ico', platform: 'ps2' })
    const b = createItem(db, { title: 'Rez', platform: 'ps2' })
    const c = createItem(db, { title: 'Okami', platform: 'ps2' })
    // Vuelve al estado anterior a la migración.
    raw.exec('DROP TABLE valuations; ALTER TABLE items DROP COLUMN market')
    raw.exec(`UPDATE items SET region = 'NTSC-U' WHERE id = ${b}`)
    raw.exec(`UPDATE items SET region = NULL WHERE id = ${c}`)
    raw.exec("DELETE FROM __migrations WHERE name = '0006_market_valuations'")
    expect(migrate(raw)).toEqual(['0006_market_valuations'])
    expect([a, b, c].map((id) => getItem(db, id)!.market)).toEqual(['pal-es', 'ntsc-us', 'pal-es'])
    expect(getItem(db, c)!.region).toBe('PAL')
  })

  it('se cambia en bloque con la completitud y el estado', () => {
    const id = createItem(db, { title: 'Ico', platform: 'ps2' })
    bulkUpdate(db, { ids: [id], market: 'pal-uk', completeness: 'cib', condition: 'mint' })
    expect(getItem(db, id)).toMatchObject({
      market: 'pal-uk',
      region: 'PAL',
      completeness: 'cib',
      condition: 'mint',
    })
  })
})

describe('tasaciones', () => {
  const setup = () => {
    const id = createItem(db, { title: 'Ico', platform: 'ps2' })
    const basis = () => priceBasis({ ...getItem(db, id)!, market: getItem(db, id)!.market ?? null })
    const add = (valueCents: number | null) =>
      addValuation(db, {
        itemId: id,
        valueCents,
        lowCents: valueCents,
        highCents: valueCents,
        confidence: valueCents == null ? null : 'high',
        note: '',
        sources: [],
        basis: basis(),
      })
    const value = () => listItems(db).find((i) => i.id === id)!.value
    return { id, add, value }
  }

  it('cuenta la última, recuerda la primera y no pierde el precio si un día no se encuentra', () => {
    const { add, value } = setup()
    expect(value()).toBeNull()
    add(2000)
    expect(value()).toMatchObject({ cents: 2000, firstCents: null })
    add(2500)
    expect(value()).toMatchObject({ cents: 2500, firstCents: 2000 })
    add(null)
    expect(value()).toMatchObject({ cents: 2500 })
  })

  it('queda anticuada si cambia la edición o la versión, y entonces sí vale «sin precio»', () => {
    const { id, add, value } = setup()
    add(2000)
    updateItem(db, id, { ...getItem(db, id)!, notes: 'nada que ver' })
    expect(value()!.stale).toBe(false)
    bulkUpdate(db, { ids: [id], market: 'pal-de' })
    expect(value()!.stale).toBe(true)
    add(null)
    expect(value()).toMatchObject({ cents: null, stale: false })
  })

  it('tu precio manda hasta que lo quitas, y se ordena por valor', () => {
    const { id, add, value } = setup()
    const other = createItem(db, { title: 'Rez', platform: 'ps2' })
    add(2000)
    setManualValue(db, id, 9900)
    add(2100)
    expect(value()).toMatchObject({ cents: 9900, manual: true })
    setManualValue(db, other, 5000)
    expect(listItems(db, { sort: 'value', desc: true }).map((i) => i.id)).toEqual([id, other])
    setManualValue(db, id, null)
    expect(listItems(db, { sort: 'value', desc: true }).map((i) => i.id)).toEqual([other, id])
    expect(value()).toMatchObject({ cents: 2100, manual: false })
    deleteItems(db, [id])
    expect(listValuations(db, id)).toEqual([])
  })
})
