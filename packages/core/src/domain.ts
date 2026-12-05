import { z } from 'zod'
import { PLATFORM_IDS } from './platforms'

export const REGIONS = ['PAL', 'NTSC-U', 'NTSC-J', 'NTSC-K', 'NTSC-C', 'region-free'] as const
export const COMPLETENESS = ['sealed', 'cib', 'box-game', 'loose', 'digital-code'] as const
export const PLAY_STATUS = [
  'backlog',
  'playing',
  'finished',
  'completed',
  'abandoned',
  'shelved',
] as const
export const MEDIA_KINDS = ['front', 'back', 'spine', 'disc', 'manual', 'photo'] as const

export const PlatformIdSchema = z.enum(PLATFORM_IDS)
export const RegionSchema = z.enum(REGIONS)
export const CompletenessSchema = z.enum(COMPLETENESS)
export const PlayStatusSchema = z.enum(PLAY_STATUS)
export const MediaKindSchema = z.enum(MEDIA_KINDS)

export type Region = z.infer<typeof RegionSchema>
export type Completeness = z.infer<typeof CompletenessSchema>
export type PlayStatus = z.infer<typeof PlayStatusSchema>
export type MediaKind = z.infer<typeof MediaKindSchema>

/** Número de registro visible de cada ejemplar: GRM-0042. */
export function formatRegistry(n: number): string {
  if (!Number.isInteger(n) || n < 1) throw new Error(`Número de registro inválido: ${n}`)
  return `GRM-${String(n).padStart(4, '0')}`
}

/** Título para ordenar: sin artículos iniciales y en minúsculas. */
export function sortTitle(title: string): string {
  return title
    .trim()
    .replace(/^(the|a|an|el|la|los|las)\s+/i, '')
    .toLocaleLowerCase('es')
}

export const SigilSchema = z.object({
  id: z.number().int(),
  name: z.string().min(1).max(40),
  glyph: z.string().min(1).max(32),
  color: z
    .string()
    .regex(/^#[0-9a-f]{6}$/i)
    .nullable(),
})
export type Sigil = z.infer<typeof SigilSchema>

/** Fila ligera para las vistas (lista, cuadrícula, estantería). */
export const ItemSummarySchema = z.object({
  id: z.number().int(),
  registry: z.string(),
  gameId: z.number().int(),
  title: z.string(),
  sortTitle: z.string(),
  platform: PlatformIdSchema,
  region: RegionSchema.nullable(),
  edition: z.string().nullable(),
  year: z.number().int().nullable(),
  status: PlayStatusSchema,
  widthMm: z.number().nullable(),
  heightMm: z.number().nullable(),
  spineMm: z.number().nullable(),
  sigilIds: z.array(z.number().int()),
})
export type ItemSummary = z.infer<typeof ItemSummarySchema>

export const ItemSortSchema = z.enum(['platform', 'title', 'year', 'registry'])
export type ItemSort = z.infer<typeof ItemSortSchema>

export const ItemQuerySchema = z.object({
  search: z.string().max(200).optional(),
  platforms: z.array(PlatformIdSchema).optional(),
  sigilIds: z.array(z.number().int()).optional(),
  sort: ItemSortSchema.default('platform'),
})
export type ItemQuery = z.input<typeof ItemQuerySchema>
