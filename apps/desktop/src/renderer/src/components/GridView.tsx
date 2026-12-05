import { useMemo, useRef } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import type { ItemSummary, SigilWithCount } from '@grimoire/core'
import { platform } from '@grimoire/core/platforms'
import { SigilIcon } from '@grimoire/ui'
import { useWidth } from '../hooks'
import { sigilColor } from '../labels'
import { useUi } from '../store'
import { Cover } from './Cover'
import { clickItem } from './selection'

const GAP = 24
const CAPTION = 58

/** Mosaico virtualizado de portadas, cada una a su proporción real. */
export function GridView({ items, sigils }: { items: ItemSummary[]; sigils: SigilWithCount[] }) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const width = useWidth(scrollRef)
  const density = useUi((s) => s.density)
  const selection = useUi((s) => s.selection)
  const openId = useUi((s) => (s.panel.mode === 'item' ? s.panel.id : null))
  const liftedId = useUi((s) => s.showcase?.id ?? null)

  const cols = Math.max(1, Math.floor((width - 2 * GAP + GAP) / (density + GAP)))
  const rows = Math.ceil(items.length / cols)
  // La caja más grande del catálogo (150 × 190 mm) llena la celda; el resto, a la misma escala.
  const coverH = Math.round(density * 1.27)
  const scale = Math.min(coverH / 190, density / 150)
  const order = useMemo(() => items.map((i) => i.id), [items])
  const sigilById = useMemo(() => new Map(sigils.map((s) => [s.id, s])), [sigils])
  const selected = useMemo(() => new Set(selection), [selection])

  // eslint-disable-next-line react-hooks/incompatible-library -- TanStack Virtual devuelve funciones nuevas en cada render
  const v = useVirtualizer({
    count: rows,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => coverH + CAPTION + GAP,
    overscan: 3,
  })

  return (
    <div className="scroll" ref={scrollRef}>
      <div className="grid-inner" style={{ height: v.getTotalSize() + GAP }}>
        {width > 0 &&
          v.getVirtualItems().map((row) => (
            <div
              key={`${row.key}-${cols}`}
              className="grid-row"
              style={{
                transform: `translateY(${row.start + GAP}px)`,
                gridTemplateColumns: `repeat(${cols}, ${density}px)`,
                gap: GAP,
                height: coverH + CAPTION,
              }}
            >
              {items.slice(row.index * cols, row.index * cols + cols).map((it) => (
                <button
                  key={it.id}
                  type="button"
                  className="tile"
                  aria-pressed={selected.has(it.id)}
                  data-open={openId === it.id || undefined}
                  data-lifted={liftedId === it.id || undefined}
                  data-box={it.id}
                  onClick={(e) => clickItem(e, it.id, order, 'front')}
                  title={`${it.title} · ${platform(it.platform).name}`}
                >
                  <span className="tile-cover" style={{ height: coverH }}>
                    <Cover item={it} scale={scale} />
                  </span>
                  <span className="tile-title">{it.title}</span>
                  <span className="tile-meta">
                    <span>
                      {platform(it.platform).short}
                      {it.year ? ` · ${it.year}` : ''}
                    </span>
                    <span className="tile-sigils">
                      {it.sigilIds.slice(0, 4).map((id) => {
                        const s = sigilById.get(id)
                        return s ? (
                          <SigilIcon
                            key={id}
                            glyph={s.glyph}
                            size={13}
                            style={{ color: sigilColor(s.color) }}
                          />
                        ) : null
                      })}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          ))}
      </div>
    </div>
  )
}
