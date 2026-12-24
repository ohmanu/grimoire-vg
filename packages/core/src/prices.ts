import { z } from 'zod'
import { ScribeUsageSchema } from './scribe'

/**
 * Tasación: cuánto vale cada ejemplar, siempre en euros. Claude busca ventas y guías de precios de
 * ESA versión (país), edición, completitud y estado; la app convierte la moneda y lo guarda con sus
 * fuentes. El precio que pones tú manda siempre.
 */
const Id = z.number().int().positive()
const Cents = z.number().int().min(0).max(100_000_000)

export const PriceConfidenceSchema = z.enum(['high', 'medium', 'low'])
export type PriceConfidence = z.infer<typeof PriceConfidenceSchema>

export const PriceSourceSchema = z.object({
  title: z.string().max(200),
  url: z.string().max(2048),
})
export type PriceSource = z.infer<typeof PriceSourceSchema>

/** Una tasación guardada. valueCents null: se buscó y no hay precio fiable. */
export const ValuationSchema = z.object({
  id: Id,
  itemId: Id,
  valueCents: Cents.nullable(),
  lowCents: Cents.nullable(),
  highCents: Cents.nullable(),
  confidence: PriceConfidenceSchema.nullable(),
  /** La puso la persona a mano. */
  manual: z.boolean(),
  note: z.string(),
  sources: z.array(PriceSourceSchema),
  at: z.string(),
})
export type Valuation = z.infer<typeof ValuationSchema>

/** Lo que las vistas necesitan del valor de un ejemplar. */
export const ItemValueSchema = z.object({
  cents: Cents.nullable(),
  lowCents: Cents.nullable(),
  highCents: Cents.nullable(),
  confidence: PriceConfidenceSchema.nullable(),
  manual: z.boolean(),
  /** La ficha cambió (versión, edición, completitud o estado) después de tasarlo. */
  stale: z.boolean(),
  at: z.string(),
  /** Lo que valía en la primera tasación de estos mismos datos, si hay más de una. */
  firstCents: Cents.nullable(),
})
export type ItemValue = z.infer<typeof ItemValueSchema>

/** Ejemplares por pregunta: varios comparten búsquedas y gastan menos plan. */
export const APPRAISE_BATCH = 5

export const AppraiseRequestSchema = z.object({
  jobId: z.string().regex(/^[a-z0-9-]{4,40}$/),
  itemIds: z.array(Id).min(1).max(APPRAISE_BATCH),
})
export type AppraiseRequest = z.infer<typeof AppraiseRequestSchema>

export const AppraiseResultSchema = z.object({
  jobId: z.string(),
  /** Tasados con precio. */
  priced: z.array(Id),
  /** Buscados sin encontrar un precio fiable. */
  unpriced: z.array(Id),
  usage: ScribeUsageSchema,
  ms: z.number(),
})
export type AppraiseResult = z.infer<typeof AppraiseResultSchema>

/** Le falta tasación: nunca se buscó, o la ficha cambió desde entonces. Los manuales no caducan. */
export const needsAppraisal = (v: ItemValue | null) => !v || (v.stale && !v.manual)
