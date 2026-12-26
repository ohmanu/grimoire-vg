import { z } from 'zod'
import { WallConfigSchema } from './shelf'
import {
  BarcodeResultSchema,
  BarcodeSchema,
  MetaCandidateSchema,
  MetaCredentialsSchema,
  MetaGameQuerySchema,
  MetaGameSchema,
  MetaSearchSchema,
  MetaSourceSchema,
  MetaStatusSchema,
  MetaTestResultSchema,
  TempImageSchema,
} from './metadata'
import {
  ScribeTotalsSchema,
  ScribeRequestSchema,
  ScribeResultSchema,
  ScribeStatusSchema,
  type ScribeProgress,
} from './scribe'
import { CoverRequestSchema, CoverResultSchema } from './covers'
import {
  ArchiveInfoSchema,
  BackupConfigInputSchema,
  BackupEntrySchema,
  BackupStatusSchema,
  ExportResultSchema,
} from './library'
import {
  AppraiseRequestSchema,
  AppraiseResultSchema,
  ValuationSchema,
  ValuePointSchema,
} from './prices'
import { OracleApplySchema, OracleReplySchema, OracleRequestSchema } from './oracle'
import {
  BoxFormatOverridesSchema,
  FacetsSchema,
  ItemDetailSchema,
  ItemInputSchema,
  ItemQuerySchema,
  ItemSummarySchema,
  MarketSchema,
  CompletenessSchema,
  ConditionSchema,
  MediaKindSchema,
  MediaSchema,
  PlayStatusSchema,
  SigilInputSchema,
  SigilSchema,
  SigilWithCountSchema,
} from './domain'

const Id = z.number().int().positive()
const Ids = z.array(Id).min(1).max(10_000)

/**
 * Contrato IPC entre la interfaz (renderer) y el proceso principal.
 * Cada canal declara su entrada y su salida con Zod: el proceso principal valida la entrada
 * antes de tocar la BBDD, y los tipos llegan solos a los dos lados.
 */
