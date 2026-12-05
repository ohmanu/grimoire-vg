import { useDeferredValue, useEffect, useMemo, useState } from 'react'
import type { IpcOutput, ItemSort } from '@grimoire/core'
import { platform } from '@grimoire/core/platforms'
import { SigilIcon, Wordmark } from '@grimoire/ui'
import { call } from './api'

type Items = IpcOutput<'items:list'>
type Sigils = IpcOutput<'sigils:list'>
type Stats = IpcOutput<'stats:summary'>

const SORTS: [ItemSort, string][] = [
  ['platform', 'Plataforma'],
  ['title', 'Título'],
  ['year', 'Año'],
  ['registry', 'Registro'],
]

/**
 * Pantalla de la fase 0: demuestra el camino completo BBDD → proceso principal → IPC → interfaz.
 * Las vistas Estantería, Cuadrícula y Lista llegan en las fases 1 y 2.
 */
export function App() {
  const [items, setItems] = useState<Items>([])
  const [sigils, setSigils] = useState<Sigils>([])
  const [stats, setStats] = useState<Stats | null>(null)
  const [search, setSearch] = useState('')
  const [sort, setSort] = useState<ItemSort>('platform')
  const [active, setActive] = useState<number[]>([])
  const [error, setError] = useState<string | null>(null)
  const query = useDeferredValue(search)

  useEffect(() => {
    void Promise.all([call('sigils:list'), call('stats:summary')])
      .then(([s, st]) => {
        setSigils(s)
        setStats(st)
      })
      .catch((e: unknown) => setError(String(e)))
  }, [])

  useEffect(() => {
    let live = true
    call('items:list', {
      sort,
      ...(query && { search: query }),
      ...(active.length && { sigilIds: active }),
    })
      .then((r) => live && setItems(r))
      .catch((e: unknown) => live && setError(String(e)))
    return () => {
      live = false
    }
  }, [query, sort, active])

  const sigilById = useMemo(() => new Map(sigils.map((s) => [s.id, s])), [sigils])
  const toggle = (id: number) =>
    setActive((a) => (a.includes(id) ? a.filter((x) => x !== id) : [...a, id]))

  return (
    <div className="shell">
      <header className="bar">
        <Wordmark size={18} />
        <input
          className="search"
          type="search"
          placeholder="Buscar en el grimorio…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          aria-label="Buscar"
        />
        <div className="seg" role="group" aria-label="Orden">
          {SORTS.map(([k, n]) => (
            <button key={k} type="button" aria-pressed={sort === k} onClick={() => setSort(k)}>
              {n}
            </button>
          ))}
        </div>
      </header>

      <main className="content">
        <div className="head">
          <h1>El grimorio</h1>
          {stats && (
            <p className="muted">
              <b>{stats.items}</b> ejemplares · <b>{stats.games}</b> juegos ·{' '}
              <b>{stats.platforms}</b> plataformas
            </p>
          )}
        </div>

        <div className="chips" role="group" aria-label="Sigils">
          {sigils.map((s) => (
            <button
              key={s.id}
              type="button"
              className="chip"
              aria-pressed={active.includes(s.id)}
              onClick={() => toggle(s.id)}
            >
              <SigilIcon glyph={s.glyph} /> {s.name}
            </button>
          ))}
        </div>

        {error && <p className="error">No se pudo leer el grimorio: {error}</p>}

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Registro</th>
                <th>Título</th>
                <th>Plataforma</th>
                <th>Región</th>
                <th className="r">Año</th>
                <th className="r">Caja (mm)</th>
                <th>Sigils</th>
              </tr>
            </thead>
            <tbody>
              {items.map((i) => (
                <tr key={i.id}>
                  <td className="muted">{i.registry}</td>
                  <td>{i.title}</td>
                  <td>{platform(i.platform).name}</td>
                  <td>{i.region ?? '—'}</td>
                  <td className="r">{i.year ?? '—'}</td>
                  <td className="r">
                    {i.widthMm ? `${i.widthMm} × ${i.heightMm} × ${i.spineMm}` : '—'}
                  </td>
                  <td className="sig">
                    {i.sigilIds.map((id) => {
                      const s = sigilById.get(id)
                      return s ? <SigilIcon key={id} glyph={s.glyph} aria-label={s.name} /> : null
                    })}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!items.length && !error && (
            <p className="muted empty">Ningún ejemplar cumple estos filtros.</p>
          )}
        </div>
      </main>
    </div>
  )
}
