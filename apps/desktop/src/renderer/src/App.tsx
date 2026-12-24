import { useDeferredValue, useEffect, useMemo, useRef } from 'react'
import { ItemSortSchema, type ItemQuery, type ItemSort } from '@grimoire/core'
import { Mark } from '@grimoire/ui'
import { BulkBar } from './components/BulkBar'
import { GridView } from './components/GridView'
import { ItemPanel } from './components/ItemPanel'
import { listenIncomingArchive } from './components/LibraryBackup'
import { ListView } from './components/ListView'
import { SettingsDialog } from './components/SettingsDialog'
import { ConfirmDialog, Toast } from './components/Overlays'
import { Sidebar } from './components/Sidebar'
import { ShelfView } from './components/ShelfView'
import { Showcase } from './components/Showcase'
import { SigilManager } from './components/SigilManager'
import { goToNeighbour } from './components/selection'
import { TopBar } from './components/TopBar'
import { ValueView } from './components/ValueView'
import { WallPanel } from './components/WallPanel'
import { ScribePanel } from './components/ScribePanel'
import { OraclePanel } from './components/OraclePanel'
import { listenScribeProgress } from './scribe'
import { listenCoverProgress } from './covers'
import { listenOracleProgress } from './oracle'
import { listenPriceProgress } from './prices'
import { SORT_LABEL, plural } from './labels'
import { useItems, useSigils, useStats } from './queries'
import { activeFilterCount, queryOf, requestPanel, useUi } from './store'

