import { forwardRef } from 'react'
import { Wordmark } from '@grimoire/ui'
import { requestPanel, useUi, type View } from '../store'

const VIEWS: { id: View; label: string; hint?: string }[] = [
  { id: 'shelf', label: 'Estantería' },
  { id: 'grid', label: 'Cuadrícula' },
  { id: 'list', label: 'Lista' },
  { id: 'value', label: 'Tasación' },
]

export const TopBar = forwardRef<HTMLInputElement>(function TopBar(_props, searchRef) {
  const view = useUi((s) => s.view)
  const setView = useUi((s) => s.setView)
  const search = useUi((s) => s.filters.search)
  const setFilters = useUi((s) => s.setFilters)
  const openSettings = useUi((s) => s.setSettingsOpen)

  return (
    <header className="bar">
      <Wordmark size={18} />
      <input
        ref={searchRef}
        className="search"
        type="search"
        placeholder="Buscar título, compañía, edición, notas…  ( / )"
        value={search}
        onChange={(e) => setFilters({ search: e.target.value })}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            setFilters({ search: '' })
            e.currentTarget.blur()
          }
        }}
        aria-label="Buscar"
      />
      <div className="seg" role="tablist" aria-label="Vista">
        {VIEWS.map((v) => (
          <button
            key={v.id}
            type="button"
            role="tab"
            aria-selected={view === v.id}
            disabled={!!v.hint}
            title={v.hint}
            onClick={() => setView(v.id)}
          >
            {v.label}
          </button>
        ))}
      </div>
      <button
        type="button"
        className="btn ghost"
        title="Apariencia, fuentes de metadatos y Claude Code"
        onClick={() => openSettings(true)}
      >
        Configuración
      </button>
      <button
        type="button"
        className="btn ghost"
        title="Reconocer juegos en fotos"
        onClick={() => requestPanel({ mode: 'scribe' })}
      >
        Escriba
      </button>
      <button
        type="button"
        className="btn ghost"
        title="Pregúntale a tu colección o pídele cambios"
        onClick={() => requestPanel({ mode: 'oracle' })}
      >
        Oráculo
      </button>
      <button type="button" className="btn primary" onClick={() => requestPanel({ mode: 'new' })}>
        + Añadir
      </button>
    </header>
  )
})
