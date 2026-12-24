import { useEffect, useRef, useState } from 'react'
import {
  MARKETS,
  type Completeness,
  type Condition,
  type OracleField,
  type OracleStep,
  type PlayStatus,
} from '@grimoire/core'
import { platform as platformInfo } from '@grimoire/core/platforms'
import { COMPLETENESS_LABEL, CONDITION_LABEL, STATUS_LABEL, plural } from '../labels'
import {
  applyOracle,
  askOracle,
  cancelOracle,
  dismissOracle,
  useOracle,
  type OracleMessage,
} from '../oracle'
import { useScribeStatus } from '../queries'
import { requestPanel, useUi } from '../store'

const SUGGESTIONS = [
  '¿Cuántos juegos tengo por plataforma?',
  '¿Qué tengo pendiente de empezar?',
  '¿Qué juegos no tienen contraportada?',
  'Pon el sigil «Favoritos» a mis juegos con nota 9 o más',
]

const FIELD_LABEL: Record<OracleField, string> = {
  status: 'Partida',
  completeness: 'Completitud',
  condition: 'Estado',
  personalRating: 'Nota',
  market: 'Versión',
  edition: 'Edición',
  playtimeH: 'Horas',
  acquiredFrom: 'Comprado en',
  notes: 'Notas',
}

function show(field: OracleField | null, v: string | number | null): string {
  if (v == null || v === '') return '—'
  switch (field) {
    case 'status':
      return STATUS_LABEL[v as PlayStatus] ?? String(v)
    case 'completeness':
      return COMPLETENESS_LABEL[v as Completeness] ?? String(v)
    case 'condition':
      return CONDITION_LABEL[v as Condition] ?? String(v)
    case 'market':
      return MARKETS.find((m) => m.id === v)?.name ?? String(v)
    case 'personalRating':
      return `${v}/10`
    case 'playtimeH':
      return `${v} h`
    default:
      return String(v)
  }
}

function stepTitle(s: OracleStep): string {
  const c = s.change
  if (c.action === 'add_sigil') return `Poner el sigil «${c.sigil}»${s.newSigil ? ' (nuevo)' : ''}`
  if (c.action === 'remove_sigil') return `Quitar el sigil «${c.sigil}»`
  return `${FIELD_LABEL[c.field!]} → ${show(c.field, c.value)}`
}

/** Oráculo: pregúntale a tu colección; los cambios se aplican solo si los aceptas. */
export function OraclePanel() {
  const open = useUi((s) => s.panel.mode === 'oracle')
  if (!open) return null
  return <OracleBody />
}

function OracleBody() {
  const messages = useOracle((s) => s.messages)
  const running = useOracle((s) => s.running)
  const clear = useOracle((s) => s.clear)
  const openSettings = useUi((s) => s.setSettingsOpen)
  const cc = useScribeStatus().data
  const [text, setText] = useState('')
  const endRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' })
  }, [messages.length, running?.step])
  useEffect(() => inputRef.current?.focus(), [])

  const send = (q = text) => {
    if (!q.trim() || running) return
    setText('')
    void askOracle(q)
  }

  return (
    <aside className="panel oracle" aria-label="Oráculo">
      <div className="panel-form">
        <header className="panel-head">
          <span className="eyebrow">Oráculo · tu colección</span>
          <span className="row">
            {messages.length > 0 && !running && (
              <button type="button" className="btn ghost small" onClick={clear}>
                Nueva
              </button>
            )}
            <button
              type="button"
              className="icon"
              aria-label="Cerrar"
              onClick={() => requestPanel({ mode: 'closed' })}
            >
              ×
            </button>
          </span>
        </header>
        <div className="panel-body oracle-log" aria-live="polite">
          {cc && !cc.loggedIn && (
            <p className="hint">
              {cc.installed ? (
                <>
                  Claude Code no tiene la sesión iniciada: en una terminal,{' '}
                  <code>claude auth login</code>.
                </>
              ) : (
                'El Oráculo necesita Claude Code instalado y con tu sesión iniciada.'
              )}{' '}
              <button type="button" className="link" onClick={() => openSettings(true)}>
                Ver instrucciones
              </button>
            </p>
          )}
          {messages.length === 0 && (
            <div className="oracle-empty">
              <p className="muted">
                Pregunta lo que quieras sobre tu colección o pídele cambios: poner sigils, cambiar
                el estado de partida, la nota… Antes de tocar nada te enseña qué va a cambiar.
              </p>
              <div className="oracle-suggest">
                {SUGGESTIONS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    className="chip"
                    disabled={!!running}
                    onClick={() => send(s)}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          )}
          {messages.map((m) => (
            <Message key={m.id} m={m} />
          ))}
          {running && (
            <div className="oracle-msg oracle-thinking">
              <span className="dot" aria-hidden />
              <span className="muted">{running.step}…</span>
              <button type="button" className="link" onClick={cancelOracle}>
                Cancelar
              </button>
            </div>
          )}
          <div ref={endRef} />
        </div>
        <footer className="panel-foot oracle-input">
          <textarea
            ref={inputRef}
            rows={2}
            value={text}
            placeholder="¿Cuántos juegos de PS2 tengo sin empezar?"
            aria-label="Pregunta al Oráculo"
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                send()
              }
            }}
          />
          <button
            type="button"
            className="btn primary"
            disabled={!text.trim() || !!running}
            onClick={() => send()}
          >
            Preguntar
          </button>
        </footer>
      </div>
    </aside>
  )
}

