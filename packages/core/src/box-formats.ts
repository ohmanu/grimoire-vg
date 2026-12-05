import type { PlatformId } from './platforms'

/**
 * Formatos de caja con medidas por defecto en milímetros.
 * widthMm: ancho de la portada (lo que ocupa en fondo de balda, colocada de lomo).
 * heightMm: alto. spineMm: grosor del lomo (lo que ocupa a lo ancho de la balda).
 * Son valores de referencia: cada ejemplar puede sobrescribirlos y se calibrarán midiendo cajas reales.
 */
export interface BoxFormat {
  id: string
  name: string
  widthMm: number
  heightMm: number
  spineMm: number
  platforms: readonly PlatformId[]
}

export const BOX_FORMATS = [
  {
    id: 'switch',
    name: 'Caja Switch',
    widthMm: 105,
    heightMm: 170,
    spineMm: 11,
    platforms: ['switch', 'switch2'],
  },
  {
    id: 'bluray-game',
    name: 'Blu-ray videojuego',
    widthMm: 135,
    heightMm: 170,
    spineMm: 12,
    platforms: ['ps5', 'xsx'],
  },
  {
    id: 'bluray',
    name: 'Blu-ray estándar',
    widthMm: 135,
    heightMm: 170,
    spineMm: 14,
    platforms: ['ps4', 'xone', 'ps3', 'wiiu'],
  },
  {
    id: 'dvd',
    name: 'DVD keepcase',
    widthMm: 135,
    heightMm: 190,
    spineMm: 14,
    platforms: ['ps2', 'xbox', 'x360', 'wii', 'gc', 'pc'],
  },
  {
    id: 'jewel',
    name: 'CD jewel',
    widthMm: 142,
    heightMm: 125,
    spineMm: 10,
    platforms: ['ps1', 'saturn', 'dc'],
  },
  {
    id: 'jewel-double',
    name: 'CD jewel doble',
    widthMm: 142,
    heightMm: 125,
    spineMm: 24,
    platforms: [],
  },
  {
    id: 'ds',
    name: 'Caja DS / 3DS',
    widthMm: 125,
    heightMm: 137,
    spineMm: 14,
    platforms: ['ds', '3ds'],
  },
  { id: 'umd', name: 'UMD', widthMm: 104, heightMm: 180, spineMm: 14, platforms: ['psp'] },
  { id: 'vita', name: 'PS Vita', widthMm: 105, heightMm: 135, spineMm: 11, platforms: ['vita'] },
  {
    id: 'cart-handheld',
    name: 'Cartón cartucho portátil',
    widthMm: 125,
    heightMm: 125,
    spineMm: 30,
    platforms: ['gb', 'gba'],
  },
  {
    id: 'cart-pal',
    name: 'Cartón N64 / SNES PAL',
    widthMm: 130,
    heightMm: 180,
    spineMm: 35,
    platforms: ['n64', 'snes', 'nes'],
  },
  {
    id: 'clamshell',
    name: 'Clamshell Mega Drive',
    widthMm: 135,
    heightMm: 190,
    spineMm: 30,
    platforms: ['md'],
  },
] as const satisfies readonly BoxFormat[]

export type BoxFormatId = (typeof BOX_FORMATS)[number]['id']

const formats = new Map<string, BoxFormat>(BOX_FORMATS.map((f) => [f.id, f]))

export function boxFormat(id: string): BoxFormat | undefined {
  return formats.get(id)
}

/** Formato por defecto de una plataforma (el primero que la incluye). */
export function defaultBoxFormat(platformId: PlatformId): BoxFormat | undefined {
  return BOX_FORMATS.find((f) => (f.platforms as readonly string[]).includes(platformId))
}

export interface BoxSize {
  widthMm: number
  heightMm: number
  spineMm: number
}

/** Medidas efectivas: las del ejemplar si las tiene, si no las de su formato. */
export function resolveBoxSize(
  override: Partial<BoxSize>,
  format: BoxFormat | undefined,
): BoxSize | undefined {
  const widthMm = override.widthMm ?? format?.widthMm
  const heightMm = override.heightMm ?? format?.heightMm
  const spineMm = override.spineMm ?? format?.spineMm
  if (widthMm == null || heightMm == null || spineMm == null) return undefined
  return { widthMm, heightMm, spineMm }
}
