import { and, asc, eq, inArray, ne, sql, type SQL } from 'drizzle-orm'
import {
  BoxFormatOverridesSchema,
  DomainError,
  PLATINUM_PLATFORMS,
  hasPlatinum,
  market,
  marketFor,
  WallConfigSchema,
  ItemInputSchema,
  ItemQuerySchema,
  PLATFORMS,
  PLATFORM_BOXES,
  SigilInputSchema,
  boxFormat,
  defaultBoxFormat,
  formatRegistry,
  calibratedFormat,
  resolveBoxSize,
  sortTitle as toSortTitle,
  type BoxFormatOverrides,
  type Completeness,
  type Condition,
  type Facets,
  type ItemData,
  type ItemDetail,
  type ItemInput,
  type ItemQuery,
  type ItemSummary,
  type ItemValue,
  type MarketId,
  type Media,
  type MediaKind,
  type PlayStatus,
  type Sigil,
  type SigilInput,
  type SigilWithCount,
  type Valuation,
  type ValuePoint,
  type WallConfig,
  type WallConfigInput,
  SigilNamesSchema,
  sigilKey,
} from '@grimoire/core'
import type { GrimoireDb } from './client'
import { games, itemSigils, items, media, settings, sigils, valuations } from './schema'

const now = sql`(strftime('%Y-%m-%dT%H:%M:%fZ','now'))`

/** Orden de plataformas: el del catálogo de core (por fabricante y generación). */
const platformOrder = sql`CASE ${items.platform} ${sql.raw(PLATFORMS.map((p, i) => `WHEN '${p.id}' THEN ${i}`).join(' '))} ELSE 999 END`

const year = sql<
  number | null
>`CAST(substr(coalesce(${items.releaseDate}, ${games.firstReleaseDate}), 1, 4) AS INTEGER)`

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

const ids = (list: readonly number[]) =>
  sql.join(
    list.map((id) => sql`${id}`),
    sql`, `,
  )

// ─── Ejemplares ──────────────────────────────────────────────────────────────