export const ipcContract = {
  /** Tema de la ventana: claro, oscuro o el del sistema (también la barra de título). */
  'app:theme': { input: z.enum(['light', 'dark', 'system']), output: z.null() },
  'app:info': {
    input: z.void(),
    output: z.object({
      version: z.string(),
      dataDir: z.string(),
      electron: z.string(),
      platform: z.string(),
    }),
  },
  'stats:summary': {
    input: z.void(),
    output: z.object({
      items: z.number().int(),
      games: z.number().int(),
      platforms: z.number().int(),
    }),
  },

  'items:list': { input: ItemQuerySchema, output: z.array(ItemSummarySchema) },
  'items:facets': { input: z.void(), output: FacetsSchema },
  'items:get': { input: Id, output: ItemDetailSchema.nullable() },
  'items:create': { input: ItemInputSchema, output: ItemDetailSchema },
  'items:update': {
    input: z.object({ id: Id, data: ItemInputSchema }),
    output: ItemDetailSchema,
  },
  'items:delete': { input: Ids, output: z.number().int() },
  'items:bulk': {
    input: z.object({
      ids: Ids,
      /** Sigils por nombre: los que no existen se crean. */
      addSigils: z.array(z.string().max(80)).max(32).optional(),
      removeSigils: z.array(Id).max(64).optional(),
      status: PlayStatusSchema.optional(),
      market: MarketSchema.optional(),
      completeness: CompletenessSchema.optional(),
      condition: ConditionSchema.optional(),
    }),
    output: z.number().int(),
  },

  'sigils:list': { input: z.void(), output: z.array(SigilWithCountSchema) },
  /** Renombra un sigil; si el nombre ya es de otro, los funde y devuelve el que queda. */
  'sigils:update': {
    input: z.object({ id: Id, data: SigilInputSchema }),
    output: SigilSchema,
  },
  'sigils:delete': { input: Id, output: z.null() },

  'settings:get': {
    input: z.void(),
    output: z.object({ wall: WallConfigSchema, boxFormats: BoxFormatOverridesSchema }),
  },
  'settings:wall': { input: WallConfigSchema, output: WallConfigSchema },
  'settings:boxFormats': { input: BoxFormatOverridesSchema, output: BoxFormatOverridesSchema },

  /** Importa una imagen ya elegida (arrastrada a la ventana). path es una ruta local. */
  'media:import': {
    input: z.object({ itemId: Id, kind: MediaKindSchema, path: z.string().min(1).max(2048) }),
    output: MediaSchema,
  },
  /** Abre el selector de archivos del sistema e importa la imagen elegida. */
  'media:pick': {
    input: z.object({ itemId: Id, kind: MediaKindSchema }),
    output: MediaSchema.nullable(),
  },
  'media:delete': { input: Id, output: z.null() },
  /** Guarda una imagen descargada por meta:game (carpeta temporal) en un ejemplar. */
  'media:importTemp': {
    input: z.object({ itemId: Id, kind: MediaKindSchema, tmp: TempImageSchema }),
    output: MediaSchema,
  },

  /** Metadatos: qué fuentes están configuradas, claves (solo de entrada) y consultas. */
  'meta:status': { input: z.void(), output: MetaStatusSchema },
  'meta:credentials': { input: MetaCredentialsSchema, output: MetaStatusSchema },
  'meta:test': { input: MetaSourceSchema, output: MetaTestResultSchema },
  'meta:search': { input: MetaSearchSchema, output: z.array(MetaCandidateSchema) },
  'meta:game': { input: MetaGameQuerySchema, output: MetaGameSchema },
  'meta:barcode': { input: BarcodeSchema, output: BarcodeResultSchema },

  /** Escriba: analiza una foto con Claude. Tarda (decenas de segundos); el avance llega por evento. */
  'scribe:analyze': { input: ScribeRequestSchema, output: ScribeResultSchema },
  /** Carátulas de un juego buscadas por Claude en la web (progreso por scribe:progress). */
  'covers:find': { input: CoverRequestSchema, output: CoverResultSchema },
  'scribe:cancel': { input: z.string().max(40), output: z.boolean() },
  'scribe:usage': { input: z.void(), output: ScribeTotalsSchema },
  'scribe:status': { input: z.void(), output: ScribeStatusSchema },

  /** Oráculo: una pregunta sobre la colección (progreso por scribe:progress, cancelar con scribe:cancel). */
  'oracle:ask': { input: OracleRequestSchema, output: OracleReplySchema },
  /** Aplica los cambios que propuso el Oráculo y aceptaste. Devuelve los ejemplares tocados. */
  'oracle:apply': { input: OracleApplySchema, output: z.number().int() },

  /** Tasa hasta cinco ejemplares con Claude y guarda el resultado (progreso por scribe:progress). */
  'prices:appraise': { input: AppraiseRequestSchema, output: AppraiseResultSchema },
  /** Todas las tasaciones de un ejemplar; la primera es la que cuenta. */
  'prices:history': { input: Id, output: z.array(ValuationSchema) },
  /** Las tasaciones de toda la colección, para ver su valor en el tiempo. */
  'prices:timeline': { input: z.void(), output: z.array(ValuePointSchema) },
  /** Tu precio, en céntimos de euro; null vuelve a la tasación de Claude. */
  'prices:manual': {
    input: z.object({ itemId: Id, cents: z.number().int().min(0).max(100_000_000).nullable() }),
    output: z.null(),
  },

  /** Copias de la biblioteca (.grimoire): automáticas, exportar e importar. */
  'library:status': { input: z.void(), output: BackupStatusSchema },
  'library:config': { input: BackupConfigInputSchema, output: BackupStatusSchema },
  'library:backupNow': { input: z.void(), output: BackupEntrySchema },
  /** Abre el diálogo de guardar y escribe el .grimoire; null si se cancela. */
  'library:export': { input: z.void(), output: ExportResultSchema.nullable() },
  /** Abre una copia de la lista (por nombre) o, con null, la que se elija en el diálogo. */
  'library:open': {
    input: z.object({ file: z.string().max(80).nullable() }),
    output: ArchiveInfoSchema.nullable(),
  },
  /** Sustituye la biblioteca por la copia abierta (antes hace una copia de la actual) y reinicia. */
  'library:restore': { input: z.string().max(40), output: z.null() },
  'library:reveal': { input: z.void(), output: z.null() },
  /** El .grimoire con el que se abrió la app (doble clic), ya comprobado; null si no hay. */
  'library:incoming': { input: z.void(), output: ArchiveInfoSchema.nullable() },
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
  /** Ruta local de un archivo arrastrado a la ventana (webUtils.getPathForFile). */
  pathForFile(file: object): string
  /** Avisos del Escriba mientras analiza. Devuelve la función para dejar de escuchar. */
  onScribeProgress(cb: (p: ScribeProgress) => void): () => void
  /** Aviso de que se ha abierto un .grimoire con la app ya abierta: pide library:incoming. */
  onLibraryIncoming(cb: () => void): () => void
}
