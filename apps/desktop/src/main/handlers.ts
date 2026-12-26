import {
  DomainError,
  type IpcChannel,
  type IpcInput,
  type IpcOutput,
  type ScribeStatus,
} from '@grimoire/core'
import {
  addMedia,
  bulkUpdate,
  createItem,
  deleteItems,
  deleteMedia,
  deleteSigil,
  getBoxFormats,
  getItem,
  getWall,
  itemFacets,
  listItems,
  listSigils,
  listValuations,
  valueTimeline,
  statsSummary,
  setBoxFormats,
  setManualValue,
  setWall,
  updateItem,
  updateSigil,
  type GrimoireDb,
} from '@grimoire/db'
import type { LibraryService } from './backup/service'
import type { MediaStore } from './media'
import { applyChanges } from './oracle/changes'
import type { TempStore } from './metadata/http'
import type { MetaService } from './metadata/service'
import type { ScribeJobs } from './scribe/jobs'

export interface AppInfo {
  version: string
  dataDir: string
  electron: string
  platform: string
}

export interface HandlerDeps {
  media: Pick<MediaStore, 'importFile' | 'remove'>
  /** Abre el selector de imágenes del sistema. Devuelve la ruta elegida o undefined. */
  pickImage(): Promise<string | undefined>
  /** Cambia el tema de la ventana nativa (barra de título y fondo). */
  setTheme(theme: 'light' | 'dark' | 'system'): void
  meta: MetaService
  temp: Pick<TempStore, 'resolve' | 'remove'>
  scribe: ScribeJobs & { status(): Promise<ScribeStatus> }
  library: LibraryService
}

export type Handlers = {
  [C in IpcChannel]: (input: IpcInput<C>) => IpcOutput<C> | Promise<IpcOutput<C>>
}

/** Implementación de cada canal. Sin Electron: se prueba con una BBDD en memoria. */
export function createHandlers(db: GrimoireDb, info: AppInfo, deps: HandlerDeps): Handlers {
  const detail = (id: number) => {
    const item = getItem(db, id)
    if (!item) throw new DomainError('not_found', 'El ejemplar ya no existe')
    return item
  }

  const importImage = async (
    itemId: number,
    kind: IpcInput<'media:import'>['kind'],
    path: string,
  ) => {
    if (!getItem(db, itemId)) throw new DomainError('not_found', 'El ejemplar ya no existe')
    const img = await deps.media.importFile(path)
    const { media, orphaned } = addMedia(db, { itemId, kind, ...img })
    await deps.media.remove(orphaned.filter((f) => f !== img.file))
    return media
  }

  return {
    'app:info': () => info,
    'app:theme': (theme) => {
      deps.setTheme(theme)
      return null
    },
    'stats:summary': () => statsSummary(db),

    'items:list': (input) => listItems(db, input),
    'items:facets': () => itemFacets(db),
    'items:get': (id) => getItem(db, id),
    'items:create': (data) => detail(createItem(db, data)),
    'items:update': ({ id, data }) => {
      updateItem(db, id, data)
      return detail(id)
    },
    'items:delete': async (ids) => {
      const { count, files } = deleteItems(db, ids)
      await deps.media.remove(files)
      return count
    },
    'items:bulk': (input) => bulkUpdate(db, input),

    'sigils:list': () => listSigils(db),
    'sigils:update': ({ id, data }) => updateSigil(db, id, data),
    'sigils:delete': (id) => {
      deleteSigil(db, id)
      return null
    },

    'settings:get': () => ({ wall: getWall(db), boxFormats: getBoxFormats(db) }),
    'settings:wall': (wall) => setWall(db, wall),
    'settings:boxFormats': (formats) => setBoxFormats(db, formats),

    'media:import': ({ itemId, kind, path }) => importImage(itemId, kind, path),
    'media:pick': async ({ itemId, kind }) => {
      const path = await deps.pickImage()
      return path ? importImage(itemId, kind, path) : null
    },
    'media:delete': async (id) => {
      await deps.media.remove(deleteMedia(db, id))
      return null
    },
    'media:importTemp': async ({ itemId, kind, tmp }) => {
      const path = deps.temp.resolve(tmp)
      if (!path) throw new DomainError('invalid', 'Imagen temporal no válida')
      const media = await importImage(itemId, kind, path)
      await deps.temp.remove(tmp)
      return media
    },

    'meta:status': () => deps.meta.status(),
    'meta:credentials': (input) => deps.meta.setCredentials(input),
    'meta:test': (source) => deps.meta.test(source),
    'meta:search': ({ query, platform }) => deps.meta.search(query, platform),
    'meta:game': (q) => deps.meta.game(q),
    'meta:barcode': (code) => deps.meta.barcode(code),

    'scribe:analyze': (req) => deps.scribe.analyze(req),
    'covers:find': (req) => deps.scribe.covers(req),
    'scribe:cancel': (jobId) => deps.scribe.cancel(jobId),
    'scribe:usage': () => deps.scribe.usage(),
    'scribe:status': () => deps.scribe.status(),

    'oracle:ask': (req) => deps.scribe.oracle(req),
    'oracle:apply': (changes) => applyChanges(db, changes),

    'prices:appraise': (req) => deps.scribe.appraise(req),
    'prices:history': (id) => listValuations(db, id),
    'prices:timeline': () => valueTimeline(db),
    'prices:manual': ({ itemId, cents }) => {
      setManualValue(db, itemId, cents)
      return null
    },

    'library:status': () => deps.library.status(),
    'library:config': (c) => deps.library.config(c),
    'library:backupNow': () => deps.library.backupNow(),
    'library:export': () => deps.library.exportTo(),
    'library:open': ({ file }) => deps.library.open(file),
    'library:restore': (token) => deps.library.restore(token),
    'library:reveal': () => deps.library.reveal(),
    'library:incoming': () => deps.library.incoming(),
  }
}
