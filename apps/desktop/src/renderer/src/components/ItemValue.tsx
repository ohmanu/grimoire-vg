import { useState } from 'react'
import { ItemInputSchema, type ItemDetail } from '@grimoire/core'
import { CONFIDENCE_LABEL, euros } from '../labels'
import { appraise, isAppraising, stopAppraisal, usePrices } from '../prices'
import { usePriceHistory, useScribeStatus, useSetValue } from '../queries'
import { useUi } from '../store'

const day = (at: string) => new Date(at).toLocaleDateString('es')

/** El valor de un ejemplar en su ficha: solo la cifra; de dónde sale y cómo cambiarla, en la Tasación. */
export function ItemValue({ detail }: { detail: ItemDetail }) {
  const full = useUi((s) => s.view === 'value')
  const cents = usePriceHistory(detail.id).data?.[0]?.valueCents
  if (full) return <Appraisal detail={detail} />
  if (cents == null) return null
  return (
    <section className="read-section item-value">
      <h2 className="lbl">Valor</h2>
      <p className="item-price">
        <b>{euros(cents)}</b>
      </p>
    </section>
  )
}

/** La cifra con su horquilla, sus fuentes y tu precio si prefieres ponerlo. */
function Appraisal({ detail: d }: { detail: ItemDetail }) {
  const history = usePriceHistory(d.id).data
  const claude = useScribeStatus().data
  const running = usePrices((s) => s.running.find((r) => r.ids.includes(d.id)))
  const busy = usePrices((s) => isAppraising(s, d.id))
  const alone = usePrices((s) => s.total === 1)
  const error = usePrices((s) => s.error)
  const save = useSetValue()
  const [own, setOwn] = useState<string | null>(null)
  const [bad, setBad] = useState(false)
  const v = history?.[0]

  function submit() {
    const n = own?.trim() ? Number(own.trim().replace(',', '.')) : NaN
    // Mismo límite que el precio de compra.
    const cents = Math.round(n * 100)
    if (!ItemInputSchema.shape.acquiredPriceCents.safeParse(cents).success) return setBad(true)
    save.mutate({ itemId: d.id, cents }, { onSuccess: () => setOwn(null) })
  }

  return (
    <section className="read-section item-value">
      <h2 className="lbl">Valor</h2>
      {v?.valueCents != null ? (
        <p className="item-price">
          <b>{euros(v.valueCents)}</b>
          <span className="muted">
            {v.manual
              ? `Tu precio, puesto el ${day(v.at)}`
              : `entre ${euros(v.lowCents ?? v.valueCents)} y ${euros(v.highCents ?? v.valueCents)} · ${v.confidence ? CONFIDENCE_LABEL[v.confidence] : ''} · ${day(v.at)}`}
          </span>
        </p>
      ) : (
        <p className="muted">
          {v ? `Se buscó el ${day(v.at)} y no hay precio fiable.` : 'Todavía sin tasar.'}
        </p>
      )}
      {v && !v.manual && v.note && <p className="hint">{v.note}</p>}
      {v && v.sources.length > 0 && (
        <ul className="item-sources">
          {v.sources.map((s) => (
            <li key={s.url}>
              <a href={s.url} target="_blank" rel="noreferrer">
                {s.title}
              </a>
            </li>
          ))}
        </ul>
      )}
      {own != null ? (
        <form
          className="row"
          onSubmit={(e) => {
            e.preventDefault()
            submit()
          }}
        >
          <input
            autoFocus
            className="own-price"
            inputMode="decimal"
            placeholder="Euros"
            aria-label="Tu precio en euros"
            aria-invalid={bad}
            value={own}
            onChange={(e) => {
              setOwn(e.target.value)
              setBad(false)
            }}
          />
          <button type="submit" className="btn" disabled={save.isPending}>
            Guardar
          </button>
          <button type="button" className="btn ghost" onClick={() => setOwn(null)}>
            Cancelar
          </button>
          {bad && <span className="err">Escribe una cantidad en euros, como 24,50</span>}
        </form>
      ) : busy ? (
        <div className="row" role="status">
          <span className="hint">{running?.step ?? 'En cola…'}</span>
          {alone && (
            <button type="button" className="btn ghost" onClick={stopAppraisal}>
              Cancelar
            </button>
          )}
        </div>
      ) : (
        <div className="row">
          {claude?.loggedIn && !v?.manual && (
            <button type="button" className="btn ghost" onClick={() => appraise([d])}>
              {v ? 'Tasar de nuevo' : 'Tasar con Claude'}
            </button>
          )}
          <button
            type="button"
            className="btn ghost"
            onClick={() =>
              setOwn(v?.manual ? (v.valueCents! / 100).toFixed(2).replace('.', ',') : '')
            }
          >
            {v?.manual ? 'Cambiar mi precio' : 'Poner mi precio'}
          </button>
          {v?.manual && (
            <button
              type="button"
              className="btn ghost"
              onClick={() => save.mutate({ itemId: d.id, cents: null })}
            >
              Quitar mi precio
            </button>
          )}
        </div>
      )}
      {error && !busy && <p className="err">{error}</p>}
    </section>
  )
}
