import { z } from 'zod'

/**
 * String® Pocket: 2 paneles de 50 cm y baldas de 60 × 15 cm (ver docs/PROPUESTA.md §1.1).
 * Cada panel tiene un gancho arriba y otro abajo (los que van a la pared) y, entre ellos, 9
 * travesaños cada 50 mm (de 50 a 450): las baldas solo se pueden colgar en un travesaño.
 * Lo que la web no da (paso de travesaños, grosor de balda) es configurable en WallConfig.
 */
export const POCKET = { widthMm: 600, panelHeightMm: 500, depthMm: 150 } as const

/** Pared libre bajo la última fila de módulos. */
export const ROW_FOOT_MM = 60
/** Altura de la caja más baja habitual (CD jewel ≈ 125 mm): mínimo que necesita una balda. */
const MIN_BOX_MM = 120
/** Las cajas pueden sobresalir algo del fondo de la balda (p. ej. clamshell de Mega Drive). */
const MAX_OVERHANG_MM = 60

export const RACK_COLORS = [
  { id: 'black', name: 'Negro', hex: '#131313', code: 'RAL 9005' },
  { id: 'white', name: 'Blanco', hex: '#EEEDE7', code: 'RAL 9016' },
  { id: 'dark-grey', name: 'Gris oscuro', hex: '#4F5552', code: 'RAL 7043' },
  { id: 'dark-brown', name: 'Marrón oscuro', hex: '#3A2E28', code: 'NCS 8505-Y80R' },
  { id: 'sage', name: 'Sage', hex: '#9BA693', code: 'Sage' },
  { id: 'fuchsia', name: 'Fucsia', hex: '#C64B86', code: 'NCS S 1050-R20B' },
  { id: 'blue', name: 'Azul', hex: '#2F5C9C', code: 'NCS S 3060-R80B' },
  { id: 'poppy', name: 'Poppy', hex: '#C9302C', code: 'RAL 3020' },
] as const

export const SHELF_MATERIALS = [
  { id: 'walnut', name: 'Nogal' },
  { id: 'oak', name: 'Roble' },
  { id: 'ash', name: 'Fresno' },
  { id: 'ash-black', name: 'Fresno teñido negro' },
  { id: 'dark-oak', name: 'Roble oscuro' },
  { id: 'white', name: 'Blanco lacado' },
  { id: 'dark-grey', name: 'Gris oscuro lacado' },
  { id: 'sage', name: 'Sage lacado' },
  { id: 'fuchsia', name: 'Fucsia lacado' },
  { id: 'metal-white', name: 'Metal perforado blanco' },
  { id: 'metal-blue', name: 'Metal perforado azul' },
  { id: 'metal-poppy', name: 'Metal perforado poppy' },
] as const

export const WALL_COLORS = [
  { id: 'auto', name: 'Según el tema', hex: null },
  { id: 'paper', name: 'Papel', hex: '#F3F0E9' },
  { id: 'plaster', name: 'Yeso', hex: '#E4DED3' },
  { id: 'white', name: 'Blanco', hex: '#FAFAF7' },
  { id: 'sage', name: 'Salvia', hex: '#B7C0AF' },
  { id: 'clay', name: 'Arcilla', hex: '#C7A388' },
  { id: 'ink', name: 'Tinta', hex: '#24262B' },
  { id: 'night', name: 'Grafito', hex: '#1C1A17' },
] as const

export type RackColor = (typeof RACK_COLORS)[number]['id']
export type ShelfMaterial = (typeof SHELF_MATERIALS)[number]['id']
export type WallColor = (typeof WALL_COLORS)[number]['id']
export const RackColorSchema = z.enum(RACK_COLORS.map((x) => x.id) as [RackColor, ...RackColor[]])
export const ShelfMaterialSchema = z.enum(
  SHELF_MATERIALS.map((x) => x.id) as [ShelfMaterial, ...ShelfMaterial[]],
)
export const WallColorSchema = z.enum(WALL_COLORS.map((x) => x.id) as [WallColor, ...WallColor[]])

