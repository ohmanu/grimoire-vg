import { useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { localDay, valueByDay, type DayValue, type ItemSummary } from '@grimoire/core'
import { useWidth } from '../hooks'
import { euros, plural, signedEuros } from '../labels'
import { useValueTimeline } from '../queries'

const HEIGHT = 220
const PAD = { top: 12, right: 16, bottom: 28, left: 72 }
const DAY_MS = 24 * 60 * 60 * 1000

const parse = (day: string) => {
  const [y, m, d] = day.split('-').map(Number)
  return new Date(y!, m! - 1, d)
}
/** Número de día, para colocar las fechas a su distancia real (sin los saltos del cambio de hora). */
const dayNumber = (day: string) => Date.parse(`${day}T00:00:00Z`) / DAY_MS
const dayName = (n: number) => new Date(n * DAY_MS).toISOString().slice(0, 10)
const longDate = (day: string) =>
  parse(day).toLocaleDateString('es', { day: 'numeric', month: 'long', year: 'numeric' })

/** Marcas redondas del eje de euros. Un cambio pequeño no llena la gráfica: abarca al menos un 10 %. */
function moneyAxis(values: readonly number[]): { from: number; to: number; ticks: number[] } {
  const min = Math.min(...values)
  const max = Math.max(...values)
  const extra = Math.max(0, max * 0.1 - (max - min)) / 2
  const raw = Math.max(100, (max - min + 2 * extra) / 3)
  const unit = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 5, 10].find((m) => m * unit >= raw)! * unit
  const from = Math.max(0, Math.floor((min - extra) / step) * step)
  const to = Math.max(from + step, Math.ceil((max + extra) / step) * step)
  const ticks = Array.from(
    { length: Math.round((to - from) / step) + 1 },
    (_, i) => from + i * step,
  )
  return { from, to, ticks }
}

/** El valor total de los ejemplares que se ven, día a día, con las tasaciones guardadas. */
export function ValueChart({ items }: { items: readonly ItemSummary[] }) {
  const points = useValueTimeline().data
  const days = useMemo(
    () => valueByDay(points ?? [], new Set(items.map((i) => i.id)), localDay(new Date())),
    [points, items],
  )
  if (!days.length) return null
  return (
    <section className="value-time">
      <h2 className="lbl">Valor en el tiempo</h2>
      {days.length > 1 ? (
        <>
          <Plot days={days} />
          <DayTable days={days} />
        </>
      ) : (
        <p className="hint">
          La gráfica empieza mañana: hoy es el primer día con precios de estos juegos.
        </p>
      )}
    </section>
  )
}