export function listItems(db: GrimoireDb, input: ItemQuery = {}): ItemSummary[] {
  const q = ItemQuerySchema.parse(input)
  const where: SQL[] = []
  if (q.platforms?.length) where.push(inArray(items.platform, q.platforms))
  if (q.statuses?.length) where.push(inArray(items.status, q.statuses))
  if (q.completeness?.length) where.push(inArray(items.completeness, q.completeness))
  if (q.sigilIds?.length) {
    const chosen = [...new Set(q.sigilIds)]
    // «Todos»: el ejemplar tiene cada sigil elegido. «Alguno»: basta con uno.
    where.push(
      q.sigilMode === 'any'
        ? sql`${items.id} IN (SELECT item_id FROM ${itemSigils} WHERE sigil_id IN (${ids(chosen)}))`
        : sql`(SELECT count(*) FROM ${itemSigils} s WHERE s.item_id = ${items.id} AND s.sigil_id IN (${ids(chosen)})) = ${chosen.length}`,
    )
  }
  const fts = q.search ? toFtsQuery(q.search) : undefined
  if (fts)
    where.push(sql`${items.id} IN (SELECT rowid FROM item_search WHERE item_search MATCH ${fts})`)

  const dir = sql.raw(q.desc ? 'DESC' : 'ASC')
  const title = sql`${games.sortTitle} ASC`
  const order: SQL[] = {
    platform: [sql`${platformOrder} ${dir}`, title, sql`${year} ASC NULLS LAST`],
    title: [sql`${games.sortTitle} ${dir}`, sql`${year} ASC NULLS LAST`],
    year: [sql`${year} ${dir} NULLS LAST`, title],
    registry: [sql`${items.registryNo} ${dir}`],
    added: [sql`${items.createdAt} ${dir}`, sql`${items.registryNo} ${dir}`],
    rating: [sql`${items.personalRating} ${dir} NULLS LAST`, title],
    value: [
      sql`(SELECT v.value_cents FROM ${valuations} v WHERE v.item_id = ${items.id} ORDER BY v.manual DESC, v.id DESC LIMIT 1) ${dir} NULLS LAST`,
      title,
    ],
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
      market: items.market,
      condition: items.condition,
      edition: items.edition,
      year,
      status: items.status,
      completeness: items.completeness,
      personalRating: items.personalRating,
      widthMm: items.widthMm,
      heightMm: items.heightMm,
      spineMm: items.spineMm,
      boxFormatId: items.boxFormatId,
      caseColor: items.caseColor,
      addedAt: items.createdAt,
      cover: sql<
        string | null
      >`(SELECT path FROM ${media} m WHERE m.item_id = ${items.id} AND m.kind = 'front' ORDER BY m.id DESC LIMIT 1)`,
      spine: sql<
        string | null
      >`(SELECT path FROM ${media} m WHERE m.item_id = ${items.id} AND m.kind = 'spine' ORDER BY m.id DESC LIMIT 1)`,
      sigilIds: sql<
        string | null
      >`(SELECT group_concat(sigil_id) FROM ${itemSigils} WHERE item_id = ${items.id})`,
    })
    .from(items)
    .innerJoin(games, eq(items.gameId, games.id))
    .where(where.length ? and(...where) : undefined)
    .orderBy(...order)
    .all()

  const calibrated = getBoxFormats(db)
  const values = valueReader(db)
  return rows.map((row) => {
    const { registryNo, sigilIds, boxFormatId, widthMm, heightMm, spineMm, ...r } = row
    const size = boxSize(calibrated, r.platform, boxFormatId, widthMm, heightMm, spineMm)
    return {
      ...r,
      registry: formatRegistry(registryNo),
      widthMm: size?.widthMm ?? null,
      heightMm: size?.heightMm ?? null,
      spineMm: size?.spineMm ?? null,
      boxFormat: boxFormatId ?? defaultBoxFormat(r.platform)?.id ?? null,
      sigilIds: sigilIds ? sigilIds.split(',').map(Number) : [],
      condition: r.condition as ItemSummary['condition'],
      value: values(r.id, priceBasis(r)),
    }
  })
}

function boxSize(
  calibrated: BoxFormatOverrides,
  platform: ItemSummary['platform'],
  formatId: string | null,
  widthMm: number | null,
  heightMm: number | null,
  spineMm: number | null,
) {
  return resolveBoxSize(
    {
      ...(widthMm != null && { widthMm }),
      ...(heightMm != null && { heightMm }),
      ...(spineMm != null && { spineMm }),
    },
    calibratedFormat(formatId ? boxFormat(formatId) : defaultBoxFormat(platform), calibrated),
  )
}

/** Recuentos de la colección entera para el panel de filtros. */
export function itemFacets(db: GrimoireDb): Facets {
  const count = (col: SQL | typeof items.platform) =>
    Object.fromEntries(
      db
        .select({ k: sql<string | null>`${col}`, n: sql<number>`count(*)` })
        .from(items)
        .groupBy(col)
        .all()
        .filter((r) => r.k != null)
        .map((r) => [r.k, r.n]),
    ) as Record<string, number>
  return {
    platforms: count(items.platform),
    statuses: count(sql`${items.status}`),
    completeness: count(sql`${items.completeness}`),
  }
}

