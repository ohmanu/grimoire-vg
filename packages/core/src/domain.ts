import { z } from 'zod'
import { BOX_FORMATS, type BoxFormatId } from './box-formats'
import { CASE_COLOR_IDS } from './box-styles'
import { MARKET_IDS } from './markets'
import { PLATFORM_IDS, type PlatformId } from './platforms'
import { ItemValueSchema } from './prices'

export const REGIONS = ['PAL', 'NTSC-U', 'NTSC-J', 'NTSC-K', 'NTSC-C', 'region-free'] as const
export const COMPLETENESS = ['sealed', 'cib', 'box-game', 'loose', 'digital-code'] as const
export const PLAY_STATUS = [
  'backlog',
  'playing',
  'finished',
  'completed',
  'platinum',
  'abandoned',
  'shelved',
] as const
export const CONDITIONS = ['mint', 'very-good', 'good', 'fair', 'poor'] as const
export const MEDIA_KINDS = ['front', 'back', 'spine', 'disc', 'manual', 'photo'] as const
export const BOX_FORMAT_IDS = BOX_FORMATS.map((f) => f.id) as [BoxFormatId, ...BoxFormatId[]]

export const PlatformIdSchema = z.enum(PLATFORM_IDS)
export const RegionSchema = z.enum(REGIONS)
export const MarketSchema = z.enum(MARKET_IDS)
export const CompletenessSchema = z.enum(COMPLETENESS)
export const PlayStatusSchema = z.enum(PLAY_STATUS)

/** Plataformas con trofeos, las únicas donde cabe «Trofeo platino». */
export const PLATINUM_PLATFORMS: readonly PlatformId[] = ['ps3', 'ps4', 'ps5']
export const hasPlatinum = (platform: string | null | undefined) =>
  !!platform && (PLATINUM_PLATFORMS as readonly string[]).includes(platform)
/** Estados de partida que admite un juego de esa plataforma. */
export const statusesFor = (platform: string | null | undefined) =>
  PLAY_STATUS.filter((s) => s !== 'platinum' || hasPlatinum(platform))
export const ConditionSchema = z.enum(CONDITIONS)
export const MediaKindSchema = z.enum(MEDIA_KINDS)
export const BoxFormatIdSchema = z.enum(BOX_FORMAT_IDS)

export type Region = z.infer<typeof RegionSchema>
export type Completeness = z.infer<typeof CompletenessSchema>
export type PlayStatus = z.infer<typeof PlayStatusSchema>
export type Condition = z.infer<typeof ConditionSchema>
export type MediaKind = z.infer<typeof MediaKindSchema>

/** Número de registro visible de cada ejemplar: GRM-0042. */
export function formatRegistry(n: number): string {
  if (!Number.isInteger(n) || n < 1) throw new Error(`Número de registro inválido: ${n}`)
  return `GRM-${String(n).padStart(4, '0')}`
}

const ROMAN = { i: 1, v: 5, x: 10 } as const
/** Número romano de una sola palabra (I a XXXIX), o null si no lo es. */
function romanNumber(word: string): number | null {
  if (!/^(?=[ivx])x{0,3}(ix|iv|v?i{0,3})$/.test(word)) return null
  const v = [...word].map((c) => ROMAN[c as keyof typeof ROMAN])
  return v.reduce((sum, n, i) => sum + (n < (v[i + 1] ?? 0) ? -n : n), 0)
}

/**
 * Título para ordenar: sin artículos iniciales, en minúsculas y con los números (también los romanos)
 * rellenos con ceros, para que las sagas salgan en su orden: 2 antes que 10, y IX antes que X. El
 * subtítulo va delante de los números: «Dark Souls: Remastered» es el primero, antes de «Dark Souls II».
 */
