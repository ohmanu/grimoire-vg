import type { SVGProps } from 'react'

/**
 * Símbolo de Grimoire.vg: un String Pocket de frente con una balda de nogal y cuatro cajas;
 * la última está girando, a medio sacar. `cutout` es el color del sigil recortado (el del fondo).
 */
export function Mark({
  size = 32,
  cutout = 'var(--grm-bg)',
  ...rest
}: SVGProps<SVGSVGElement> & { size?: number; cutout?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      role="img"
      aria-label="Grimoire.vg"
      {...rest}
    >
      <rect x="7" y="8" width="2.4" height="50" rx="1.2" fill="currentColor" />
      <rect x="54.6" y="8" width="2.4" height="50" rx="1.2" fill="currentColor" />
      <rect x="13" y="22" width="6" height="28" fill="currentColor" />
      <rect x="20.5" y="27" width="5" height="23" fill="currentColor" />
      <rect x="27" y="17" width="7.5" height="33" fill="currentColor" />
      <path d="M30.75 26.5l1 2.6 2.6 1-2.6 1-1 2.6-1-2.6-2.6-1 2.6-1z" fill={cutout} />
      <path
        d="M38.5 21l9-4.5v33.5h-9z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path d="M38.5 21v29" stroke="currentColor" strokeWidth="1.8" />
      <rect x="5" y="50" width="54" height="4.5" rx="1" fill="#8A5E3F" />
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
      <Mark size={size * 1.6} />
      <span>
        grimoire<b style={{ fontWeight: 500, color: 'var(--grm-accent)' }}>.vg</b>
      </span>
    </span>
  )
}
