import { useEffect, useRef } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import type { BackupStatus } from '@grimoire/core'
import { call } from '../api'
import { queryClient } from '../queries'
import { useUi } from '../store'

const KEY = ['library-status']

const size = (b: number) =>
  b >= 1024 * 1024 * 1024
    ? `${(b / 1024 ** 3).toFixed(1)} GB`
    : b >= 1024 * 1024
      ? `${(b / 1024 ** 2).toFixed(1)} MB`
      : `${Math.max(1, Math.round(b / 1024))} KB`

const when = (iso: string) => {
  const d = new Date(iso)
  return Number.isNaN(d.getTime())
    ? iso
    : d.toLocaleString('es-ES', { dateStyle: 'medium', timeStyle: 'short' })
}

/**
 * Un .grimoire abierto con doble clic: al arrancar o con la app ya abierta, se comprueba y se
 * abre Configuración con la confirmación de restaurarlo.
 */
export function listenIncomingArchive(): () => void {
  const check = () =>
    void call('library:incoming')
      .then((info) => {
        if (!info) return
        const ui = useUi.getState()
        ui.setArchive(info)
        ui.setSettingsOpen(true)
      })
      .catch((e: unknown) =>
        useUi.getState().notify(e instanceof Error ? e.message : String(e), 'error'),
      )
  check()
  return window.grimoire.onLibraryIncoming(check)
}

/**
 * Copias de la colección: un .grimoire con la BBDD y las imágenes. Las automáticas se hacen solas
 * (una al día); exportar e importar sirven para llevarla a otro equipo.
 */
export function LibraryBackup() {
  const notify = useUi((s) => s.notify)
  const status = useQuery({ queryKey: KEY, queryFn: () => call('library:status') })
  const pending = useUi((s) => s.archive)
  const setPending = useUi((s) => s.setArchive)
  const confirmRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (pending) confirmRef.current?.scrollIntoView({ block: 'nearest' })
  }, [pending])
  const fail = (e: unknown) => notify(e instanceof Error ? e.message : String(e), 'error')
  const set = (s: BackupStatus) => queryClient.setQueryData(KEY, s)

  const config = useMutation({
    mutationFn: (c: { auto: boolean; keep: number }) => call('library:config', c),
    onSuccess: set,
    onError: fail,
  })
  const now = useMutation({
    mutationFn: () => call('library:backupNow'),
    onSuccess: (e) => {
      notify(`Copia hecha: ${size(e.bytes)}`)
      void queryClient.invalidateQueries({ queryKey: KEY })
    },
    onError: fail,
  })
  const exp = useMutation({
    mutationFn: () => call('library:export'),
    onSuccess: (r) => {
      if (r) notify(`Exportada: ${r.name} · ${r.items} juegos · ${size(r.bytes)}`)
    },
    onError: fail,
  })
  const open = useMutation({
    mutationFn: (file: string | null) => call('library:open', { file }),
    onSuccess: (info) => info && setPending(info),
    onError: fail,
  })
  const restore = useMutation({
    mutationFn: (token: string) => call('library:restore', token),
    onError: fail,
  })

  const s = status.data
  const busy = now.isPending || exp.isPending || open.isPending || restore.isPending
  return (
    <section className="conn backups">
      <div className="conn-title">
        <b>Copias de la colección</b>
        <span className="badge" data-on={s?.auto || undefined}>
          {s ? (s.auto ? 'Automáticas' : 'Desactivadas') : '…'}
        </span>
      </div>
      <p className="hint">
        Un archivo <code>.grimoire</code> lleva la colección entera: juegos, estantería y carátulas.
        Ábrelo en otro equipo con Importar. Las claves de las conexiones no van dentro.
      </p>

      {s && (
        <div className="row backups-auto">
          <label className="switch">
            <input
              type="checkbox"
              role="switch"
              checked={s.auto}
              onChange={(e) => config.mutate({ auto: e.target.checked, keep: s.keep })}
            />
            <span className="switch-track" aria-hidden="true" />
            <span>Una copia al día</span>
          </label>
          <label className="backups-keep">
            Guardar las últimas
            <select
              value={s.keep}
              onChange={(e) => config.mutate({ auto: s.auto, keep: Number(e.target.value) })}
            >
              {[3, 7, 14, 30].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}

      <div className="row conn-actions">
        <button type="button" className="btn ghost" disabled={busy} onClick={() => now.mutate()}>
          {now.isPending ? 'Copiando…' : 'Hacer copia ahora'}
        </button>
        <button type="button" className="btn ghost" disabled={busy} onClick={() => exp.mutate()}>
          {exp.isPending ? 'Exportando…' : 'Exportar…'}
        </button>
        <button
          type="button"
          className="btn ghost"
          disabled={busy}
          onClick={() => open.mutate(null)}
        >
          Importar…
        </button>
        <button
          type="button"
          className="link"
          onClick={() => void call('library:reveal').catch(fail)}
        >
          Abrir la carpeta de copias
        </button>
      </div>

      {s && s.list.length > 0 && (
        <ul className="backups-list" aria-label="Copias automáticas">
          {s.list.map((e) => (
            <li key={e.file}>
              <span>{when(e.createdAt)}</span>
              <span className="hint">{size(e.bytes)}</span>
              <button
                type="button"
                className="link"
                disabled={busy}
                onClick={() => open.mutate(e.file)}
              >
                Restaurar…
              </button>
            </li>
          ))}
        </ul>
      )}

      {pending && (
        <div
          ref={confirmRef}
          className="backups-confirm"
          role="alertdialog"
          aria-label="Restaurar la colección"
        >
          <p>
            <b>{pending.name}</b>: {pending.items} juegos, {pending.media} carátulas,{' '}
            {size(pending.bytes)}, del {when(pending.createdAt)}.
          </p>
          <p className="hint">
            Sustituye la colección de ahora. Antes se hace una copia de la actual y la carpeta de
            antes se guarda al lado. La app se reinicia.
          </p>
          <div className="row conn-actions">
            <button
              type="button"
              className="btn"
              disabled={restore.isPending}
              onClick={() => restore.mutate(pending.token)}
            >
              {restore.isPending ? 'Restaurando…' : 'Restaurar y reiniciar'}
            </button>
            <button
              type="button"
              className="btn ghost"
              disabled={restore.isPending}
              onClick={() => setPending(null)}
            >
              Cancelar
            </button>
          </div>
        </div>
      )}
    </section>
  )
}
