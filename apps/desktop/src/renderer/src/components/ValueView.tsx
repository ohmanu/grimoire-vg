import { useMemo, useState, type ReactNode } from 'react'
import { APPRAISE_BATCH, market, type ItemSummary } from '@grimoire/core'
import { platform } from '@grimoire/core/platforms'
import {
  COMPLETENESS_LABEL,
  CONDITION_LABEL,
  CONFIDENCE_LABEL,
  euros,
  plural,
  signedEuros,
} from '../labels'
import { appraise, pendingAppraisal, stopAppraisal, usePrices } from '../prices'
import { useScribeStatus } from '../queries'
import { requestPanel, useUi } from '../store'
import { Cover } from './Cover'
import { ValueChart } from './ValueChart'

const TOP = 15
const OLD_DAYS = 90

type Priced = ItemSummary & { value: NonNullable<ItemSummary['value']> & { cents: number } }
const isPriced = (i: ItemSummary): i is Priced => i.value?.cents != null
const sum = (l: readonly number[]) => l.reduce((a, b) => a + b, 0)

/** Tasación: lo que vale la colección que se ve (respeta los filtros), en euros. */
export function ValueView({ items }: { items: ItemSummary[] }) {
  const setFilters = useUi((s) => s.setFilters)
  const setView = useUi((s) => s.setView)
  const ask = useUi((s) => s.ask)
  const claude = useScribeStatus().data
  const job = usePrices()
  // La antigüedad se mira al abrir la sección.
  const [limit] = useState(() => Date.now() - OLD_DAYS * 24 * 60 * 60 * 1000)
  const busy = job.running.length > 0 || job.queue.length > 0

  const d = useMemo(() => {
    const priced = items.filter(isPriced).sort((a, b) => b.value.cents - a.value.cents)
    const byPlatform = new Map<ItemSummary['platform'], { cents: number; n: number }>()
    for (const i of priced) {
      const p = byPlatform.get(i.platform) ?? { cents: 0, n: 0 }
      byPlatform.set(i.platform, { cents: p.cents + i.value.cents, n: p.n + 1 })
    }
    const moved = priced.filter((i) => i.value.firstCents != null)

    return {
      priced,
      total: sum(priced.map((i) => i.value.cents)),
      low: sum(priced.map((i) => i.value.lowCents ?? i.value.cents)),
      high: sum(priced.map((i) => i.value.highCents ?? i.value.cents)),
      platforms: [...byPlatform].sort((a, b) => b[1].cents - a[1].cents),
      moved,
      change: sum(moved.map((i) => i.value.cents - i.value.firstCents!)),
      weak: priced.filter((i) => i.value.confidence === 'low'),
      unpriced: items.filter((i) => i.value && i.value.cents == null),
      pending: pendingAppraisal(items),
      // Todos menos los que tienen tu precio, que manda siempre.
      again: items.filter((i) => !i.value?.manual),
      tried: items.some((i) => i.value && !i.value.manual),
      old: priced.filter((i) => !i.value.manual && Date.parse(i.value.at) < limit),
    }
  }, [items, limit])

  const confirm = (list: readonly ItemSummary[], title: string, extra = '') =>
    ask({
      title,
      message: `Claude busca en internet lo que se paga por cada uno según su versión, edición, completitud y estado: ${plural(Math.ceil(list.length / APPRAISE_BATCH), 'consulta', 'consultas')} de tu plan, de cinco en cinco juegos. Puedes parar cuando quieras: lo ya tasado se queda.${extra && ` ${extra}`}`,
      confirmLabel: 'Tasar',
      onConfirm: () => appraise(list),
    })
  const max = d.platforms[0]?.[1].cents ?? 1

  return (
    <div className="scroll value">
      <div className="value-bar">
        {busy ? (
          <div className="value-job" role="status">
            <progress max={job.total} value={job.done} aria-label="Avance de la tasación" />
            <span>
              {job.done} de {job.total}
            </span>
            <span className="muted value-step">{job.running[0]?.step}</span>
            <button type="button" className="btn ghost" onClick={stopAppraisal}>
              Parar
            </button>
          </div>
        ) : (
          <>
            {d.pending.length > 0 && (
              <button
                type="button"
                className="btn primary"
                disabled={!claude?.loggedIn}
                onClick={() =>
                  confirm(
                    d.pending,
                    `¿Tasar ${plural(d.pending.length, 'ejemplar', 'ejemplares')}?`,
                  )
                }
              >
                Tasar {plural(d.pending.length, 'pendiente', 'pendientes')}
              </button>
            )}
            {d.old.length > 0 && (
              <button
                type="button"
                className="btn ghost"
                disabled={!claude?.loggedIn}
                title={`Tasados hace más de ${OLD_DAYS} días`}
                onClick={() =>
                  confirm(
                    d.old,
                    `¿Volver a tasar ${plural(d.old.length, 'ejemplar', 'ejemplares')}?`,
                  )
                }
              >
                Actualizar {plural(d.old.length, 'precio antiguo', 'precios antiguos')}
              </button>
            )}
            {d.tried && d.again.length > d.pending.length && (
              <button
                type="button"
                className="btn ghost"
                disabled={!claude?.loggedIn}
                title="Vuelve a buscar el precio de todos los que se ven, aunque ya lo tengan"
                onClick={() =>
                  confirm(
                    d.again,
                    `¿Retasar ${plural(d.again.length, 'ejemplar', 'ejemplares')}?`,
                    'Van todos los que se ven con los filtros de ahora, también los que ya tienen precio; los precios que has puesto tú no se tocan.',
                  )
                }
              >
                Retasar todo
              </button>
            )}
            {d.priced.length > 0 && (
              <button type="button" className="btn ghost" onClick={() => exportCsv(d.priced)}>
                Exportar a Excel (CSV)
              </button>
            )}
            {claude && !claude.loggedIn && (
              <span className="hint">
                Para tasar hace falta Claude Code con tu sesión: Configuración › Conexiones.
              </span>
            )}
          </>
        )}
        {job.error && <span className="err">{job.error}</span>}
      </div>

      {!d.priced.length && (
        <div className="empty-state">
          <h2>Todavía no hay precios</h2>
          <p className="muted">
            Claude busca lo que se paga por cada juego según su versión, edición, completitud y
            estado. También puedes poner tú el precio: abre su ficha y vuelve a esta sección.
          </p>
        </div>
      )}
      {d.priced.length > 0 && (
        <dl className="value-totals">
          <Total label="Valor estimado" note={`entre ${euros(d.low, 0)} y ${euros(d.high, 0)}`}>
            {euros(d.total, 0)}
          </Total>
          <Total
            label="Con precio"
            note={d.unpriced.length ? `${d.unpriced.length} buscados sin precio` : undefined}
          >
            {d.priced.length} <small>de {items.length}</small>
          </Total>
          <Total label="De media" note="por ejemplar con precio">
            {d.priced.length ? euros(Math.round(d.total / d.priced.length), 0) : '—'}
          </Total>
          {d.moved.length > 0 && (
            <Total
              label="Desde la primera tasación"
              note={`en ${plural(d.moved.length, 'ejemplar tasado', 'ejemplares tasados')} más de una vez`}
            >
              {signedEuros(d.change)}
            </Total>
          )}
        </dl>
      )}

      {d.priced.length > 0 && <ValueChart items={items} />}
      {d.priced.length > 0 && (
        <div className="value-cols">
          <section>
            <h2 className="lbl">Los más caros</h2>
            <ol className="value-list">
              {d.priced.slice(0, TOP).map((i) => (
                <Row key={i.id} item={i} />
              ))}
            </ol>
            {d.priced.length > TOP && (
              <button
                type="button"
                className="link"
                onClick={() => {
                  setFilters({ sort: 'value', desc: true })
                  setView('list')
                }}
              >
                Ver todos por valor
              </button>
            )}
          </section>
          <div>
            <section>
              <h2 className="lbl">Por plataforma</h2>
              <ul className="value-bars">
                {d.platforms.map(([id, p]) => (
                  <li key={id}>
                    <button
                      type="button"
                      title={`Ver solo ${platform(id).name}`}
                      onClick={() => setFilters({ platforms: [id] })}
                    >
                      <span>{platform(id).name}</span>
                      <span className="muted">{p.n}</span>
                      <b>{euros(p.cents, 0)}</b>
                      <i style={{ width: `${Math.max(1, (p.cents / max) * 100)}%` }} />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
            {d.weak.length > 0 && (
              <Fold title={`Poco fiables (${d.weak.length})`}>
                {d.weak.map((i) => (
                  <Row key={i.id} item={i} />
                ))}
              </Fold>
            )}
            {d.unpriced.length > 0 && (
              <Fold title={`Buscados sin precio (${d.unpriced.length})`}>
                {d.unpriced.map((i) => (
                  <Row key={i.id} item={i} />
                ))}
              </Fold>
            )}
          </div>
        </div>
      )}
      <p className="hint value-foot">
        Son estimaciones de lo que se paga entre particulares, en euros; una tienda ofrece menos.
        Sin edición escrita se tasa la regular.
      </p>
    </div>
  )
}

function Total({
  label,
  note,
  children,
}: {
  label: string
  note?: string | undefined
  children: ReactNode
}) {
  return (
    <div>
      <dt className="lbl">{label}</dt>
      <dd>{children}</dd>
      {note && <p className="muted">{note}</p>}
    </div>
  )
}

function Fold({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details className="value-fold">
      <summary className="lbl">{title}</summary>
      <ol className="value-list">{children}</ol>
    </details>
  )
}

function Row({ item: i }: { item: ItemSummary }) {
  const v = i.value
  const facts = [
    platform(i.platform).name,
    market(i.market).name,
    i.edition ?? 'Regular',
    i.completeness && COMPLETENESS_LABEL[i.completeness],
    i.condition && CONDITION_LABEL[i.condition],
  ]
  return (
    <li>
      <button type="button" onClick={() => requestPanel({ mode: 'item', id: i.id })}>
        <span className="value-thumb">
          <Cover item={i} scale={0.24} />
        </span>
        <span className="value-name">
          <b>{i.title}</b>
          <span className="muted">{facts.filter(Boolean).join(' · ')}</span>
        </span>
        <span className="value-price">
          <b>{v?.cents != null ? euros(v.cents) : 'Sin precio'}</b>
          <span className="muted">
            {v?.stale && !v.manual ? 'Por actualizar' : v?.manual ? 'Tu precio' : null}
            {v && !v.stale && !v.manual && v.confidence ? CONFIDENCE_LABEL[v.confidence] : null}
          </span>
        </span>
      </button>
    </li>
  )
}

/** Listado para el seguro: punto y coma, coma decimal y UTF-8 con marca, como lo abre Excel en español. */
function exportCsv(items: readonly Priced[]): void {
  const cell = (v: string | number | null) => `"${String(v ?? '').replace(/"/g, '""')}"`
  const money = (c: number | null) => (c == null ? '' : (c / 100).toFixed(2).replace('.', ','))
  const rows = items.map((i) => [
    i.registry,
    i.title,
    platform(i.platform).name,
    market(i.market).name,
    i.edition ?? 'Regular',
    i.completeness ? COMPLETENESS_LABEL[i.completeness] : '',
    i.condition ? CONDITION_LABEL[i.condition] : '',
    money(i.value.cents),
    money(i.value.lowCents),
    money(i.value.highCents),
    i.value.manual ? 'Tu precio' : i.value.confidence ? CONFIDENCE_LABEL[i.value.confidence] : '',
    new Date(i.value.at).toLocaleDateString('es'),
  ])
  const head = [
    'Registro',
    'Título',
    'Plataforma',
    'Versión',
    'Edición',
    'Completitud',
    'Estado',
    'Valor (€)',
    'Mínimo (€)',
    'Máximo (€)',
    'Fiabilidad',
    'Tasado el',
  ]
  const text = [head, ...rows].map((r) => r.map(cell).join(';')).join('\r\n')
  const url = URL.createObjectURL(new Blob([`\uFEFF${text}`], { type: 'text/csv' }))
  const a = document.createElement('a')
  a.href = url
  a.download = `Tasación Grimoire ${new Date().toISOString().slice(0, 10)}.csv`
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
