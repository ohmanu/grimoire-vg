import { useState } from 'react'
import type { MetaCandidate, MetaGame, PlatformId, Region } from '@grimoire/core'
import { platform as platformInfo } from '@grimoire/core/platforms'
import { call } from '../api'
import { useMetaStatus } from '../queries'
import { useUi } from '../store'

const isBarcode = (s: string) => /^\d{8,14}$/.test(s.trim())

/**
 * Buscar la ficha en IGDB por nombre (o por código de barras, que se traduce a nombre) y
 * rellenar el formulario. Las imágenes llegan ya descargadas a la carpeta temporal.
 */
export function MetaSearch({
  platform,
  region,
  initial = '',
  autoFocus = false,
  onApply,
  onBarcode,
}: {
  platform: PlatformId
  region: Region | null
  initial?: string
  autoFocus?: boolean
  onApply: (game: MetaGame) => void
  onBarcode?: (code: string, platform: PlatformId | null) => void
}) {
  const status = useMetaStatus().data
  const openConnections = useUi((s) => s.setConnectionsOpen)
  const [q, setQ] = useState(initial)
  const [busy, setBusy] = useState<'search' | number | null>(null)
  const [results, setResults] = useState<MetaCandidate[] | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [notes, setNotes] = useState<string[]>([])
  const [searchPlatform, setSearchPlatform] = useState(platform)

  const run = async () => {
    const text = q.trim()
    if (!text || busy) return
    setBusy('search')
    setMessage(null)
    setNotes([])
    try {
      let query = text
      let p = platform
      if (isBarcode(text)) {
        const r = await call('meta:barcode', text)
        onBarcode?.(r.barcode, r.platform)
        if (!r.query) {
          setResults([])
          setMessage(`El código ${text} no aparece en la base de códigos. Busca por nombre.`)
          return
        }
        query = r.query
        p = r.platform ?? platform
        setMessage(`${r.product} → «${query}»`)
      }
      setSearchPlatform(p)
      const hits = await call('meta:search', { query, platform: p })
      setResults(hits)
      if (!hits.length) setMessage(`IGDB no encuentra «${query}».`)
    } catch (err) {
      setResults(null)
      setMessage(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(null)
    }
  }

  const pick = async (c: MetaCandidate) => {
    if (busy) return
    setBusy(c.igdbId)
    setMessage(null)
    try {
      // Si la ficha no está en la plataforma del ejemplar, se usa la del juego para las fechas.
      const p = c.platforms.includes(searchPlatform) ? searchPlatform : (c.platforms[0] ?? platform)
      const game = await call('meta:game', { igdbId: c.igdbId, platform: p, region })
      onApply(game)
      setResults(null)
      setNotes(game.notes)
      setQ(game.title)
    } catch (err) {
      setMessage(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(null)
    }
  }

  if (status && !status.igdb)
    return (
      <div className="meta-search off">
        <span className="muted">Conecta IGDB para rellenar la ficha buscando el juego.</span>
        <button type="button" className="btn ghost" onClick={() => openConnections(true)}>
          Conexiones
        </button>
      </div>
    )

  return (
    <div className="meta-search">
      <div className="meta-row">
        <input
          type="search"
          value={q}
          autoFocus={autoFocus}
          placeholder="Buscar en IGDB por nombre o código de barras"
          aria-label="Buscar ficha en IGDB"
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            // El formulario guarda con Intro en otros campos: aquí Intro busca.
            if (e.key === 'Enter') {
              e.preventDefault()
              void run()
            }
            if (e.key === 'Escape' && results) {
              e.stopPropagation()
              setResults(null)
            }
          }}
        />
        <button type="button" className="btn" disabled={!q.trim() || !!busy} onClick={run}>
          {busy === 'search' ? 'Buscando…' : 'Buscar'}
        </button>
      </div>
      {message && <p className="hint meta-msg">{message}</p>}
      {results && results.length > 0 && (
        <ul className="meta-results" aria-label="Resultados de IGDB">
          {results.map((c) => {
            const here = c.platforms.includes(searchPlatform)
            return (
              <li key={c.igdbId}>
                <button
                  type="button"
                  aria-busy={busy === c.igdbId}
                  disabled={!!busy && busy !== c.igdbId}
                  onClick={() => pick(c)}
                >
                  {c.cover ? (
                    <img src={c.cover} alt="" loading="lazy" draggable={false} />
                  ) : (
                    <span className="nocover" />
                  )}
                  <span className="meta-text">
                    <b>{c.title}</b>
                    <span className="muted">
                      {c.year ?? 's/f'}
                      {c.platforms.length > 0 &&
                        ` · ${c.platforms
                          .slice(0, 6)
                          .map((p) => platformInfo(p).short)
                          .join(', ')}`}
                    </span>
                  </span>
                  {!here && <span className="tag">otra plataforma</span>}
                  {busy === c.igdbId && <span className="tag">Trayendo…</span>}
                </button>
              </li>
            )
          })}
        </ul>
      )}
      {notes.length > 0 && (
        <ul className="hint meta-notes">
          {notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      )}
    </div>
  )
}
