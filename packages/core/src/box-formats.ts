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
  /**
   * Dónde va la carátula en la cara de delante, en milímetros desde la esquina de arriba a la
   * izquierda, si no ocupa toda la caja (el CD lleva el librito de 120 × 120 a la derecha de la
   * bisagra). Sin esto, la carátula ocupa la cara entera.
   */
  art?: { x: number; y: number; w: number; h: number }
  /** Igual, en la cara de atrás (mirando la caja por detrás). Sin esto, ocupa la cara entera. */
  backArt?: { x: number; y: number; w: number; h: number }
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
    platforms: ['xsx'],
  },
  {
    id: 'bluray',
    name: 'Blu-ray estándar',
    widthMm: 135,
    heightMm: 170,
    spineMm: 14,
    platforms: ['ps4', 'ps5', 'xone', 'wiiu'],
  },
  {
    // La caja de PS3 es transparente y lleva arriba una cabecera de plástico sin carátula.
    id: 'bluray-ps3',
    name: 'Blu-ray PS3',
    widthMm: 135,
    heightMm: 171,
    spineMm: 14,
    platforms: ['ps3'],
    // La cabecera mide lo mismo delante, detrás y en el lomo (capMm del estilo de PS3).
    art: { x: 2, y: 15, w: 131, h: 154 },
    backArt: { x: 2, y: 15, w: 131, h: 154 },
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
    // 15 mm de lomo y 1 mm de plástico transparente a cada lado.
    spineMm: 17,
    platforms: ['ps1', 'saturn', 'dc'],
    art: { x: 15, y: 2.5, w: 123, h: 120 },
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
    widthMm: 137,
    heightMm: 125,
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

/** La ventana de la carátula (o de la contraportada) en fracciones de la cara (0 a 1). */
export function coverWindow(
  format: BoxFormat | undefined,
  side: 'front' | 'back' = 'front',
): {
  x: number
  y: number
  w: number
  h: number
} {
  const a = side === 'back' ? format?.backArt : format?.art
  if (!format || !a) return { x: 0, y: 0, w: 1, h: 1 }
  return {
    x: a.x / format.widthMm,
    y: a.y / format.heightMm,
    w: a.w / format.widthMm,
    h: a.h / format.heightMm,
  }
}

export interface BoxSize {
  widthMm: number
  heightMm: number
  spineMm: number
}

/** Formato con las medidas que calibraste en Montaje, si las hay. */
export function calibratedFormat(
  format: BoxFormat | undefined,
  calibrated: Partial<Record<string, BoxSize>> | undefined,
): BoxFormat | undefined {
  const own = format && calibrated?.[format.id]
  return own ? { ...format, ...own } : format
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
