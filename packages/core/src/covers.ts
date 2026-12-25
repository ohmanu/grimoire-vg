import { z } from 'zod'
import { RegionSchema, PlatformIdSchema } from './domain'
import { MetaImageSchema } from './metadata'
import { ScribeUsageSchema } from './scribe'

/**
 * Carátulas con Claude: Claude Code busca en la web escaneos de la caja de verdad (portada,
 * contraportada, lomo o la carátula completa), la app los descarga y Claude los mira para
 * quedarse con los de ese juego, esa plataforma, esa región y esa edición. De paso trae los datos
 * de la ficha (resumen, estudio, fecha, código…) y los sigils que le encajan.
 */
export const CoverRequestSchema = z.object({
  jobId: z.string().regex(/^[a-z0-9-]{4,40}$/),
  title: z.string().trim().min(1).max(300),
  platform: PlatformIdSchema,
  region: RegionSchema.nullable(),
  edition: z.string().trim().max(200).nullable(),
})
export type CoverRequest = z.infer<typeof CoverRequestSchema>

/** Datos de la ficha que encontró Claude; la app solo rellena los que estén vacíos. */
export const CoverDetailsSchema = z.object({
  originalTitle: z.string().nullable(),
  year: z.number().int().nullable(),
  /** Fecha de salida en esa región: AAAA, AAAA-MM o AAAA-MM-DD. */
  releaseDate: z.string().nullable(),
  developers: z.array(z.string()),
  publishers: z.array(z.string()),
  genres: z.array(z.string()),
  /** Resumen en español, redactado por Claude. */
  summary: z.string().nullable(),
  /** Edición que se ve en la caja (Platinum, PlayStation Hits, Launch Edition…). */
  edition: z.string().nullable(),
  /** Número de discos (los de 2 o más van en caja doble). */
  discs: z.number().int().nullable(),
  /**
   * ¿Caja doble gruesa? Solo en las plataformas que la tienen (PS1): se sabe por el lomo, que en la
   * doble no lleva el logotipo de PlayStation arriba. null si no se sabe.
   */
  doubleCase: z.boolean().nullable(),
  /** Código de la caja (SLES-50382, BLES-01234, CUSA-…). */
  productCode: z.string().nullable(),
  barcode: z.string().nullable(),
  /** Sigils que le corresponden: de los que ya hay en la colección y, como mucho, dos nuevos. */
  sigils: z.array(z.string()),
})
export type CoverDetails = z.infer<typeof CoverDetailsSchema>

export const CoverResultSchema = z.object({
  jobId: z.string(),
  images: z.object({
    front: MetaImageSchema.nullable(),
    back: MetaImageSchema.nullable(),
    spine: MetaImageSchema.nullable(),
  }),
  details: CoverDetailsSchema.nullable(),
  notes: z.string(),
  usage: ScribeUsageSchema,
  ms: z.number(),
})
export type CoverResult = z.infer<typeof CoverResultSchema>

/** Reediciones baratas: la misma obra con otra portada (banda plateada o amarilla, roja…). */
const REISSUE =
  /\b(platinum|platino|essentials|(playstation|greatest|platinum) hits|player.?s choice|nintendo selects)\b/i

export const isReissue = (edition: string | null | undefined) => REISSUE.test(edition ?? '')

/**
 * ¿Vale una imagen de la reedición `seen` (null si es de la edición de salida) para la edición de la
 * ficha? Solo si la ficha dice que es una reedición: sin edición escrita, el ejemplar es el normal.
 */
export const reissueOk = (edition: string | null | undefined, seen: string | null | undefined) =>
  !seen || isReissue(edition)
