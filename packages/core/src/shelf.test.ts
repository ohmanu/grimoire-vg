import { describe, expect, it } from 'vitest'
import {
  DEFAULT_WALL,
  POCKET,
  WallConfigSchema,
  evenShelfPositions,
  layoutShelves,
  manualShelfPositions,
  modulesPerRow,
  rungPositions,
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

  it('una caja de otro grupo empieza balda, aunque quede sitio', () => {
    const boxes = [
      { ...sw(1), group: 'ps2' },
      { ...sw(2), group: 'ps2' },
      { ...sw(3), group: 'ps3' },
      { ...sw(4), group: 'ps3' },
    ]
    const at = (c: WallConfigInput) =>
      layoutShelves(boxes, 1, cfg(c)).placements.map((p) => [p.id, p.row * 10 + p.shelf])
    for (const autoHeight of [true, false]) {
      const rows = new Map(at({ autoHeight }).map(([id, r]) => [id, r]))
      expect(rows.size).toBe(4)
      expect(rows.get(1)).toBe(rows.get(2))
      expect(rows.get(3)).toBe(rows.get(4))
      expect(rows.get(3)).toBeGreaterThan(rows.get(2)!)
    }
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
    // Con DVD (190 mm) de pie solo valen dos baldas por Pocket: la de arriba (50 mm) y la de 300;
    // debajo quedarían 134 mm libres, así que no se cuelga una tercera.
    const l = layoutShelves(many(PER_SHELF * 2 * 2 + 1), 2)
    expect(l.rows).toBe(2)
    expect(l.modules).toHaveLength(4)
    expect(l.modules[0]!.shelves.map((s) => s.yMm)).toEqual([50, 300])
    // Las filas cuelgan unas de otras por los ganchos: sobre la balda de arriba de la fila 2 quedan
    // los 184 mm bajo la balda de 300 de encima más su trozo de panel.
    expect(l.modules[2]!.shelves[0]).toMatchObject({ yMm: 50, clearMm: 500 - 300 - 16 + 50 })
    expect(l.placements.at(-1)).toMatchObject({ row: 1, col: 0, shelf: 0 })
  })

  it('baja la balda de arriba de una fila inferior lo justo para la caja', () => {
    // Switch (170 mm): fila 1 con las baldas en 50, 250 y 450; en la fila 2, 170 − 34 = 136 → 150.
    const l = layoutShelves(many(47 * 3 + 1, sw), 1)
    expect(l.rows).toBe(2)
    expect(l.modules[1]!.shelves[0]).toMatchObject({ yMm: 150, clearMm: 184, boxes: 1 })
  })

  it('en una fila de abajo la balda de arriba baja lo que haga falta para una caja alta', () => {
    // Una caja de 250 mm bajo la balda de 450 de encima (34 mm libres): 250 − 34 = 216 → 250.
    const big: ShelfBox = { id: 9999, spineMm: 30, heightMm: 250, depthMm: 140 }
    const l = layoutShelves([...many(47 * 3, sw), big], 1)
    expect(l.overflow).toEqual([])
    expect(l.placements.at(-1)).toMatchObject({ id: 9999, row: 1, shelf: 0 })
    expect(l.modules[1]!.shelves[0]).toMatchObject({ yMm: 250, clearMm: 284 })
  })

  it('con baldas fijas, una caja que no cabe bajo ninguna fila de abajo no añade filas sin fin', () => {
    const c = cfg({ shelvesPerModule: 5, autoHeight: false })
    const big: ShelfBox = { id: 9999, spineMm: 30, heightMm: 200, depthMm: 140 }
    // Cajas bajas (80 mm) en las cinco baldas; la de 200 no cabe en ninguna de la fila 2.
    const low = (id: number): ShelfBox => ({ id, spineMm: 14, heightMm: 80, depthMm: 120 })
    const l = layoutShelves([...many(PER_SHELF * 5, low), big, low(5000)], 1, c)
    expect(l.overflow).toEqual([9999])
    expect(l.placements.at(-1)).toMatchObject({ id: 5000 })
    expect(l.rows).toBe(2)
  })

  it('con altura automática cada módulo lleva las baldas que necesita', () => {
    // Por columnas: el primer módulo, solo Switch (170 mm), cabe en tres baldas; el segundo, con
    // DVD (190 mm), solo en dos. El tercero lleva una DVD arriba y, debajo, baldas libres.
    const swShelf = 47
    const l = layoutShelves(
      [...many(swShelf * 3, sw), ...many(PER_SHELF * 2 + 1, dvd, 1000)],
      3,
      cfg({ order: 'columns' }),
    )
    expect(l.modules.map((m) => m.shelves.length)).toEqual([3, 2, 3])
    expect(l.modules[0]!.shelves.map((s) => s.yMm)).toEqual([50, 250, 450])
    expect(l.modules[1]!.shelves.map((s) => s.yMm)).toEqual([50, 300])
    expect(l.modules[2]!.shelves.map((s) => s.yMm)).toEqual([50, 200, 450])
    // Por filas pasa lo mismo: bajo la balda de DVD de 300 no cabe una Switch y ese módulo se
    // queda en dos baldas, mientras el de al lado cuelga la tercera.
    const r = layoutShelves(
      [
        ...many(PER_SHELF, dvd, 1),
        ...many(swShelf, sw, 100),
        ...many(PER_SHELF, dvd, 200),
        ...many(swShelf, sw, 300),
        ...many(swShelf, sw, 400),
      ],
      2,
    )
    expect(r.rows).toBe(1)
    expect(r.modules.map((m) => m.shelves.map((s) => s.yMm))).toEqual([
      [50, 300],
      [50, 250, 450],
    ])
  })

  it('cuelga cada balda en el travesaño más bajo que deja pasar la caja más alta', () => {
    // Tres baldas de Switch (170 mm), 47 por balda. La de arriba va en el primer travesaño (50).
    const boxes = [...many(47, sw, 500), ...many(47, sw, 600), ...many(40, sw, 1000)]
    const s = layoutShelves(boxes, 1).modules[0]!.shelves
    expect(s[0]).toMatchObject({ yMm: 50, clearMm: 300 })
    // 50 + 16 + 170 = 236 → travesaño de 250; 250 + 16 + 170 = 436 → 450, el último.
    expect(s[1]).toMatchObject({ yMm: 250, clearMm: 184 })
    expect(s[2]).toMatchObject({ yMm: 450, clearMm: 184, boxes: 40 })
    // Con DVD en la balda del medio: 50 + 16 + 190 = 256 → 300.
    const d = layoutShelves([...many(47, sw, 500), ...many(3, dvd)], 1).modules[0]!.shelves
    expect(d[1]).toMatchObject({ yMm: 300, clearMm: 234 })
    expect([...s, ...d].every((x) => x.yMm % 50 === 0 && x.yMm >= 50 && x.yMm <= 450)).toBe(true)
  })

  it('con baldas fijas, la caja que no cabe a lo alto pasa a la siguiente balda', () => {
    // 5 baldas en los travesaños de 50 a 450: 100 mm entre baldas, menos 16 de grosor = 84 libres.
    const c = cfg({ shelvesPerModule: 5, autoHeight: false })
    expect(evenShelfPositions(c)).toEqual([50, 150, 250, 350, 450])
    // Una posición guardada que no cae en un travesaño se lleva al más cercano.
    expect(
      manualShelfPositions(
        cfg({ shelvesPerModule: 2, autoHeight: false, shelfPositionsMm: [0, 500] }),
      ),
    ).toEqual([50, 450])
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
    expect(l.modules[0]!.shelves.map((s) => s.yMm)).toEqual([50, 250, 450])
    expect(rungPositions(DEFAULT_WALL)).toEqual([50, 100, 150, 200, 250, 300, 350, 400, 450])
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
      for (const s of m.shelves) {
        expect(s.yMm).toBeGreaterThanOrEqual(50)
        expect(s.yMm).toBeLessThanOrEqual(POCKET.panelHeightMm - 50)
      }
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
