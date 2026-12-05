import { z } from 'zod'
import { RegionSchema, PlatformIdSchema } from './domain'
import { MetaImageSchema } from './metadata'
import { ScribeUsageSchema } from './scribe'

/**
 * Carátulas con Claude: Claude Code busca en la web escaneos de la caja de verdad (portada,
 * contraportada, lomo o la carátula completa), la app los descarga y Claude los mira para
 * quedarse con los de ese juego, esa plataforma y esa región.
 */
export const CoverRequestSchema = z.object({
  jobId: z.string().regex(/^[a-z0-9-]{4,40}$/),
  title: z.string().trim().min(1).max(300),
  platform: PlatformIdSchema,
  region: RegionSchema.nullable(),
  edition: z.string().trim().max(200).nullable(),
})
export type CoverRequest = z.infer<typeof CoverRequestSchema>

export const CoverResultSchema = z.object({
  jobId: z.string(),
  images: z.object({
    front: MetaImageSchema.nullable(),
    back: MetaImageSchema.nullable(),
    spine: MetaImageSchema.nullable(),
  }),
  notes: z.string(),
  usage: ScribeUsageSchema,
  ms: z.number(),
})
export type CoverResult = z.infer<typeof CoverResultSchema>
