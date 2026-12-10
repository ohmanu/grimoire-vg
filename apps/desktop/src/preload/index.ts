import { contextBridge, ipcRenderer, webUtils } from 'electron'
import type { GrimoireBridge, IpcChannel } from '@grimoire/core'
import { IPC_CHANNEL_NAMES } from '@grimoire/core/ipc-channels'

const allowed = new Set<string>(IPC_CHANNEL_NAMES)

/** Única puerta de la interfaz al proceso principal: solo los canales del contrato. */
const bridge: GrimoireBridge = {
  invoke: (channel: IpcChannel, ...input: unknown[]) => {
    if (!allowed.has(channel))
      return Promise.reject(new Error(`Canal IPC no permitido: ${channel}`))
    return ipcRenderer.invoke(channel, input[0])
  },
  pathForFile: (file) => webUtils.getPathForFile(file as File),
  onScribeProgress: (cb) => {
    const listener = (_e: unknown, p: Parameters<typeof cb>[0]) => cb(p)
    ipcRenderer.on('scribe:progress', listener)
    return () => void ipcRenderer.off('scribe:progress', listener)
  },
  onLibraryIncoming: (cb) => {
    const listener = () => cb()
    ipcRenderer.on('library:incoming', listener)
    return () => void ipcRenderer.off('library:incoming', listener)
  },
}

contextBridge.exposeInMainWorld('grimoire', bridge)
