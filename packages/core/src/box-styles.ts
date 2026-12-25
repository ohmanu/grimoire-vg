import { defaultBoxFormat, type BoxFormatId } from './box-formats'
import { PLATFORMS, type PlatformId } from './platforms'

/**
 * Cómo son las cajas de cada plataforma (las PAL, que son las de la colección): el plástico, el
 * lomo y sus variantes (Platinum, PlayStation Hits…), y qué caja llevan los juegos de varios discos.
 * Es la única fuente: de aquí salen los lomos por defecto de la estantería y las normas que leen los
 * agentes de Claude cuando miran fotos o buscan carátulas.
 */

export interface SpineStyle {
  /** Color del lomo. */
  body: string
  /** Banda de arriba (si es del mismo color que el lomo, no se distingue). */
  band: string
  /** Alto de la banda en milímetros. */
  bandMm: number
  /** Color del título. */
  ink: string
  /** Raya fina bajo la banda (la etiqueta PAL de PS1, la línea roja de PS3). */
  line?: { color: string; mm: number }
  /** Plástico transparente arriba del lomo, sin carátula (la cabecera de la caja de PS3). */
  capMm?: number
  /** Plástico transparente a cada lado del papel del lomo, en mm (la caja de CD de PS1). */
  sideMm?: number
  /** Plástico transparente arriba y abajo del papel del lomo, en mm (PS1: 123 mm de papel en 125). */
  endMm?: number
  /** Título en mayúsculas (PS1). */
  upper?: boolean
  /** Título centrado a lo largo del lomo, en vez de pegado a la banda (PS1). */
  center?: boolean
}

export interface BoxVariant {
  name: string
  /** Se reconoce en la edición o en el título. */
  match: RegExp
  spine: Partial<SpineStyle>
  /** Cómo es, para los agentes. */
  look: string
}

/** Colores de plástico que puede tener una caja (algunos juegos salen con una caja especial). */
export const CASE_COLORS = {
  blue: { name: 'Azul', color: '#1d4a9e' },
  red: { name: 'Rojo', color: '#d81e1e' },
  white: { name: 'Blanco', color: '#f2f2f2' },
  black: { name: 'Negro', color: '#141414' },
  clear: { name: 'Transparente', color: 'rgb(214 219 224 / 0.55)' },
} as const
export type CaseColorId = keyof typeof CASE_COLORS
export const CASE_COLOR_IDS = Object.keys(CASE_COLORS) as [CaseColorId, ...CaseColorId[]]

export interface PlatformBox {
  /** Plástico de la caja: lo que se ve alrededor de la carátula. */
  case: string
  /** Otros plásticos con los que sale algún juego de la plataforma (se eligen en la ficha). */
  caseOptions?: readonly CaseColorId[]
  spine: SpineStyle
  /** Cómo es la caja de verdad y su lomo, para los agentes. */
  look: string
  variants?: readonly BoxVariant[]
  /** Juegos de varios discos: otra caja más gruesa. */
  multiDisc?: {
    boxFormatId: 'jewel-double'
    look: string
    /** Franja negra de plástico (la bisagra) entre las dos tiras del lomo, en mm. */
    hingeMm: number
  }
}

const PLATINUM = /\b(platinum|platino)\b/i
const spine = (
  body: string,
  band: string,
  bandMm: number,
  ink: string,
  extra: Pick<SpineStyle, 'line' | 'capMm' | 'sideMm' | 'endMm' | 'upper' | 'center'> = {},
): SpineStyle => ({ body, band, bandMm, ink, ...extra })
const SILVER = '#c3c5c8'
const JEWEL_MULTI = {
  boxFormatId: 'jewel-double',
  look: 'hay juegos de 2 o más discos en caja gruesa de unos 24 mm (Metal Gear Solid, Final Fantasy VII) y otros en la caja normal de 17 mm (Resident Evil 2). La gruesa tiene una carátula que ocupa todo el frente, sin la franja de la bandeja, y de lado se ven dos tiras de lomo con el título separadas por una franja negra de plástico de 7 mm; esas tiras NO llevan el logotipo de PlayStation arriba (una lleva una etiqueta blanca pequeña arriba). Si el lomo lleva el logotipo de PlayStation arriba, es la caja normal aunque traiga varios discos',
  hingeMm: 7,
} as const

