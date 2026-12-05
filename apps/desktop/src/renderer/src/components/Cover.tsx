import { memo } from 'react'
import type { ItemSummary } from '@grimoire/core'
import { platform } from '@grimoire/core/platforms'
import { MAKER_COLOR } from '../labels'
import { mediaUrl } from '../media'

/**
 * Portada a escala real: `scale` son píxeles por milímetro, así una caja de Switch se ve más
 * baja que una de PS2 y un CD más ancho. Sin imagen, una etiqueta tipográfica.
 */
export const Cover = memo(function Cover({
  item,
  scale,
}: {
  item: Pick<ItemSummary, 'title' | 'platform' | 'cover' | 'widthMm' | 'heightMm' | 'registry'>
  scale: number
}) {
  const style = {
    width: Math.round((item.widthMm ?? 135) * scale),
    height: Math.round((item.heightMm ?? 190) * scale),
  }
  if (item.cover)
    return (
      <img
        className="cover"
        src={mediaUrl(item.cover)}
        alt=""
        loading="lazy"
        decoding="async"
        draggable={false}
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
