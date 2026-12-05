import { ipcMain } from 'electron'
import { DomainError, IPC_CHANNELS, ipcContract, type IpcResult } from '@grimoire/core'
import type { Handlers } from './handlers'

/** Solo responde a la propia interfaz: el archivo empaquetado o el servidor de desarrollo. */
function isTrustedSender(url: string | undefined): boolean {
  if (!url) return false
  const devUrl = process.env['ELECTRON_RENDERER_URL']
  return url.startsWith('file://') || (devUrl != null && url.startsWith(devUrl))
}

/** Registra cada canal del contrato: valida la entrada con Zod y envuelve errores como datos. */
export function registerIpc(handlers: Handlers): void {
  for (const channel of IPC_CHANNELS) {
    ipcMain.handle(channel, async (event, raw: unknown): Promise<IpcResult<unknown>> => {
      if (!isTrustedSender(event.senderFrame?.url)) {
        return { ok: false, error: { code: 'forbidden', message: 'Origen no permitido' } }
      }
      const parsed = ipcContract[channel].input.safeParse(raw)
      if (!parsed.success) {
        const issue = parsed.error.issues[0]
        const message = issue
          ? `${issue.path.join('.') || 'entrada'}: ${issue.message}`
          : 'Entrada no válida'
        return { ok: false, error: { code: 'invalid_input', message } }
      }
      try {
        const handler = handlers[channel] as (input: unknown) => unknown
        return { ok: true, data: await handler(parsed.data) }
      } catch (err) {
        if (err instanceof DomainError)
          return { ok: false, error: { code: err.code, message: err.message } }
        console.error(`[ipc] ${channel}`, err)
        return {
          ok: false,
          error: { code: 'internal', message: err instanceof Error ? err.message : String(err) },
        }
      }
    })
  }
}