export function getItem(db: GrimoireDb, id: number): ItemDetail | null {
  const row = db
    .select({ item: items, game: games })
    .from(items)
    .innerJoin(games, eq(items.gameId, games.id))
    .where(eq(items.id, id))
    .get()
  if (!row) return null
  const { item: i, game: g } = row
  const siblings =
    db
      .select({ n: sql<number>`count(*)` })
      .from(items)
      .where(and(eq(items.gameId, g.id), ne(items.id, i.id)))
      .get()?.n ?? 0
  const sigilNames = db
    .select({ name: sigils.name })
    .from(itemSigils)
    .innerJoin(sigils, eq(sigils.id, itemSigils.sigilId))
    .where(eq(itemSigils.itemId, id))
    .orderBy(sql`${itemSigils}.rowid`)
    .all()
    .map((r) => r.name)
  return {
    id: i.id,
    registry: formatRegistry(i.registryNo),
    gameId: g.id,
    siblings,
    title: g.title,
    igdbId: g.igdbId,
    originalTitle: g.originalTitle,
    year: g.firstReleaseDate ? Number(g.firstReleaseDate.slice(0, 4)) : null,
    developers: g.developers,
    publishers: g.publishers,
    genres: g.genres,
    summary: g.summary,
    platform: i.platform,
    region: i.region,
    market: i.market,
    edition: i.edition,
    releaseDate: i.releaseDate,
    barcode: i.barcode,
    productCode: i.productCode,
    boxFormatId: (i.boxFormatId as ItemDetail['boxFormatId']) ?? null,
    caseColor: (i.caseColor as ItemDetail['caseColor']) ?? null,
    widthMm: i.widthMm,
    heightMm: i.heightMm,
    spineMm: i.spineMm,
    completeness: i.completeness,
    condition: (i.condition as ItemDetail['condition']) ?? null,
    acquiredAt: i.acquiredAt,
    acquiredPriceCents: i.acquiredPriceCents,
    acquiredCurrency: i.acquiredCurrency ?? 'EUR',
    acquiredFrom: i.acquiredFrom,
    status: i.status,
    playtimeH: i.playtimeH,
    personalRating: i.personalRating,
    notes: i.notes,
    sigils: sigilNames,
    media: listMedia(db, id),
    createdAt: i.createdAt,
    updatedAt: i.updatedAt,
  }
}

/** Las transacciones comparten la API de consulta de la conexión. */
type Tx = GrimoireDb

function gameValues(d: ItemData) {
  return {
    title: d.title,
    sortTitle: toSortTitle(d.title),
    originalTitle: d.originalTitle,
    developers: d.developers,
    publishers: d.publishers,
    genres: d.genres,
    summary: d.summary,
    firstReleaseDate: d.year != null ? String(d.year) : null,
  }
}

function itemValues(d: ItemData) {
  if (d.status === 'platinum' && !hasPlatinum(d.platform))
    throw new DomainError('invalid', 'El trofeo platino solo existe en PS3, PS4 y PS5')
  const version = d.market ?? marketFor(d.region)
  return {
    platform: d.platform,
    region: market(version).region,
    market: version,
    edition: d.edition,
    releaseDate: d.releaseDate,
    barcode: d.barcode,
    productCode: d.productCode,
    boxFormatId: d.boxFormatId ?? defaultBoxFormat(d.platform)?.id ?? null,
    // Solo se guarda si la plataforma tiene ese plástico (al cambiar de plataforma se pierde).
    caseColor:
      d.caseColor && PLATFORM_BOXES[d.platform].caseOptions?.includes(d.caseColor)
        ? d.caseColor
        : null,
    widthMm: d.widthMm,
    heightMm: d.heightMm,
    spineMm: d.spineMm,
    completeness: d.completeness,
    condition: d.condition,
    acquiredAt: d.acquiredAt,
    acquiredPriceCents: d.acquiredPriceCents,
    acquiredCurrency: d.acquiredCurrency,
    acquiredFrom: d.acquiredFrom,
    status: d.status,
    playtimeH: d.playtimeH,
    personalRating: d.personalRating,
    notes: d.notes,
  }
}

/** El id de IGDB solo puede tenerlo una obra: devuelve el que se puede guardar en `gameId`. */
function usableIgdbId(tx: Tx, igdbId: number | null, gameId?: number): number | null {
  if (igdbId == null) return null
  const owner = tx.select({ id: games.id }).from(games).where(eq(games.igdbId, igdbId)).get()
  return !owner || owner.id === gameId ? igdbId : null
}

function findGameByIgdb(tx: Tx, igdbId: number | null) {
  if (igdbId == null) return undefined
  return tx.select({ id: games.id }).from(games).where(eq(games.igdbId, igdbId)).get()
}

