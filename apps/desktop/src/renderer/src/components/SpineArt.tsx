import type { ItemSummary } from '@grimoire/core'
import { PLATFORM_BOXES, spineStyle } from '@grimoire/core'
import { mediaUrl } from '../media'

/**
 * El plástico transparente a cada lado del lomo (la caja de CD de PS1), en píxeles: el lomo ocupa el
 * centro y la cara que lo contiene se rellena con ese plástico. La caja doble no lo lleva.
 */
export function spineSide(
  item: Pick<ItemSummary, 'platform' | 'edition' | 'title' | 'boxFormat'>,
  k: number,
): number {
  if (item.boxFormat === 'jewel-double') return 0
  return (spineStyle(item.platform, item.edition, item.title).sideMm ?? 0) * k
}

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
  // Caja doble de PS1: ninguna tira lleva el logotipo de PlayStation arriba. La de la izquierda lleva
  // la etiqueta blanca, sin texto. Las dos, el título en mayúsculas y en negrita.
  const doubleStrip = (key: string, label: boolean) => (
    <span
      className="spine-strip spine-strip-double"
      key={key}
      style={{ background: s.body, color: s.ink, paddingTop: 5 * k }}
    >
      {label && (
        <i
          className="spine-pal"
          style={{ width: '62%', height: Math.max(6, 11 * k), background: '#f2f2f2' }}
        />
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
          {doubleStrip('a', true)}
          {hinge}
          {doubleStrip('b', false)}
        </span>
      ) : (
        strip()
      )}
    </>
  )
}
