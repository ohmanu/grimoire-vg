import {
  DomainError,
  IGDB_PLATFORM,
  IGDB_REGIONS,
  platformFromIgdb,
  type MetaCandidate,
  type PlatformId,
  type Region,
} from '@grimoire/core'
import { request, type Fetch } from './http'

const SOURCE = 'IGDB'
const TOKEN_URL = 'https://id.twitch.tv/oauth2/token'
const API = 'https://api.igdb.com/v4'
/** IGDB admite 4 peticiones por segundo: se espacian un poco más. */
const MIN_GAP_MS = 260

export const igdbImage = (imageId: string, size: 'cover_small_2x' | 'original') =>
  `https://images.igdb.com/igdb/image/upload/t_${size}/${imageId}.jpg`

/** Lo que devuelve IGDB para una ficha (solo los campos que se piden). */
export interface IgdbGame {
  id: number
  name: string
  first_release_date?: number
  summary?: string
  platforms?: number[]
  cover?: { image_id: string }
  genres?: { name: string }[]
  involved_companies?: { company?: { name: string }; developer?: boolean; publisher?: boolean }[]
  alternative_names?: { name: string; comment?: string }[]
  game_localizations?: { name?: string; region?: number; cover?: { image_id: string } }[]
  release_dates?: { platform?: number; date?: number; region?: number; release_region?: number }[]
  /** En las ediciones (Launch, Deluxe…): el juego base y el nombre de la edición. */
  version_parent?: number
  version_title?: string
}

const SEARCH_FIELDS = 'name,first_release_date,cover.image_id,platforms'
const GAME_FIELDS = [
  'name',
  'first_release_date',
  'summary',
  'platforms',
  'cover.image_id',
  'genres.name',
  'involved_companies.company.name',
  'involved_companies.developer',
  'involved_companies.publisher',
  'alternative_names.name',
  'alternative_names.comment',
  'game_localizations.name',
  'game_localizations.region',
  'game_localizations.cover.image_id',
  'release_dates.platform',
  'release_dates.date',
  'release_dates.region',
  'release_dates.release_region',
  'version_parent',
  'version_title',
].join(',')

const quote = (s: string) => `"${s.replace(/["\\]/g, (c) => `\\${c}`)}"`
const isoDate = (unix: number) => new Date(unix * 1000).toISOString().slice(0, 10)
const yearOf = (unix: number | undefined) =>
  unix == null ? null : new Date(unix * 1000).getUTCFullYear()

export function toCandidate(g: IgdbGame): MetaCandidate {
  return {
    igdbId: g.id,
    title: g.name,
    year: yearOf(g.first_release_date),
    platforms: [
      ...new Set((g.platforms ?? []).map(platformFromIgdb).filter((p) => p != null)),
    ] as PlatformId[],
    cover: g.cover ? igdbImage(g.cover.image_id, 'cover_small_2x') : null,
  }
}

const simple = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

/** IGDB ordena por relevancia; el título idéntico a lo buscado va primero (sin alterar el resto). */
export function rankByTitle(hits: MetaCandidate[], q: string): MetaCandidate[] {
  const t = simple(q)
  const exact = (c: MetaCandidate) => (simple(c.title) === t ? 0 : 1)
  return hits
    .map((c, i) => ({ c, i }))
    .sort((a, b) => exact(a.c) - exact(b.c) || a.i - b.i)
    .map((x) => x.c)
}

export interface NormalizedGame {
  title: string
  originalTitle: string | null
  year: number | null
  releaseDate: string | null
  summary: string | null
  developers: string[]
  publishers: string[]
  genres: string[]
  /** Portada de la región pedida si IGDB la tiene; si no, la general. */
  cover: { imageId: string; region: string | null } | null
}

const REGION_NAME: Record<number, string> = {
  1: 'eu',
  2: 'us',
  3: 'au',
  4: 'nz',
  5: 'jp',
  6: 'cn',
  7: 'asi',
  8: 'wor',
  9: 'kr',
  10: 'br',
}

