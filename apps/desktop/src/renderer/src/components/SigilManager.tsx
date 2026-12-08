import { useEffect, useRef, useState } from 'react'
import { sigilKey, type SigilWithCount } from '@grimoire/core'
import { SigilMark } from '@grimoire/ui'
import { plural } from '../labels'
import { useDeleteSigil, useRenameSigil, useSigils } from '../queries'
import { useUi } from '../store'

/**
 * Gestionar sigils, como en Grimoire: renombrar, fundir (renombrar a un nombre que ya existe une
 * los dos) y borrar. Los sigils se crean al escribirlos en la ficha de un juego.
 */
export function SigilManager() {
  const open = useUi((s) => s.sigilsOpen)
  const setOpen = useUi((s) => s.setSigilsOpen)
  const sigils = useSigils().data ?? []
  const ref = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const d = ref.current
    if (open && d && !d.open) d.showModal()
    if (!open && d?.open) d.close()
  }, [open])

  return (
    <dialog
      ref={ref}
      className="modal sigils"
      onClose={() => setOpen(false)}
      aria-labelledby="sigils-title"
    >
      <header className="modal-head">
        <h2 id="sigils-title">Gestionar sigils</h2>
        <button type="button" className="icon" aria-label="Cerrar" onClick={() => setOpen(false)}>
          ×
        </button>
      </header>
      <div className="sigils-body">
        <p className="muted">
          Renombra un sigil escribiendo encima; si le pones el nombre de otro, los dos se unen. Los
          sigils nuevos se crean al añadirlos a un juego.
        </p>
        {sigils.length === 0 ? (
          <p className="hint">Aún no hay sigils.</p>
        ) : (
          <ul className="sigil-list">
            {sigils.map((s) => (
              <SigilRow key={`${s.id}:${s.name}`} s={s} all={sigils} />
            ))}
          </ul>
        )}
      </div>
    </dialog>
  )
}

function SigilRow({ s, all }: { s: SigilWithCount; all: SigilWithCount[] }) {
  const ask = useUi((st) => st.ask)
  const notify = useUi((st) => st.notify)
  const rename = useRenameSigil()
  const del = useDeleteSigil()
  const [name, setName] = useState(s.name)

  const commit = () => {
    const next = name.trim().replace(/\s+/g, ' ')
    if (!next || next === s.name) return setName(s.name)
    const other = all.find((x) => x.id !== s.id && sigilKey(x.name) === sigilKey(next))
    const go = () =>
      rename.mutate(
        { id: s.id, name: next },
        {
          onSuccess: (kept) =>
            notify(other ? `«${s.name}» unido a «${kept.name}»` : `Ahora se llama «${kept.name}»`),
          onError: () => setName(s.name),
        },
      )
    if (!other) return go()
    ask({
      title: `¿Unir «${s.name}» con «${other.name}»?`,
      message: `Los ${plural(s.count, 'juego', 'juegos')} con «${s.name}» pasan a tener «${other.name}», y «${s.name}» desaparece.`,
      confirmLabel: 'Unir',
      onConfirm: go,
    })
    setName(s.name)
  }

  return (
    <li>
      <SigilMark />
      <input
        value={name}
        maxLength={40}
        aria-label={`Nombre del sigil ${s.name}`}
        onChange={(e) => setName(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur()
          if (e.key === 'Escape') {
            e.stopPropagation()
            e.preventDefault()
            setName(s.name)
          }
        }}
      />
      <span className="n">{plural(s.count, 'juego', 'juegos')}</span>
      <button
        type="button"
        className="icon small"
        aria-label={`Borrar el sigil ${s.name}`}
        title="Borrar"
        onClick={() =>
          ask({
            title: `¿Borrar el sigil «${s.name}»?`,
            message: s.count
              ? `Se quita de ${plural(s.count, 'juego', 'juegos')}. Los juegos no se borran.`
              : 'No lo usa ningún juego.',
            confirmLabel: 'Borrar sigil',
            danger: true,
            onConfirm: () => del.mutate(s.id, { onSuccess: () => notify(`«${s.name}» borrado`) }),
          })
        }
      >
        ×
      </button>
    </li>
  )
}
