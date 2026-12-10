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
}: {
  item: Pick<ItemSummary, 'platform' | 'edition' | 'title' | 'spine' | 'boxFormat'>
  /** Píxeles por milímetro. */
  k: number
  fontSize: number
  /** Alto mínimo de la banda, en píxeles. */
  min?: number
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
  if (item.spine) {
    const img = (key?: string) => (
      <img key={key} src={mediaUrl(item.spine!)} alt="" draggable={false} />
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
  // En la caja doble no va el logotipo de PlayStation arriba: una tira lleva la etiqueta PAL y la
  // otra, nada encima del título.
  const strip = (key?: string, label = true) => (
    <span className="spine-strip" key={key} style={{ background: s.body, color: s.ink }}>
      {s.bandMm > 0 && <i style={{ height: Math.max(min, s.bandMm * k), background: s.band }} />}
      {s.line && label && (
        <i style={{ height: Math.max(1, s.line.mm * k), background: s.line.color }} />
      )}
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
  return (
    <>
      {cap}
      {double ? (
        <span className="spine-double">
          {strip('a')}
          {hinge}
          {strip('b', false)}
        </span>
      ) : (
        strip()
      )}
    </>
  )
}
