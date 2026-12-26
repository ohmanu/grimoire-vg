import { memo, useEffect, useMemo, useRef, type CSSProperties, type ReactNode } from 'react'
import type { ItemSummary, WallConfig } from '@grimoire/core'
import { platform } from '@grimoire/core/platforms'
import {
  DEFAULT_WALL,
  POCKET,
  RACK_COLORS,
  SHELF_MATERIALS,
  layoutShelves,
  modulesPerRow,
  rowHeightMm,
  wallHeightMm,
  rungPositions,
  type ShelfLayout,
} from '@grimoire/core/shelf'
import { wallShadows, type Point } from '@grimoire/core/shadows'
import { useWidth } from '../hooks'
import { plural } from '../labels'
import { useSettings } from '../queries'
import { requestPanel, useUi } from '../store'
import { SHELF_BG, isDarkWall, rackColor, wallColor } from '../wall-styles'
import { Film } from './Cover'
import { SpineArt, spinePad } from './SpineArt'
import { clickItem } from './selection'

const PAD = 40
const DEFAULT_SIZE = { spineMm: 14, heightMm: 190, widthMm: 135 }

const moduleColors = (wall: WallConfig, index: number) => ({
  rack: wall.modules[index]?.rack ?? wall.rack,
  shelf: wall.modules[index]?.shelf ?? wall.shelf,
})

/** Pared con módulos String Pocket a escala real (mm → px) y los juegos de lomo, en orden. */
export function ShelfView({ items }: { items: ItemSummary[] }) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const width = useWidth(scrollRef)
  const zoom = useUi((s) => s.zoom)
  const showGaps = useUi((s) => s.showGaps)
  const setShowGaps = useUi((s) => s.setShowGaps)
  const selection = useUi((s) => s.selection)
  const openId = useUi((s) => (s.panel.mode === 'item' ? s.panel.id : null))
  const liftedId = useUi((s) => s.showcase?.id ?? null)
  const breaks = useUi((s) => s.platformBreak && s.filters.sort === 'platform')
  const wall = useSettings().data?.wall ?? DEFAULT_WALL

  const avail = Math.max(200, width - 2 * PAD)
  const k = Math.min(zoom, avail / POCKET.widthMm)
  const perRow = modulesPerRow(avail, k)

  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items])
  const order = useMemo(() => items.map((i) => i.id), [items])
  const boxes = useMemo(
    () =>
      items.map((i) => ({
        id: i.id,
        spineMm: i.spineMm ?? DEFAULT_SIZE.spineMm,
        heightMm: i.heightMm ?? DEFAULT_SIZE.heightMm,
        depthMm: i.widthMm ?? DEFAULT_SIZE.widthMm,
        ...(breaks && { group: i.platform }),
      })),
    [items, breaks],
  )
  const layout = useMemo(() => layoutShelves(boxes, perRow, wall), [boxes, perRow, wall])
  const selected = useMemo(() => new Set(selection), [selection])
  useEffect(() => {
    useUi.setState({ wallModules: layout.modules.length })
  }, [layout.modules.length])

  const rowH = rowHeightMm(wall) * k
  const innerW = perRow * POCKET.widthMm * k
  const dark = isDarkWall(wall.wall)
  const rack = RACK_COLORS.find((r) => r.id === wall.rack)!
  const shelf = SHELF_MATERIALS.find((s) => s.id === wall.shelf)!

  return (
    <div
      className="scroll wall"
      ref={scrollRef}
      style={{ background: wallColor(wall.wall) }}
      data-tone={dark == null ? undefined : dark ? 'dark' : 'light'}
    >
      <div className="wall-bar">
        <span>
          <b>{perRow}</b> {perRow === 1 ? 'módulo' : 'módulos'} por fila · <b>{layout.rows}</b>{' '}
          {layout.rows === 1 ? 'fila' : 'filas'} · <b>{layout.gaps}</b>{' '}
          {layout.gaps === 1 ? 'hueco' : 'huecos'} · {shelf.name.toLowerCase()} y rack{' '}
          {rack.name.toLowerCase()} · {Math.round(k * 1000)} px por metro
        </span>
        <span className="row">
          <label className="check">
            <input
              type="checkbox"
              checked={showGaps}
              onChange={(e) => setShowGaps(e.target.checked)}
            />
            Ver huecos
          </label>
          <button
            type="button"
            className="btn ghost"
            onClick={() => requestPanel({ mode: 'wall' })}
          >
            Montaje y colores
          </button>
        </span>
      </div>

      {width > 0 && (
        <div
          className="wall-inner"
          style={{ width: innerW, height: wallHeightMm(wall, layout.rows) * k }}
        >
          <Shadows layout={layout} wall={wall} k={k} byId={byId} dark={dark === true} />
          <Furniture layout={layout} wall={wall} k={k} rowH={rowH} showGaps={showGaps} />
          {layout.placements.map((p) => {
            const it = byId.get(p.id)
            if (!it) return null
            const panelTop = p.row * rowH + wall.headroomMm * k
            const surface =
              panelTop + layout.modules[p.row * perRow + p.col]!.shelves[p.shelf]!.yMm * k
            return (
              <Spine
                key={p.id}
                item={it}
                x={(p.col * POCKET.widthMm + p.xMm) * k}
                y={surface - p.heightMm * k}
                w={p.spineMm * k}
                h={p.heightMm * k}
                k={k}
                overhang={p.overhang}
                pressed={selected.has(p.id)}
                open={openId === p.id}
                lifted={liftedId === p.id}
                order={order}
              />
            )
          })}
        </div>
      )}

      {layout.overflow.length > 0 && (
        <div className="overflow">
          <span className="lbl">No caben en una Pocket</span>{' '}
          {layout.overflow.map((id, n) => {
            const it = byId.get(id)
            return it ? (
              <button
                key={id}
                type="button"
                className="link"
                onClick={(e) => clickItem(e, id, order)}
              >
                {it.title}
                {n < layout.overflow.length - 1 ? ',' : ''}
              </button>
            ) : null
          })}{' '}
          <span className="muted">
            ({plural(layout.overflow.length, 'caja más alta', 'cajas más altas')} que cualquier
            hueco: sube la pared libre o calibra sus medidas)
          </span>
        </div>
      )}
    </div>
  )
}

