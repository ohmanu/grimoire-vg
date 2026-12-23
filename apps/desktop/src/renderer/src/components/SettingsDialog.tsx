import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { MetaCredentials, MetaSource } from '@grimoire/core'
import { useMetaStatus, useMetaTest, useSaveCredentials, useScribeStatus } from '../queries'
import { useUi } from '../store'
import { LibraryBackup } from './LibraryBackup'

/**
 * Configuración: apariencia, copias de la colección y conexiones. Claves de las fuentes de metadatos: Solo viajan hacia el proceso principal, que las guarda
 * cifradas; la interfaz nunca las vuelve a ver (los campos guardados aparecen vacíos).
 */
export function SettingsDialog() {
  const open = useUi((s) => s.settingsOpen)
  const setOpen = useUi((s) => s.setSettingsOpen)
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
      aria-labelledby="settings-title"
    >
      <header className="modal-head">
        <h2 id="settings-title">Configuración</h2>
        <button type="button" className="icon" aria-label="Cerrar" onClick={() => setOpen(false)}>
          ×
        </button>
      </header>
      {open && (
        <div className="conn-body">
          <h3 className="settings-section">Apariencia</h3>
          <ThemeSwitch />
          <PlainSpinesSwitch />
          <PlatformBreakSwitch />
          <h3 className="settings-section">Colección</h3>
          <LibraryBackup />
          <h3 className="settings-section">Conexiones</h3>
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
                Ficha del juego, fechas por región y una portada provisional. Gratis para uso
                personal: crea una aplicación en{' '}
                <a href="https://dev.twitch.tv/console/apps" target="_blank" rel="noreferrer">
                  dev.twitch.tv/console/apps
                </a>{' '}
                (categoría «Application Integration», URL de redirección{' '}
                <code>http://localhost</code>), copia su ID de cliente y genera un secreto.
              </>
            }
          />
          <ClaudeCode />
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
      { [source]: Object.fromEntries(fields.map(([k]) => [k, v[k] ?? ''])) } as MetaCredentials,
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

/** El Escriba y las carátulas usan Claude Code con la sesión de tu suscripción: aquí no se guarda ninguna clave. */
function ClaudeCode() {
  const status = useScribeStatus()
  const s = status.data
  const label = !s
    ? 'Comprobando…'
    : s.loggedIn
      ? `Conectado${s.plan ? ` · ${s.plan}` : ''}`
      : s.installed
        ? 'Sin sesión'
        : 'No instalado'
  return (
    <section className="conn">
      <div className="conn-title">
        <b>Claude Code (Escriba y carátulas)</b>
        <span className="badge" data-on={s?.loggedIn || undefined}>
          {label}
        </span>
      </div>
      <p className="hint">
        Con tu suscripción de Claude (Pro o Max), sin claves: reconoce los juegos de tus fotos y
        busca en internet las carátulas de cada caja (portada, contraportada y lomo de su región).
        Grimoire solo apunta los tokens que usa de tu plan.
      </p>
      <ol className="hint conn-steps">
        <li>
          Instala Claude Code: en PowerShell, <code>irm https://claude.ai/install.ps1 | iex</code>{' '}
          (más opciones en{' '}
          <a href="https://claude.com/claude-code" target="_blank" rel="noreferrer">
            claude.com/claude-code
          </a>
          ).
        </li>
        <li>
          Inicia sesión con tu cuenta de Claude: en una terminal, <code>claude auth login</code>.
        </li>
        <li>Pulsa Probar.</li>
      </ol>
      <div className="row conn-actions">
        <button
          type="button"
          className="btn ghost"
          disabled={status.isFetching}
          onClick={() => void status.refetch()}
        >
          {status.isFetching ? 'Probando…' : 'Probar'}
        </button>
        {s && !status.isFetching && (
          <span className={s.loggedIn ? 'ok' : 'err'} role="status">
            {s.loggedIn
              ? 'Listo: el Escriba usará tu suscripción.'
              : s.installed
                ? 'Falta iniciar sesión: claude auth login.'
                : 'No encuentro Claude Code en este equipo.'}
          </span>
        )}
      </div>
    </section>
  )
}

/** Lomos por defecto en la estantería, aunque haya foto del lomo; en la caja 3D se ve la foto. */
function PlainSpinesSwitch() {
  const plain = useUi((s) => s.plainSpines)
  const setPlain = useUi((s) => s.setPlainSpines)
  return (
    <div className="conn theme-row">
      <label className="switch">
        <input
          type="checkbox"
          role="switch"
          checked={plain}
          onChange={(e) => setPlain(e.target.checked)}
        />
        <span className="switch-track" aria-hidden="true" />
        <span>Lomos por defecto en la estantería</span>
      </label>
      <span className="hint">La caja 3D sigue mostrando el lomo original</span>
    </div>
  )
}

/** Con el orden por plataforma, la primera caja de cada plataforma empieza balda. */
function PlatformBreakSwitch() {
  const on = useUi((s) => s.platformBreak)
  const setOn = useUi((s) => s.setPlatformBreak)
  return (
    <div className="conn theme-row">
      <label className="switch">
        <input
          type="checkbox"
          role="switch"
          checked={on}
          onChange={(e) => setOn(e.target.checked)}
        />
        <span className="switch-track" aria-hidden="true" />
        <span>Cada plataforma empieza balda</span>
      </label>
      <span className="hint">En la estantería, con el orden por plataforma</span>
    </div>
  )
}

/** Modo oscuro: sigue al sistema hasta que se toca; luego se recuerda. */
function ThemeSwitch() {
  const theme = useUi((s) => s.theme)
  const setTheme = useUi((s) => s.setTheme)
  const [systemDark, setSystemDark] = useState(
    () => window.matchMedia('(prefers-color-scheme: dark)').matches,
  )
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const on = (e: MediaQueryListEvent) => setSystemDark(e.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  const dark = theme ? theme === 'dark' : systemDark
  return (
    <div className="conn theme-row">
      <label className="switch">
        <input
          type="checkbox"
          role="switch"
          checked={dark}
          onChange={(e) => setTheme(e.target.checked ? 'dark' : 'light')}
        />
        <span className="switch-track" aria-hidden="true" />
        <span>Modo oscuro</span>
      </label>
      <span className="hint">
        {theme ? (
          <button type="button" className="link" onClick={() => setTheme(null)}>
            Seguir al sistema
          </button>
        ) : (
          'Sigue al tema de Windows'
        )}
      </span>
    </div>
  )
}
