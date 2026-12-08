import { z } from 'zod'
import { SigilGlyphSchema, PlatformIdSchema } from './domain'
import { ScribeUsageSchema } from './scribe'

/**
 * Oráculo: preguntas y cambios sobre tu colección en lenguaje natural.
 * Claude Code lee una copia de solo lectura de la colección y responde; si le pides cambios,
 * los devuelve como propuesta. La app enseña la diferencia y solo los aplica si tú aceptas.
 */

const Id = z.number().int().positive()

/** Campos de un ejemplar que el Oráculo puede proponer cambiar. */
export const ORACLE_FIELDS = [
  'status',
  'completeness',
  'condition',
  'personalRating',
  'region',
  'edition',
  'playtimeH',
  'acquiredFrom',
  'notes',
] as const
export const OracleFieldSchema = z.enum(ORACLE_FIELDS)
export type OracleField = z.infer<typeof OracleFieldSchema>

/** Un cambio propuesto, tal como lo devuelve Claude (y como vuelve para aplicarlo). */
export const OracleChangeSchema = z.object({
  action: z.enum(['add_sigil', 'remove_sigil', 'set_field']),
  itemIds: z.array(Id).min(1).max(10_000),
  /** Nombre del sigil (add_sigil y remove_sigil). Si no existe, add_sigil lo crea. */
  sigil: z.string().trim().max(40).nullable(),
  /** Glifo para un sigil nuevo. */
  glyph: SigilGlyphSchema.nullable(),
  field: OracleFieldSchema.nullable(),
  value: z.union([z.string().max(4000), z.number(), z.null()]),
})
export type OracleChange = z.infer<typeof OracleChangeSchema>

const Value = z.union([z.string(), z.number(), z.null()])

/** Un ejemplar nombrado en la respuesta. */
export const OracleItemRefSchema = z.object({
  id: Id,
  registry: z.string(),
  title: z.string(),
  platform: PlatformIdSchema,
})
export type OracleItemRef = z.infer<typeof OracleItemRefSchema>

/** Vista previa de un cambio: qué ejemplares cambian y cómo. */
export const OracleStepSchema = z.object({
  change: OracleChangeSchema,
  /** El sigil no existe y se creará al aplicar. */
  newSigil: z.boolean(),
  rows: z.array(OracleItemRefSchema.extend({ before: Value, after: Value })),
  /** Ejemplares que no cambian (ya estaban así, no existen o no admiten el valor). */
  skipped: z.number().int(),
})
export type OracleStep = z.infer<typeof OracleStepSchema>

export const OracleTurnSchema = z.object({
  role: z.enum(['user', 'oracle']),
  text: z.string().max(8000),
})
export type OracleTurn = z.infer<typeof OracleTurnSchema>

export const OracleRequestSchema = z.object({
  jobId: z.string().regex(/^[a-z0-9-]{1,40}$/),
  question: z.string().trim().min(1, 'Escribe una pregunta').max(2000),
  /** Conversación anterior, para seguir el hilo (lo más reciente al final). */
  history: z.array(OracleTurnSchema).max(20).default([]),
})
export type OracleRequest = z.input<typeof OracleRequestSchema>

export const OracleReplySchema = z.object({
  jobId: z.string(),
  answer: z.string(),
  items: z.array(OracleItemRefSchema),
  steps: z.array(OracleStepSchema),
  usage: ScribeUsageSchema,
  ms: z.number().int(),
})
export type OracleReply = z.infer<typeof OracleReplySchema>

export const OracleApplySchema = z.array(OracleChangeSchema).min(1).max(20)