/**
 * Lo que el sol, entrando por la derecha, proyecta en la pared: la escalera de cada panel (que de
 * frente es una línea, pero tiene 150 mm de fondo), las baldas y las cajas. Va detrás de todo.
 */
const Shadows = memo(function Shadows({
  layout,
  wall,
  k,
  byId,
  dark,
}: {
  layout: ShelfLayout
  wall: WallConfig
  k: number
  byId: ReadonlyMap<number, ItemSummary>
  dark: boolean
}) {
  const { wires, shapes } = useMemo(
    () => wallShadows(layout, wall, (id) => byId.get(id)?.widthMm ?? DEFAULT_SIZE.widthMm),
    [layout, wall, byId],
  )
  const pt = (p: Point) => `${(p[0] * k).toFixed(1)},${(p[1] * k).toFixed(1)}`
  return (
    <svg className="wall-shadows" data-dark={dark || undefined} aria-hidden="true">
      {shapes.map((s, i) => (
        <polygon key={i} points={s.map(pt).join(' ')} />
      ))}
      <path
        d={wires.map((w) => `M${pt(w.from)}L${pt(w.to)}`).join('')}
        strokeWidth={Math.max(1, 3.5 * k)}
      />
    </svg>
  )
})

/** Paneles, travesaños y baldas de cada fila de módulos. */
const Furniture = memo(function Furniture({
  layout,
  wall,
  k,
  rowH,
  showGaps,
}: {
  layout: ShelfLayout
  wall: WallConfig
  k: number
  rowH: number
  showGaps: boolean
}) {
  const t = wall.shelfThicknessMm * k
  const panelH = POCKET.panelHeightMm * k
  const rail = Math.max(2, 4 * k)
  const rungs = rungPositions(wall)
  const hook = Math.max(4, 9 * k)
  const parts: ReactNode[] = []

  for (let r = 0; r < layout.rows; r++) {
    const top = r * rowH + wall.headroomMm * k
    for (let c = 0; c <= layout.perRow; c++) {
      const index = r * layout.perRow + Math.min(c, layout.perRow - 1)
      const color = rackColor(moduleColors(wall, index).rack)
      const x = c * POCKET.widthMm * k
      parts.push(
        <div
          key={`p${r}-${c}`}
          className="rail"
          style={{ left: x - rail / 2, top, width: rail, height: panelH, background: color }}
        />,
      )
      // Ganchos en los extremos del panel: ahí no se cuelga ninguna balda. Entre filas el gancho
      // es el mismo: el de abajo de un panel engancha el de arriba del siguiente.
      const ends: (readonly ['t' | 'b', number])[] = [['b', top + panelH - hook / 2]]
      if (r === 0) ends.unshift(['t', top - hook / 2])
      for (const [end, y] of ends)
        parts.push(
          <div
            key={`k${r}-${c}-${end}`}
            className="rack-hook"
            style={{ left: x - hook / 2, top: y, width: hook, height: hook, borderColor: color }}
          />,
        )
      for (const y of rungs)
        parts.push(
          <div
            key={`g${r}-${c}-${y}`}
            className="rung"
            style={{ left: x - 4, top: top + y * k, background: color }}
          />,
        )
    }
  }
  for (const m of layout.modules) {
    const top = m.row * rowH + wall.headroomMm * k
    const left = m.col * POCKET.widthMm * k
    const bg = SHELF_BG[moduleColors(wall, m.index).shelf]
    m.shelves.forEach((s, j) => {
      const y = top + s.yMm * k
      parts.push(
        <div
          key={`s${m.index}-${j}`}
          className="shelf"
          style={{
            left: left + 2,
            top: y,
            width: POCKET.widthMm * k - 4,
            height: Math.max(3, t),
            background: bg,
          }}
        />,
      )
      if (showGaps && s.boxes > 0) {
        const from = wall.insetMm + s.usedMm + wall.gapMm
        const free = POCKET.widthMm - wall.insetMm - from
        if (free > 2)
          parts.push(
            <div
              key={`h${m.index}-${j}`}
              className="gap-mark"
              title={`${Math.round(free)} mm libres`}
              style={{
                left: left + from * k,
                top: y - Math.min(s.clearMm, 190) * k,
                width: free * k,
                height: Math.min(s.clearMm, 190) * k,
              }}
            />,
          )
      }
    })
  }
  return <>{parts}</>
})