export const PLATFORM_BOXES: Record<PlatformId, PlatformBox> = {
  ps1: {
    case: '#1c1c1c',
    spine: spine('#141414', '#141414', 20, '#f2f2f2', {
      line: { color: '#d6d6d6', mm: 3 },
      sideMm: 1,
      endMm: 1,
      upper: true,
      center: true,
    }),
    look: 'caja de CD con la bandeja negra: a la izquierda de la carátula se ve una franja negra con «PlayStation» en gris; el librito de 120 × 120 mm lleva arriba a la izquierda el logotipo PS y debajo la etiqueta PAL. El lomo es negro: arriba el logotipo PlayStation y la etiqueta PAL gris, el título en blanco, SIEMPRE EN MAYÚSCULAS y centrado a lo largo del lomo, y abajo el código (SCES-…, SLES-…)',
    variants: [
      {
        name: 'Platinum',
        match: PLATINUM,
        spine: { body: SILVER, band: '#a9abae', bandMm: 0, ink: '#141414' },
        look: 'banda plateada en la carátula y el lomo plateado con las letras negras',
      },
    ],
    multiDisc: JEWEL_MULTI,
  },
  ps2: {
    case: CASE_COLORS.blue.color,
    caseOptions: ['black', 'red', 'white', 'clear'],
    spine: spine('#f4f4f2', '#111111', 62, '#111111'),
    look: 'caja de DVD azul (algunas ediciones especiales la traen negra, roja, blanca o transparente); el lomo es BLANCO con una franja negra arriba (el primer tercio, unos 60 mm) que lleva el logotipo PS, la etiqueta PAL blanca y «PlayStation 2» en blanco; debajo, el título en negro sobre blanco, la clasificación de edad y el código (SLES-…, SCES-…)',
    variants: [
      {
        name: 'Platinum',
        match: PLATINUM,
        spine: { body: '#111111', band: SILVER, bandMm: 62, ink: SILVER },
        look: 'arriba del lomo una banda plateada, el título en letras plateadas y el resto del lomo negro; la portada lleva una banda plateada',
      },
    ],
  },
  ps3: {
    case: 'rgb(214 219 224 / 0.55)',
    spine: spine('#1c1c1c', '#141414', 14, '#ece6dc', {
      line: { color: '#c8102e', mm: 0.8 },
      capMm: 15,
    }),
    look: 'caja Blu-ray TRANSPARENTE con una cabecera de plástico arriba (unos 17 mm, con «Blu-ray Disc» en relieve) que no lleva carátula. La carátula PAL lleva arriba una banda negra con «PS3» y «PlayStation Network» y una línea roja fina debajo. El lomo es negro: arriba «PS3» y la línea roja, el título en claro y abajo el logotipo de PlayStation Network y el código (BLES-…, BCES-…). Las primeras (2006-2009) son distintas: el lomo lleva arriba un recuadro rojo con «PS3», y la portada, a la izquierda, una franja negra vertical con «PLAYSTATION 3» que es parte de la portada, no del lomo',
    variants: [
      {
        name: 'Platinum',
        match: PLATINUM,
        spine: { band: SILVER },
        look: 'la banda de arriba del lomo y de la portada es plateada',
      },
    ],
  },
  ps4: {
    case: CASE_COLORS.blue.color,
    spine: spine('#161616', '#0070d1', 16, '#ffffff'),
    look: 'caja Blu-ray azul; el lomo lleva arriba una banda azul con el logotipo PS4 y debajo el arte del juego',
    variants: [
      {
        name: 'PlayStation Hits',
        match: /\b(playstation|ps) hits\b/i,
        spine: { band: '#e4002b' },
        look: 'la banda de arriba del lomo y de la portada es roja',
      },
    ],
  },
  ps5: {
    case: CASE_COLORS.blue.color,
    spine: spine('#161616', '#ffffff', 16, '#ffffff'),
    look: 'caja Blu-ray azul; el lomo lleva arriba una banda blanca con el logotipo PS5 en negro y debajo el arte del juego',
  },
  psp: {
    case: '#141414',
    spine: spine('#111111', '#111111', 18, '#f4f4f4'),
    look: 'caja de UMD negra y estrecha; lomo negro con el logotipo PSP arriba',
  },
  vita: {
    case: '#1f3d78',
    spine: spine('#0f2a5c', '#003791', 18, '#ffffff'),
    look: 'caja pequeña azul; lomo azul con el logotipo PS Vita arriba',
  },
  nes: {
    case: '#141414',
    spine: spine('#111111', '#c8102e', 24, '#ffffff'),
    look: 'caja de cartón; lomo negro con el título',
  },
  snes: {
    case: '#141414',
    spine: spine('#cfcac0', '#2b2b2b', 24, '#111111'),
    look: 'caja de cartón PAL; lomo gris claro con el logotipo de Super Nintendo arriba',
  },
  n64: {
    case: '#141414',
    spine: spine('#111111', '#111111', 24, '#ffffff'),
    look: 'caja de cartón; lomo negro con el logotipo de Nintendo 64 arriba',
  },
  gc: {
    case: '#141414',
    spine: spine('#1a1a1a', '#b9b9c4', 22, '#ffffff'),
    look: 'caja negra de DVD algo más estrecha; el lomo lleva arriba una banda plateada con el logotipo de GameCube',
  },
  wii: {
    case: '#f2f2f2',
    spine: spine('#f4f4f4', '#f4f4f4', 22, '#111111'),
    look: 'caja de DVD blanca; lomo blanco con el logotipo Wii en gris arriba',
  },
  wiiu: {
    case: '#1b8fc6',
    spine: spine('#f4f4f4', '#009ac7', 16, '#111111'),
    look: 'caja Blu-ray azul; el lomo lleva arriba una banda azul con el logotipo Wii U',
  },
  switch: {
    case: CASE_COLORS.clear.color,
    spine: spine('#e60012', '#e60012', 0, '#ffffff'),
    look: 'caja transparente; el lomo de la carátula es rojo entero, con el logotipo de Nintendo Switch y el título en blanco',
  },
  switch2: {
    case: CASE_COLORS.red.color,
    spine: spine('#e60012', '#e60012', 0, '#ffffff'),
    look: 'caja roja; el lomo de la carátula también es rojo, con el logotipo de Nintendo Switch 2 y el título en blanco',
  },
  gb: {
    case: '#141414',
    spine: spine('#e8e3d6', '#2c2f7a', 20, '#111111'),
    look: 'caja de cartón pequeña; lomo claro con el logotipo de Game Boy',
  },
  gba: {
    case: '#141414',
    spine: spine('#ece9e2', '#4b3f8f', 20, '#111111'),
    look: 'caja de cartón pequeña; lomo claro con el logotipo de Game Boy Advance',
  },
  ds: {
    case: '#f0f0f0',
    spine: spine('#f2f2f2', '#cfcfcf', 18, '#111111'),
    look: 'caja blanca pequeña; lomo blanco con el logotipo de Nintendo DS arriba',
  },
  '3ds': {
    case: '#f0f0f0',
    spine: spine('#f2f2f2', '#c8102e', 18, '#111111'),
    look: 'caja blanca pequeña; lomo blanco con una banda roja arriba con el logotipo de 3DS',
  },
  xbox: {
    case: '#141414',
    spine: spine('#111111', '#3a8d2f', 24, '#ffffff'),
    look: 'caja de DVD negra; lomo negro con una banda verde arriba con el logotipo de Xbox',
  },
  x360: {
    case: '#4a9a3a',
    spine: spine('#f2f2f2', '#5dc21e', 24, '#111111'),
    look: 'caja de DVD verde; el lomo lleva arriba la banda verde y blanca con el logotipo de Xbox 360',
  },
  xone: {
    case: '#107c10',
    spine: spine('#f2f2f2', '#107c10', 16, '#111111'),
    look: 'caja Blu-ray verde; el lomo lleva arriba una banda verde con el logotipo de Xbox One',
  },
  xsx: {
    case: '#107c10',
    spine: spine('#f2f2f2', '#000000', 16, '#111111'),
    look: 'caja Blu-ray verde; el lomo lleva arriba una banda negra con el logotipo de Xbox Series X',
  },
  md: {
    case: '#141414',
    spine: spine('#111111', '#111111', 34, '#ffffff'),
    look: 'caja de plástico negra (clamshell); lomo negro con el logotipo de Mega Drive arriba',
  },
  saturn: {
    case: '#141414',
    spine: spine('#111111', '#1e4aa0', 24, '#ffffff'),
    look: 'caja de CD; lomo negro con el logotipo de Sega Saturn arriba',
    multiDisc: JEWEL_MULTI,
  },
  dc: {
    case: '#e9e9e9',
    spine: spine('#f4f4f4', '#f4f4f4', 22, '#111111'),
    look: 'caja de CD blanca; lomo blanco con la espiral azul de Dreamcast (la PAL es azul)',
    multiDisc: JEWEL_MULTI,
  },
  pc: {
    case: '#141414',
    spine: spine('#2b2b2b', '#444444', 22, '#eeeeee'),
    look: 'caja de DVD o de cartón; el lomo cambia mucho según el juego',
  },
}

