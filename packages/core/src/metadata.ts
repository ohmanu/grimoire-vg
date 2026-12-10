import { z } from 'zod'
import { PLATFORM_IDS, type PlatformId } from './platforms'
import type { Region } from './domain'

/**
 * Fuentes de metadatos: IGDB (ficha y portadas por región), ScreenScraper (contraportada y lomo)
 * y búsqueda por código de barras. Aquí solo los contratos y las equivalencias; las llamadas
 * de red viven en el proceso principal, que es el único que conoce las claves.
 */

const PlatformIdSchema = z.enum(PLATFORM_IDS)
const RegionLike = z.enum(['PAL', 'NTSC-U', 'NTSC-J', 'NTSC-K', 'NTSC-C', 'region-free'])

/** Id de plataforma en IGDB. Se incluyen variantes regionales (Famicom, Super Famicom…). */
export const IGDB_PLATFORM: Record<PlatformId, number> = {
  ps1: 7,
  ps2: 8,
  ps3: 9,
  ps4: 48,
  ps5: 167,
  psp: 38,
  vita: 46,
  nes: 18,
  snes: 19,
  n64: 4,
  gc: 21,
  wii: 5,
  wiiu: 41,
  switch: 130,
  switch2: 508,
  gb: 33,
  gba: 24,
  ds: 20,
  '3ds': 37,
  xbox: 11,
  x360: 12,
  xone: 49,
  xsx: 169,
  md: 29,
  saturn: 32,
  dc: 23,
  pc: 6,
}
const IGDB_ALIASES: Record<number, PlatformId> = { 99: 'nes', 58: 'snes', 51: 'nes' }
const fromIgdb = new Map<number, PlatformId>([
  ...Object.entries(IGDB_PLATFORM).map(([k, v]) => [v, k as PlatformId] as const),
  ...Object.entries(IGDB_ALIASES).map(([k, v]) => [Number(k), v] as const),
])
export const platformFromIgdb = (id: number): PlatformId | undefined => fromIgdb.get(id)

/** Regiones de IGDB (release_dates y game_localizations) que valen para cada región de caja. */
export const IGDB_REGIONS: Record<Region, readonly number[]> = {
  PAL: [1, 3, 4, 8],
  'NTSC-U': [2, 8],
  'NTSC-J': [5, 8],
  'NTSC-K': [9, 8],
  'NTSC-C': [6, 8],
  'region-free': [8, 1, 2],
}

/** Qué fuentes tienen claves guardadas (nunca se devuelven las claves). */
export const MetaStatusSchema = z.object({
  igdb: z.boolean(),
  /** El sistema cifra las claves (DPAPI en Windows). */
  encrypted: z.boolean(),
})
export type MetaStatus = z.infer<typeof MetaStatusSchema>

const secret = z.string().trim().min(1, 'Obligatorio').max(300)
/** Cambios de claves: ausente = se queda como está, null = se olvida. */
export const MetaCredentialsSchema = z.object({
  igdb: z.object({ clientId: secret, clientSecret: secret }).nullable().optional(),
})
export type MetaCredentials = z.input<typeof MetaCredentialsSchema>

export const MetaSourceSchema = z.enum(['igdb'])
export type MetaSource = z.infer<typeof MetaSourceSchema>

export const MetaTestResultSchema = z.object({ ok: z.boolean(), message: z.string() })

export const MetaSearchSchema = z.object({
  query: z.string().trim().min(1).max(200),
  platform: PlatformIdSchema.optional(),
})

/** Un resultado de búsqueda: lo justo para reconocer el juego en la lista. */
export const MetaCandidateSchema = z.object({
  igdbId: z.number().int().positive(),
  title: z.string(),
  year: z.number().int().nullable(),
  platforms: z.array(PlatformIdSchema),
  /** Miniatura pública de IGDB (https://images.igdb.com/…). */
  cover: z.string().nullable(),
})
export type MetaCandidate = z.infer<typeof MetaCandidateSchema>

/** Nombre de una imagen descargada a la carpeta temporal, a la espera de guardarse. */
export const TEMP_IMAGE = /^[a-f0-9]{24}\.(jpg|png|webp)$/
export const TempImageSchema = z.string().regex(TEMP_IMAGE)

export const MetaImageSchema = z.object({
  tmp: TempImageSchema,
  /** De dónde sale: IGDB (portada de la ficha) o la web (carátulas buscadas por Claude). */
  source: z.enum(['igdb', 'web']),
  /** Región de la imagen tal como la da la fuente (eu, es, us, jp…). */
  region: z.string().nullable(),
})
export type MetaImage = z.infer<typeof MetaImageSchema>

export const MetaGameQuerySchema = z.object({
  igdbId: z.number().int().positive(),
  platform: PlatformIdSchema,
  region: RegionLike.nullable(),
})

/** La ficha lista para rellenar el formulario, con las imágenes ya descargadas. */
export const MetaGameSchema = z.object({
  igdbId: z.number().int().positive(),
  title: z.string(),
  /** La edición, si la ficha de IGDB es de una edición concreta («Launch Edition»). */
  edition: z.string().nullable(),
  originalTitle: z.string().nullable(),
  year: z.number().int().nullable(),
  /** Fecha de salida en esa plataforma y región (o la primera conocida). */
  releaseDate: z.string().nullable(),
  summary: z.string().nullable(),
  developers: z.array(z.string()),
  publishers: z.array(z.string()),
  genres: z.array(z.string()),
  images: z.object({
    front: MetaImageSchema.nullable(),
    back: MetaImageSchema.nullable(),
    spine: MetaImageSchema.nullable(),
  }),
  /** Avisos legibles para la ficha. */
  notes: z.array(z.string()),
})
export type MetaGame = z.infer<typeof MetaGameSchema>