const Spine = memo(function Spine({
  item,
  x,
  y,
  w,
  h,
  k,
  overhang,
  pressed,
  open,
  lifted,
  order,
}: {
  item: ItemSummary
  x: number
  y: number
  w: number
  h: number
  k: number
  overhang: boolean
  pressed: boolean
  open: boolean
  lifted: boolean
  order: readonly number[]
}) {
  const plain = useUi((s) => s.plainSpines)
  const p = platform(item.platform)
  const style: CSSProperties = { transform: `translate3d(${x}px, ${y}px, 0)`, width: w, height: h }
  const pad = spinePad(item, k)
  const fs = Math.min(11, (w - 2 * pad.x) * 0.62)
  return (
    <button
      type="button"
      className="spine"
      style={style}
      aria-pressed={pressed}
      data-open={open || undefined}
      data-lifted={lifted || undefined}
      data-box={item.id}
      data-overhang={overhang || undefined}
      title={`${item.title} · ${p.name}${item.year ? ` · ${item.year}` : ''} · ${item.registry}`}
      aria-label={`${item.title}, ${p.name}`}
      onClick={(e) => clickItem(e, item.id, order, 'spine')}
    >
      <span
        className="spine-face"
        data-side={pad.x + pad.y > 0 || undefined}
        style={pad.x + pad.y > 0 ? { padding: `${pad.y}px ${pad.x}px` } : undefined}
      >
        <SpineArt item={item} k={k} fontSize={fs} photo={!plain} />
        {item.completeness === 'sealed' && <Film />}
      </span>
    </button>
  )
})