const MAX_CHIPS = 24

/** Las negritas de Markdown (**así**) se ven en negrita; el resto, tal cual. */
const rich = (text: string) =>
  text.split(/\*\*(.+?)\*\*/g).map((part, k) => (k % 2 ? <b key={k}>{part}</b> : part))

function Message({ m }: { m: OracleMessage }) {
  const setSelection = useUi((s) => s.setSelection)
  const [all, setAll] = useState(false)
  if (m.role === 'user')
    return (
      <div className="oracle-msg oracle-user">
        <p>{m.text}</p>
      </div>
    )
  const items = m.items ?? []
  const shown = all ? items : items.slice(0, MAX_CHIPS)
  return (
    <div className="oracle-msg oracle-reply" data-error={m.error || undefined}>
      <p className="oracle-text">{rich(m.text)}</p>
      {items.length > 0 && (
        <div className="oracle-items">
          {shown.map((i) => (
            <button
              key={i.id}
              type="button"
              className="chip"
              title={`${i.registry} · abrir la ficha`}
              onClick={() => requestPanel({ mode: 'item', id: i.id })}
            >
              {i.title}
              <span className="muted">{platformInfo(i.platform).short}</span>
            </button>
          ))}
          {items.length > shown.length && (
            <button type="button" className="link" onClick={() => setAll(true)}>
              y {items.length - shown.length} más
            </button>
          )}
          {items.length > 1 && (
            <button
              type="button"
              className="link"
              title="Selecciónalos en la colección para editarlos juntos"
              onClick={() => setSelection(items.map((i) => i.id))}
            >
              Seleccionar {plural(items.length, 'ejemplar', 'ejemplares')}
            </button>
          )}
        </div>
      )}
      {m.steps && m.steps.length > 0 && <Proposal m={m} steps={m.steps} />}
    </div>
  )
}

function Proposal({ m, steps }: { m: OracleMessage; steps: OracleStep[] }) {
  const total = new Set(steps.flatMap((s) => s.rows.map((r) => r.id))).size
  return (
    <section className="oracle-proposal" aria-label="Cambios propuestos">
      {steps.map((s, k) => (
        <div key={k} className="oracle-step">
          <b>{stepTitle(s)}</b>
          <span className="muted">
            {' '}
            · {plural(s.rows.length, 'ejemplar', 'ejemplares')}
            {s.skipped > 0 && ` (${s.skipped} ya estaban así o no se pueden)`}
          </span>
          <ul>
            {s.rows.map((r) => (
              <li key={r.id}>
                <span className="t">{r.title}</span>
                <span className="muted"> {platformInfo(r.platform).short}</span>
                {s.change.action === 'set_field' && (
                  <span className="diff">
                    <s>{show(s.change.field, r.before)}</s> → {show(s.change.field, r.after)}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      ))}
      <div className="row oracle-actions">
        {m.outcome === 'applied' ? (
          <span className="ok">Aplicado</span>
        ) : m.outcome === 'dismissed' ? (
          <span className="muted">Descartado</span>
        ) : (
          <>
            <button
              type="button"
              className="btn primary"
              disabled={m.outcome === 'applying'}
              onClick={() => void applyOracle(m.id)}
            >
              {m.outcome === 'applying'
                ? 'Aplicando…'
                : `Aplicar a ${plural(total, 'ejemplar', 'ejemplares')}`}
            </button>
            <button
              type="button"
              className="btn ghost"
              disabled={m.outcome === 'applying'}
              onClick={() => dismissOracle(m.id)}
            >
              Descartar
            </button>
          </>
        )}
      </div>
    </section>
  )
}
