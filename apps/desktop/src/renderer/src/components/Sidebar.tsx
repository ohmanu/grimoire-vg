import { useDeferredValue, useMemo, useState, type ReactNode } from 'react'
import { COMPLETENESS, PLATFORMS, PLAY_STATUS, sigilKey } from '@grimoire/core'
import { SigilMark } from '@grimoire/ui'
import { COMPLETENESS_LABEL, STATUS_LABEL } from '../labels'
import { useFacets, useItems, useSigils } from '../queries'
import { activeFilterCount, queryOf, useUi, type Filters } from '../store'

/** A partir de cuántos sigils aparece el buscador de sigils. */
const SIGIL_FILTER_FROM = 16

function Facet({
  on,
  count,
  onClick,
  children,
  disabled,
}: {
  on: boolean
  count: number
  onClick: () => void
  children: ReactNode
  disabled?: boolean
}) {
  return (
    <li>
      <button
        type="button"
        className="facet"
        aria-pressed={on}
        disabled={disabled}
        onClick={onClick}
      >
        <span className="facet-name">{children}</span>
        <span className="n">{count}</span>
      </button>
    </li>
  )
}

export function Sidebar() {
  const filters = useUi((s) => s.filters)
  const toggle = useUi((s) => s.toggleFilter)
  const clear = useUi((s) => s.clearFilters)
  const openSigils = useUi((s) => s.setSigilsOpen)
  const facets = useFacets().data
  const active = activeFilterCount(filters)

  const platforms = PLATFORMS.filter(
    (p) => (facets?.platforms[p.id] ?? 0) > 0 || filters.platforms.includes(p.id),
  )
  const statuses = PLAY_STATUS.filter((s) => (facets?.statuses[s] ?? 0) > 0)
  const completeness = COMPLETENESS.filter((c) => (facets?.completeness[c] ?? 0) > 0)

  return (
    <aside className="side" aria-label="Filtros">
      <div className="side-head">
        <span className="eyebrow">Filtros</span>
        {active > 0 && (
          <button type="button" className="link" onClick={clear}>
            Limpiar ({active})
          </button>
        )}
      </div>

      <section>
        <h2>Plataformas</h2>
        <ul>
          {platforms.map((p) => (
            <Facet
              key={p.id}
              on={filters.platforms.includes(p.id)}
              count={facets?.platforms[p.id] ?? 0}
              onClick={() => toggle('platforms', p.id)}
            >
              {p.name}
            </Facet>
          ))}
        </ul>
      </section>

      {statuses.length > 0 && (
        <section>
          <h2>Partida</h2>
          <ul>
            {statuses.map((s) => (
              <Facet
                key={s}
                on={filters.statuses.includes(s)}
                count={facets?.statuses[s] ?? 0}
                onClick={() => toggle('statuses', s)}
              >
                {STATUS_LABEL[s]}
              </Facet>
            ))}
          </ul>
        </section>
      )}

      {completeness.length > 0 && (
        <section>
          <h2>Completitud</h2>
          <ul>
            {completeness.map((c) => (
              <Facet
                key={c}
                on={filters.completeness.includes(c)}
                count={facets?.completeness[c] ?? 0}
                onClick={() => toggle('completeness', c)}
              >
                {COMPLETENESS_LABEL[c]}
              </Facet>
            ))}
          </ul>
        </section>
      )}

      <SigilFilter filters={filters} onManage={() => openSigils(true)} />
    </aside>
  )
}

/**
 * Sigils de la barra lateral, como en Grimoire: combinables en modo «Todos» o «Alguno», cada uno con
 * cuántos ejemplares quedarían al marcarlo; los que darían cero no se pueden marcar.
 */
function SigilFilter({ filters, onManage }: { filters: Filters; onManage: () => void }) {
  const sigils = useSigils().data ?? []
  const toggle = useUi((s) => s.toggleFilter)
  const setFilters = useUi((s) => s.setFilters)
  const [find, setFind] = useState('')
  const search = useDeferredValue(filters.search.trim())
  // «Todos»: lo que queda con los filtros actuales (cada sigil estrecha). «Alguno»: sin contar los
  // sigils, cuántos lo tienen.
  const scope = useMemo(
    () => queryOf(filters.sigilMode === 'any' ? { ...filters, sigilIds: [] } : filters, search),
    [filters, search],
  )
  const items = useItems(scope).data
  const counts = useMemo(() => {
    const m = new Map<number, number>()
    for (const it of items ?? []) for (const id of it.sigilIds) m.set(id, (m.get(id) ?? 0) + 1)
    return m
  }, [items])
  const q = sigilKey(find)
  const shown = q
    ? sigils.filter((s) => filters.sigilIds.includes(s.id) || sigilKey(s.name).includes(q))
    : sigils

  return (
    <section>
      <div className="side-title">
        <h2>Sigils</h2>
        {sigils.length > 0 && (
          <button type="button" className="link" onClick={onManage}>
            Gestionar
          </button>
        )}
      </div>
      {sigils.length === 0 ? (
        <p className="hint">Aún no hay sigils. Se crean al añadirlos a un juego.</p>
      ) : (
        <>
          <div
            className="seg small sigil-mode"
            role="radiogroup"
            aria-label="Cómo combinar los sigils"
            title="Todos: el juego debe tener cada sigil marcado. Alguno: basta con uno."
          >
            {(['all', 'any'] as const).map((m) => (
              <button
                key={m}
                type="button"
                role="radio"
                aria-checked={filters.sigilMode === m}
                onClick={() => setFilters({ sigilMode: m })}
              >
                {m === 'all' ? 'Todos' : 'Alguno'}
              </button>
            ))}
          </div>
          {sigils.length >= SIGIL_FILTER_FROM && (
            <input
              className="sigil-find"
              type="search"
              value={find}
              placeholder="Filtrar sigils…"
              aria-label="Filtrar sigils"
              onChange={(e) => setFind(e.target.value)}
            />
          )}
          <ul>
            {shown.map((s) => {
              const on = filters.sigilIds.includes(s.id)
              const n = counts.get(s.id) ?? 0
              return (
                <Facet
                  key={s.id}
                  on={on}
                  count={n}
                  disabled={!on && n === 0}
                  onClick={() => toggle('sigilIds', s.id)}
                >
                  <SigilMark />
                  {s.name}
                </Facet>
              )
            })}
          </ul>
        </>
      )}
    </section>
  )
}
