import { z } from 'zod'
import { ItemQuerySchema, ItemSummarySchema, SigilSchema } from './domain'

/**
 * Contrato IPC entre la interfaz (renderer) y el proceso principal.
 * Cada canal declara su entrada y su salida con Zod: el proceso principal valida la entrada
 * antes de tocar la BBDD, y los tipos llegan solos a los dos lados.
 */
export const ipcContract = {
  'app:info': {
    input: z.void(),
    output: z.object({
      version: z.string(),
      dataDir: z.string(),
      electron: z.string(),
      platform: z.string(),
    }),
  },
  'items:list': {
    input: ItemQuerySchema,
    output: z.array(ItemSummarySchema),
  },
  'sigils:list': {
    input: z.void(),
    output: z.array(SigilSchema),
  },
  'stats:summary': {
    input: z.void(),
    output: z.object({
      items: z.number().int(),
      games: z.number().int(),
      platforms: z.number().int(),
    }),
  },
} as const

export type IpcContract = typeof ipcContract
export type IpcChannel = keyof IpcContract
export type IpcInput<C extends IpcChannel> = z.input<IpcContract[C]['input']>
export type IpcOutput<C extends IpcChannel> = z.output<IpcContract[C]['output']>
export const IPC_CHANNELS = Object.keys(ipcContract) as IpcChannel[]

/** Respuesta envuelta: los errores cruzan el puente como datos, no como excepciones opacas. */
export type IpcResult<T> =
  { ok: true; data: T } | { ok: false; error: { code: string; message: string } }

/** API que el preload expone en window.grimoire. */
export interface GrimoireBridge {
  invoke<C extends IpcChannel>(
    channel: C,
    ...input: IpcInput<C> extends void ? [] : [IpcInput<C>]
  ): Promise<IpcResult<IpcOutput<C>>>
}