export function App() {
  const searchRef = useRef<HTMLInputElement>(null)
  const view = useUi((s) => s.view)
  const filters = useUi((s) => s.filters)
  const setFilters = useUi((s) => s.setFilters)
  const clearFilters = useUi((s) => s.clearFilters)
  const density = useUi((s) => s.density)
  const setDensity = useUi((s) => s.setDensity)
  const zoom = useUi((s) => s.zoom)
  const setZoom = useUi((s) => s.setZoom)
  const panelOpen = useUi((s) => s.panel.mode !== 'closed')

  // La búsqueda va un paso por detrás del teclado: escribir nunca se bloquea.
  const search = useDeferredValue(filters.search.trim())
  const query = useMemo<ItemQuery>(() => queryOf(filters, search), [filters, search])
  const items = useItems(query)
  const sigils = useSigils().data ?? []
  const stats = useStats().data
  const list = useMemo(() => items.data ?? [], [items.data])

  // En la tasación, anterior y siguiente van del más caro al más barato, como se ve.
  const order = useMemo(() => {
    const cents = (i: (typeof list)[number]) => i.value?.cents ?? -1
    const seen = view === 'value' ? [...list].sort((a, b) => cents(b) - cents(a)) : list
    return seen.map((i) => i.id)
  }, [list, view])

  useEffect(() => listenScribeProgress(), [])
  useEffect(() => listenCoverProgress(), [])
  useEffect(() => listenOracleProgress(), [])
  useEffect(() => listenPriceProgress(), [])
  useEffect(() => listenIncomingArchive(), [])
  const theme = useUi((s) => s.theme)
  useEffect(() => {
    if (theme) document.documentElement.dataset['theme'] = theme
    else delete document.documentElement.dataset['theme']
    void window.grimoire.invoke('app:theme', theme ?? 'system')
  }, [theme])

  // La selección solo guarda lo que sigue visible con los filtros actuales.
  useEffect(() => {
    const { selection, setSelection } = useUi.getState()
    if (!selection.length) return
    const visible = new Set(list.map((i) => i.id))
    const kept = selection.filter((id) => visible.has(id))
    if (kept.length !== selection.length) setSelection(kept)
  }, [list])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      const typing = el.closest('input, textarea, select, [contenteditable]')
      if (document.querySelector('dialog[open]')) return
      if ((e.key === '/' && !typing) || ((e.ctrlKey || e.metaKey) && e.key === 'f')) {
        e.preventDefault()
        searchRef.current?.focus()
        searchRef.current?.select()
      } else if ((e.ctrlKey || e.metaKey) && e.key === 'n') {
        e.preventDefault()
        requestPanel({ mode: 'new' })
      } else if ((e.ctrlKey || e.metaKey) && ['1', '2', '3', '4'].includes(e.key)) {
        e.preventDefault()
        useUi.getState().setView((['shelf', 'grid', 'list', 'value'] as const)[Number(e.key) - 1]!)
      } else if (e.key === 'Escape' && !typing) {
        const s = useUi.getState()
        if (s.showcase) s.closeShowcase()
        else if (s.selection.length) s.setSelection([])
        else if (s.panel.mode !== 'closed') requestPanel({ mode: 'closed' })
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // ← → pasan de ejemplar, en la ficha y con la caja 3D fuera (con Mayús la giran: lo hace Showcase).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
      if (e.ctrlKey || e.metaKey || e.altKey) return
      if ((e.target as HTMLElement).closest('input, textarea, select, [contenteditable]')) return
      // Editando la ficha las flechas no hacen nada: solo pasa la de lectura.
      if (document.querySelector('dialog[open], .panel-form')) return
      const { showcase, panel } = useUi.getState()
      if (showcase && e.shiftKey) return
      const id = showcase?.id ?? (panel.mode === 'item' ? panel.id : null)
      if (id == null) return
      e.preventDefault()
      goToNeighbour(order, id, e.key === 'ArrowLeft' ? -1 : 1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [order])

  const filtered = activeFilterCount(filters) > 0
  const empty = stats?.items === 0

  return (
    <div className="app" data-panel={panelOpen || undefined}>
      <TopBar ref={searchRef} />
      <Sidebar />
      <main className="main">
        <div className="head">
          <div>
            {stats && (
              <p className="muted">
                {filtered ? (
                  <>
                    <b>{list.length.toLocaleString('es')}</b> de{' '}
                    {plural(stats.items, 'ejemplar', 'ejemplares')}
                  </>
                ) : (
                  <>
                    <b>{stats.items.toLocaleString('es')}</b> ejemplares · <b>{stats.games}</b>{' '}
                    juegos · <b>{stats.platforms}</b> plataformas
                  </>
                )}
              </p>
            )}
          </div>
          <div className="tools">
            {view === 'shelf' && (
              <label className="density">
                <span className="lbl">Zoom</span>
                <input
                  type="range"
                  min={0.25}
                  max={1.4}
                  step={0.05}
                  value={zoom}
                  onChange={(e) => setZoom(Number(e.target.value))}
                />
              </label>
            )}
            {view === 'grid' && (
              <label className="density">
                <span className="lbl">Tamaño</span>
                <input
                  type="range"
                  min={110}
                  max={240}
                  step={10}
                  value={density}
                  onChange={(e) => setDensity(Number(e.target.value))}
                />
              </label>
            )}
            {view !== 'value' && (
              <>
                <label className="sortby">
                  <span className="lbl">Orden</span>
                  <select
                    value={filters.sort}
                    onChange={(e) => setFilters({ sort: e.target.value as ItemSort, desc: false })}
                  >
                    {ItemSortSchema.options.map((s) => (
                      <option key={s} value={s}>
                        {SORT_LABEL[s]}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  className="btn ghost dir"
                  aria-label={filters.desc ? 'Orden descendente' : 'Orden ascendente'}
                  title={filters.desc ? 'Descendente' : 'Ascendente'}
                  onClick={() => setFilters({ desc: !filters.desc })}
                >
                  {filters.desc ? '↓' : '↑'}
                </button>
              </>
            )}
          </div>
        </div>

        <BulkBar />

        {items.isError ? (
          <p className="error pad">No se pudo leer el grimorio: {String(items.error)}</p>
        ) : empty ? (
          <div className="empty-state">
            <Mark size={72} />
            <h2>Tu grimorio está vacío</h2>
            <p className="muted">
              Registra tu primer juego a mano, o suelta fotos de tus estanterías en el Escriba.
            </p>
            <button
              type="button"
              className="btn primary"
              onClick={() => requestPanel({ mode: 'new' })}
            >
              + Añadir juego
            </button>
          </div>
        ) : items.data && !list.length ? (
          <div className="empty-state">
            <h2>Ningún ejemplar cumple estos filtros</h2>
            <button type="button" className="btn ghost" onClick={clearFilters}>
              Limpiar filtros
            </button>
          </div>
        ) : view === 'shelf' ? (
          <ShelfView items={list} />
        ) : view === 'value' ? (
          <ValueView items={list} />
        ) : view === 'list' ? (
          <ListView items={list} sigils={sigils} />
        ) : (
          <GridView items={list} sigils={sigils} />
        )}
      </main>
      <Showcase items={list} order={order} />
      <ItemPanel order={order} />
      <WallPanel />
      <ScribePanel />
      <OraclePanel />
      <SigilManager />
      <SettingsDialog />
      <ConfirmDialog />
      <Toast />
    </div>
  )
}
