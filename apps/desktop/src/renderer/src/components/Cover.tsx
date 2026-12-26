import { memo, type CSSProperties } from 'react'
import {
  boxFormat,
  casePlastic,
  coverWindow,
  defaultBoxFormat,
  type ItemSummary,
  type PlatformId,
} from '@grimoire/core'
import { platform } from '@grimoire/core/platforms'
import { MAKER_COLOR } from '../labels'
import { mediaUrl } from '../media'

/**
 * El plástico de un juego precintado sobre una cara: una franja de luz y los bordes con brillo. En la
 * caja 3D, `angle` es hacia dónde mira la cara y la luz la cruza al girar (`--glint`).
 */
export function Film({ angle }: { angle?: number | undefined }) {
  return <i className="film" data-angle={angle} aria-hidden="true" />
}

/**
 * La imagen de la portada (o de la contraportada) dentro de la caja: en su ventana (el librito del
 * CD va a la derecha de la bisagra; en PS3, bajo la cabecera de plástico) y entera, sin recortar,
 * centrada a lo ancho y a lo alto y sin deformarse nunca; lo que no cubre (arriba y abajo, o a los lados) se ve del
 * plástico de la caja (el de su plataforma o el especial del ejemplar).
 */
export function CoverArt({
  src,
  platform: id,
  format,
  caseColor,
  side = 'front',
  sync = false,
  sealed = false,
  className,
  style,
}: {
  /** Dirección de la imagen (`mediaUrl` o `tempUrl`). */
  src: string
  platform: PlatformId
  /** Formato de caja del ejemplar (si no, el de su plataforma). */
  format?: string | null
  /** Plástico especial del ejemplar (una PS2 roja…). */
  caseColor?: string | null
  side?: 'front' | 'back'
  /** Pintar la cara ya con la imagen (la caja 3D): si no, sale un instante del color del plástico. */
  sync?: boolean
  /** Precintado: con su plástico por encima. */
  sealed?: boolean
  className?: string
  style?: CSSProperties
}) {
  const box = (format && boxFormat(format)) || defaultBoxFormat(id)
  const win = coverWindow(box, side)
  const pct = (n: number) => `${n * 100}%`
  return (
    <span
      className={`cover-art ${className ?? ''}`}
      style={{ background: casePlastic(id, caseColor), ...style }}
    >
      <img
        src={src}
        alt=""
        loading={sync ? 'eager' : 'lazy'}
        decoding={sync ? 'sync' : 'async'}
        draggable={false}
        style={{
          left: pct(win.x),
          top: pct(win.y),
          width: pct(win.w),
          height: pct(win.h),
        }}
      />
      {sealed && <Film />}
    </span>
  )
}

/**
 * Portada a escala real: `scale` son píxeles por milímetro, así una caja de Switch se ve más
 * baja que una de PS2 y un CD más ancho. Sin imagen, una etiqueta tipográfica.
 */
export const Cover = memo(function Cover({
  item,
  scale,
}: {
  item: Pick<
    ItemSummary,
    | 'title'
    | 'platform'
    | 'cover'
    | 'widthMm'
    | 'heightMm'
    | 'registry'
    | 'boxFormat'
    | 'caseColor'
    | 'completeness'
  >
  scale: number
}) {
  const style = {
    width: Math.round((item.widthMm ?? 135) * scale),
    height: Math.round((item.heightMm ?? 190) * scale),
  }
  const sealed = item.completeness === 'sealed'
  if (item.cover)
    return (
      <CoverArt
        className="cover"
        src={mediaUrl(item.cover)}
        platform={item.platform}
        format={item.boxFormat}
        caseColor={item.caseColor}
        sealed={sealed}
        style={style}
      />
    )
  const p = platform(item.platform)
  return (
    <div className="cover cover-blank" style={style} aria-hidden="true">
      <span className="band" style={{ background: MAKER_COLOR[p.maker] ?? 'var(--grm-tinta)' }}>
        {p.short}
      </span>
      <span className="t">{item.title}</span>
      <span className="r">{item.registry}</span>
      {sealed && <Film />}
    </div>
  )
})
