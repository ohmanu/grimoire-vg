import type { SVGProps } from 'react'

/** Glifos de sigil: trazo fino de 1,5 px en una retícula de 24. La clave se guarda en la BBDD. */
export const SIGIL_GLYPHS = {
  star: <path d="M12 3l1.9 7.1L21 12l-7.1 1.9L12 21l-1.9-7.1L3 12l7.1-1.9z" />,
  moon: <path d="M15.5 3.8a8.5 8.5 0 1 0 4.7 11.4A7 7 0 0 1 15.5 3.8z" />,
  diamond: <path d="M12 3l7 9-7 9-7-9zM5 12h14" />,
  eye: (
    <>
      <path d="M3 12q9-8.5 18 0-9 8.5-18 0z" />
      <circle cx="12" cy="12" r="2.6" />
    </>
  ),
  flame: (
    <path d="M12 3c4 5 6 8 6 11.5a6 6 0 0 1-12 0c0-3 2-4.5 3-6.5.5 2 1.5 3 2.5 3.5-.5-3 0-5.5.5-8.5z" />
  ),
} as const

export type SigilGlyph = keyof typeof SIGIL_GLYPHS

export function SigilIcon({
  glyph,
  size = 16,
  ...rest
}: SVGProps<SVGSVGElement> & { glyph: string; size?: number }) {
  const shape = SIGIL_GLYPHS[glyph as SigilGlyph] ?? SIGIL_GLYPHS.star
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinejoin="round"
      strokeLinecap="round"
      {...rest}
    >
      {shape}
    </svg>
  )
}
