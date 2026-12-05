import { beforeEach, describe, expect, it } from 'vitest'
import { PLATFORMS } from '@grimoire/core'
import {
  MIGRATIONS,
  listItems,
  listSigils,
  migrate,
  openDatabase,
  seedSample,
  statsSummary,
  toFtsQuery,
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

describe('colección de ejemplo', () => {
  beforeEach(() => {
    seedSample(db)
  })

  it('siembra 50 ejemplares y no duplica al repetir', () => {
    expect(statsSummary(db)).toEqual({ items: 50, games: 50, platforms: 12 })
    expect(seedSample(db)).toBe(0)
    expect(listSigils(db).map((s) => s.name)).toEqual([
      'Joya',
      'Noche',
      'Coleccionista',
      'Pendiente',
      'Jugando',
    ])
  })

  it('ordena por plataforma, año y título', () => {
    const list = listItems(db)
    const rank = (id: string) => PLATFORMS.findIndex((p) => p.id === id)
    for (let i = 1; i < list.length; i++)
      expect(rank(list[i]!.platform)).toBeGreaterThanOrEqual(rank(list[i - 1]!.platform))
    expect(list[0]?.platform).toBe('ps1')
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

  it('filtra por plataforma y por todos los sigils pedidos', () => {
    expect(listItems(db, { platforms: ['gc'] })).toHaveLength(5)
    const [joya, noche] = listSigils(db)
    const both = listItems(db, { sigilIds: [joya!.id, noche!.id] }).map((i) => i.title)
    expect(both.sort()).toEqual(['Bloodborne', 'Silent Hill 2', 'Silent Hill 3'])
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
