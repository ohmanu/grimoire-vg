import { describe, expect, it } from 'vitest'
import {
  DEFAULT_WALL,
  POCKET,
  WallConfigSchema,
  evenShelfPositions,
  layoutShelves,
  modulesPerRow,
  type ShelfBox,
  type WallConfigInput,
} from './shelf'

// core no carga los tipos de Node: lo justo para medir el tiempo en el test.
declare const performance: { now(): number }
declare const process: { env: Record<string, string | undefined> }

const dvd = (id: number, spineMm = 14): ShelfBox => ({ id, spineMm, heightMm: 190, depthMm: 135 })
const sw = (id: number): ShelfBox => ({ id, spineMm: 11, heightMm: 170, depthMm: 105 })
const cfg = (c: WallConfigInput = {}) => WallConfigSchema.parse(c)
const many = (n: number, make = dvd, from = 1) =>
  Array.from({ length: n }, (_, k) => make(from + k))

// Con los valores por defecto caben floor((600 - 2·6 + 1,5) / (14 + 1,5)) = 38 cajas DVD por balda.
const PER_SHELF = 38

describe('colocación en la estantería', () => {
  it('coloca de izquierda a derecha con holgura y respeta el orden', () => {
    const l = layoutShelves(many(3), 1)
    expect(l.placements.map((p) => [p.id, p.xMm])).toEqual([
      [1, 6],
      [2, 21.5],
      [3, 37],
    ])
    expect(l.placements.every((p) => p.shelf === 0 && p.row === 0)).toBe(true)
    expect(l.modules[0]!.shelves[0]).toMatchObject({ boxes: 3, usedMm: 45 })
  })

  it('cuando una caja no cabe a lo ancho deja el hueco y sigue en la siguiente balda', () => {
    const boxes = [
      ...many(PER_SHELF - 1),
      { id: 99, spineMm: 35, heightMm: 180, depthMm: 130 },
      dvd(100),
    ]
    const l = layoutShelves(boxes, 1)
    const at = (id: number) => l.placements.find((p) => p.id === id)!
    expect(at(PER_SHELF - 1).shelf).toBe(0)
    expect(at(99)).toMatchObject({ shelf: 1, xMm: 6 })
    // La DVD de después no vuelve atrás a rellenar el hueco de la primera balda.
    expect(at(100).shelf).toBe(1)
    expect(l.gaps).toBe(1)
  })

  it('por filas recorre la misma balda de todos los módulos antes de bajar', () => {
    const l = layoutShelves(many(PER_SHELF * 3), 3)
    const first = (col: number, shelf: number) =>
      l.placements.find((p) => p.col === col && p.shelf === shelf)?.id
    expect(first(0, 0)).toBe(1)
    expect(first(1, 0)).toBe(PER_SHELF + 1)
    expect(first(2, 0)).toBe(2 * PER_SHELF + 1)
    expect(first(0, 1)).toBeUndefined()
  })

  it('por columnas llena un módulo entero antes del siguiente', () => {
    const l = layoutShelves(many(PER_SHELF * 2), 3, cfg({ order: 'columns' }))
    expect(l.placements.find((p) => p.id === PER_SHELF + 1)).toMatchObject({ col: 0, shelf: 1 })
  })

  it('añade filas de módulos cuando se acaban las baldas', () => {
    const l = layoutShelves(many(PER_SHELF * 3 * 2 + 1), 2)
    expect(l.rows).toBe(2)
    expect(l.modules).toHaveLength(4)
    expect(l.placements.at(-1)).toMatchObject({ row: 1, col: 0, shelf: 0 })
  })

  it('cuelga cada balda en el travesaño más bajo que deja pasar la caja más alta', () => {
    // Balda 0: 47 Switch (las que caben); balda 1: DVD; balda 2: Switch.
    const boxes = [...many(47, sw, 500), ...many(PER_SHELF, dvd), ...many(40, sw, 1000)]
    const l = layoutShelves(boxes, 1)
    const s = l.modules[0]!.shelves
    // Balda 1 lleva DVD (190): 0 + 16 + 190 = 206 → travesaño de 250 mm (paso 62,5).
    expect(s[1]!.yMm).toBe(250)
    expect(s[1]!.clearMm).toBe(234)
    // Balda 2 lleva Switch (170): 250 + 16 + 170 = 436 → 437,5.
    expect(s[2]!.yMm).toBe(437.5)
    expect(s.every((x) => x.yMm % 62.5 === 0)).toBe(true)
  })

  it('con baldas fijas, la caja que no cabe a lo alto pasa a la siguiente balda', () => {
    // 5 baldas repartidas en 500 mm: 125 mm entre baldas, menos 16 de grosor = 109 libres.
    const c = cfg({ shelvesPerModule: 5, autoHeight: false })
    expect(evenShelfPositions(c)).toEqual([0, 125, 250, 375, 500])
    const l = layoutShelves([dvd(1), dvd(2)], 1, c)
    // La balda superior tiene 250 mm de pared libre: caben las dos. Si la llenamos, la siguiente
    // DVD no cabe en ninguna balda interior y salta a la balda superior del siguiente módulo.
    expect(l.placements.every((p) => p.shelf === 0)).toBe(true)
    const full = layoutShelves(many(PER_SHELF + 1), 2, c)
    expect(full.placements.at(-1)).toMatchObject({ col: 1, shelf: 0 })
  })

  it('aparta las cajas que no caben en ninguna balda y marca las que sobresalen', () => {
    const big = { id: 7, spineMm: 60, heightMm: 420, depthMm: 140 }
    const clam = { id: 8, spineMm: 30, heightMm: 135, depthMm: 190 }
    const l = layoutShelves([dvd(1), big, clam], 1)
    expect(l.overflow).toEqual([7])
    expect(l.placements.find((p) => p.id === 8)?.overhang).toBe(true)
  })

  it('una colección vacía dibuja igualmente una fila de módulos', () => {
    const l = layoutShelves([], 3)
    expect(l.rows).toBe(1)
    expect(l.modules).toHaveLength(3)
    expect(l.modules[0]!.shelves.map((s) => s.yMm)).toEqual([0, 250, 500])
  })

  it('la app decide cuántos módulos caben según el ancho', () => {
    expect(modulesPerRow(1300, 0.5)).toBe(4)
    expect(modulesPerRow(200, 0.5)).toBe(1)
    expect(modulesPerRow(99999, 1)).toBe(12)
  })

  it('las baldas nunca bajan del panel y la caja nunca pasa del ancho', () => {
    const l = layoutShelves(
      many(500, (id) => dvd(id, 9 + (id % 30))),
      3,
    )
    for (const m of l.modules)
      for (const s of m.shelves) expect(s.yMm).toBeLessThanOrEqual(POCKET.panelHeightMm)
    for (const p of l.placements)
      expect(p.xMm + p.spineMm).toBeLessThanOrEqual(POCKET.widthMm - DEFAULT_WALL.insetMm)
  })

  it('coloca 2.000 cajas en menos de 5 ms', () => {
    const boxes = many(2000, (id) => (id % 3 ? dvd(id) : sw(id)))
    layoutShelves(boxes, 4)
    const t0 = performance.now()
    for (let k = 0; k < 10; k++) layoutShelves(boxes, 4)
    const ms = (performance.now() - t0) / 10
    expect(ms).toBeLessThan(process.env['CI'] ? 20 : 5)
  })
})
