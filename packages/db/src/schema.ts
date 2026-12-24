import { sql } from 'drizzle-orm'
import { index, integer, primaryKey, real, sqliteTable, text } from 'drizzle-orm/sqlite-core'
import type {
  Completeness,
  MarketId,
  MediaKind,
  PlatformId,
  PlayStatus,
  PriceConfidence,
  PriceSource,
  Region,
} from '@grimoire/core'

const timestamps = {
  createdAt: text('created_at')
    .notNull()
    .default(sql`(strftime('%Y-%m-%dT%H:%M:%fZ','now'))`),
  updatedAt: text('updated_at')
    .notNull()
    .default(sql`(strftime('%Y-%m-%dT%H:%M:%fZ','now'))`),
}
const json = <T>(name: string) => text(name, { mode: 'json' }).$type<T>()

/** La obra: un juego, independiente de plataforma y edición. */
export const games = sqliteTable(
  'games',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    title: text('title').notNull(),
    sortTitle: text('sort_title').notNull(),
    originalTitle: text('original_title'),
    igdbId: integer('igdb_id').unique(),
    summary: text('summary'),
    storyline: text('storyline'),
    genres: json<string[]>('genres').notNull().default([]),
    themes: json<string[]>('themes').notNull().default([]),
    modes: json<string[]>('modes').notNull().default([]),
    perspectives: json<string[]>('perspectives').notNull().default([]),
    franchise: text('franchise'),
    series: text('series'),
    developers: json<string[]>('developers').notNull().default([]),
    publishers: json<string[]>('publishers').notNull().default([]),
    firstReleaseDate: text('first_release_date'),
    rating: real('rating'),
    ...timestamps,
  },
  (t) => [index('games_sort_title_idx').on(t.sortTitle)],
)

/** El ejemplar: la copia física concreta que tienes en la estantería. */
export const items = sqliteTable(
  'items',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    registryNo: integer('registry_no').notNull().unique(),
    gameId: integer('game_id')
      .notNull()
      .references(() => games.id, { onDelete: 'cascade' }),
    platform: text('platform').$type<PlatformId>().notNull(),
    region: text('region').$type<Region>(),
    /** Versión por país; la región sale de ella. */
    market: text('market').$type<MarketId>().notNull().default('pal-es'),
    edition: text('edition'),
    releaseDate: text('release_date'),
    barcode: text('barcode'),
    productCode: text('product_code'),
    ageRating: text('age_rating'),
    languages: json<string[]>('languages').notNull().default([]),
    boxFormatId: text('box_format_id'),
    caseColor: text('case_color'),
    widthMm: real('width_mm'),
    heightMm: real('height_mm'),
    spineMm: real('spine_mm'),
    completeness: text('completeness').$type<Completeness>(),
    condition: text('condition'),
    acquiredAt: text('acquired_at'),
    acquiredPriceCents: integer('acquired_price_cents'),
    acquiredCurrency: text('acquired_currency'),
    acquiredFrom: text('acquired_from'),
    status: text('status').$type<PlayStatus>().notNull().default('backlog'),
    playtimeH: real('playtime_h'),
    personalRating: integer('personal_rating'),
    notes: text('notes'),
    ...timestamps,
  },
  (t) => [index('items_game_idx').on(t.gameId), index('items_platform_idx').on(t.platform)],
)

export const media = sqliteTable(
  'media',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    itemId: integer('item_id').references(() => items.id, { onDelete: 'cascade' }),
    gameId: integer('game_id').references(() => games.id, { onDelete: 'cascade' }),
    kind: text('kind').$type<MediaKind>().notNull(),
    path: text('path').notNull(),
    width: integer('width'),
    height: integer('height'),
    region: text('region').$type<Region>(),
    source: text('source'),
    sourceUrl: text('source_url'),
    createdAt: timestamps.createdAt,
  },
  (t) => [index('media_item_idx').on(t.itemId), index('media_game_idx').on(t.gameId)],
)

export const sigils = sqliteTable('sigils', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull().unique(),
  createdAt: timestamps.createdAt,
})

export const itemSigils = sqliteTable(
  'item_sigils',
  {
    itemId: integer('item_id')
      .notNull()
      .references(() => items.id, { onDelete: 'cascade' }),
    sigilId: integer('sigil_id')
      .notNull()
      .references(() => sigils.id, { onDelete: 'cascade' }),
  },
  (t) => [
    primaryKey({ columns: [t.itemId, t.sigilId] }),
    index('item_sigils_sigil_idx').on(t.sigilId),
  ],
)

/** «Tiempo»: cuándo empezaste y terminaste cada partida. */
export const playLogs = sqliteTable(
  'play_logs',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    itemId: integer('item_id')
      .notNull()
      .references(() => items.id, { onDelete: 'cascade' }),
    startedAt: text('started_at'),
    finishedAt: text('finished_at'),
    note: text('note'),
    createdAt: timestamps.createdAt,
  },
  (t) => [index('play_logs_item_idx').on(t.itemId)],
)

/** Tasaciones en céntimos de euro. Se guardan todas: así se ve cómo cambia el valor. */
export const valuations = sqliteTable(
  'valuations',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    itemId: integer('item_id')
      .notNull()
      .references(() => items.id, { onDelete: 'cascade' }),
    valueCents: integer('value_cents'),
    lowCents: integer('low_cents'),
    highCents: integer('high_cents'),
    confidence: text('confidence').$type<PriceConfidence>(),
    manual: integer('manual', { mode: 'boolean' }).notNull().default(false),
    /** Los datos con los que se tasó (juego, versión, edición, completitud, estado). */
    basis: text('basis').notNull(),
    note: text('note').notNull().default(''),
    sources: json<PriceSource[]>('sources').notNull().default([]),
    createdAt: timestamps.createdAt,
  },
  (t) => [index('valuations_item_idx').on(t.itemId)],
)

export const settings = sqliteTable('settings', {
  key: text('key').primaryKey(),
  value: text('value', { mode: 'json' }).notNull(),
})