function Plot({ days }: { days: readonly DayValue[] }) {
  const ref = useRef<HTMLDivElement>(null)
  const width = useWidth(ref)
  const [at, setAt] = useState<number | null>(null)

  const first = dayNumber(days[0]!.day)
  const span = dayNumber(days.at(-1)!.day) - first
  const plotW = Math.max(1, width - PAD.left - PAD.right)
  const plotH = HEIGHT - PAD.top - PAD.bottom
  const axis = moneyAxis(days.map((d) => d.cents))
  const x = (n: number) => PAD.left + ((n - first) / span) * plotW
  const y = (cents: number) => PAD.top + ((axis.to - cents) / (axis.to - axis.from)) * plotH
  const spots = days.map((d) => ({ x: x(dayNumber(d.day)), y: y(d.cents) }))
  const line = `M${spots.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join('L')}`
  // Con sitio, un punto por día: así se ve cuáles se tasaron y cuáles une la línea.
  const dots = plotW / days.length >= 24

  const steps = Math.min(span, Math.max(1, Math.floor(plotW / 130)))
  const dates = Array.from({ length: steps + 1 }, (_, i) => first + Math.round((i * span) / steps))
  const years = days[0]!.day.slice(0, 4) !== days.at(-1)!.day.slice(0, 4)
  const shortDate = (n: number) =>
    parse(dayName(n)).toLocaleDateString('es', {
      day: 'numeric',
      month: 'short',
      ...(years && { year: '2-digit' }),
    })

  const nearest = (px: number) =>
    spots.reduce((best, p, i) => (Math.abs(p.x - px) < Math.abs(spots[best]!.x - px) ? i : best), 0)
  const onKey = (e: KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key]
    if (!step) return
    // Las flechas pasan de un ejemplar a otro en el resto de la app.
    e.preventDefault()
    e.stopPropagation()
    setAt((i) => Math.min(days.length - 1, Math.max(0, (i ?? days.length - 1) + step)))
  }

  const i = at == null ? null : Math.min(at, days.length - 1)
  const mark = spots[i ?? days.length - 1]!
  const seen = i == null ? null : days[i]!
  const before = i ? days[i - 1]! : null
  return (
    <div
      ref={ref}
      className="value-plot"
      tabIndex={0}
      role="group"
      aria-label={`Valor total: ${euros(days[0]!.cents, 0)} el ${longDate(days[0]!.day)}, ${euros(days.at(-1)!.cents, 0)} el ${longDate(days.at(-1)!.day)}. Usa las flechas para ver cada día.`}
      onKeyDown={onKey}
      onFocus={(e) => {
        if (e.currentTarget.matches(':focus-visible')) setAt(days.length - 1)
      }}
      onBlur={() => setAt(null)}
      onPointerMove={(e) =>
        setAt(nearest(e.clientX - e.currentTarget.getBoundingClientRect().left))
      }
      onPointerLeave={() => setAt(null)}
    >
      {width > 0 && (
        <svg width={width} height={HEIGHT} aria-hidden="true">
          {axis.ticks.map((t) => (
            <g key={t}>
              <line className="grid" x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} />
              <text x={PAD.left - 10} y={y(t)} dy="0.32em" textAnchor="end">
                {euros(t, 0)}
              </text>
            </g>
          ))}
          {dates.map((n, k) => (
            <text
              key={n}
              x={x(n)}
              y={HEIGHT - 8}
              textAnchor={k === 0 ? 'start' : k === steps ? 'end' : 'middle'}
            >
              {shortDate(n)}
            </text>
          ))}
          {seen && (
            <line className="cross" x1={mark.x} x2={mark.x} y1={PAD.top} y2={HEIGHT - PAD.bottom} />
          )}
          <path className="line" d={line} />
          {dots &&
            spots.map((p, n) => <circle key={n} className="day" cx={p.x} cy={p.y} r={2.5} />)}
          <circle className="dot" cx={mark.x} cy={mark.y} r={4.5} />
        </svg>
      )}
      {seen && (
        <div
          className="value-tip"
          role="status"
          style={{
            top: PAD.top,
            ...(mark.x > width / 2 ? { right: width - mark.x + 12 } : { left: mark.x + 12 }),
          }}
        >
          <b>{euros(seen.cents, 0)}</b>
          {before && before.cents !== seen.cents && (
            <span>{signedEuros(seen.cents - before.cents)}</span>
          )}
          <span className="muted">{longDate(seen.day)}</span>
          <span className="muted">
            {plural(seen.count, 'juego con precio', 'juegos con precio')}
          </span>
        </div>
      )}
    </div>
  )
}

/** Los mismos datos en una tabla, del último día al primero. */
function DayTable({ days }: { days: readonly DayValue[] }) {
  return (
    <details className="value-fold">
      <summary className="lbl">Ver los datos</summary>
      <table className="value-days">
        <thead>
          <tr>
            <th scope="col">Día</th>
            <th scope="col">Valor</th>
            <th scope="col">Cambio</th>
            <th scope="col">Con precio</th>
          </tr>
        </thead>
        <tbody>
          {days
            .map((d, i) => (
              <tr key={d.day}>
                <td>{longDate(d.day)}</td>
                <td>{euros(d.cents, 0)}</td>
                <td>{i ? signedEuros(d.cents - days[i - 1]!.cents) : '—'}</td>
                <td>{d.count}</td>
              </tr>
            ))
            .reverse()}
        </tbody>
      </table>
    </details>
  )
}
