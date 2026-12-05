import type { IpcChannel, IpcInput, IpcOutput } from '@grimoire/core'
import { listItems, listSigils, statsSummary, type GrimoireDb } from '@grimoire/db'

export interface AppInfo {
  version: string
  dataDir: string
  electron: string
  platform: string
}

export type Handlers = {
  [C in IpcChannel]: (input: IpcInput<C>) => IpcOutput<C> | Promise<IpcOutput<C>>
}

/** Implementación de cada canal. Sin Electron: se prueba con una BBDD en memoria. */
export function createHandlers(db: GrimoireDb, info: AppInfo): Handlers {
  return {
    'app:info': () => info,
    'items:list': (input) => listItems(db, input),
    'sigils:list': () => listSigils(db),
    'stats:summary': () => statsSummary(db),
  }
}
