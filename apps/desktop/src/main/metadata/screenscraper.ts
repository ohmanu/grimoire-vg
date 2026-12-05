import {
  DomainError,
  SCREENSCRAPER_REGIONS,
  SCREENSCRAPER_SYSTEM,
  type PlatformId,
  type Region,
} from '@grimoire/core'
import { request, type Fetch } from './http'

const SOURCE = 'ScreenScraper'
const API = 'https://api.screenscraper.fr/api2'

export interface SsCreds {
  devId: string
  devPassword: string
  user: string
  password: string
}

export interface SsMedia {
  type: string
  region?: string
  url: string
  format?: string
}
export interface SsGame {
  id?: string
  noms?: { region?: string; text: string }[]
  medias?: SsMedia[]
}

export type BoxSide = 'front' | 'back' | 'spine'
const TYPE_OF: Record<BoxSide, string> = {
  front: 'box-2D',
  back: 'box-2D-back',
  spine: 'box-2D-side',
}

/** Una imagen elegida: la URL lleva las claves de desarrollador, así que nunca sale del proceso principal. */
export interface SsImage {
  url: string
  region: string | null
}

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

/** El juego de la lista que mejor encaja con el título (igual, luego contenido, luego el primero). */
export function pickGame(games: readonly SsGame[], title: string): SsGame | null {
  const real = games.filter((g) => g.id && g.medias)
  const t = norm(title)
  const names = (g: SsGame) => (g.noms ?? []).map((n) => norm(n.text))
  return (
    real.find((g) => names(g).includes(t)) ??
    real.find((g) => names(g).some((n) => n.includes(t) || t.includes(n))) ??
    real[0] ??
    null
  )
}

/** La cara de caja de la región preferida (o la más parecida). */
export function pickMedia(game: SsGame, side: BoxSide, region: Region | null): SsImage | null {
  const order = SCREENSCRAPER_REGIONS[region ?? 'region-free']
  const all = (game.medias ?? []).filter((m) => m.type === TYPE_OF[side] && m.url)
  if (!all.length) return null
  const rank = (m: SsMedia) => {
    const i = order.indexOf(m.region ?? '')
    return i < 0 ? order.length : i
  }
  const best = [...all].sort((a, b) => rank(a) - rank(b))[0]!
  return { url: best.url, region: best.region ?? null }
}

export interface ScreenScraper {
  find(title: string, platform: PlatformId): Promise<SsGame | null>
  test(): Promise<string>
}

export function createScreenScraper(creds: SsCreds, f: Fetch): ScreenScraper {
  const params = (extra: Record<string, string>) =>
    new URLSearchParams({
      devid: creds.devId,
      devpassword: creds.devPassword,
      softname: 'grimoire-vg',
      output: 'json',
      ...(creds.user && { ssid: creds.user, sspassword: creds.password }),
      ...extra,
    })

  async function get<T>(endpoint: string, extra: Record<string, string>): Promise<T> {
    const res = await request(f, SOURCE, `${API}/${endpoint}?${params(extra)}`)
    const text = await res.text()
    if (res.status === 401 || res.status === 403 || /identifiants|login/i.test(text.slice(0, 200)))
      throw new DomainError('auth', 'ScreenScraper rechaza las claves. Revísalas en Conexiones.')
    if (res.status === 404) return { response: { jeux: [] } } as T
    if (res.status === 429 || res.status === 430 || res.status === 431)
      throw new DomainError(
        'unavailable',
        'ScreenScraper ha llegado a su límite de consultas por hoy.',
      )
    if (!res.ok) throw new DomainError('unavailable', `ScreenScraper respondió ${res.status}`)
    try {
      return JSON.parse(text) as T
    } catch {
      throw new DomainError('unavailable', `ScreenScraper: ${text.slice(0, 120)}`)
    }
  }

  return {
    async find(title, platform) {
      const system = SCREENSCRAPER_SYSTEM[platform]
      const body = await get<{ response?: { jeux?: SsGame[] } }>('jeuRecherche.php', {
        recherche: title,
        ...(system != null && { systemeid: String(system) }),
      })
      return pickGame(body.response?.jeux ?? [], title)
    },
    async test() {
      if (creds.user) {
        const body = await get<{ response?: { ssuser?: { id?: string } } }>('ssuserInfos.php', {})
        return `Conectado como ${body.response?.ssuser?.id ?? creds.user}`
      }
      await get('ssinfraInfos.php', {})
      return 'Claves de desarrollador válidas'
    },
  }
}
