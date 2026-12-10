import {
  DomainError,
  MetaCredentialsSchema,
  parseProductTitle,
  splitEdition,
  type BarcodeResult,
  type MetaCandidate,
  type MetaCredentials,
  type MetaGame,
  type MetaSource,
  type MetaStatus,
  type PlatformId,
  type Region,
} from '@grimoire/core'
import type { SecretStore } from '../secrets'
import { downloadImage, request, type Fetch, type TempStore } from './http'
import { createIgdb, igdbImage, normalizeGame, type Igdb } from './igdb'

export interface MetaService {
  status(): MetaStatus
  setCredentials(input: MetaCredentials): MetaStatus
  test(source: MetaSource): Promise<{ ok: boolean; message: string }>
  search(query: string, platform?: PlatformId): Promise<MetaCandidate[]>
  game(q: { igdbId: number; platform: PlatformId; region: Region | null }): Promise<MetaGame>
  barcode(code: string): Promise<BarcodeResult>
}

const UPC_LOOKUP = 'https://api.upcitemdb.com/prod/trial/lookup'

/**
 * La ficha del juego sale de IGDB, con su portada como imagen provisional. Las carátulas de la caja
 * (portada escaneada, contraportada y lomo) las busca Claude en la web: ver covers/finder.ts.
 */
export function createMetaService(deps: {
  secrets: SecretStore
  temp: TempStore
  fetch: Fetch
}): MetaService {
  const { secrets, temp } = deps
  const f = deps.fetch
  let igdb: Igdb | null = null

  const igdbClient = () => {
    const c = secrets.read().igdb
    if (!c)
      throw new DomainError(
        'auth',
        'Configura IGDB en Configuración › Conexiones para buscar juegos.',
      )
    return (igdb ??= createIgdb(c, f))
  }
  const status = (): MetaStatus => ({ igdb: !!secrets.read().igdb, encrypted: secrets.encrypted })

  return {
    status,

    setCredentials(input) {
      const d = MetaCredentialsSchema.parse(input)
      const next = { ...secrets.read() }
      if (d.igdb !== undefined) {
        if (d.igdb) next.igdb = d.igdb
        else delete next.igdb
        igdb = null
      }
      secrets.write(next)
      return status()
    },

    async test() {
      try {
        const hits = await igdbClient().search('Silent Hill 2')
        return { ok: true, message: `IGDB responde (${hits.length} resultados de prueba)` }
      } catch (err) {
        return { ok: false, message: err instanceof Error ? err.message : String(err) }
      }
    },

    search: async (query, platform) => igdbClient().search(query, platform),

    async game({ igdbId, platform, region }) {
      const raw = await igdbClient().game(igdbId)
      if (!raw) throw new DomainError('not_found', 'IGDB ya no tiene esa ficha')
      // Una edición (Launch, Deluxe…) es una ficha aparte que suele traer solo lo que incluye la caja:
      // el título, el resumen, los géneros y las compañías salen del juego base.
      const parent = raw.version_parent
        ? await igdbClient()
            .game(raw.version_parent)
            .catch(() => null)
        : null
      const own = normalizeGame(raw, platform, region)
      const base = parent ? normalizeGame(parent, platform, region) : own
      const split = splitEdition(raw.name)
      const g = {
        ...base,
        title: parent ? base.title : split.title,
        releaseDate: own.releaseDate ?? base.releaseDate,
        year: own.year ?? base.year,
        cover: own.cover ?? base.cover,
        developers: base.developers.length ? base.developers : own.developers,
        publishers: base.publishers.length ? base.publishers : own.publishers,
        genres: base.genres.length ? base.genres : own.genres,
        summary: base.summary ?? own.summary,
      }
      const edition = raw.version_title?.trim() || split.edition
      const notes: string[] = []
      let front: MetaGame['images']['front'] = null
      if (g.cover) {
        try {
          const url = igdbImage(g.cover.imageId, 'original')
          front = {
            tmp: await downloadImage(f, temp, 'IGDB', url),
            source: 'igdb',
            region: g.cover.region,
          }
        } catch (err) {
          notes.push(`Portada: ${err instanceof Error ? err.message : 'no se pudo descargar'}`)
        }
      }
      return {
        igdbId,
        title: g.title,
        edition,
        originalTitle: g.originalTitle,
        year: g.year,
        releaseDate: g.releaseDate,
        summary: g.summary,
        developers: g.developers,
        publishers: g.publishers,
        genres: g.genres,
        images: { front, back: null, spine: null },
        notes,
      }
    },

    async barcode(code) {
      const res = await request(f, 'UPCitemdb', `${UPC_LOOKUP}?upc=${encodeURIComponent(code)}`)
      if (res.status === 429)
        throw new DomainError(
          'unavailable',
          'Se acabaron las consultas de códigos de barras de hoy.',
        )
      if (res.status === 400 || res.status === 404)
        return { barcode: code, product: null, query: null, platform: null }
      if (!res.ok) throw new DomainError('unavailable', `UPCitemdb respondió ${res.status}`)
      const body = (await res.json()) as { items?: { title?: string }[] }
      const product = body.items?.find((i) => i.title)?.title?.trim() ?? null
      if (!product) return { barcode: code, product: null, query: null, platform: null }
      const { query, platform } = parseProductTitle(product)
      return { barcode: code, product, query: query || null, platform }
    },
  }
}
