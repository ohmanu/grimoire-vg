/**
 * Nombres de los canales IPC, sin Zod: el preload y la interfaz los importan sin cargar los esquemas.
 * Un test comprueba que coinciden con las claves de ipcContract.
 */
export const IPC_CHANNEL_NAMES = [
  'app:info',
  'stats:summary',
  'items:list',
  'items:facets',
  'items:get',
  'items:create',
  'items:update',
  'items:delete',
  'items:bulk',
  'sigils:list',
  'sigils:create',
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
] as const