/** El plástico de la caja de un ejemplar: el que se eligió en su ficha o el de su plataforma. */
export function casePlastic(platform: PlatformId, caseColor?: string | null): string {
  const b = PLATFORM_BOXES[platform]
  const pick = b.caseOptions?.find((c) => c === caseColor)
  return pick ? CASE_COLORS[pick].color : b.case
}

/** La variante de la caja (Platinum…) según la edición o el título, si la hay. */
export function boxVariant(
  platform: PlatformId,
  edition: string | null | undefined,
  title = '',
): BoxVariant | null {
  const text = `${edition ?? ''} ${title}`
  return PLATFORM_BOXES[platform].variants?.find((v) => v.match.test(text)) ?? null
}

/** Colores del lomo por defecto de un ejemplar (los de su plataforma, o los de su variante). */
export function spineStyle(
  platform: PlatformId,
  edition: string | null | undefined,
  title = '',
): SpineStyle {
  const base = PLATFORM_BOXES[platform].spine
  const v = boxVariant(platform, edition, title)
  return v ? { ...base, ...v.spine } : base
}

/**
 * Caja normal o doble (PS1) según el lomo, no según el número de discos. Devuelve el formato al que
 * hay que cambiar, o null si no cambia: sin dato, en plataformas sin caja doble o si el ejemplar
 * lleva otro formato elegido a mano.
 */
