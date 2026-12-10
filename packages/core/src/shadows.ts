import { POCKET, rowHeightMm, rungPositions, type ShelfLayout, type WallConfig } from './shelf'

/**
 * Sombras que el sol, entrando por la derecha, proyecta en la pared. La vista es frontal, pero el
 * String Pocket tiene fondo: cada panel es una escalera de alambre de 150 mm (varilla de atrás
 * contra la pared, varilla de delante y travesaños entre ellas), y la balda y las cajas también
 * tienen fondo. Un punto a `z` mm de la pared deja su sombra `z·tan(acimut)` a la izquierda y
 * `z·tan(altura)/cos(acimut)` más abajo. Todo en mm, desde la esquina de arriba a la izquierda
 * de la pared.
 */
export interface Sun {
  /** Ángulo con la perpendicular a la pared, en horizontal: cuanto más, más se alarga a la izquierda. */
  azimuthDeg: number
  /** Altura sobre el horizonte: cuanto más, más cae la sombra. */
  elevationDeg: number
}

export const SUN: Sun = { azimuthDeg: 40, elevationDeg: 25 }

export type Point = readonly [number, number]

export interface WallShadows {
  /** Sombras de los alambres (varilla de delante y travesaños), con su grosor. */
  wires: { from: Point; to: Point }[]
  /** Sombras de baldas y cajas. */
  shapes: Point[][]
}

/** Fondo (mm) de cada caja colocada, por id. */
export type DepthOf = (id: number) => number

export function wallShadows(
  layout: ShelfLayout,
  wall: WallConfig,
  depthOf: DepthOf,
  sun: Sun = SUN,
): WallShadows {
  const a = (sun.azimuthDeg * Math.PI) / 180
  const sx = Math.tan(a)
  const sy = Math.tan((sun.elevationDeg * Math.PI) / 180) / Math.cos(a)
  const cast = (x: number, y: number, z: number): Point => [x - z * sx, y + z * sy]
  const D = POCKET.depthMm
  const H = POCKET.panelHeightMm
  const rowH = rowHeightMm(wall)
  const t = wall.shelfThicknessMm
  const wires: WallShadows['wires'] = []
  const shapes: Point[][] = []

  // Paneles: la varilla de atrás toca la pared (su sombra es la propia línea); la de delante y
  // los travesaños, incluidos los de los ganchos, sí la dejan.
  const rungs = [0, ...rungPositions(wall), H]
  for (let r = 0; r < layout.rows; r++) {
    const top = wall.headroomMm + r * rowH
    for (let c = 0; c <= layout.perRow; c++) {
      const x = c * POCKET.widthMm
      wires.push({ from: cast(x, top, D), to: cast(x, top + H, D) })
      for (const y of rungs) wires.push({ from: [x, top + y], to: cast(x, top + y, D) })
    }
  }

  // Baldas: tabla de todo el fondo.
  const shelfTop = new Map<string, number>()
  for (const m of layout.modules) {
    const top = wall.headroomMm + m.row * rowH
    const x0 = m.col * POCKET.widthMm
    const x1 = x0 + POCKET.widthMm
    m.shelves.forEach((s, j) => {
      const y = top + s.yMm
      shelfTop.set(`${m.index}:${j}`, y)
      shapes.push(
        hull([
          [x0, y],
          [x1, y],
          [x0, y + t],
          [x1, y + t],
          cast(x0, y, D),
          cast(x1, y, D),
          cast(x0, y + t, D),
          cast(x1, y + t, D),
        ]),
      )
    })
  }

  // Cajas: a ras del frente de la balda (o contra la pared si sobresalen). Su sombra en la pared
  // acaba donde empieza la balda: lo de más abajo cae sobre la tabla.
  for (const p of layout.placements) {
    const y = shelfTop.get(`${p.row * layout.perRow + p.col}:${p.shelf}`)
    if (y == null) continue
    const d = depthOf(p.id)
    const z0 = Math.max(0, D - d)
    const x0 = p.col * POCKET.widthMm + p.xMm
    const corners: Point[] = []
    for (const x of [x0, x0 + p.spineMm])
      for (const yy of [y - p.heightMm, y])
        for (const z of [z0, z0 + d]) corners.push(cast(x, yy, z))
    const shape = clipBelow(hull(corners), y)
    if (shape.length > 2) shapes.push(shape)
  }
  return { wires, shapes }
}

/** Envolvente convexa (cadena monótona). */
export function hull(points: readonly Point[]): Point[] {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1])
  const cross = (o: Point, a: Point, b: Point) =>
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
  const half = (list: Point[]) => {
    const out: Point[] = []
    for (const q of list) {
      while (out.length > 1 && cross(out[out.length - 2]!, out[out.length - 1]!, q) <= 0) out.pop()
      out.push(q)
    }
    return out.slice(0, -1)
  }
  return [...half(p), ...half([...p].reverse())]
}

/** Lo que queda de un polígono por encima de `y` (en pantalla, y crece hacia abajo). */
function clipBelow(poly: readonly Point[], y: number): Point[] {
  const out: Point[] = []
  poly.forEach((a, i) => {
    const b = poly[(i + 1) % poly.length]!
    const ain = a[1] <= y
    if (ain) out.push(a)
    if (ain !== b[1] <= y) {
      const f = (y - a[1]) / (b[1] - a[1])
      out.push([a[0] + f * (b[0] - a[0]), y])
    }
  })
  return out
}
