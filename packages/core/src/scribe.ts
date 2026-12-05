import { z } from 'zod'
import { PLATFORM_IDS } from './platforms'

/**
 * Escriba: detecta los juegos de una foto (estantería, montón, cajas sueltas) con Claude,
 * los cruza con IGDB y la web, y los deja en una bandeja para revisarlos antes de añadirlos.
 * Aquí los contratos. Claude va por Claude Code con la sesión de tu suscripción, desde el proceso
 * principal: no hay API ni claves, y lo único que se cuenta son tokens.
 */

const PlatformIdSchema = z.enum(PLATFORM_IDS)
const RegionLike = z.enum(['PAL', 'NTSC-U', 'NTSC-J', 'NTSC-K', 'NTSC-C', 'region-free'])

export const SCRIBE_MODEL = 'claude-opus-5-5'
/** Lado largo máximo que aprovecha la visión de Claude. */
export const SCRIBE_MAX_EDGE = 2576
export const SCRIBE_MAX_BYTES = 8 * 1024 * 1024

export const ConfidenceSchema = z.enum(['high', 'medium', 'low'])
export type Confidence = z.infer<typeof ConfidenceSchema>

/** Un juego encontrado en la foto, ya cruzado con IGDB si se pudo. */
export const DetectionSchema = z.object({
  /** Título tal como se lee en la caja. */
  seen: z.string(),
  /** Título canónico (el de IGDB si hay ficha). */
  title: z.string(),
  platform: PlatformIdSchema.nullable(),
  region: RegionLike.nullable(),
  edition: z.string().nullable(),
  igdbId: z.number().int().positive().nullable(),
  year: z.number().int().nullable(),
  /** Miniatura pública de IGDB. */
  cover: z.string().nullable(),
  confidence: ConfidenceSchema,
  /** Dónde está en la foto («balda de arriba, 3.º por la izquierda»). */
  position: z.string(),
  /** Qué se ve que lo identifica, y qué dudas quedan. */
  evidence: z.string(),
  /** Páginas consultadas para decidir. */
  sources: z.array(z.string()),
})
export type Detection = z.infer<typeof DetectionSchema>

/** Si Claude Code está instalado y tiene la sesión de tu suscripción. */
export const ScribeStatusSchema = z.object({
  installed: z.boolean(),
  loggedIn: z.boolean(),
  /** Plan de la suscripción (pro, max…), si se sabe. */
  plan: z.string().nullable(),
})
export type ScribeStatus = z.infer<typeof ScribeStatusSchema>

/** Tokens de un análisis, de todos los modelos que usó Claude Code. */
export const ScribeUsageSchema = z.object({
  inputTokens: z.number().int(),
  outputTokens: z.number().int(),
  cacheReadTokens: z.number().int(),
  cacheWriteTokens: z.number().int(),
  webSearches: z.number().int(),
  model: z.string(),
})
export type ScribeUsage = z.infer<typeof ScribeUsageSchema>

export const totalTokens = (u: ScribeUsage) =>
  u.inputTokens + u.outputTokens + u.cacheReadTokens + u.cacheWriteTokens

export const ScribeRequestSchema = z.object({
  /** Identificador que pone la interfaz para seguir el progreso y cancelar. */
  jobId: z.string().regex(/^[a-z0-9-]{1,40}$/),
  /** Nombre del archivo, para el registro. */
  name: z.string().max(260),
  /** La foto ya reducida a JPEG (2576 px de lado largo como mucho), con la orientación aplicada. */
  jpeg: z
    .instanceof(Uint8Array)
    .refine(
      (b) => b.length > 3 && b.length <= SCRIBE_MAX_BYTES,
      'La foto debe ocupar menos de 8 MB',
    )
    .refine((b) => b[0] === 0xff && b[1] === 0xd8, 'La foto debe llegar en JPEG'),
  /** Pistas opcionales: la plataforma o región de casi todo lo que sale en la foto. */
  platform: PlatformIdSchema.nullable().default(null),
  region: RegionLike.nullable().default(null),
})
export type ScribeRequest = z.input<typeof ScribeRequestSchema>

export const ScribeResultSchema = z.object({
  jobId: z.string(),
  detections: z.array(DetectionSchema),
  /** Comentario general (foto borrosa, cajas tapadas…). */
  notes: z.string(),
  usage: ScribeUsageSchema,
  ms: z.number().int(),
})
export type ScribeResult = z.infer<typeof ScribeResultSchema>

/** Avance de un análisis, empujado del proceso principal a la interfaz. */
export const ScribeProgressSchema = z.object({
  jobId: z.string(),
  step: z.string(),
})
export type ScribeProgress = z.infer<typeof ScribeProgressSchema>

export const ScribeLogEntrySchema = z.object({
  at: z.string(),
  file: z.string(),
  detections: z.number().int(),
  ok: z.boolean(),
  usage: ScribeUsageSchema,
})
export type ScribeLogEntry = z.infer<typeof ScribeLogEntrySchema>

/** Lo hecho con el Escriba: fotos y tokens de tu plan. */
export const ScribeTotalsSchema = z.object({
  runs: z.number().int(),
  tokens: z.number().int(),
  recent: z.array(ScribeLogEntrySchema),
})
export type ScribeTotals = z.infer<typeof ScribeTotalsSchema>
