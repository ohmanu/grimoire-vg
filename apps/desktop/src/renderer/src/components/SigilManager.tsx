import { useEffect, useRef, useState } from 'react'
import {
  SIGIL_GLYPH_KEYS,
  SigilInputSchema,
  type SigilGlyphKey,
  type SigilWithCount,
} from '@grimoire/core'
import { SigilIcon } from '@grimoire/ui'
import { plural, sigilColor } from '../labels'
import { useDeleteSigil, useSaveSigil, useSigils } from '../queries'
import { useUi } from '../store'

const COLORS = [
  '#6B4A33',
  '#8A6D3B',
  '#B4532A',
  '#A3262A',
  '#7F8C79',
  '#2F5D33',
  '#24497A',
  '#3D3A4A',
  '#141312',
]

type Draft = { id: number | null; name: string; glyph: SigilGlyphKey; color: string | null }
const blank: Draft = { id: null, name: '', glyph: 'star', color: COLORS[0]! }
const toDraft = (s: SigilWithCount): Draft => ({
  id: s.id,
  name: s.name,
  glyph: (SIGIL_GLYPH_KEYS as readonly string[]).includes(s.glyph)
    ? (s.glyph as SigilGlyphKey)
    : 'star',
  color: s.color,
})

/** Crear, editar y borrar sigils: nombre, glifo y color. */
export function SigilManager() {
  const open = useUi((s) => s.sigilsOpen)
  const setOpen = useUi((s) => s.setSigilsOpen)
  const ask = useUi((s) => s.ask)
  const notify = useUi((s) => s.notify)
  const sigils = useSigils().data ?? []
  const save = useSaveSigil()
  const del = useDeleteSigil()
  const ref = useRef<HTMLDialogElement>(null)
  const [draft, setDraft] = useState<Draft>(blank)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const d = ref.current
    if (open && d && !d.open) d.showModal()
    if (!open && d?.open) d.close()
  }, [open])

  const edit = (d: Draft) => {
    setDraft(d)
    setError(null)
  }
  const current = sigils.find((s) => s.id === draft.id)

  function submit() {
    const parsed = SigilInputSchema.safeParse(draft)
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? 'Revisa el sigil')
    save.mutate(
      { id: draft.id, data: parsed.data },
      {
        onSuccess: (s) => {
          notify(draft.id ? `${s.name} guardado` : `${s.name} creado`)
          edit({ ...draft, id: s.id, name: s.name })
        },
        onError: (e) => setError(e instanceof Error ? e.message : String(e)),
      },
    )
  }

  return (
    <dialog
      ref={ref}
      className="modal sigils"
      onClose={() => setOpen(false)}
      aria-labelledby="sigils-title"
    >
      <header className="modal-head">
        <h2 id="sigils-title">Sigils</h2>
        <button type="button" className="icon" aria-label="Cerrar" onClick={() => setOpen(false)}>
          ×
        </button>
      </header>
      <div className="sigils-body">
        <ul className="sigil-list">
          {sigils.map((s) => (
            <li key={s.id}>
              <button
                type="button"
                aria-pressed={draft.id === s.id}
                onClick={() => edit(toDraft(s))}
              >
                <SigilIcon glyph={s.glyph} style={{ color: sigilColor(s.color) }} />
                <span className="grow">{s.name}</span>
                <span className="n">{s.count}</span>
              </button>
            </li>
          ))}
          <li>
            <button
              type="button"
              className="new"
              aria-pressed={draft.id === null}
              onClick={() => edit(blank)}
            >
              + Nuevo sigil
            </button>
          </li>
        </ul>

        <form
          className="sigil-edit"
          onSubmit={(e) => {
            e.preventDefault()
            submit()
          }}
        >
          <div className="sigil-preview" style={{ color: draft.color ?? 'var(--grm-ink)' }}>
            <SigilIcon glyph={draft.glyph} size={44} />
            <span>{draft.name || 'Sin nombre'}</span>
          </div>
          <label className="field wide">
            <span className="lbl">Nombre</span>
            <input
              value={draft.name}
              maxLength={40}
              autoFocus
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            />
          </label>
          <div className="field wide">
            <span className="lbl">Glifo</span>
            <div className="glyphs" role="radiogroup" aria-label="Glifo">
              {SIGIL_GLYPH_KEYS.map((g) => (
                <button
                  key={g}
                  type="button"
                  role="radio"
                  aria-checked={draft.glyph === g}
                  aria-label={g}
                  onClick={() => setDraft({ ...draft, glyph: g })}
                >
                  <SigilIcon glyph={g} size={20} />
                </button>
              ))}
            </div>
          </div>
          <div className="field wide">
            <span className="lbl">Color</span>
            <div className="swatches" role="radiogroup" aria-label="Color">
              {COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  role="radio"
                  aria-checked={draft.color?.toLowerCase() === c.toLowerCase()}
                  aria-label={c}
                  style={{ background: c }}
                  onClick={() => setDraft({ ...draft, color: c })}
                />
              ))}
              <button
                type="button"
                role="radio"
                className="none"
                aria-checked={draft.color === null}
                aria-label="Color del tema"
                onClick={() => setDraft({ ...draft, color: null })}
              />
            </div>
          </div>
          {error && <p className="err">{error}</p>}
          <footer className="row">
            {current && (
              <button
                type="button"
                className="btn ghost danger"
                onClick={() =>
                  ask({
                    title: `¿Borrar el sigil ${current.name}?`,
                    message: current.count
                      ? `Se quita de ${plural(current.count, 'ejemplar', 'ejemplares')}. Los ejemplares no se borran.`
                      : 'Ningún ejemplar lo usa.',
                    confirmLabel: 'Borrar sigil',
                    danger: true,
                    onConfirm: () =>
                      del.mutate(current.id, {
                        onSuccess: () => {
                          notify(`${current.name} borrado`)
                          edit(blank)
                        },
                      }),
                  })
                }
              >
                Borrar
              </button>
            )}
            <span className="grow" />
            <button type="submit" className="btn primary" disabled={save.isPending}>
              {draft.id ? 'Guardar' : 'Crear sigil'}
            </button>
          </footer>
        </form>
      </div>
    </dialog>
  )
}
