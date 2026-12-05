import { useRef, useState } from 'react'
import { PLATFORMS, REGIONS, type Confidence, type PlatformId, type Region } from '@grimoire/core'
import { platform as platformInfo } from '@grimoire/core/platforms'
import { REGION_LABEL } from '../labels'
import { useMetaStatus, useScribeStatus, useScribeUsage } from '../queries'
import {
  addFromTray,
  addPhotos,
  canRetry,
  cancelPhoto,
  draftOf,
  forgetPhoto,
  retryPhoto,
  useScribe,
  type Photo,
  type TrayItem,
} from '../scribe'
import { requestPanel, useUi } from '../store'

const CONFIDENCE: Record<Confidence, string> = { high: 'Seguro', medium: 'Probable', low: 'Dudoso' }
const tokens = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)} M` : `${Math.round(n / 1000)} k`)

/** Escriba: suelta fotos de tus estanterías, revisa lo que reconoce y añádelo a la colección. */
export function ScribePanel() {
  const open = useUi((s) => s.panel.mode === 'scribe')
  if (!open) return null
  return <ScribeBody />
}

function ScribeBody() {
  const photos = useScribe((s) => s.photos)
  const tray = useScribe((s) => s.tray)
  const hintPlatform = useScribe((s) => s.hintPlatform)
  const hintRegion = useScribe((s) => s.hintRegion)
  const setHints = useScribe((s) => s.setHints)
  const clearDone = useScribe((s) => s.clearDone)
  const notify = useUi((s) => s.notify)
  const openConnections = useUi((s) => s.setConnectionsOpen)
  const meta = useMetaStatus().data
  const usage = useScribeUsage().data
  const cc = useScribeStatus().data
  const [over, setOver] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  const take = async (files: readonly File[]) => {
    const errors = await addPhotos(files)
    if (errors.length) notify(errors.join(' · '), 'error')
  }

  const pending = tray.filter((t) => t.state === 'pending' || t.state === 'adding')
  const sure = pending.filter(
    (t) => t.state === 'pending' && t.confidence === 'high' && t.igdbId && t.platform,
  )
  const added = tray.filter((t) => t.state === 'added').length
  const sessionTokens = photos.reduce((s, p) => s + (p.tokens ?? 0), 0)

  const addMany = async (list: TrayItem[]) => {
    let ok = 0
    for (const t of list) {
      try {
        await addFromTray(t)
        ok++
      } catch (err) {
        notify(`${t.title}: ${err instanceof Error ? err.message : String(err)}`, 'error')
      }
    }
    if (ok) notify(`${ok} ${ok === 1 ? 'juego añadido' : 'juegos añadidos'}`)
  }

  return (
    <aside
      className="panel scribe"
      aria-label="Escriba"
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault()
          setOver(true)
        }
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false)
      }}
      onDrop={(e) => {
        e.preventDefault()
        setOver(false)
        void take([...e.dataTransfer.files])
      }}
    >
      <div className="panel-form">
        <header className="panel-head">
          <span className="eyebrow">Escriba · fotos a ficha</span>
          <button
            type="button"
            className="icon"
            aria-label="Cerrar"
            onClick={() => requestPanel({ mode: 'closed' })}
          >
            ×
          </button>
        </header>
        <div className="panel-body">
          <button
            type="button"
            className="scribe-drop"
            data-over={over || undefined}
            onClick={() => fileRef.current?.click()}
          >
            <b>Suelta aquí fotos de tus estanterías</b>
            <span className="muted">
              o pulsa para elegirlas. Lomos de frente, bien iluminados y sin reflejos.
            </span>
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="image/*,.heic,.heif"
            multiple
            hidden
            onChange={(e) => {
              void take([...(e.target.files ?? [])])
              e.target.value = ''
            }}
          />
          <div className="row scribe-hints">
            <label className="field">
              <span className="lbl">Casi todo es de</span>
              <select
                value={hintPlatform ?? ''}
                onChange={(e) =>
                  setHints({ platform: (e.target.value || null) as PlatformId | null })
                }
              >
                <option value="">Cualquier plataforma</option>
                {PLATFORMS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span className="lbl">Región</span>
              <select
                value={hintRegion ?? ''}
                onChange={(e) => setHints({ region: (e.target.value || null) as Region | null })}
              >
                <option value="">La que se vea</option>
                {REGIONS.map((r) => (
                  <option key={r} value={r}>
                    {REGION_LABEL[r]}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {cc && (
            <p className="hint scribe-engine">
              {cc.loggedIn ? (
                <>
                  Con <b>Claude Code y tu suscripción</b>
                  {cc.plan && ` (${cc.plan})`}: cuenta tokens de tu plan.
                </>
              ) : (
                <>
                  {cc.installed ? (
                    <>
                      Claude Code no tiene la sesión iniciada: en una terminal,{' '}
                      <code>claude auth login</code>.
                    </>
                  ) : (
                    'El Escriba necesita Claude Code instalado y con tu sesión iniciada.'
                  )}{' '}
                  <button type="button" className="link" onClick={() => openConnections(true)}>
                    Ver instrucciones
                  </button>
                </>
              )}
            </p>
          )}
          {meta && !meta.igdb && (
            <p className="hint">
              Sin IGDB el Escriba solo puede confirmar en la web y no trae portadas.{' '}
              <button type="button" className="link" onClick={() => openConnections(true)}>
                Conectar IGDB
              </button>
            </p>
          )}

          {photos.length > 0 && (
            <ul className="scribe-photos" aria-label="Fotos">
              {photos.map((p) => (
                <PhotoRow key={p.id} p={p} found={tray.filter((t) => t.photoId === p.id).length} />
              ))}
            </ul>
          )}

          {tray.length > 0 && (
            <section className="scribe-tray" aria-label="Bandeja de revisión">
              <div className="row scribe-tray-head">
                <b>{pending.length ? `${pending.length} por revisar` : 'Todo revisado'}</b>
                {added > 0 && <span className="muted">· {added} añadidos</span>}
                <span className="grow" />
                {sure.length > 0 && (
                  <button type="button" className="btn" onClick={() => void addMany(sure)}>
                    {sure.length === 1 ? 'Añadir el seguro' : `Añadir los ${sure.length} seguros`}
                  </button>
                )}
                <button type="button" className="btn ghost" onClick={clearDone}>
                  Limpiar revisados
                </button>
              </div>
              <ul className="scribe-items">
                {tray.map((t) => (
                  <TrayRow key={t.key} t={t} />
                ))}
              </ul>
            </section>
          )}
        </div>
        <footer className="panel-foot scribe-foot">
          <span className="muted">
            {`Esta sesión ${tokens(sessionTokens)} tokens`}
            {usage && ` · en total ${usage.runs} fotos, ${tokens(usage.tokens)} tokens`}
          </span>
        </footer>
      </div>
    </aside>
  )
}

function PhotoRow({ p, found }: { p: Photo; found: number }) {
  const busy = p.status === 'running' || p.status === 'queued'
  return (
    <li className="scribe-photo" data-status={p.status}>
      <img src={p.thumb} alt="" draggable={false} />
      <span className="meta-text">
        <b>{p.name}</b>
        <span className="muted">
          {p.status === 'queued' && 'En cola'}
          {p.status === 'running' && `${p.step ?? 'Analizando'}…`}
          {p.status === 'done' &&
            `${found} ${found === 1 ? 'juego' : 'juegos'} · ${Math.round((p.ms ?? 0) / 1000)} s`}
          {p.status === 'cancelled' && 'Cancelado'}
          {p.status === 'error' && <span className="err">{p.error}</span>}
          {p.tokens > 0 && ` · ${tokens(p.tokens)} tokens`}
        </span>
        {p.notes && <span className="muted small">{p.notes}</span>}
      </span>
      {busy ? (
        <button type="button" className="btn ghost" onClick={() => cancelPhoto(p.id)}>
          Cancelar
        </button>
      ) : (
        <>
          {(p.status === 'error' || p.status === 'cancelled') && canRetry(p.id) && (
            <button type="button" className="btn ghost" onClick={() => retryPhoto(p.id)}>
              Reintentar
            </button>
          )}
          <button
            type="button"
            className="icon"
            aria-label={`Quitar ${p.name}`}
            onClick={() => forgetPhoto(p.id)}
          >
            ×
          </button>
        </>
      )}
    </li>
  )
}

function TrayRow({ t }: { t: TrayItem }) {
  const patchItem = useScribe((s) => s.patchItem)
  const notify = useUi((s) => s.notify)
  const done = t.state === 'added' || t.state === 'dismissed'

  const add = async () => {
    try {
      await addFromTray(t)
      notify(`${t.title} añadido`)
    } catch (err) {
      notify(err instanceof Error ? err.message : String(err), 'error')
    }
  }

  return (
    <li className="scribe-item" data-state={t.state} data-confidence={t.confidence}>
      {t.cover ? (
        <img src={t.cover} alt="" loading="lazy" draggable={false} />
      ) : (
        <span className="nocover" />
      )}
      <div className="meta-text">
        <div className="row">
          <b title={t.title}>{t.title}</b>
          <span className="conf">{CONFIDENCE[t.confidence]}</span>
        </div>
        <span className="muted">
          {t.seen && t.seen.toLowerCase() !== t.title.toLowerCase() && `«${t.seen}» · `}
          {[t.region && REGION_LABEL[t.region], t.edition, t.year].filter(Boolean).join(' · ')}
        </span>
        <span className="muted small">
          {t.position}. {t.evidence}
        </span>
        {t.sources.length > 0 && (
          <span className="small sources">
            {t.sources.map((u) => (
              <a key={u} href={u} target="_blank" rel="noreferrer">
                {new URL(u).hostname.replace(/^www\./, '')}
              </a>
            ))}
          </span>
        )}
        {!done && (
          <div className="row scribe-actions">
            <select
              aria-label="Plataforma"
              value={t.platform ?? ''}
              disabled={t.state === 'adding'}
              onChange={(e) =>
                patchItem(t.key, { platform: (e.target.value || null) as PlatformId | null })
              }
            >
              <option value="">¿Plataforma?</option>
              {PLATFORMS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.short}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="btn"
              disabled={!t.platform || t.state === 'adding'}
              title={
                t.igdbId
                  ? 'Con la ficha y las imágenes de IGDB'
                  : 'Sin ficha de IGDB: solo el título'
              }
              onClick={() => void add()}
            >
              {t.state === 'adding' ? 'Añadiendo…' : 'Añadir'}
            </button>
            <button
              type="button"
              className="btn ghost"
              disabled={t.state === 'adding'}
              onClick={() => requestPanel({ mode: 'new', draft: draftOf(t) })}
            >
              Revisar
            </button>
            <button
              type="button"
              className="btn ghost"
              disabled={t.state === 'adding'}
              onClick={() => patchItem(t.key, { state: 'dismissed' })}
            >
              Descartar
            </button>
          </div>
        )}
        {t.state === 'added' && t.itemId != null && (
          <button
            type="button"
            className="link small"
            onClick={() => requestPanel({ mode: 'item', id: t.itemId! })}
          >
            Añadido · abrir ficha
          </button>
        )}
        {t.state === 'dismissed' && (
          <button
            type="button"
            className="link small"
            onClick={() => patchItem(t.key, { state: 'pending' })}
          >
            Descartado · deshacer
          </button>
        )}
      </div>
      {t.platform && <span className="tag">{platformInfo(t.platform).short}</span>}
    </li>
  )
}
