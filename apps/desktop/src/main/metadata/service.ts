import {
  DomainError,
  MetaCredentialsSchema,
  parseProductTitle,
  type BarcodeResult,
  type MetaCandidate,
  type MetaCredentials,
  type MetaGame,
  type MetaImage,
  type MetaSource,
  type MetaStatus,
  type PlatformId,
  type Region,
} from '@grimoire/core'
import type { SecretStore } from '../secrets'
import { downloadImage, request, type Fetch, type TempStore } from './http'
import { createIgdb, igdbImage, normalizeGame, type Igdb } from './igdb'
import { createScreenScraper, pickMedia, type BoxSide, type ScreenScraper } from './screenscraper'

export interface MetaService {
  status(): MetaStatus
  setCredentials(input: MetaCredentials): MetaStatus
  test(source: MetaSource): Promise<{ ok: boolean; message: string }>
  search(query: string, platform?: PlatformId): Promise<MetaCandidate[]>
  game(q: { igdbId: number; platform: PlatformId; region: Region | null }): Promise<MetaGame>
  barcode(code: string): Promise<BarcodeResult>
}

const UPC_LOOKUP = 'https://api.upcitemdb.com/prod/trial/lookup'

/** Orquesta las fuentes: IGDB manda; ScreenScraper completa contraportada y lomo si está configurado. */
export function createMetaService(deps: {
  secrets: SecretStore
  temp: TempStore
  fetch: Fetch
}): MetaService {
  const { secrets, temp } = deps
  const f = deps.fetch
  let igdb: Igdb | null = null
  let ss: ScreenScraper | null = null

  const igdbClient = () => {
    const c = secrets.read().igdb
    if (!c) throw new DomainError('auth', 'Configura IGDB en Conexiones para buscar juegos.')
    return (igdb ??= createIgdb(c, f))
  }
  const ssClient = () => {
    const c = secrets.read().screenscraper
    return c ? (ss ??= createScreenScraper(c, f)) : null
  }
  const status = (): MetaStatus => {
    const s = secrets.read()
    return { igdb: !!s.igdb, screenscraper: !!s.screenscraper, encrypted: secrets.encrypted }
  }

  const save = async (source: MetaImage['source'], url: string, region: string | null) => {
    const tmp = await downloadImage(f, temp, source === 'igdb' ? 'IGDB' : 'ScreenScraper', url)
    return { tmp, source, region } satisfies MetaImage
  }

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
      if (d.screenscraper !== undefined) {
        if (d.screenscraper) next.screenscraper = d.screenscraper
        else delete next.screenscraper
        ss = null
      }
      secrets.write(next)
      return status()
    },

    async test(source) {
      try {
        if (source === 'igdb') {
          const hits = await igdbClient().search('Silent Hill 2')
          return { ok: true, message: `IGDB responde (${hits.length} resultados de prueba)` }
        }
        const client = ssClient()
        if (!client) return { ok: false, message: 'Faltan las claves de ScreenScraper' }
        return { ok: true, message: await client.test() }
      } catch (err) {
        return { ok: false, message: err instanceof Error ? err.message : String(err) }
      }
    },

    search: async (query, platform) => igdbClient().search(query, platform),

    async game({ igdbId, platform, region }) {
      const raw = await igdbClient().game(igdbId)
      if (!raw) throw new DomainError('not_found', 'IGDB ya no tiene esa ficha')
      const g = normalizeGame(raw, platform, region)
      const notes: string[] = []

      const scraper = ssClient()
      const ssGame = scraper
        ? await scraper.find(g.title, platform).catch((err: unknown) => {
            notes.push(err instanceof Error ? err.message : 'ScreenScraper no respondió')
            return null
          })
        : null
      if (scraper && !ssGame && !notes.length) notes.push('ScreenScraper no encuentra este juego')

      const fromSs = (side: BoxSide) => (ssGame ? pickMedia(ssGame, side, region) : null)
      const attempt = async (job: () => Promise<MetaImage>, what: string) => {
        try {
          return await job()
        } catch (err) {
          notes.push(`${what}: ${err instanceof Error ? err.message : 'no se pudo descargar'}`)
          return null
        }
      }

      const ssFront = fromSs('front')
      const ssBack = fromSs('back')
      const ssSpine = fromSs('spine')
      // La portada de IGDB es la de la región si la tiene; si solo hay la general, ScreenScraper
      // suele tener la de la región correcta.
      const [front, back, spine] = await Promise.all([
        g.cover && (g.cover.region || !ssFront)
          ? attempt(
              () => save('igdb', igdbImage(g.cover!.imageId, 'original'), g.cover!.region),
              'Portada',
            )
          : ssFront
            ? attempt(() => save('screenscraper', ssFront.url, ssFront.region), 'Portada')
            : null,
        ssBack
          ? attempt(() => save('screenscraper', ssBack.url, ssBack.region), 'Contraportada')
          : null,
        ssSpine ? attempt(() => save('screenscraper', ssSpine.url, ssSpine.region), 'Lomo') : null,
      ])
      if (ssGame && !ssBack) notes.push('ScreenScraper no tiene contraportada de este juego')
      if (!scraper) notes.push('Configura ScreenScraper para traer contraportada y lomo')

      return {
        igdbId,
        title: g.title,
        originalTitle: g.originalTitle,
        year: g.year,
        releaseDate: g.releaseDate,
        summary: g.summary,
        developers: g.developers,
        publishers: g.publishers,
        genres: g.genres,
        images: { front, back, spine },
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
