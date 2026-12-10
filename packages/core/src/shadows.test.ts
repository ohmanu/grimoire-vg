import { describe, expect, it } from 'vitest'
import { hull, wallShadows } from './shadows'
import { DEFAULT_WALL, POCKET, layoutShelves, rungPositions } from './shelf'

const near = (a: readonly number[], b: readonly number[]) =>
  a.forEach((v, i) => expect(v).toBeCloseTo(b[i]!, 6))

describe('sombras en la pared', () => {
  // Sol a 45° en horizontal y a 45° de altura: un punto a 150 mm de la pared deja la sombra
  // 150 mm a la izquierda y 150·√2 mm más abajo.
  const sun = { azimuthDeg: 45, elevationDeg: 45 }
  const layout = layoutShelves(
    [{ id: 1, spineMm: 14, heightMm: 190, depthMm: 135 }],
    1,
    DEFAULT_WALL,
  )
  const s = wallShadows(layout, DEFAULT_WALL, () => 135, sun)

  it('cada panel deja la varilla de delante y un travesaño por peldaño y gancho', () => {
    const perPanel = 1 + rungPositions(DEFAULT_WALL).length + 2
    expect(s.wires).toHaveLength(2 * perPanel)
    const top = DEFAULT_WALL.headroomMm
    // Varilla de delante del panel de la derecha.
    near(s.wires[perPanel]!.from, [POCKET.widthMm - 150, top + 150 * Math.SQRT2])
    // Su primer travesaño (el del gancho de arriba) sale de la pared y baja a la izquierda.
    near(s.wires[perPanel + 1]!.from, [POCKET.widthMm, top])
    near(s.wires[perPanel + 1]!.to, [POCKET.widthMm - 150, top + 150 * Math.SQRT2])
  })

  it('las baldas y las cajas dejan su sombra; la de la caja no pasa de la balda', () => {
    const shelves = layout.modules[0]!.shelves.length
    expect(s.shapes).toHaveLength(shelves + 1)
    const box = s.shapes[shelves]!
    const m = layout.modules[0]!
    const p = layout.placements[0]!
    const shelfY = DEFAULT_WALL.headroomMm + m.shelves[p.shelf]!.yMm
    expect(Math.max(...box.map((q) => q[1]))).toBeCloseTo(shelfY, 6)
    // Va a la izquierda de la caja.
    expect(Math.min(...box.map((q) => q[0]))).toBeLessThan(p.xMm)
  })

  it('sin sol de lado no hay desplazamiento a la izquierda', () => {
    const flat = wallShadows(layout, DEFAULT_WALL, () => 135, { azimuthDeg: 0, elevationDeg: 30 })
    expect(flat.wires[0]!.from[0]).toBeCloseTo(0, 6)
  })

  it('la envolvente convexa descarta los puntos de dentro', () => {
    const h = hull([
      [0, 0],
      [10, 0],
      [10, 10],
      [0, 10],
      [5, 5],
    ])
    expect(h).toHaveLength(4)
    expect(h).not.toContainEqual([5, 5])
  })
})
