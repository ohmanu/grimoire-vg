import type { ReactNode } from 'react'
import { COMPLETENESS, PLATFORMS, PLAY_STATUS } from '@grimoire/core'
import { SigilIcon } from '@grimoire/ui'
import { COMPLETENESS_LABEL, STATUS_LABEL, sigilColor } from '../labels'
import { useFacets, useSigils } from '../queries'
import { activeFilterCount, useUi } from '../store'

function Facet({
  on,
  count,
  onClick,
  children,
}: {
  on: boolean
  count: number
  onClick: () => void
  children: ReactNode
}) {
  return (
    <li>
      <button type="button" className="facet" aria-pressed={on} onClick={onClick}>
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
  const sigils = useSigils().data ?? []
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
        <div className="side-title">
          <h2>Sigils</h2>
          <button type="button" className="link" onClick={() => openSigils(true)}>
            Gestionar
          </button>
        </div>
        <ul>
          {sigils.map((s) => (
            <Facet
              key={s.id}
              on={filters.sigilIds.includes(s.id)}
              count={s.count}
              onClick={() => toggle('sigilIds', s.id)}
            >
              <SigilIcon glyph={s.glyph} style={{ color: sigilColor(s.color) }} />
              {s.name}
            </Facet>
          ))}
        </ul>
        {filters.sigilIds.length > 1 && <p className="hint">Con todos los sigils marcados.</p>}
      </section>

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
    </aside>
  )
}
