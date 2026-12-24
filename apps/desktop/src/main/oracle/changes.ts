import {
  DomainError,
  ItemInputSchema,
  hasPlatinum,
  sigilKey,
  similarSigil,
  type ItemDetail,
  type OracleChange,
  type OracleItemRef,
  type OracleStep,
} from '@grimoire/core'
import {
  bulkUpdate,
  getItem,
  listItems,
  listSigils,
  updateItem,
  type GrimoireDb,
} from '@grimoire/db'

/**
 * Lo que el Oráculo puede ver y cambiar de la colección. La copia que lee Claude es de solo
 * lectura; los cambios vuelven como propuesta, se enseñan con su diferencia y se aplican aquí,
 * validados de nuevo, solo si los aceptas.
 */

/** La colección como líneas JSON (una por ejemplar), para que Claude la lea y la busque con Grep. */
export function collectionSnapshot(db: GrimoireDb): {
  items: string
  sigils: string
  count: number
} {
  const sigils = listSigils(db)
  // listItems trae el valor; getItem, la ficha.
  const rows = listItems(db, { sort: 'registry' }).flatMap((s) => {
    const d = getItem(db, s.id)
    if (!d) return []
    const line = {
      id: d.id,
      registro: d.registry,
      titulo: d.title,
      titulo_original: d.originalTitle,
      plataforma: d.platform,
      region: d.region,
      market: d.market,
      edicion: d.edition,
      año: d.year,
      fecha_edicion: d.releaseDate,
      generos: d.genres,
      desarrolla: d.developers,
      edita: d.publishers,
      status: d.status,
      completeness: d.completeness,
      condition: d.condition,
      personalRating: d.personalRating,
      playtimeH: d.playtimeH,
      sigils: d.sigils,
      comprado: d.acquiredAt,
      precio:
        d.acquiredPriceCents != null
          ? `${(d.acquiredPriceCents / 100).toFixed(2)} ${d.acquiredCurrency}`
          : null,
      acquiredFrom: d.acquiredFrom,
      valor_eur: s.value?.cents != null ? s.value.cents / 100 : null,
      codigo_barras: d.barcode,
      notes: d.notes,
      imagenes: d.media.map((m) => m.kind),
      añadido: d.createdAt.slice(0, 10),
    }
    // Sin campos vacíos: menos que leer.
    return [
      JSON.stringify(
        Object.fromEntries(
          Object.entries(line).filter(([, v]) => v != null && !(Array.isArray(v) && !v.length)),
        ),
      ),
    ]
  })
  return {
    items: rows.join('\n') + (rows.length ? '\n' : ''),
    sigils: JSON.stringify(
      sigils.map((s) => ({ nombre: s.name, ejemplares: s.count })),
      null,
      1,
    ),
    count: rows.length,
  }
}

const ref = (d: ItemDetail): OracleItemRef => ({
  id: d.id,
  registry: d.registry,
  title: d.title,
  platform: d.platform,
})

/** Los ejemplares nombrados en la respuesta que existen de verdad. */
export function itemRefs(db: GrimoireDb, ids: readonly number[]): OracleItemRef[] {
  return [...new Set(ids)].slice(0, 500).flatMap((id) => {
    const d = getItem(db, id)
    return d ? [ref(d)] : []
  })
}

const findSigil = (db: GrimoireDb, name: string) =>
  listSigils(db).find((s) => sigilKey(s.name) === sigilKey(name))

/** Valor ya validado para el campo, o un error que se entienda. */
function fieldValue(c: OracleChange): string | number | null {
  if (!c.field) throw new DomainError('invalid', 'Falta el campo que cambiar')
  const r = ItemInputSchema.shape[c.field].safeParse(c.value)
  if (!r.success) throw new DomainError('invalid', `«${String(c.value)}» no vale para ${c.field}`)
  return (r.data ?? null) as string | number | null
}

function sigilName(c: OracleChange): string {
  const name = c.sigil?.trim()
  if (!name) throw new DomainError('invalid', 'Falta el nombre del sigil')
  return name
}

/** La diferencia que causaría cada cambio, sin tocar nada. */
export function previewChanges(db: GrimoireDb, changes: readonly OracleChange[]): OracleStep[] {
  return changes.map((asked) => {
    let c = asked
    const ids = [...new Set(c.itemIds)]
    const details = ids.flatMap((id) => {
      const d = getItem(db, id)
      return d ? [d] : []
    })
    const rows: OracleStep['rows'] = []
    let newSigil = false
    if (c.action === 'set_field') {
      const value = fieldValue(c)
      const field = c.field!
      for (const d of details) {
        if (field === 'status' && value === 'platinum' && !hasPlatinum(d.platform)) continue
        const before = (d[field] ?? null) as string | number | null
        if (before !== value) rows.push({ ...ref(d), before, after: value })
      }
    } else {
      // Al añadir, si ya hay un sigil que dice lo mismo («Horror» y «Terror»), se usa ese.
      const asked = sigilName(c)
      const name =
        c.action === 'add_sigil'
          ? (similarSigil(
              asked,
              listSigils(db).map((x) => x.name),
            ) ?? asked)
          : asked
      c = { ...c, sigil: name }
      const s = findSigil(db, name)
      newSigil = c.action === 'add_sigil' && !s
      for (const d of details) {
        const has = d.sigils.some((n) => sigilKey(n) === sigilKey(name))
        if (c.action === 'add_sigil' ? !has : has)
          rows.push({
            ...ref(d),
            before: has ? name : null,
            after: has ? null : name,
          })
      }
    }
    return {
      change: { ...c, itemIds: ids },
      newSigil,
      rows,
      skipped: ids.length - rows.length,
    }
  })
}

/** Aplica los cambios aceptados en una sola transacción. Devuelve cuántos ejemplares cambiaron. */
export function applyChanges(db: GrimoireDb, changes: readonly OracleChange[]): number {
  const steps = previewChanges(db, changes)
  const touched = new Set<number>()
  db.transaction(() => {
    for (const { change: c, rows } of steps) {
      const ids = rows.map((r) => r.id)
      if (!ids.length) continue
      if (c.action === 'set_field') {
        const value = fieldValue(c)
        if (c.field === 'status') bulkUpdate(db, { ids, status: value as ItemDetail['status'] })
        else
          for (const id of ids) {
            const d = getItem(db, id)
            if (d) updateItem(db, id, { ...d, [c.field!]: value })
          }
      } else {
        const name = sigilName(c)
        if (c.action === 'add_sigil') bulkUpdate(db, { ids, addSigils: [name] })
        else {
          const s = findSigil(db, name)
          if (s) bulkUpdate(db, { ids, removeSigils: [s.id] })
        }
      }
      for (const id of ids) touched.add(id)
    }
  })
  return touched.size
}
