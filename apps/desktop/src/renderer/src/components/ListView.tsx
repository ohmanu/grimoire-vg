import { useMemo, useRef } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import type { ItemSort, ItemSummary, SigilWithCount } from '@grimoire/core'
import { platform } from '@grimoire/core/platforms'
import { SigilIcon } from '@grimoire/ui'
import { COMPLETENESS_LABEL, STATUS_LABEL, sigilColor } from '../labels'
import { useUi } from '../store'
import { clickItem, toggleSelected } from './selection'

const ROW = 38

const COLUMNS: { label: string; sort?: ItemSort; className?: string }[] = [
  { label: 'Registro', sort: 'registry' },
  { label: 'Título', sort: 'title' },
  { label: 'Plataforma', sort: 'platform' },
  { label: 'Región' },
  { label: 'Año', sort: 'year', className: 'r' },
  { label: 'Partida' },
  { label: 'Completitud' },
  { label: 'Nota', sort: 'rating', className: 'r' },
  { label: 'Sigils' },
]

/** Tabla densa y virtualizada. Las cabeceras ordenan; Ctrl/Mayús seleccionan para editar en bloque. */
export function ListView({ items, sigils }: { items: ItemSummary[]; sigils: SigilWithCount[] }) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const { sort, desc } = useUi((s) => s.filters)
  const setFilters = useUi((s) => s.setFilters)
  const selection = useUi((s) => s.selection)
  const setSelection = useUi((s) => s.setSelection)
  const openId = useUi((s) => (s.panel.mode === 'item' ? s.panel.id : null))

  const order = useMemo(() => items.map((i) => i.id), [items])
  const sigilById = useMemo(() => new Map(sigils.map((s) => [s.id, s])), [sigils])
  const selected = useMemo(() => new Set(selection), [selection])
  const allSelected = items.length > 0 && items.every((i) => selected.has(i.id))

  // eslint-disable-next-line react-hooks/incompatible-library -- TanStack Virtual devuelve funciones nuevas en cada render
  const v = useVirtualizer({
    count: items.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ROW,
    overscan: 12,
  })

  return (
    <div className="scroll list" ref={scrollRef} role="table" aria-rowcount={items.length}>
      <div className="lrow lhead" role="row">
        <span role="columnheader">
          <input
            type="checkbox"
            aria-label="Seleccionar todo"
            checked={allSelected}
            onChange={() => setSelection(allSelected ? [] : order)}
          />
        </span>
        {COLUMNS.map((c) => (
          <span key={c.label} role="columnheader" className={c.className}>
            {c.sort ? (
              <button
                type="button"
                className="sort"
                aria-sort={sort === c.sort ? (desc ? 'descending' : 'ascending') : undefined}
                onClick={() =>
                  setFilters(sort === c.sort ? { desc: !desc } : { sort: c.sort!, desc: false })
                }
              >
                {c.label}
                {sort === c.sort && <i aria-hidden="true">{desc ? '↓' : '↑'}</i>}
              </button>
            ) : (
              c.label
            )}
          </span>
        ))}
      </div>
      <div style={{ height: v.getTotalSize(), position: 'relative' }}>
        {v.getVirtualItems().map((r) => {
          const it = items[r.index]!
          return (
            <div
              key={it.id}
              role="row"
              className="lrow"
              aria-selected={selected.has(it.id)}
              data-open={openId === it.id || undefined}
              style={{ transform: `translateY(${r.start}px)`, height: ROW }}
              onClick={(e) => clickItem(e, it.id, order)}
            >
              <span role="cell" onClick={(e) => e.stopPropagation()}>
                <input
                  type="checkbox"
                  aria-label={`Seleccionar ${it.title}`}
                  checked={selected.has(it.id)}
                  onChange={() => toggleSelected(it.id)}
                />
              </span>
              <span role="cell" className="muted">
                {it.registry}
              </span>
              <span role="cell" className="ttl">
                {it.title}
                {it.edition && <em> · {it.edition}</em>}
              </span>
              <span role="cell">{platform(it.platform).name}</span>
              <span role="cell" className="muted">
                {it.region ?? '—'}
              </span>
              <span role="cell" className="r">
                {it.year ?? '—'}
              </span>
              <span role="cell">{STATUS_LABEL[it.status]}</span>
              <span role="cell" className="muted">
                {it.completeness ? COMPLETENESS_LABEL[it.completeness] : '—'}
              </span>
              <span role="cell" className="r">
                {it.personalRating ?? '—'}
              </span>
              <span role="cell" className="sig">
                {it.sigilIds.map((id) => {
                  const s = sigilById.get(id)
                  return s ? (
                    <SigilIcon
                      key={id}
                      glyph={s.glyph}
                      size={14}
                      aria-label={s.name}
                      style={{ color: sigilColor(s.color) }}
                    />
                  ) : null
                })}
              </span>
            </div>
          )
        })}
      </div>
    </div>
  )
}
