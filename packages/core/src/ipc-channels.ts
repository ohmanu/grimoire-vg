/**
 * Nombres de los canales IPC, sin Zod: el preload y la interfaz los importan sin cargar los esquemas.
 * Un test comprueba que coinciden con las claves de ipcContract.
 */
export const IPC_CHANNEL_NAMES = ['app:info', 'items:list', 'sigils:list', 'stats:summary'] as const
