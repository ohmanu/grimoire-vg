import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { MetaSource } from '@grimoire/core'
import { useMetaStatus, useMetaTest, useSaveCredentials } from '../queries'
import { useUi } from '../store'

/**
 * Claves de las fuentes de metadatos. Solo viajan hacia el proceso principal, que las guarda
 * cifradas; la interfaz nunca las vuelve a ver (los campos guardados aparecen vacíos).
 */
export function ConnectionsDialog() {
  const open = useUi((s) => s.connectionsOpen)
  const setOpen = useUi((s) => s.setConnectionsOpen)
  const ref = useRef<HTMLDialogElement>(null)
  const status = useMetaStatus().data

  useEffect(() => {
    const d = ref.current
    if (open && d && !d.open) d.showModal()
    if (!open && d?.open) d.close()
  }, [open])

  return (
    <dialog
      ref={ref}
      className="modal connections"
      onClose={() => setOpen(false)}
      aria-labelledby="conn-title"
    >
      <header className="modal-head">
        <h2 id="conn-title">Conexiones</h2>
        <button type="button" className="icon" aria-label="Cerrar" onClick={() => setOpen(false)}>
          ×
        </button>
      </header>
      {open && (
        <div className="conn-body">
          <Source
            source="igdb"
            title="IGDB"
            saved={!!status?.igdb}
            fields={[
              ['clientId', 'ID de cliente', false],
              ['clientSecret', 'Secreto de cliente', true],
            ]}
            help={
              <>
                Ficha del juego, fechas por región y portada. Gratis para uso personal: crea una
                aplicación en{' '}
                <a href="https://dev.twitch.tv/console/apps" target="_blank" rel="noreferrer">
                  dev.twitch.tv/console/apps
                </a>{' '}
                (categoría «Application Integration», URL de redirección{' '}
                <code>http://localhost</code>), copia su ID de cliente y genera un secreto.
              </>
            }
          />
          <Source
            source="screenscraper"
            title="ScreenScraper"
            saved={!!status?.screenscraper}
            fields={[
              ['devId', 'Usuario desarrollador', false],
              ['devPassword', 'Clave desarrollador', true],
              ['user', 'Tu usuario (opcional)', false],
              ['password', 'Tu contraseña (opcional)', true],
            ]}
            optional={['user', 'password']}
            help={
              <>
                Contraportada y lomo por región. Las claves de desarrollador se piden en el foro de{' '}
                <a href="https://www.screenscraper.fr" target="_blank" rel="noreferrer">
                  screenscraper.fr
                </a>
                ; con tu cuenta de usuario tienes más consultas al día. Opcional: sin ScreenScraper
                solo llega la portada.
              </>
            }
          />
          <p className="hint conn-foot">
            {status?.encrypted
              ? 'Las claves se guardan cifradas por Windows en este equipo, fuera de la carpeta del grimorio: copiar tu colección no copia tus claves.'
              : 'Este sistema no ofrece cifrado: las claves solo se recuerdan hasta cerrar la app.'}{' '}
            Los códigos de barras se consultan en UPCitemdb, sin clave (unas 100 consultas al día).
          </p>
        </div>
      )}
    </dialog>
  )
}

type FieldDef = [key: string, label: string, secret: boolean]

function Source({
  source,
  title,
  saved,
  fields,
  optional = [],
  help,
}: {
  source: MetaSource
  title: string
  saved: boolean
  fields: FieldDef[]
  optional?: string[]
  help: ReactNode
}) {
  const save = useSaveCredentials()
  const test = useMetaTest()
  const notify = useUi((s) => s.notify)
  const [v, setV] = useState<Record<string, string>>({})
  const required = fields.map((f) => f[0]).filter((k) => !optional.includes(k))
  const complete = required.every((k) => v[k]?.trim())

  const submit = () =>
    save.mutate(
      { [source]: Object.fromEntries(fields.map(([k]) => [k, v[k] ?? ''])) },
      {
        onSuccess: () => {
          setV({})
          notify(`${title}: claves guardadas`)
          test.mutate(source)
        },
      },
    )

  return (
    <form
      className="conn"
      onSubmit={(e) => {
        e.preventDefault()
        if (complete) submit()
      }}
    >
      <div className="conn-title">
        <b>{title}</b>
        <span className="badge" data-on={saved || undefined}>
          {saved ? 'Conectado' : 'Sin configurar'}
        </span>
      </div>
      <p className="hint">{help}</p>
      <div className="fields">
        {fields.map(([k, label, secret]) => (
          <label key={k} className="field">
            <span className="lbl">{label}</span>
            <input
              type={secret ? 'password' : 'text'}
              autoComplete="off"
              spellCheck={false}
              value={v[k] ?? ''}
              placeholder={saved ? 'Guardado · escribe para cambiarlo' : ''}
              onChange={(e) => setV((p) => ({ ...p, [k]: e.target.value }))}
            />
          </label>
        ))}
      </div>
      <div className="row conn-actions">
        <button type="submit" className="btn primary" disabled={!complete || save.isPending}>
          Guardar
        </button>
        <button
          type="button"
          className="btn ghost"
          disabled={!saved || test.isPending}
          onClick={() => test.mutate(source)}
        >
          {test.isPending ? 'Probando…' : 'Probar'}
        </button>
        {saved && (
          <button
            type="button"
            className="btn ghost danger"
            onClick={() => save.mutate({ [source]: null }, { onSuccess: () => test.reset() })}
          >
            Olvidar
          </button>
        )}
        {test.data && (
          <span className={test.data.ok ? 'ok' : 'err'} role="status">
            {test.data.message}
          </span>
        )}
      </div>
    </form>
  )
}
