import { useId, useState } from 'react'
import { sigilKey } from '@grimoire/core'
import { Sigil } from '@grimoire/ui'

/**
 * Campo de sigils, como en Grimoire: se escriben y se pulsa Intro (o coma). Sugiere los que ya
 * existen; si no existe, se crea al guardar. Retroceso en vacío quita el último.
 */
export function SigilInput({
  value,
  onChange,
  suggestions,
  id,
}: {
  value: readonly string[]
  onChange: (next: string[]) => void
  /** Los sigils que ya existen, para autocompletar. */
  suggestions: readonly string[]
  id?: string
}) {
  const [text, setText] = useState('')
  const [active, setActive] = useState(0)
  const listId = useId()
  const has = new Set(value.map(sigilKey))
  const q = sigilKey(text)
  const matches = q
    ? suggestions
        .filter((s) => !has.has(sigilKey(s)) && sigilKey(s).includes(q))
        .sort((a, b) => Number(!sigilKey(b).startsWith(q)) - Number(!sigilKey(a).startsWith(q)))
        .slice(0, 8)
    : []

  const add = (raw: string) => {
    const name = raw.trim().replace(/\s+/g, ' ').slice(0, 40)
    setText('')
    setActive(0)
    if (!name || has.has(sigilKey(name))) return
    // Si ya existe con otras mayúsculas o acentos, se usa como está escrito.
    const existing = suggestions.find((s) => sigilKey(s) === sigilKey(name))
    onChange([...value, existing ?? name])
  }
  const remove = (name: string) => onChange(value.filter((v) => v !== name))

  return (
    <div className="sigil-input">
      <div className="sigil-tokens">
        {value.map((name) => (
          <span key={name} className="sigil-token">
            <Sigil name={name} size="md" />
            <button
              type="button"
              className="icon small"
              aria-label={`Quitar el sigil ${name}`}
              onClick={() => remove(name)}
            >
              ×
            </button>
          </span>
        ))}
        <input
          id={id}
          value={text}
          role="combobox"
          aria-expanded={matches.length > 0}
          aria-controls={listId}
          aria-autocomplete="list"
          placeholder={value.length ? '' : 'Joya, Noche… (Intro o coma para añadir)'}
          onChange={(e) => {
            const v = e.target.value
            if (v.includes(',')) {
              for (const part of v.split(',').slice(0, -1)) add(part)
              setText(v.split(',').at(-1) ?? '')
            } else {
              setText(v)
              setActive(0)
            }
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              if (text.trim()) add(matches[active] ?? text)
            } else if (e.key === 'ArrowDown' && matches.length) {
              e.preventDefault()
              setActive((a) => (a + 1) % matches.length)
            } else if (e.key === 'ArrowUp' && matches.length) {
              e.preventDefault()
              setActive((a) => (a - 1 + matches.length) % matches.length)
            } else if (e.key === 'Backspace' && !text && value.length) {
              remove(value.at(-1)!)
            } else if (e.key === 'Escape' && text) {
              e.stopPropagation()
              setText('')
            }
          }}
          onBlur={() => text.trim() && add(text)}
        />
      </div>
      {matches.length > 0 && (
        <ul className="sigil-suggest" id={listId} role="listbox">
          {matches.map((s, k) => (
            <li key={s} role="option" aria-selected={k === active}>
              <button
                type="button"
                tabIndex={-1}
                // mousedown: antes de que el campo pierda el foco y añada lo escrito.
                onMouseDown={(e) => {
                  e.preventDefault()
                  add(s)
                }}
              >
                <Sigil name={s} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="hint">Elige uno que ya exista o escribe uno nuevo.</p>
    </div>
  )
}