export function sortTitle(title: string): string {
  return title
    .trim()
    .replace(/^(the|a|an|el|la|los|las)\s+/i, '')
    .toLocaleLowerCase('es')
    .replace(/\s*:\s*|\s+[-–—]\s+/g, ' ! ')
    .replace(/(?<=[\s-])[ivx]+(?![\p{L}\p{N}'’])/gu, (w) => String(romanNumber(w) ?? w))
    .replace(/\d+/g, (n) => n.padStart(5, '0'))
}

const Id = z.number().int().positive()
/** Fecha parcial: 2003, 2003-11 o 2003-11-21. */
const PartialDate = z.string().regex(/^\d{4}(-(0[1-9]|1[0-2])(-(0[1-9]|[12]\d|3[01]))?)?$/)
/** Texto opcional: recorta espacios y guarda null si queda vacío. */
const optText = (max: number) =>
  z
    .string()
    .max(max)
    .nullish()
    .transform((s) => (s?.trim() ? s.trim() : null))
const textList = z
  .array(z.string().trim().min(1).max(80))
  .max(12)
  .default([])
  .transform((l) => [...new Set(l)])
const mm = z.number().positive().max(500).nullish().default(null)

/**
 * Sigils: las etiquetas de la colección, como en Grimoire. Se escriben en la ficha y, si no existen,
 * se crean. «Fantasía» y «fantasia» son el mismo sigil: se comparan por su clave normalizada.
 */
export function sigilKey(name: string): string {
  return (
    name
      .trim()
      .replace(/\s+/g, ' ')
      .toLocaleLowerCase('es')
      // La ñ es una letra propia: se aparta antes de quitar los acentos.
      .replace(/ñ/g, '')
      .normalize('NFD')
      .replace(/\p{Diacritic}/gu, '')
      .replace(//g, 'ñ')
  )
}

/** Mismo sigil dicho de otra forma (inglés/español, abreviado). Claves ya normalizadas y sin plural. */
const SIGIL_SYNONYMS: readonly (readonly string[])[] = [
  ['terror', 'horror'],
  ['ciencia ficcion', 'scifi', 'cifi'],
  ['rol', 'rpg'],
  ['postapocaliptico', 'postapocalipsis', 'postapocalipsi'],
  ['mundo abierto', 'openworld', 'sandbox'],
  ['sigilo', 'stealth'],
  ['plataforma', 'plataformer', 'platformer'],
  ['multijugador', 'multiplayer'],
  ['cooperativo', 'coop'],
  ['lucha', 'fighting'],
  ['carrera', 'racing'],
  ['metroidvania', 'metroidvanias'],
  ['soulslike', 'soulsborne', 'tipo souls'],
  ['fantasia oscura', 'dark fantasy'],
  ['retro', 'clasico retro'],
]

/** Clave suelta: sin guiones ni espacios dobles y cada palabra sin plural. */
function looseSigilKey(name: string): string {
  return sigilKey(name)
    .replace(/[-_/.·]+/g, ' ')
    .replace(/[^\p{L}\p{N} ]/gu, '')
    .split(' ')
    .filter(Boolean)
    .map((w) => (w.length > 4 ? w.replace(/(es|s)$/, '') : w))
    .join(' ')
}

function editDistance(a: string, b: string): number {
  const d = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    let prev = d[0]!
    d[0] = i
    for (let j = 1; j <= b.length; j++) {
      const cur = d[j]!
      d[j] = Math.min(d[j]! + 1, d[j - 1]! + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1))
      prev = cur
    }
  }
  return d[b.length]!
}

/**
 * El sigil de la colección en el que encaja `name`, si hay uno parecido: el mismo con otros
 * acentos o mayúsculas, en plural, con guion, en inglés, o con una errata. Así no se crea
 * «Survival-horror» si ya existe «Survival horror», ni «Horror» si ya existe «Terror».
 */
export function similarSigil(name: string, existing: readonly string[]): string | undefined {
  const exact = existing.find((e) => sigilKey(e) === sigilKey(name))
  if (exact) return exact
  const key = looseSigilKey(name)
  const flat = (k: string) => k.replace(/ /g, '')
  const group = SIGIL_SYNONYMS.find((g) => g.some((s) => flat(s) === flat(key)))
  let best: { name: string; d: number } | undefined
  for (const e of existing) {
    const ek = looseSigilKey(e)
    if (flat(ek) === flat(key)) return e
    if (group?.some((s) => flat(s) === flat(ek))) return e
    const d = editDistance(flat(ek), flat(key))
    const max =
      Math.min(flat(ek).length, flat(key).length) >= 10 ? 2 : flat(key).length >= 6 ? 1 : 0
    if (d <= max && (!best || d < best.d)) best = { name: e, d }
  }
  return best?.name
}

const SigilName = z
  .string()
  .transform((s) => s.trim().replace(/\s+/g, ' '))
  .pipe(z.string().min(1, 'El sigil necesita un nombre').max(40, 'Nombre de sigil demasiado largo'))

/** Lista de sigils de un ejemplar, por nombre: sin repetir (según la clave) y en el orden escrito. */
export const SigilNamesSchema = z
  .array(SigilName)
  .max(32)
  .default([])
  .transform((l) => {
    const seen = new Set<string>()
    return l.filter((n) => !seen.has(sigilKey(n)) && !!seen.add(sigilKey(n)))
  })

export const SigilSchema = z.object({
  id: Id,
  name: z.string().min(1).max(40),
})
export type Sigil = z.infer<typeof SigilSchema>

export const SigilWithCountSchema = SigilSchema.extend({ count: z.number().int() })
export type SigilWithCount = z.infer<typeof SigilWithCountSchema>

export const SigilInputSchema = z.object({ name: SigilName })
export type SigilInput = z.input<typeof SigilInputSchema>

export const MediaSchema = z.object({
  id: Id,
  kind: MediaKindSchema,
  file: z.string(),
  width: z.number().int().nullable(),
  height: z.number().int().nullable(),
})
export type Media = z.infer<typeof MediaSchema>

/** Fila ligera para las vistas (lista, cuadrícula, estantería). */
export const ItemSummarySchema = z.object({
  id: Id,
  registry: z.string(),
  gameId: Id,
  title: z.string(),
  sortTitle: z.string(),
  platform: PlatformIdSchema,
  region: RegionSchema.nullable(),
  market: MarketSchema,
  edition: z.string().nullable(),
  year: z.number().int().nullable(),
  status: PlayStatusSchema,
  completeness: CompletenessSchema.nullable(),
  condition: ConditionSchema.nullable(),
  personalRating: z.number().int().nullable(),
  widthMm: z.number().nullable(),
  heightMm: z.number().nullable(),
  spineMm: z.number().nullable(),
  /** Formato de caja que lleva (el suyo o el de su plataforma). */
  boxFormat: z.string().nullable(),
  /** Plástico especial de la caja (null: el de su plataforma). */
  caseColor: z.string().nullable(),
  /** Archivo de la portada en la carpeta media (o null si no tiene). */
  cover: z.string().nullable(),
  /** Archivo de la foto del lomo, para la estantería. */
  spine: z.string().nullable(),
  sigilIds: z.array(Id),
  /** Su valor actual en euros (null si nunca se ha tasado). */
  value: ItemValueSchema.nullable(),
  addedAt: z.string(),
})
export type ItemSummary = z.infer<typeof ItemSummarySchema>

export const ItemSortSchema = z.enum([
  'platform',
  'title',
  'year',
  'registry',
  'added',
  'rating',
  'value',
])
export type ItemSort = z.infer<typeof ItemSortSchema>

export const ItemQuerySchema = z.object({
  search: z.string().max(200).optional(),
  platforms: z.array(PlatformIdSchema).max(64).optional(),
  sigilIds: z.array(Id).max(64).optional(),
  /** all: el ejemplar tiene todos los sigils elegidos; any: basta con uno. */
  sigilMode: z.enum(['all', 'any']).default('all'),
  statuses: z.array(PlayStatusSchema).optional(),
  completeness: z.array(CompletenessSchema).optional(),
  sort: ItemSortSchema.default('platform'),
  desc: z.boolean().default(false),
})
export type ItemQuery = z.input<typeof ItemQuerySchema>

/**
 * Datos editables de un ejemplar y de su juego. El formulario manda el objeto entero
 * (alta y edición usan el mismo esquema). Los campos de la obra se comparten entre los
 * ejemplares del mismo juego.
 */
export const ItemInputSchema = z.object({
  // La obra
  title: z.string().trim().min(1, 'El título es obligatorio').max(200),
  /** Ficha de IGDB de la que salieron los datos. */
  igdbId: z.number().int().positive().nullish().default(null),
  originalTitle: optText(200),
  year: z.number().int().min(1950).max(2100).nullish().default(null),
  developers: textList,
  publishers: textList,
  genres: textList,
  summary: optText(4000),
  // El ejemplar
  platform: PlatformIdSchema,
  /** Sale de la versión; solo cuenta si la versión no viene (el Escriba, datos antiguos). */
  region: RegionSchema.nullish().default(null),
  /** Versión por país (PAL España, PAL Reino Unido…); sin ella ni región, la española. */
  market: MarketSchema.nullish().default(null),
  /** Vacía: la edición regular. */
  edition: optText(120),
  releaseDate: PartialDate.nullish().default(null),
  barcode: optText(32),
  productCode: optText(32),
  boxFormatId: BoxFormatIdSchema.nullish().default(null),
  /** Plástico especial de la caja (una PS2 roja…); null: el de su plataforma. */
  caseColor: z.enum(CASE_COLOR_IDS).nullish().default(null),
  widthMm: mm,
  heightMm: mm,
  spineMm: mm,
  completeness: CompletenessSchema.nullish().default(null),
  condition: ConditionSchema.nullish().default(null),
  // Adquisición
  acquiredAt: PartialDate.nullish().default(null),
  acquiredPriceCents: z.number().int().min(0).max(100_000_000).nullish().default(null),
  acquiredCurrency: z
    .string()
    .regex(/^[A-Z]{3}$/)
    .default('EUR'),
  acquiredFrom: optText(120),
  // Tu partida
  status: PlayStatusSchema.default('backlog'),
  playtimeH: z.number().min(0).max(100_000).nullish().default(null),
  personalRating: z.number().int().min(1).max(10).nullish().default(null),
  notes: optText(4000),
  /** Sigils por nombre: los que no existen se crean al guardar. */
  sigils: SigilNamesSchema,
})
export type ItemInput = z.input<typeof ItemInputSchema>
export type ItemData = z.output<typeof ItemInputSchema>

export const ItemDetailSchema = ItemInputSchema.extend({
  id: Id,
  registry: z.string(),
  gameId: Id,
  /** Otros ejemplares del mismo juego (comparten título, compañías y resumen). */
  siblings: z.number().int(),
  media: z.array(MediaSchema),
  createdAt: z.string(),
  updatedAt: z.string(),
})
export type ItemDetail = z.output<typeof ItemDetailSchema>

export const BoxSizeSchema = z.object({
  widthMm: z.number().positive().max(500),
  heightMm: z.number().positive().max(500),
  spineMm: z.number().positive().max(200),
})
/** Medidas calibradas por formato (midiendo tus cajas reales); sustituyen a las de referencia. */
export const BoxFormatOverridesSchema = z.partialRecord(BoxFormatIdSchema, BoxSizeSchema)
export type BoxFormatOverrides = z.infer<typeof BoxFormatOverridesSchema>

export const FacetsSchema = z.object({
  platforms: z.record(z.string(), z.number().int()),
  statuses: z.record(z.string(), z.number().int()),
  completeness: z.record(z.string(), z.number().int()),
})
export type Facets = z.infer<typeof FacetsSchema>

/** Error de dominio con código estable: cruza el IPC como { code, message } legible. */
export class DomainError extends Error {
  constructor(
    readonly code: 'not_found' | 'conflict' | 'invalid' | 'unsupported' | 'unavailable' | 'auth',
    message: string,
  ) {
    super(message)
    this.name = 'DomainError'
  }
}
