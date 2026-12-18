import type { ItemSummary } from '@grimoire/core'
import { PLATFORM_BOXES, spineStyle } from '@grimoire/core'
import { mediaUrl } from '../media'

/**
 * Lo que va dentro del lomo: la foto del lomo si la hay o, si no, el lomo por defecto con los colores
 * de su caja (banda, raya y título). La cabecera transparente de la caja de PS3 va encima de los dos,
 * y la caja doble de PS1 enseña dos tiras de lomo con la franja negra de la bisagra en medio.
 */
export function SpineArt({
  item,
  k,
  fontSize,
  min = 3,
  photo = true,
}: {
  item: Pick<ItemSummary, 'platform' | 'edition' | 'title' | 'spine' | 'boxFormat'>
  /** Píxeles por milímetro. */
  k: number
  fontSize: number
  /** Alto mínimo de la banda, en píxeles. */
  min?: number
  /** Si hay foto del lomo, usarla (si no, el lomo por defecto). */
  photo?: boolean
}) {
  const s = spineStyle(item.platform, item.edition, item.title)
  const cap = s.capMm ? <i className="spine-cap" style={{ height: s.capMm * k }} /> : null
  const double = item.boxFormat === 'jewel-double'
  const hinge = (
    <i
      className="spine-hinge"
      style={{ flexBasis: (PLATFORM_BOXES[item.platform].multiDisc?.hingeMm ?? 7) * k }}
    />
  )
  if (item.spine && photo) {
    // La foto del lomo es el lomo entero: se ajusta a la caja, sin recortar arriba ni abajo.
    const img = (key?: string) => (
      <img key={key} className="spine-photo" src={mediaUrl(item.spine!)} alt="" draggable={false} />
    )
    return (
      <>
        {cap}
        {double ? (
          <span className="spine-double">
            {img('a')}
            {hinge}
            {img('b')}
          </span>
        ) : (
          img()
        )}
      </>
    )
  }
  const strip = () => (
    <span className="spine-strip" style={{ background: s.body, color: s.ink }}>
      {s.bandMm > 0 && <i style={{ height: Math.max(min, s.bandMm * k), background: s.band }} />}
      {s.line && <i style={{ height: Math.max(1, s.line.mm * k), background: s.line.color }} />}
      <span
        className="spine-title"
        style={{
          fontSize,
          ...(s.upper && { textTransform: 'uppercase' }),
          ...(s.center && { textAlign: 'center' }),
        }}
      >
        {item.title}
      </span>
    </span>
  )
  // Caja doble de PS1, como la de verdad: ninguna tira lleva el logotipo de PlayStation arriba. La de
  // la izquierda lleva la etiqueta PAL gris, pequeña; la de la derecha, la palabra «PlayStation» en
  // vertical. Las dos, el título en mayúsculas y en negrita.
  const doubleStrip = (key: string, top: 'pal' | 'word') => (
    <span
      className="spine-strip spine-strip-double"
      key={key}
      style={{ background: s.body, color: s.ink, paddingTop: 5 * k }}
    >
      {top === 'pal' ? (
        <i
          className="spine-pal"
          style={{
            width: '62%',
            height: Math.max(6, 11 * k),
            background: s.line?.color ?? '#d6d6d6',
            color: s.body,
            fontSize: Math.max(5, 4.2 * k),
          }}
        >
          PAL
        </i>
      ) : (
        <i className="spine-word" style={{ fontSize: Math.max(5, 4.6 * k), height: 'auto' }}>
          PlayStation
        </i>
      )}
      <span
        className="spine-title"
        style={{ fontSize, fontWeight: 700, textTransform: 'uppercase', paddingTop: 5 * k }}
      >
        {item.title}
      </span>
    </span>
  )
  return (
    <>
      {cap}
      {double ? (
        <span className="spine-double">
          {doubleStrip('a', 'pal')}
          {hinge}
          {doubleStrip('b', 'word')}
        </span>
      ) : (
        strip()
      )}
    </>
  )
}