function findGameByTitle(tx: Tx, title: string, exceptId?: number) {
  return tx
    .select({ id: games.id })
    .from(games)
    .where(
      and(
        sql`lower(${games.title}) = lower(${title})`,
        exceptId != null ? ne(games.id, exceptId) : undefined,
      ),
    )
    .get()
}

/** Ids de los sigils con esos nombres; los que no existen se crean (como en Grimoire). */
function sigilIdsFor(tx: Tx, names: readonly string[]): number[] {
  if (!names.length) return []
  const byKey = new Map(
    tx
      .select({ id: sigils.id, name: sigils.name })
      .from(sigils)
      .all()
      .map((r) => [sigilKey(r.name), r.id]),
  )
  const out: number[] = []
  for (const name of names) {
    const key = sigilKey(name)
    let id = byKey.get(key)
    if (id == null) {
      id = tx.insert(sigils).values({ name }).returning({ id: sigils.id }).get().id
      byKey.set(key, id)
    }
    if (!out.includes(id)) out.push(id)
  }
  return out
}

function setItemSigils(tx: Tx, itemId: number, sigilIds: readonly number[]) {
  tx.delete(itemSigils).where(eq(itemSigils.itemId, itemId)).run()
  if (sigilIds.length)
    tx.insert(itemSigils)
      .values(sigilIds.map((sigilId) => ({ itemId, sigilId })))
      .run()
}

function removeOrphanGames(tx: Tx) {
  tx.run(sql`DELETE FROM ${games} WHERE id NOT IN (SELECT DISTINCT game_id FROM ${items})`)
}

/**
 * Alta de un ejemplar. Si ya existe un juego con el mismo título (sin distinguir mayúsculas),
 * el ejemplar se cuelga de él y solo se rellenan los datos de la obra que estaban vacíos.
 */
export function createItem(db: GrimoireDb, input: ItemInput): number {
  const d = ItemInputSchema.parse(input)
  return db.transaction((tx) => {
    const existing =
      findGameByTitle(tx as unknown as Tx, d.title) ?? findGameByIgdb(tx as unknown as Tx, d.igdbId)
    let gameId: number
    if (existing) {
      gameId = existing.id
      const g = tx.select().from(games).where(eq(games.id, gameId)).get()!
      const v = gameValues(d)
      tx.update(games)
        .set({
          originalTitle: g.originalTitle ?? v.originalTitle,
          igdbId: g.igdbId ?? usableIgdbId(tx as unknown as Tx, d.igdbId),
          developers: g.developers.length ? g.developers : v.developers,
          publishers: g.publishers.length ? g.publishers : v.publishers,
          genres: g.genres.length ? g.genres : v.genres,
          summary: g.summary ?? v.summary,
          firstReleaseDate: g.firstReleaseDate ?? v.firstReleaseDate,
          updatedAt: now,
        })
        .where(eq(games.id, gameId))
        .run()
    } else {
      gameId = tx
        .insert(games)
        .values({ ...gameValues(d), igdbId: usableIgdbId(tx as unknown as Tx, d.igdbId) })
        .returning({ id: games.id })
        .get().id
    }
    const registryNo = tx
      .select({ n: sql<number>`coalesce(max(${items.registryNo}), 0) + 1` })
      .from(items)
      .get()!.n
    const itemId = tx
      .insert(items)
      .values({ registryNo, gameId, ...itemValues(d) })
      .returning({ id: items.id })
      .get().id
    setItemSigils(tx as unknown as Tx, itemId, sigilIdsFor(tx as unknown as Tx, d.sigils))
    reindexItem(tx as unknown as Tx, itemId)
    return itemId
  })
}

/**
 * Edición completa de un ejemplar y de su obra. Si cambia el título y el juego lo comparten
 * otros ejemplares, este pasa a otro juego (existente con ese título o nuevo); los demás no cambian.
 */
