import { memo, useState, type CSSProperties } from 'react'
import {
  PLATFORM_BOXES,
  boxFormat,
  coverWindow,
  defaultBoxFormat,
  type ItemSummary,
  type PlatformId,
} from '@grimoire/core'
import { platform } from '@grimoire/core/platforms'
import { MAKER_COLOR } from '../labels'
import { mediaUrl } from '../media'

/**
 * La imagen de la portada (o de la contraportada) dentro de la caja: en su ventana (el librito del
 * CD va a la derecha de la bisagra; en PS3, bajo la cabecera de plástico) y entera, sin recortar,
 * pegada arriba; lo que no cubre se ve del plástico de la caja.
 */
export function CoverArt({
  file,
  platform: id,
  format,
  side = 'front',
  className,
  style,
}: {
  file: string
  platform: PlatformId
  /** Formato de caja del ejemplar (si no, el de su plataforma). */
  format?: string | null
  side?: 'front' | 'back'
  className?: string
  style?: CSSProperties
}) {
  const box = (format && boxFormat(format)) || defaultBoxFormat(id)
  const win = coverWindow(box, side)
  // Proporción de la ventana en milímetros reales (no en fracciones de la cara).
  const winRatio = box ? (win.w * box.widthMm) / (win.h * box.heightMm) : 1
  // Un escaneo casi de la medida (hasta un 10 % de diferencia) se ajusta a la ventana: así no queda
  // una franja de plástico por un recorte algo generoso. Si es muy distinto, se ve entero.
  const [fill, setFill] = useState(false)
  const pct = (n: number) => `${n * 100}%`
  return (
    <span
      className={`cover-art ${className ?? ''}`}
      style={{ background: PLATFORM_BOXES[id].case, ...style }}
    >
      <img
        src={mediaUrl(file)}
        alt=""
        loading="lazy"
        decoding="async"
        draggable={false}
        onLoad={(e) => {
          const { naturalWidth: w, naturalHeight: h } = e.currentTarget
          setFill(h > 0 && Math.abs(w / h / winRatio - 1) <= 0.1)
        }}
        style={{
          left: pct(win.x),
          top: pct(win.y),
          width: pct(win.w),
          height: pct(win.h),
          ...(fill && { objectFit: 'fill' }),
        }}
      />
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
    'title' | 'platform' | 'cover' | 'widthMm' | 'heightMm' | 'registry' | 'boxFormat'
  >
  scale: number
}) {
  const style = {
    width: Math.round((item.widthMm ?? 135) * scale),
    height: Math.round((item.heightMm ?? 190) * scale),
  }
  if (item.cover)
    return (
      <CoverArt
        className="cover"
        file={item.cover}
        platform={item.platform}
        format={item.boxFormat}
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
    </div>
  )
})