export function caseFormat(
  platform: PlatformId,
  current: BoxFormatId | null | undefined,
  doubleCase: boolean | null,
): BoxFormatId | null {
  const multi = PLATFORM_BOXES[platform].multiDisc
  const normal = defaultBoxFormat(platform)?.id as BoxFormatId | undefined
  const cur = current ?? normal
  if (!multi || !normal || doubleCase == null) return null
  if (cur !== normal && cur !== multi.boxFormatId) return null
  const want = doubleCase ? multi.boxFormatId : normal
  return want === cur ? null : want
}

/** Las cajas de cada plataforma, escritas para los agentes de Claude. */
export function boxGuide(): string {
  const lines = PLATFORMS.map((p) => {
    const b = PLATFORM_BOXES[p.id]
    const extra = [
      ...(b.variants ?? []).map((v) => `${v.name}: ${v.look}`),
      b.multiDisc && `Varios discos: ${b.multiDisc.look}`,
    ].filter(Boolean)
    return `- ${p.name} (${p.id}): ${b.look}.${extra.length ? ` ${extra.join('. ')}.` : ''}`
  })
  return `Cómo son las cajas PAL de cada plataforma (sirve para reconocer la plataforma, la edición y si
una imagen es de la caja buena):
${lines.join('\n')}`
}
