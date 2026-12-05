import type { MouseEvent } from 'react'
import type { Origin } from '../showcase-math'
import { requestPanel, useUi } from '../store'

let anchor: number | null = null

/**
 * Clic en un ejemplar: abre su ficha (o, con `lift`, solo saca su caja). Ctrl/Cmd suma o quita de la selección
 * y Mayús selecciona el tramo desde el último marcado (en el orden visible).
 * Con `lift`, la caja sale de su sitio (el lomo o la portada pulsados) y gira en 3D; la ficha se
 * abre después desde «Ver ficha», bajo la caja.
 */
export function clickItem(
  e: MouseEvent<HTMLElement>,
  id: number,
  order: readonly number[],
  lift?: Exclude<Origin, null>,
): void {
  const { selection, setSelection } = useUi.getState()
  if (e.shiftKey && anchor != null) {
    const a = order.indexOf(anchor)
    const b = order.indexOf(id)
    if (a >= 0 && b >= 0) {
      const range = order.slice(Math.min(a, b), Math.max(a, b) + 1)
      setSelection([...new Set([...selection, ...range])])
      return
    }
  }
  if (e.shiftKey || e.ctrlKey || e.metaKey) {
    toggleSelected(id)
    return
  }
  anchor = id
  if (!lift) return requestPanel({ mode: 'item', id })
  const face = lift === 'front' ? e.currentTarget.querySelector('.cover') : e.currentTarget
  const r = (face ?? e.currentTarget).getBoundingClientRect()
  const rect = { left: r.left, top: r.top, width: r.width, height: r.height }
  const { panel } = useUi.getState()
  const keep = panel.mode === 'closed' || (panel.mode === 'item' && panel.id === id)
  if (keep) return useUi.getState().openShowcase(id, lift, rect)
  requestPanel({ mode: 'closed' }, () => useUi.getState().openShowcase(id, lift, rect))
}

/** Saca la caja desde donde se vea ahora (lomo o portada) o, si no está a la vista, desde el centro. */
export function showBox(id: number): void {
  const el = document.querySelector<HTMLElement>(`[data-box="${id}"]`)
  const origin = el?.classList.contains('spine') ? 'spine' : el ? 'front' : null
  const face = origin === 'front' ? el?.querySelector('.cover') : el
  const r = face?.getBoundingClientRect()
  const rect =
    r && r.width > 0 ? { left: r.left, top: r.top, width: r.width, height: r.height } : null
  useUi.getState().openShowcase(id, rect ? origin : null, rect)
}

export function toggleSelected(id: number): void {
  const { selection, setSelection } = useUi.getState()
  anchor = id
  setSelection(selection.includes(id) ? selection.filter((s) => s !== id) : [...selection, id])
}