export const BarcodeSchema = z
  .string()
  .trim()
  .regex(/^\d{8,14}$/, 'Un código de barras tiene de 8 a 14 cifras')

export const BarcodeResultSchema = z.object({
  barcode: z.string(),
  /** Nombre del producto tal como lo da la base de datos de códigos. */
  product: z.string().nullable(),
  /** Título limpio para buscar en IGDB. */
  query: z.string().nullable(),
  platform: PlatformIdSchema.nullable(),
})
export type BarcodeResult = z.infer<typeof BarcodeResultSchema>

const PLATFORM_WORDS: [RegExp, PlatformId][] = [
  [/\b(playstation|ps)\s*5\b/i, 'ps5'],
  [/\b(playstation|ps)\s*4\b/i, 'ps4'],
  [/\b(playstation|ps)\s*3\b/i, 'ps3'],
  [/\b(playstation|ps)\s*2\b/i, 'ps2'],
  [/\bps\s*vita\b|\bplaystation vita\b/i, 'vita'],
  [/\bpsp\b|\bplaystation portable\b/i, 'psp'],
  [/\b(playstation|ps1|psx|psone)\b/i, 'ps1'],
  [/\bswitch\s*2\b/i, 'switch2'],
  [/\b(nintendo\s+)?switch\b/i, 'switch'],
  [/\bwii\s*u\b/i, 'wiiu'],
  [/\bwii\b/i, 'wii'],
  [/\b3ds\b/i, '3ds'],
  [/\b(nintendo\s+)?ds\b/i, 'ds'],
  [/\bgame\s*boy\s*advance\b|\bgba\b/i, 'gba'],
  [/\bgame\s*boy\b/i, 'gb'],
  [/\bgame\s*cube\b|\bngc\b/i, 'gc'],
  [/\bnintendo\s*64\b|\bn64\b/i, 'n64'],
  [/\bsuper\s+nintendo\b|\bsnes\b/i, 'snes'],
  [/\bxbox\s+series\b/i, 'xsx'],
  [/\bxbox\s+one\b/i, 'xone'],
  [/\bxbox\s*360\b/i, 'x360'],
  [/\bxbox\b/i, 'xbox'],
  [/\bdreamcast\b/i, 'dc'],
  [/\bsaturn\b/i, 'saturn'],
  [/\bmega\s*drive\b|\bgenesis\b/i, 'md'],
  [/\b(pc|windows)\b/i, 'pc'],
]

const NOISE = [
  /\((?:[^)]*)\)|\[(?:[^\]]*)\]/g,
  /\b(pal|ntsc(-[ujkc])?|uk|eu|esp|espa[nñ]ol|import|region free)\b/gi,
  /\b(video\s*games?|videojuegos?|juego|game|disc|disco|sealed|precintado|nuevo|new)\b/gi,
  /\b(sony|nintendo|microsoft|sega)\b/gi,
]

/**
 * Del nombre comercial que da una base de códigos de barras («Silent Hill 2 (PS2) PAL») saca
 * la plataforma y un título limpio para buscar en IGDB («Silent Hill 2»).
 */
export function parseProductTitle(product: string): { query: string; platform: PlatformId | null } {
  let platform: PlatformId | null = null
  let s = product
  for (const [re, id] of PLATFORM_WORDS) {
    if (re.test(s)) {
      platform ??= id
      s = s.replace(re, ' ')
    }
  }
  for (const re of NOISE) s = s.replace(re, ' ')
  // «Título - Editora» o «Editora - Título»: el tramo más largo suele ser el título.
  const clean = (x: string) =>
    x
      .replace(/\s{2,}/g, ' ')
      .trim()
      .replace(/^[-–—:|/,\s]+|[-–—:|/,\s]+$/g, '')
  const parts = s
    .split(/\s+[-–—|/]\s+/)
    .map(clean)
    .filter(Boolean)
  const query = parts.reduce((a, b) => (b.length > a.length ? b : a), '')
  return { query, platform }
}

const EDITION_END =
  /\b(edition|edici[oó]n|steelbook|bundle|goty|game of the year|platinum|essentials|greatest hits|playstation hits|classics|day one)$/i

/**
 * Separa la edición del título cuando viene pegada («Persona 5 Royal: Launch Edition» →
 * «Persona 5 Royal» + «Launch Edition»). Corta por un paréntesis final, o por el último «:» o
 * « - », y solo si ese tramo acaba en una palabra de edición; si no, devuelve el título tal cual.
 */
export function splitEdition(title: string): { title: string; edition: string | null } {
  const t = title.trim()
  const m = /^(.+?)\s*\(([^()]+)\)$/.exec(t) ?? /^(.+?)\s*(?::|\s[-–—]\s)\s*([^:]+)$/.exec(t)
  if (m && EDITION_END.test(m[2]!.trim())) return { title: m[1]!.trim(), edition: m[2]!.trim() }
  return { title: t, edition: null }
}