export function updateItem(db: GrimoireDb, id: number, input: ItemInput): void {
  const d = ItemInputSchema.parse(input)
  db.transaction((tx) => {
    const t = tx as unknown as Tx
    const cur = t.select({ gameId: items.gameId }).from(items).where(eq(items.id, id)).get()
    if (!cur) throw new DomainError('not_found', 'El ejemplar ya no existe')
    const game = t.select({ title: games.title }).from(games).where(eq(games.id, cur.gameId)).get()!

    let gameId = cur.gameId
    if (game.title.toLowerCase() !== d.title.toLowerCase()) {
      const target = findGameByTitle(t, d.title, cur.gameId)
      const shared =
        t
          .select({ n: sql<number>`count(*)` })
          .from(items)
          .where(and(eq(items.gameId, cur.gameId), ne(items.id, id)))
          .get()!.n > 0
      if (target) gameId = target.id
      else if (shared)
        gameId = t.insert(games).values(gameValues(d)).returning({ id: games.id }).get().id
    }
    t.update(games)
      .set({ ...gameValues(d), igdbId: usableIgdbId(t, d.igdbId, gameId), updatedAt: now })
      .where(eq(games.id, gameId))
      .run()
    t.update(items)
      .set({ ...itemValues(d), gameId, updatedAt: now })
      .where(eq(items.id, id))
      .run()
    setItemSigils(t, id, sigilIdsFor(t, d.sigils))
    removeOrphanGames(t)
    // El título y las compañías son de la obra: reindexa todos sus ejemplares.
    for (const r of t
      .select({ id: items.id })
      .from(items)
      .where(inArray(items.gameId, [...new Set([gameId, cur.gameId])]))
      .all())
      reindexItem(t, r.id)
  })
}

/**
 * Borra ejemplares (y los juegos que se queden sin ninguno).
 * Devuelve los archivos de imagen que ya no usa nadie, para borrarlos del disco.
 */
export function deleteItems(db: GrimoireDb, itemIds: readonly number[]) {
  return db.transaction((tx) => {
    const t = tx as unknown as Tx
    const files = t
      .select({ path: media.path })
      .from(media)
      .where(inArray(media.itemId, [...itemIds]))
      .all()
      .map((r) => r.path)
    const count = t
      .delete(items)
      .where(inArray(items.id, [...itemIds]))
      .run().changes
    t.run(sql`DELETE FROM item_search WHERE rowid IN (${ids(itemIds)})`)
    removeOrphanGames(t)
    return { count, files: unreferenced(t, files) }
  })
}

