import type { MouseEvent } from 'react'
import { requestPanel, useUi } from '../store'

let anchor: number | null = null

/**
 * Clic en un ejemplar: abre su ficha. Ctrl/Cmd suma o quita de la selección
 * y Mayús selecciona el tramo desde el último marcado (en el orden visible).
 */
export function clickItem(e: MouseEvent, id: number, order: readonly number[]): void {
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
  requestPanel({ mode: 'item', id })
}

export function toggleSelected(id: number): void {
  const { selection, setSelection } = useUi.getState()
  anchor = id
  setSelection(selection.includes(id) ? selection.filter((s) => s !== id) : [...selection, id])
}
