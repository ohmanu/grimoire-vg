/**
 * Nombres de los canales IPC, sin Zod: el preload y la interfaz los importan sin cargar los esquemas.
 * Un test comprueba que coinciden con las claves de ipcContract.
 */
export const IPC_CHANNEL_NAMES = [
  'app:info',
  'app:theme',
  'stats:summary',
  'items:list',
  'items:facets',
  'items:get',
  'items:create',
  'items:update',
  'items:delete',
  'items:bulk',
  'sigils:list',
  'sigils:update',
  'sigils:delete',
  'settings:get',
  'settings:wall',
  'settings:boxFormats',
  'media:import',
  'media:pick',
  'media:delete',
  'media:importTemp',
  'meta:status',
  'meta:credentials',
  'meta:test',
  'meta:search',
  'meta:game',
  'meta:barcode',
  'scribe:analyze',
  'covers:find',
  'scribe:cancel',
  'scribe:usage',
  'scribe:status',
  'oracle:ask',
  'oracle:apply',
  'prices:appraise',
  'prices:history',
  'prices:manual',
  'library:status',
  'library:config',
  'library:backupNow',
  'library:export',
  'library:open',
  'library:restore',
  'library:reveal',
  'library:incoming',
] as const

/** Eventos que el proceso principal empuja a la interfaz. */
export const IPC_EVENT_NAMES = ['scribe:progress'] as const
export type IpcEvent = (typeof IPC_EVENT_NAMES)[number]
