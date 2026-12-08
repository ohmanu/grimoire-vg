/**
 * Un sigil: la etiqueta de la colección. El rombo es su marca, la misma en toda la app
 * (como un sello de lacre); el color lo pone el tema.
 */
export function Sigil({
  name,
  count,
  size = 'sm',
}: {
  name: string
  count?: number | undefined
  size?: 'sm' | 'md'
}) {
  return (
    <span className={`sigil sigil-${size}`}>
      <SigilMark />
      <span className="sigil-name">{name}</span>
      {count !== undefined && <span className="sigil-count">{count}</span>}
    </span>
  )
}

/** El rombo del sigil, solo. */
export function SigilMark() {
  return <span className="sigil-mark" aria-hidden="true" />
}
