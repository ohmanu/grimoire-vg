import { z } from 'zod'

/** Copias de la biblioteca (.grimoire): lo que la interfaz ve de ellas. */

export const BackupEntrySchema = z.object({
  file: z.string(),
  bytes: z.number().int().min(0),
  createdAt: z.string(),
})
export type BackupEntry = z.infer<typeof BackupEntrySchema>

export const BackupConfigInputSchema = z.object({
  /** Una copia al día, al abrir la app y mientras está abierta. */
  auto: z.boolean(),
  /** Cuántas copias automáticas se guardan. */
  keep: z.number().int().min(1).max(60),
})
export type BackupConfigInput = z.infer<typeof BackupConfigInputSchema>

export const BackupStatusSchema = BackupConfigInputSchema.extend({
  /** Carpeta de las copias. */
  dir: z.string(),
  /** Las copias que hay, de la más nueva a la más vieja. */
  list: z.array(BackupEntrySchema),
})
export type BackupStatus = z.infer<typeof BackupStatusSchema>

/** Un .grimoire elegido para restaurar: lo que dice su manifiesto. */
export const ArchiveInfoSchema = z.object({
  /** Identificador para restaurarlo: la interfaz nunca manda rutas. */
  token: z.string(),
  name: z.string(),
  bytes: z.number().int().min(0),
  items: z.number().int().min(0),
  media: z.number().int().min(0),
  createdAt: z.string(),
  app: z.string(),
})
export type ArchiveInfo = z.infer<typeof ArchiveInfoSchema>

export const ExportResultSchema = z.object({
  name: z.string(),
  bytes: z.number().int().min(0),
  items: z.number().int().min(0),
})
