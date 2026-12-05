import { and, asc, eq, inArray, sql, type SQL } from 'drizzle-orm'
import {
  ItemQuerySchema,
  PLATFORMS,
  boxFormat,
  defaultBoxFormat,
  resolveBoxSize,
  formatRegistry,
  sortTitle as toSortTitle,
  type ItemQuery,
  type ItemSummary,
  type PlatformId,
  type PlayStatus,
  type Region,
  type Sigil,
} from '@grimoire/core'
import type { GrimoireDb } from './client'
import { games, itemSigils, items, sigils } from './schema'

/** Orden de plataformas: el del catálogo de core (por fabricante y generación). */
const platformOrder = sql`CASE ${items.platform} ${sql.raw(PLATFORMS.map((p, i) => `WHEN '${p.id}' THEN ${i}`).join(' '))} ELSE 999 END`

/** Convierte texto libre en una consulta FTS5 segura: cada palabra como prefijo entre comillas. */
export function toFtsQuery(search: string): string | undefined {
  const words = search
    .normalize('NFKC')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .slice(0, 12)
  if (!words.length) return undefined
  return words.map((w) => `"${w.replace(/"/g, '')}"*`).join(' ')
}

export function listItems(db: GrimoireDb, input: ItemQuery = {}): ItemSummary[] {
  const q = ItemQuerySchema.parse(input)
  const where: SQL[] = []
  if (q.platforms?.length) where.push(inArray(items.platform, q.platforms))
  if (q.sigilIds?.length) {
    where.push(
      sql`(SELECT count(*) FROM ${itemSigils} s WHERE s.item_id = ${items.id} AND s.sigil_id IN (${sql.join(
        q.sigilIds.map((id) => sql`${id}`),
        sql`, `,
      )})) = ${q.sigilIds.length}`,
    )
  }
  const fts = q.search ? toFtsQuery(q.search) : undefined
  if (fts)
    where.push(sql`${items.id} IN (SELECT rowid FROM item_search WHERE item_search MATCH ${fts})`)

  const year = sql<
    number | null
  >`CAST(substr(coalesce(${items.releaseDate}, ${games.firstReleaseDate}), 1, 4) AS INTEGER)`
  const order = {
    platform: [platformOrder, year, asc(games.sortTitle)],
    title: [asc(games.sortTitle), year],
    year: [year, asc(games.sortTitle)],
    registry: [asc(items.registryNo)],
  }[q.sort]

  const rows = db
    .select({
      id: items.id,
      registryNo: items.registryNo,
      gameId: games.id,
      title: games.title,
      sortTitle: games.sortTitle,
      platform: items.platform,
      region: items.region,
      edition: items.edition,
      year,
      status: items.status,
      widthMm: items.widthMm,
      heightMm: items.heightMm,
      spineMm: items.spineMm,
      boxFormatId: items.boxFormatId,
      sigilIds: sql<
        string | null
      >`(SELECT group_concat(sigil_id) FROM ${itemSigils} WHERE item_id = ${items.id})`,
    })
    .from(items)
    .innerJoin(games, eq(items.gameId, games.id))
    .where(where.length ? and(...where) : undefined)
    .orderBy(...order)
    .all()

  return rows.map(({ registryNo, sigilIds, boxFormatId, widthMm, heightMm, spineMm, ...r }) => {
    const size = resolveBoxSize(
      {
        ...(widthMm != null && { widthMm }),
        ...(heightMm != null && { heightMm }),
        ...(spineMm != null && { spineMm }),
      },
      boxFormatId ? boxFormat(boxFormatId) : defaultBoxFormat(r.platform),
    )
    return {
      ...r,
      registry: formatRegistry(registryNo),
      widthMm: size?.widthMm ?? null,
      heightMm: size?.heightMm ?? null,
      spineMm: size?.spineMm ?? null,
      sigilIds: sigilIds ? sigilIds.split(',').map(Number) : [],
    }
  })
}

export function listSigils(db: GrimoireDb): Sigil[] {
  return db
    .select({ id: sigils.id, name: sigils.name, glyph: sigils.glyph, color: sigils.color })
    .from(sigils)
    .orderBy(asc(sigils.id))
    .all()
}

export function statsSummary(db: GrimoireDb) {
  const r = db
    .select({
      items: sql<number>`count(*)`,
      games: sql<number>`count(DISTINCT ${items.gameId})`,
      platforms: sql<number>`count(DISTINCT ${items.platform})`,
    })
    .from(items)
    .get()
  return { items: r?.items ?? 0, games: r?.games ?? 0, platforms: r?.platforms ?? 0 }
}

/** Reconstruye la entrada de búsqueda de un ejemplar (título, original, compañías, edición, notas). */
export function reindexItem(db: GrimoireDb, itemId: number): void {
  db.run(sql`DELETE FROM item_search WHERE rowid = ${itemId}`)
  db.run(sql`
    INSERT INTO item_search (rowid, title, original_title, companies, edition, notes)
    SELECT i.id, g.title, coalesce(g.original_title, ''),
           coalesce((SELECT group_concat(value, ' ') FROM json_each(g.developers)), '') || ' ' ||
           coalesce((SELECT group_concat(value, ' ') FROM json_each(g.publishers)), ''),
           coalesce(i.edition, ''), coalesce(i.notes, '')
    FROM items i JOIN games g ON g.id = i.game_id WHERE i.id = ${itemId}`)
}

export interface NewItemInput {
  title: string
  platform: PlatformId
  year?: number
  region?: Region
  edition?: string
  status?: PlayStatus
  developers?: string[]
  publishers?: string[]
  sigilIds?: number[]
}

/** Alta sencilla de juego + ejemplar (reutiliza el juego si ya existe con ese título). */
export function addItem(db: GrimoireDb, input: NewItemInput): number {
  return db.transaction((tx) => {
    const existing = tx
      .select({ id: games.id })
      .from(games)
      .where(eq(games.title, input.title))
      .get()
    const gameId =
      existing?.id ??
      tx
        .insert(games)
        .values({
          title: input.title,
          sortTitle: toSortTitle(input.title),
          developers: input.developers ?? [],
          publishers: input.publishers ?? [],
          firstReleaseDate: input.year ? `${input.year}` : null,
        })
        .returning({ id: games.id })
        .get().id
    const next = tx
      .select({ n: sql<number>`coalesce(max(${items.registryNo}), 0) + 1` })
      .from(items)
      .get()!.n
    const fmt = defaultBoxFormat(input.platform)
    const itemId = tx
      .insert(items)
      .values({
        registryNo: next,
        gameId,
        platform: input.platform,
        region: input.region ?? 'PAL',
        edition: input.edition ?? null,
        releaseDate: input.year ? `${input.year}` : null,
        status: input.status ?? 'backlog',
        boxFormatId: fmt?.id ?? null,
      })
      .returning({ id: items.id })
      .get().id
    if (input.sigilIds?.length) {
      tx.insert(itemSigils)
        .values(input.sigilIds.map((sigilId) => ({ itemId, sigilId })))
        .run()
    }
    reindexItem(tx as unknown as GrimoireDb, itemId)
    return itemId
  })
}
