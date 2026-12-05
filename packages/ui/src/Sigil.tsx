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
  triangle: <path d="M12 4l8.5 15h-17z" />,
  circle: (
    <>
      <circle cx="12" cy="12" r="8" />
      <circle cx="12" cy="12" r="1.2" />
    </>
  ),
  square: <path d="M5 5h14v14H5zM5 5l14 14" />,
  cross: <path d="M12 3v18M3 12h18M7 7l10 10M17 7L7 17" />,
  heart: (
    <path d="M12 20s-7.5-4.6-7.5-10A4.2 4.2 0 0 1 12 7.6 4.2 4.2 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z" />
  ),
  crown: <path d="M4 18h16M4 18L3 7l5 4 4-6 4 6 5-4-1 11" />,
  skull: (
    <>
      <path d="M12 3a7.5 7.5 0 0 0-4.5 13.5V20h9v-3.5A7.5 7.5 0 0 0 12 3z" />
      <circle cx="9.2" cy="11" r="1.6" />
      <circle cx="14.8" cy="11" r="1.6" />
      <path d="M11 20v-2.5M13 20v-2.5" />
    </>
  ),
  key: (
    <>
      <circle cx="8" cy="8" r="4.5" />
      <path d="M11.2 11.2L20 20M16.5 16.5l2.5-2.5M14 14l2-2" />
    </>
  ),
  bolt: <path d="M13.5 3L5 13.5h6L10 21l9-11h-6z" />,
  leaf: <path d="M5 19C5 10 10 5 19 5c0 9-5 14-14 14zM5 19l8-8" />,
  hourglass: <path d="M6 3h12M6 21h12M7 3c0 5 10 5 10 9s-10 4-10 9M17 3c0 5-10 5-10 9s10 4 10 9" />,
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