export const WallConfigSchema = z.object({
  rack: RackColorSchema.default('black'),
  shelf: ShelfMaterialSchema.default('walnut'),
  wall: WallColorSchema.default('auto'),
  /** Colores propios de un módulo (por índice, contando de izquierda a derecha y de arriba abajo). */
  modules: z
    .record(
      z.string().regex(/^\d{1,3}$/),
      z.object({ rack: RackColorSchema.optional(), shelf: ShelfMaterialSchema.optional() }),
    )
    .default({}),
  /** Baldas fijas por módulo (sin altura automática). */
  shelvesPerModule: z.number().int().min(2).max(5).default(3),
  /**
   * Cada módulo lleva las baldas que necesita: cada una en el travesaño más alto que deja pasar la
   * caja más alta que lleva.
   */
  autoHeight: z.boolean().default(true),
  /** Posición de cada balda (un travesaño) desde el borde superior del panel, si no es automática. */
  shelfPositionsMm: z.array(z.number().min(0).max(POCKET.panelHeightMm)).max(5).default([]),
  rungPitchMm: z.number().min(10).max(250).default(50),
  shelfThicknessMm: z.number().min(4).max(40).default(16),
  /** Holgura entre cajas. */
  gapMm: z.number().min(0).max(20).default(1.5),
  /** Margen a cada lado de la balda. */
  insetMm: z.number().min(0).max(60).default(6),
  /** Pared libre sobre el panel (lo que cabe encima de la balda de arriba, además del panel). */
  headroomMm: z.number().min(130).max(600).default(250),
  /** Recorrido: por filas a lo largo de todos los módulos (como se lee) o módulo a módulo. */
  order: z.enum(['rows', 'columns']).default('rows'),
})
export type WallConfig = z.output<typeof WallConfigSchema>
export type WallConfigInput = z.input<typeof WallConfigSchema>
export const DEFAULT_WALL: WallConfig = WallConfigSchema.parse({})

export interface ShelfBox {
  id: number
  /** Grosor del lomo: lo que ocupa a lo largo de la balda. */
  spineMm: number
  heightMm: number
  /** Ancho de la portada: lo que ocupa hacia el fondo. */
  depthMm: number
  /** Si cambia respecto a la caja anterior (otra plataforma), esta empieza balda. */
  group?: string
}

export interface Placement {
  id: number
  row: number
  col: number
  shelf: number
  /** Desde el borde izquierdo del módulo. */
  xMm: number
  spineMm: number
  heightMm: number
  /** La caja sobresale del fondo de la balda. */
  overhang: boolean
}

export interface ShelfSlot {
  /** Cara superior de la balda, desde el borde superior del panel. */
  yMm: number
  /** Altura libre sobre la balda. */
  clearMm: number
  /** Milímetros ocupados por cajas (con holguras). */
  usedMm: number
  boxes: number
}

export interface ModuleLayout {
  index: number
  row: number
  col: number
  shelves: ShelfSlot[]
}

export interface ShelfLayout {
  perRow: number
  rows: number
  modules: ModuleLayout[]
  placements: Placement[]
  /** Cajas que no caben en ninguna balda de una Pocket (más altas que cualquier hueco). */
  overflow: number[]
  /** Baldas que se quedan con hueco porque la siguiente caja no cabía. */
  gaps: number
}

/**
 * Paso entre filas de módulos: las filas se cuelgan unas de otras por los ganchos (el círculo de
 * abajo de un panel es el de arriba del siguiente), sin pared libre entre ellas.
 */
export const rowHeightMm = (_c?: WallConfig) => POCKET.panelHeightMm

/** Alto total de la pared: pared libre arriba + paneles apilados + la última balda + pie. */
export const wallHeightMm = (c: WallConfig, rows: number) =>
  c.headroomMm + Math.max(1, rows) * POCKET.panelHeightMm + c.shelfThicknessMm + ROW_FOOT_MM

/** Cuántos módulos caben de lado a lado en un ancho dado (la app decide el montaje). */
export function modulesPerRow(availablePx: number, pxPerMm: number, max = 12): number {
  return Math.max(1, Math.min(max, Math.floor((availablePx + 0.5) / (POCKET.widthMm * pxPerMm))))
}

const round = (mm: number) => Math.round(mm * 1000) / 1000

/** Travesaños del panel, desde el borde superior: cada paso, sin contar los ganchos de los extremos. */
export function rungPositions(c: Pick<WallConfig, 'rungPitchMm'>): number[] {
  const pitch = c.rungPitchMm
  const out: number[] = []
  for (let k = 1; k * pitch <= POCKET.panelHeightMm - pitch + 1e-6; k++) out.push(round(k * pitch))
  return out.length ? out : [round(POCKET.panelHeightMm / 2)]
}

