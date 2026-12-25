import type { CSSProperties } from 'react'
import type { ItemSummary } from '@grimoire/core'
import { PLATFORM_BOXES, casePlastic, spineStyle } from '@grimoire/core'
import { mediaUrl } from '../media'

/**
 * El plástico transparente alrededor del papel del lomo (la caja de CD de PS1), en píxeles: a los
 * lados (x) y arriba y abajo (y). El papel ocupa el centro y la cara se rellena con ese plástico. La
 * caja doble no lleva plástico a los lados.
 */
export function spinePad(
  item: Pick<ItemSummary, 'platform' | 'edition' | 'title' | 'boxFormat'>,
  k: number,
): { x: number; y: number } {
  const s = spineStyle(item.platform, item.edition, item.title)
  return {
    x: item.boxFormat === 'jewel-double' ? 0 : (s.sideMm ?? 0) * k,
    y: (s.endMm ?? 0) * k,
  }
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
  sync = false,
}: {
  item: Pick<ItemSummary, 'platform' | 'edition' | 'title' | 'spine' | 'boxFormat' | 'caseColor'>
  /** Píxeles por milímetro. */
  k: number
  fontSize: number
  /** Alto mínimo de la banda, en píxeles. */
  min?: number
  /** Si hay foto del lomo, usarla (si no, el lomo por defecto). */
  photo?: boolean
  /** Pintar la cara ya con la foto (la caja 3D). */
  sync?: boolean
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
    // La foto del lomo es el lomo entero: cabe entera, centrada a lo ancho y a lo alto, sin recortarse ni
    // deformarse; lo que sobra (arriba y abajo, o a los lados) es el plástico de la caja.
    const plastic = { '--plastic': casePlastic(item.platform, item.caseColor) } as CSSProperties
    const img = (key?: string) => (
      <img
        key={key}
        className="spine-photo"
        src={mediaUrl(item.spine!)}
        alt=""
        decoding={sync ? 'sync' : 'auto'}
        draggable={false}
        style={plastic}
      />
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