/** Cambios en bloque: añadir o quitar sigils y cambiar el estado de partida. */
export function bulkUpdate(
  db: GrimoireDb,
  input: {
    ids: readonly number[]
    /** Por nombre: los que no existen se crean. */
    addSigils?: readonly string[] | undefined
    removeSigils?: readonly number[] | undefined
    status?: PlayStatus | undefined
    market?: MarketId | undefined
    completeness?: Completeness | undefined
    condition?: Condition | undefined
  },
): number {
  return db.transaction((tx) => {
    const t = tx as unknown as Tx
    const existing = t
      .select({ id: items.id })
      .from(items)
      .where(inArray(items.id, [...input.ids]))
      .all()
      .map((r) => r.id)
    if (!existing.length) return 0
    if (input.addSigils?.length) {
      const add = sigilIdsFor(t, SigilNamesSchema.parse(input.addSigils))
      t.insert(itemSigils)
        .values(existing.flatMap((itemId) => add.map((sigilId) => ({ itemId, sigilId }))))
        .onConflictDoNothing()
        .run()
    }
    if (input.removeSigils?.length) {
      t.delete(itemSigils)
        .where(
          and(
            inArray(itemSigils.itemId, existing),
            inArray(itemSigils.sigilId, [...input.removeSigils]),
          ),
        )
        .run()
    }
    if (input.status) {
      // El platino solo se apunta en los juegos con trofeos; el resto de la selección no cambia.
      const where =
        input.status === 'platinum'
          ? and(inArray(items.id, existing), inArray(items.platform, [...PLATINUM_PLATFORMS]))
          : inArray(items.id, existing)
      t.update(items).set({ status: input.status, updatedAt: now }).where(where).run()
    }
    const { market: version, completeness, condition } = input
    if (version || completeness || condition)
      t.update(items)
        .set({
          ...(version && { market: version, region: market(version).region }),
          ...(completeness && { completeness }),
          ...(condition && { condition }),
          updatedAt: now,
        })
        .where(inArray(items.id, existing))
        .run()
    return existing.length
  })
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

// ─── Sigils ──────────────────────────────────────────────────────────────────

export function listSigils(db: GrimoireDb): SigilWithCount[] {
  return db
    .select({
      id: sigils.id,
      name: sigils.name,
      count: sql<number>`(SELECT count(*) FROM ${itemSigils} s WHERE s.sigil_id = ${sigils.id})`,
    })
    .from(sigils)
    .all()
    .sort((a, b) => a.name.localeCompare(b.name, 'es', { sensitivity: 'base' }))
}

const findSigilByKey = (tx: Tx, name: string, exceptId?: number) =>
  tx
    .select({ id: sigils.id, name: sigils.name })
    .from(sigils)
    .all()
    .find((r) => r.id !== exceptId && sigilKey(r.name) === sigilKey(name))

/** Un sigil por nombre: el que ya existe con esa clave, o uno nuevo. */
export function createSigil(db: GrimoireDb, input: SigilInput): Sigil {
  const { name } = SigilInputSchema.parse(input)
  return db.transaction((tx) => {
    const t = tx as unknown as Tx
    return (
      findSigilByKey(t, name) ??
      t.insert(sigils).values({ name }).returning({ id: sigils.id, name: sigils.name }).get()
    )
  })
}

/**
 * Renombra un sigil. Si el nombre nuevo es el de otro sigil (sin mirar mayúsculas ni acentos),
 * los dos se funden en ese otro. Devuelve el sigil que queda.
 */
export function updateSigil(db: GrimoireDb, id: number, input: SigilInput): Sigil {
  const { name } = SigilInputSchema.parse(input)
  return db.transaction((tx) => {
    const t = tx as unknown as Tx
    const cur = t.select({ id: sigils.id }).from(sigils).where(eq(sigils.id, id)).get()
    if (!cur) throw new DomainError('not_found', 'El sigil ya no existe')
    const other = findSigilByKey(t, name, id)
    if (other) {
      t.run(
        sql`INSERT OR IGNORE INTO ${itemSigils} (item_id, sigil_id)
            SELECT item_id, ${other.id} FROM ${itemSigils} WHERE sigil_id = ${id}`,
      )
      t.delete(sigils).where(eq(sigils.id, id)).run()
      return other
    }
    return t
      .update(sigils)
      .set({ name })
      .where(eq(sigils.id, id))
      .returning({ id: sigils.id, name: sigils.name })
      .get()!
  })
}

export function deleteSigil(db: GrimoireDb, id: number): void {
  db.delete(sigils).where(eq(sigils.id, id)).run()
}

// ─── Imágenes ────────────────────────────────────────────────────────────────

/** Tipos de imagen de los que solo hay una por ejemplar: la nueva sustituye a la anterior. */
const SINGLE_KINDS: ReadonlySet<MediaKind> = new Set(['front', 'back', 'spine'])

const mediaCols = {
  id: media.id,
  kind: media.kind,
  file: media.path,
  width: media.width,
  height: media.height,
}

export function listMedia(db: GrimoireDb, itemId: number): Media[] {
  return db
    .select(mediaCols)
    .from(media)
    .where(eq(media.itemId, itemId))
    .orderBy(asc(media.id))
    .all()
}

/** Archivos de la lista que ya no aparecen en ninguna fila de media. */
function unreferenced(db: GrimoireDb, files: readonly string[]): string[] {
  const uniq = [...new Set(files)]
  if (!uniq.length) return []
  const used = new Set(
    db
      .select({ path: media.path })
      .from(media)
      .where(inArray(media.path, uniq))
      .all()
      .map((r) => r.path),
  )
  return uniq.filter((f) => !used.has(f))
}

/**
 * Asocia una imagen ya guardada en disco a un ejemplar.
 * Devuelve la fila creada y los archivos sustituidos que ya nadie usa.
 */
export function addMedia(
  db: GrimoireDb,
  input: { itemId: number; kind: MediaKind; file: string; width: number; height: number },
) {
  return db.transaction((tx) => {
    const t = tx as unknown as Tx
    const exists = t.select({ id: items.id }).from(items).where(eq(items.id, input.itemId)).get()
    if (!exists) throw new DomainError('not_found', 'El ejemplar ya no existe')
    let replaced: string[] = []
    if (SINGLE_KINDS.has(input.kind)) {
      replaced = t
        .delete(media)
        .where(and(eq(media.itemId, input.itemId), eq(media.kind, input.kind)))
        .returning({ path: media.path })
        .all()
        .map((r) => r.path)
    }
    const row = t
      .insert(media)
      .values({
        itemId: input.itemId,
        kind: input.kind,
        path: input.file,
        width: input.width,
        height: input.height,
        source: 'local',
      })
      .returning(mediaCols)
      .get()
    t.update(items).set({ updatedAt: now }).where(eq(items.id, input.itemId)).run()
    return { media: row, orphaned: unreferenced(t, replaced) }
  })
}

/** Quita una imagen. Devuelve los archivos que ya no usa nadie. */
export function deleteMedia(db: GrimoireDb, id: number): string[] {
  return db.transaction((tx) => {
    const t = tx as unknown as Tx
    const row = t.delete(media).where(eq(media.id, id)).returning({ path: media.path }).get()
    return row ? unreferenced(t, [row.path]) : []
  })
}

/** Todos los archivos que la BBDD conoce (para limpiar huérfanos al arrancar). */
export function allMediaFiles(db: GrimoireDb): Set<string> {
  return new Set(
    db
      .selectDistinct({ path: media.path })
      .from(media)
      .all()
      .map((r) => r.path),
  )
}

// ─── Tasaciones ──────────────────────────────────────────────────────────────

/** Los datos de los que depende el precio. Si cambian, la tasación de Claude queda anticuada. */
export function priceBasis(d: {
  title: string
  platform: string
  market: string | null
  edition: string | null
  completeness: string | null
  condition: string | null
}): string {
  return [d.title, d.platform, d.market, d.edition, d.completeness, d.condition]
    .map((v) => (v ?? '').trim().toLocaleLowerCase('es'))
    .join('|')
}

/** Todas las tasaciones de un ejemplar; la primera es la que cuenta (la tuya, o la última). */
export function listValuations(db: GrimoireDb, itemId: number): Valuation[] {
  return db
    .select()
    .from(valuations)
    .where(eq(valuations.itemId, itemId))
    .orderBy(sql`${valuations.manual} DESC, ${valuations.id} DESC`)
    .all()
    .map(({ basis: _basis, createdAt, ...v }) => ({ ...v, at: createdAt }))
}

/** Todas las tasaciones de la colección, sin notas ni fuentes, por orden de llegada. */
export function valueTimeline(db: GrimoireDb): ValuePoint[] {
  return db
    .select({
      id: valuations.id,
      itemId: valuations.itemId,
      cents: valuations.valueCents,
      manual: valuations.manual,
      at: valuations.createdAt,
    })
    .from(valuations)
    .orderBy(valuations.id)
    .all()
}

/** El valor actual de cada ejemplar, leído de una vez para toda la lista. */
function valueReader(db: GrimoireDb): (id: number, basis: string) => ItemValue | null {
  const byItem = new Map<number, (typeof valuations.$inferSelect)[]>()
  for (const v of db
    .select()
    .from(valuations)
    .orderBy(sql`${valuations.manual} DESC, ${valuations.id} DESC`)
    .all())
    byItem.set(v.itemId, [...(byItem.get(v.itemId) ?? []), v])
  return (id, basis) => {
    const all = byItem.get(id)
    const cur = all?.[0]
    if (!all || !cur) return null
    const same = all.filter((v) => !v.manual && v.basis === cur.basis && v.valueCents != null)
    return {
      cents: cur.valueCents,
      lowCents: cur.lowCents,
      highCents: cur.highCents,
      confidence: cur.confidence,
      manual: cur.manual,
      stale: cur.basis !== basis,
      at: cur.createdAt,
      firstCents: !cur.manual && same.length > 1 ? same.at(-1)!.valueCents : null,
    }
  }
}

/**
 * Guarda una tasación de Claude. Si esta vez no encontró precio pero ya había uno de los mismos
 * datos, se conserva el anterior. `basis` es la ficha que se tasó: puede haber cambiado entretanto.
 */
export function addValuation(
  db: GrimoireDb,
  v: Pick<
    Valuation,
    'itemId' | 'valueCents' | 'lowCents' | 'highCents' | 'confidence' | 'note' | 'sources'
  > & { basis: string },
): void {
  if (!db.select({ id: items.id }).from(items).where(eq(items.id, v.itemId)).get()) return
  if (v.valueCents == null) {
    const last = db
      .select({ basis: valuations.basis, cents: valuations.valueCents })
      .from(valuations)
      .where(and(eq(valuations.itemId, v.itemId), eq(valuations.manual, false)))
      .orderBy(sql`${valuations.id} DESC`)
      .get()
    if (last?.cents != null && last.basis === v.basis) return
  }
  db.insert(valuations).values(v).run()
}

/** Pone tu precio (sustituye al que tuvieras) o, con null, lo quita. */
export function setManualValue(db: GrimoireDb, itemId: number, cents: number | null): void {
  db.transaction((tx) => {
    const t = tx as unknown as Tx
    const item = getItem(t, itemId)
    if (!item) throw new DomainError('not_found', 'El ejemplar ya no existe')
    t.delete(valuations)
      .where(and(eq(valuations.itemId, itemId), eq(valuations.manual, true)))
      .run()
    if (cents != null)
      t.insert(valuations)
        .values({
          itemId,
          valueCents: cents,
          lowCents: cents,
          highCents: cents,
          manual: true,
          basis: priceBasis({ ...item, market: item.market ?? null }),
        })
        .run()
  })
}

// ─── Ajustes ─────────────────────────────────────────────────────────────────

function readSetting(db: GrimoireDb, key: string): unknown {
  return db.select({ v: settings.value }).from(settings).where(eq(settings.key, key)).get()?.v
}

function writeSetting(db: GrimoireDb, key: string, value: unknown): void {
  db.insert(settings)
    .values({ key, value })
    .onConflictDoUpdate({ target: settings.key, set: { value } })
    .run()
}

/** Configuración de la pared. Si lo guardado no es válido (versión antigua), se usan los valores por defecto. */
export function getWall(db: GrimoireDb): WallConfig {
  const raw = readSetting(db, 'wall')
  const saved: Record<string, unknown> = raw && typeof raw === 'object' ? { ...raw } : {}
  // 62,5 mm era un paso de travesaños provisional, sin medir: el de la String Pocket es 50 mm.
  if (saved['rungPitchMm'] === 62.5) {
    delete saved['rungPitchMm']
    saved['shelfPositionsMm'] = []
  }
  const r = WallConfigSchema.safeParse(saved)
  return r.success ? r.data : WallConfigSchema.parse({})
}

export function setWall(db: GrimoireDb, input: WallConfigInput): WallConfig {
  const wall = WallConfigSchema.parse(input)
  writeSetting(db, 'wall', wall)
  return wall
}

export function getBoxFormats(db: GrimoireDb): BoxFormatOverrides {
  const r = BoxFormatOverridesSchema.safeParse(readSetting(db, 'boxFormats') ?? {})
  return r.success ? r.data : {}
}

export function setBoxFormats(db: GrimoireDb, input: BoxFormatOverrides): BoxFormatOverrides {
  const formats = BoxFormatOverridesSchema.parse(input)
  writeSetting(db, 'boxFormats', formats)
  return formats
}