/** Baldas repartidas por igual en los travesaños: la primera en el de arriba y la última en el de abajo. */
export function evenShelfPositions(c: Pick<WallConfig, 'shelvesPerModule' | 'rungPitchMm'>) {
  const r = rungPositions(c)
  const n = c.shelvesPerModule
  return Array.from({ length: n }, (_, j) => r[Math.round((j * (r.length - 1)) / (n - 1))]!)
}

/** Posiciones fijas: las configuradas, llevadas a su travesaño, si encajan; si no, repartidas. */
export function manualShelfPositions(c: WallConfig): number[] {
  const r = rungPositions(c)
  const snap = (mm: number) =>
    r.reduce((best, x) => (Math.abs(x - mm) < Math.abs(best - mm) ? x : best), r[0]!)
  const p = [...new Set(c.shelfPositionsMm.map(snap))].sort((a, b) => a - b)
  return p.length === c.shelvesPerModule ? p : evenShelfPositions(c)
}

/**
 * Coloca las cajas en la pared respetando el orden recibido (ya filtrado y ordenado).
 * Si la siguiente caja no cabe a lo ancho, se deja el hueco y se pasa a la siguiente balda;
 * si no cabe a lo alto, también: nunca se rellena un hueco anterior. Si se acaban las baldas,
 * se añade otra fila de módulos. Una caja de otro grupo (`group`) empieza siempre balda. Función pura, O(n).
 *
 * Con altura automática cada módulo lleva las baldas que necesita: cada una se cuelga en el
 * travesaño más alto que deja pasar su caja más alta, y se añaden baldas mientras quepa la caja
 * siguiente. Dos módulos de la misma pared pueden tener distinto número de baldas.
 */