/** De la ficha de IGDB a los campos del formulario, para una plataforma y región concretas. */
export function normalizeGame(
  g: IgdbGame,
  platform: PlatformId,
  region: Region | null,
): NormalizedGame {
  const regions = IGDB_REGIONS[region ?? 'region-free']
  const rank = (r: number | undefined) => {
    const i = r == null ? -1 : regions.indexOf(r)
    return i < 0 ? regions.length : i
  }
  const pid = IGDB_PLATFORM[platform]
  const dates = (g.release_dates ?? [])
    .filter((d) => d.date != null && d.platform === pid)
    .sort(
      (a, b) =>
        rank(a.release_region ?? a.region) - rank(b.release_region ?? b.region) ||
        a.date! - b.date!,
    )
  const local = (g.game_localizations ?? [])
    .filter((l) => l.cover && l.region != null && regions.includes(l.region))
    .sort((a, b) => rank(a.region) - rank(b.region))[0]
  const original = (g.alternative_names ?? []).find(
    (a) => /original/i.test(a.comment ?? '') && a.name.toLowerCase() !== g.name.toLowerCase(),
  )
  const companies = g.involved_companies ?? []
  const names = (pick: (c: (typeof companies)[number]) => boolean | undefined) => [
    ...new Set(
      companies
        .filter(pick)
        .map((c) => c.company?.name)
        .filter((n) => n != null),
    ),
  ]
  return {
    title: g.name,
    originalTitle: original?.name ?? null,
    year: yearOf(g.first_release_date),
    releaseDate: dates[0]
      ? isoDate(dates[0].date!)
      : g.first_release_date
        ? isoDate(g.first_release_date)
        : null,
    summary: g.summary?.trim() || null,
    developers: names((c) => c.developer),
    publishers: names((c) => c.publisher),
    genres: [...new Set((g.genres ?? []).map((x) => x.name))],
    cover: local?.cover
      ? { imageId: local.cover.image_id, region: REGION_NAME[local.region!] ?? null }
      : g.cover
        ? { imageId: g.cover.image_id, region: null }
        : null,
  }
}

export interface Igdb {
  search(query: string, platform?: PlatformId): Promise<MetaCandidate[]>
  game(id: number): Promise<IgdbGame | null>
}

/** Cliente de IGDB con token de aplicación de Twitch (se renueva solo) y ritmo limitado. */
export function createIgdb(creds: { clientId: string; clientSecret: string }, f: Fetch): Igdb {
  let token: { value: string; until: number } | null = null
  let queue: Promise<unknown> = Promise.resolve()
  let last = 0

  async function getToken(force = false): Promise<string> {
    if (!force && token && Date.now() < token.until) return token.value
    const url = `${TOKEN_URL}?${new URLSearchParams({
      client_id: creds.clientId,
      client_secret: creds.clientSecret,
      grant_type: 'client_credentials',
    })}`
    const res = await request(f, 'Twitch', url, { method: 'POST' })
    if (res.status === 400 || res.status === 401 || res.status === 403)
      throw new DomainError(
        'auth',
        'IGDB rechaza el ID de cliente o el secreto. Revísalos en Configuración › Conexiones.',
      )
    if (!res.ok) throw new DomainError('unavailable', `Twitch respondió ${res.status}`)
    const body = (await res.json()) as { access_token: string; expires_in: number }
    token = { value: body.access_token, until: Date.now() + (body.expires_in - 120) * 1000 }
    return token.value
  }

  function query<T>(endpoint: string, body: string): Promise<T> {
    const run = async (): Promise<T> => {
      const wait = last + MIN_GAP_MS - Date.now()
      if (wait > 0) await new Promise((r) => setTimeout(r, wait))
      last = Date.now()
      const send = async (t: string) =>
        request(f, SOURCE, `${API}/${endpoint}`, {
          method: 'POST',
          headers: {
            'Client-ID': creds.clientId,
            Authorization: `Bearer ${t}`,
            Accept: 'application/json',
          },
          body,
        })
      let res = await send(await getToken())
      if (res.status === 401) res = await send(await getToken(true))
      if (res.status === 429)
        throw new DomainError('unavailable', 'IGDB pide calma: prueba en unos segundos.')
      if (!res.ok) throw new DomainError('unavailable', `IGDB respondió ${res.status}`)
      return (await res.json()) as T
    }
    const p = queue.then(run, run)
    queue = p.catch(() => undefined)
    return p
  }

  return {
    async search(q, platform) {
      const base = `search ${quote(q)}; fields ${SEARCH_FIELDS}; limit 10;`
      if (platform) {
        const hit = await query<IgdbGame[]>(
          'games',
          `${base} where platforms = (${IGDB_PLATFORM[platform]});`,
        )
        if (hit.length) return rankByTitle(hit.map(toCandidate), q)
      }
      return rankByTitle((await query<IgdbGame[]>('games', base)).map(toCandidate), q)
    },
    async game(id) {
      const [g] = await query<IgdbGame[]>('games', `fields ${GAME_FIELDS}; where id = ${id};`)
      return g ?? null
    },
  }
}
