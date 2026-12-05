import { z } from 'zod'
import { ConfidenceSchema, PLATFORM_IDS, type PlatformId, type ScribeResult } from '@grimoire/core'

/** El informe que devuelve Claude Code: su esquema (salida estructurada) y su validación. */

export const REGIONS = ['PAL', 'NTSC-U', 'NTSC-J', 'NTSC-K', 'NTSC-C', 'region-free'] as const

export const ReportInput = z.object({
  games: z
    .array(
      z.object({
        seen: z.string().max(300),
        title: z.string().max(300),
        platform: z.enum(PLATFORM_IDS).nullable(),
        region: z.enum(REGIONS).nullable(),
        edition: z.string().max(200).nullable(),
        confidence: ConfidenceSchema,
        position: z.string().max(300),
        evidence: z.string().max(1000),
        sources: z.array(z.string().max(2048)).max(10),
      }),
    )
    .max(300),
  notes: z.string().max(2000),
})

const nullable = (schema: Record<string, unknown>) => ({ anyOf: [schema, { type: 'null' }] })

export const REPORT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['games', 'notes'],
  properties: {
    games: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: [
          'seen',
          'title',
          'platform',
          'region',
          'edition',
          'confidence',
          'position',
          'evidence',
          'sources',
        ],
        properties: {
          seen: { type: 'string', description: 'Texto tal como se lee en la caja.' },
          title: { type: 'string', description: 'Título oficial completo, para buscarlo en IGDB.' },
          platform: nullable({ type: 'string', enum: [...PLATFORM_IDS] }),
          region: nullable({ type: 'string', enum: [...REGIONS] }),
          edition: nullable({
            type: 'string',
            description: 'Edición si se ve (Platinum, Player’s Choice, Coleccionista…).',
          }),
          confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
          position: { type: 'string', description: 'Dónde está en la foto.' },
          evidence: {
            type: 'string',
            description: 'Qué se ve que lo identifica y qué dudas quedan.',
          },
          sources: {
            type: 'array',
            items: { type: 'string' },
            description: 'URLs consultadas en la web para decidir (puede ir vacía).',
          },
        },
      },
    },
    notes: {
      type: 'string',
      description: 'Comentario general: calidad de la foto, cajas tapadas, etc.',
    },
  },
}

/** Solo enlaces https, sin repetir, como mucho 5. */
export const httpsOnly = (urls: readonly string[]) =>
  [
    ...new Set(
      urls.filter((u) => {
        try {
          return new URL(u).protocol === 'https:'
        } catch {
          return false
        }
      }),
    ),
  ].slice(0, 5)

export interface ScribeInput {
  jobId: string
  /** JPEG ya reducido a 2576 px de lado largo como mucho. */
  jpeg: Uint8Array
  platform: PlatformId | null
  region: (typeof REGIONS)[number] | null
  signal?: AbortSignal | undefined
  onStep?: (step: string) => void
}

export interface Scribe {
  analyze(input: ScribeInput): Promise<ScribeResult>
}