export function layoutShelves(
  boxes: readonly ShelfBox[],
  perRowInput: number,
  config: WallConfig = DEFAULT_WALL,
): ShelfLayout {
  const perRow = Math.max(1, Math.floor(perRowInput))
  const c = config
  const auto = c.autoHeight
  const t = c.shelfThicknessMm
  const pitch = c.rungPitchMm
  const end = POCKET.widthMm - c.insetMm
  const rungs = rungPositions(c)
  const first = rungs[0]!
  const lowest = rungs[rungs.length - 1]!
  /** El primer travesaño a esa altura o por debajo. */
  const rung = (mm: number) => round(Math.max(first, Math.ceil(mm / pitch - 1e-9) * pitch))
  const manual = manualShelfPositions(c)
  const levels = auto ? rungs.length : manual.length
  /** Sobre la balda de arriba: la pared libre más el trozo de panel hasta su travesaño. */
  const topClear = (y: number) => c.headroomMm + y
  /**
   * En las filas de abajo, sobre la balda de arriba solo queda lo que deja la balda más baja del
   * módulo de encima: el resto de su panel más el trozo del propio hasta el travesaño.
   */
  const aboveGap = (row: number, col: number) =>
    POCKET.panelHeightMm - modules[(row - 1) * perRow + col]!.shelves.at(-1)!.yMm - t
  const topClearAt = (row: number, col: number, y: number) =>
    row === 0 ? topClear(y) : aboveGap(row, col) + y

  const maxClear = auto
    ? Math.max(topClear(first), lowest - first - t)
    : Math.max(topClear(manual[0]!), ...manual.slice(1).map((p, j) => p - manual[j]! - t))

  const modules: ModuleLayout[] = []
  /** Módulos que ya no admiten otra balda (la caja siguiente no cabía debajo). */
  const closed = new Set<number>()
  const placements: Placement[] = []
  const overflow: number[] = []
  let gaps = 0
  let i = 0

  const moduleAt = (row: number, col: number) => {
    const index = row * perRow + col
    return (modules[index] ??= {
      index,
      row,
      col,
      shelves: auto
        ? []
        : manual.map((y, j) => ({
            yMm: y,
            clearMm: j === 0 ? topClearAt(row, col, y) : y - manual[j - 1]! - t,
            usedMm: 0,
            boxes: 0,
          })),
    })
  }

  /** Aparta las cajas que no caben en ninguna balda de una Pocket. */
  const skipOverflow = () => {
    while (i < boxes.length) {
      const box = boxes[i]!
      if (
        box.heightMm <= maxClear &&
        box.depthMm <= POCKET.depthMm + MAX_OVERHANG_MM &&
        box.spineMm <= end - c.insetMm
      )
        return
      overflow.push(box.id)
      i++
    }
  }

  /** Llena la balda j del módulo. Devuelve false si el módulo no tiene (ni tendrá) esa balda. */
  const visit = (row: number, col: number, j: number): boolean => {
    const mod = moduleAt(row, col)
    skipOverflow()
    if (i >= boxes.length) return false
    let clear: number
    if (auto) {
      if (closed.has(mod.index) || j !== mod.shelves.length) return false
      const prev = j > 0 ? mod.shelves[j - 1]!.yMm : 0
      clear = j > 0 ? lowest - prev - t : topClearAt(row, col, row === 0 ? first : lowest)
      if (boxes[i]!.heightMm > clear) {
        closed.add(mod.index)
        return false
      }
      mod.shelves.push({ yMm: Number.NaN, clearMm: Number.NaN, usedMm: 0, boxes: 0 })
    } else {
      if (j >= mod.shelves.length) return false
      clear = mod.shelves[j]!.clearMm
    }
    const slot = mod.shelves[j]!

    let x = c.insetMm
    let tallest = 0
    let group: string | undefined
    while (i < boxes.length) {
      skipOverflow()
      const box = boxes[i]
      if (!box || box.heightMm > clear || x + box.spineMm > end) break
      if (slot.boxes > 0 && box.group !== group) break
      group = box.group
      placements.push({
        id: box.id,
        row,
        col,
        shelf: j,
        xMm: x,
        spineMm: box.spineMm,
        heightMm: box.heightMm,
        overhang: box.depthMm > POCKET.depthMm,
      })
      x += box.spineMm + c.gapMm
      tallest = Math.max(tallest, box.heightMm)
      slot.boxes++
      i++
    }
    slot.usedMm = slot.boxes ? x - c.gapMm - c.insetMm : 0
    if (i < boxes.length && slot.boxes > 0) gaps++

    if (auto) {
      if (j === 0) {
        // Arriba del todo, el primer travesaño; en las filas de abajo, lo justo bajo el módulo de encima.
        slot.yMm = row === 0 ? first : Math.min(lowest, rung(tallest - aboveGap(row, col)))
        slot.clearMm = topClearAt(row, col, slot.yMm)
      } else {
        const prev = mod.shelves[j - 1]!.yMm
        slot.yMm = Math.min(lowest, rung(prev + t + tallest))
        slot.clearMm = slot.yMm - prev - t
      }
    }
    return true
  }

  /** Baldas vacías bajo la última, repartidas en lo que queda de panel, para las cajas que vengan. */
  const fillBelow = (m: ModuleLayout) => {
    const last = m.shelves.at(-1)
    const start = last ? rung(last.yMm + t + MIN_BOX_MM) : first
    if (start > lowest) return
    let k = 1
    for (let y = start; rung(y + t + MIN_BOX_MM) <= lowest; y = rung(y + t + MIN_BOX_MM)) k++
    for (let s = 0; s < k; s++) {
      const prev = m.shelves.at(-1)
      const y = k === 1 ? (last ? lowest : first) : rung(start + (s * (lowest - start)) / (k - 1))
      m.shelves.push({
        yMm: y,
        clearMm: prev ? y - prev.yMm - t : topClearAt(m.row, m.col, y),
        usedMm: 0,
        boxes: 0,
      })
    }
  }
  const finishRow = (row: number) => {
    for (let col = 0; col < perRow; col++) {
      const m = moduleAt(row, col)
      if (auto && (!m.shelves.length || !closed.has(m.index))) fillBelow(m)
    }
  }

  // Recorrido de baldas: (fila, balda, módulo) por filas o (fila, módulo, balda) por columnas.
  let row = 0
  skipOverflow()
  while (i < boxes.length) {
    const placed = placements.length
    if (c.order === 'rows') {
      for (let j = 0; j < levels && i < boxes.length; j++) {
        let any = false
        for (let col = 0; col < perRow; col++) if (visit(row, col, j)) any = true
        if (!any) break
      }
    } else {
      for (let col = 0; col < perRow && i < boxes.length; col++) {
        let j = 0
        while (j < levels && visit(row, col, j)) j++
      }
    }
    if (i < boxes.length && placements.length === placed) {
      // Una fila entera sin colocar nada: esa caja no cabe bajo ningún módulo de abajo.
      overflow.push(boxes[i]!.id)
      i++
      for (let col = 0; col < perRow; col++) closed.delete(row * perRow + col)
      modules.length = row * perRow
      skipOverflow()
      continue
    }
    if (i < boxes.length) finishRow(row++)
  }

  // Módulos de la última fila: asegura que existen todos y tienen sus baldas.
  const rows = row + 1
  finishRow(row)
  modules.length = rows * perRow

  return { perRow, rows, modules, placements, overflow, gaps }
}
