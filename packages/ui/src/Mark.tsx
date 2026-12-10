import type { SVGProps } from 'react'

/**
 * Símbolo de Grimoire.vg: bloques de guardado de una tarjeta de memoria, 3 × 3 bloques iguales
 * en rojo sobre fondo transparente.
 */
export const MARK_BLOCKS = [0, 36, 72]
export const MARK_BLOCK = 28

export function Mark({ size = 32, ...rest }: SVGProps<SVGSVGElement> & { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      role="img"
      aria-label="Grimoire.vg"
      {...rest}
    >
      {MARK_BLOCKS.flatMap((y) =>
        MARK_BLOCKS.map((x) => (
          <rect
            key={`${x}-${y}`}
            x={x}
            y={y}
            width={MARK_BLOCK}
            height={MARK_BLOCK}
            fill="var(--grm-signal-r)"
          />
        )),
      )}
    </svg>
  )
}

export function Wordmark({ size = 20 }: { size?: number }) {
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: size * 0.55,
        fontSize: size,
        fontWeight: 300,
        letterSpacing: '-0.01em',
      }}
    >
      <Mark size={size * 1.2} />
      <span>
        grimoire<b style={{ fontWeight: 500, color: 'var(--grm-accent)' }}>.vg</b>
      </span>
    </span>
  )
}
