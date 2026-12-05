import { describe, expect, it, vi } from 'vitest'
import { memorySecrets } from '../secrets'
import { isImageHost, type TempStore } from './http'
import { createIgdb, normalizeGame, rankByTitle, toCandidate, type IgdbGame } from './igdb'
import { pickGame, pickMedia, type SsGame } from './screenscraper'
import { createMetaService } from './service'

const sh2: IgdbGame = {
  id: 1207,
  name: 'Silent Hill 2',
  first_release_date: 1000944000, // 2001-09-20
  summary: ' Un pueblo en la niebla. ',
  platforms: [8, 11, 6],
  cover: { image_id: 'cogen' },
  genres: [{ name: 'Adventure' }],
  involved_companies: [
    { company: { name: 'Konami Computer Entertainment Tokyo' }, developer: true },
    { company: { name: 'Konami' }, publisher: true },
  ],
  alternative_names: [{ name: 'サイレントヒル2', comment: 'Japanese title - original title' }],
  game_localizations: [
    { region: 5, cover: { image_id: 'cojp' } },
    { region: 1, cover: { image_id: 'coeu' } },
  ],
  release_dates: [
    { platform: 8, date: 1000944000, release_region: 2 },
    { platform: 8, date: 1006387200, release_region: 1 }, // 2001-11-22, Europa
    { platform: 11, date: 1007596800, release_region: 1 },
  ],
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

describe('IGDB', () => {
  it('normaliza la ficha para la plataforma y región del ejemplar', () => {
    const g = normalizeGame(sh2, 'ps2', 'PAL')
    expect(g).toMatchObject({
      title: 'Silent Hill 2',
      originalTitle: 'サイレントヒル2',
      year: 2001,
      releaseDate: '2001-11-22',
      summary: 'Un pueblo en la niebla.',
      developers: ['Konami Computer Entertainment Tokyo'],
      publishers: ['Konami'],
      genres: ['Adventure'],
      cover: { imageId: 'coeu', region: 'eu' },
    })
    expect(normalizeGame(sh2, 'ps2', 'NTSC-U')).toMatchObject({
      releaseDate: '2001-09-20',
      cover: { imageId: 'cogen', region: null },
    })
  })

  it('los resultados traen plataformas propias y miniatura', () => {
    expect(toCandidate(sh2)).toEqual({
      igdbId: 1207,
      title: 'Silent Hill 2',
      year: 2001,
      platforms: ['ps2', 'xbox', 'pc'],
      cover: 'https://images.igdb.com/igdb/image/upload/t_cover_small_2x/cogen.jpg',
    })
  })

  it('pide el token una vez, filtra por plataforma y si no hay nada busca sin filtro', async () => {
    const f = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const u = String(url)
      if (u.startsWith('https://id.twitch.tv'))
        return json({ access_token: 'tok', expires_in: 5000 })
      const body = String(init?.body)
      return json(body.includes('where platforms') ? [] : [sh2])
    })
    const igdb = createIgdb({ clientId: 'id', clientSecret: 'secreto' }, f as typeof fetch)
    const hits = await igdb.search('Silent "Hill" 2', 'ps2')
    expect(hits).toHaveLength(1)
    const calls = f.mock.calls.map(([u, i]) => [String(u), String(i?.body ?? '')])
    expect(calls.filter(([u]) => u!.includes('twitch'))).toHaveLength(1)
    expect(calls[1]![1]).toContain('search "Silent \\"Hill\\" 2"')
    expect(calls[1]![1]).toContain('where platforms = (8)')
    expect(f.mock.calls[1]![1]!.headers).toMatchObject({
      'Client-ID': 'id',
      Authorization: 'Bearer tok',
    })
  })

  it('el título idéntico a lo buscado va primero', () => {
    const c = (igdbId: number, title: string) => ({
      igdbId,
      title,
      year: null,
      platforms: [],
      cover: null,
    })
    const ranked = rankByTitle(
      [c(1, 'God of War II'), c(2, 'God of War'), c(3, 'God of War III')],
      'god of war',
    )
    expect(ranked.map((x) => x.igdbId)).toEqual([2, 1, 3])
    expect(rankByTitle([c(1, 'Ōkami HD'), c(2, 'Okami')], 'ōkami').map((x) => x.igdbId)).toEqual([
      2, 1,
    ])
  })

  it('unas claves malas dan un error que se entiende', async () => {
    const f = vi.fn(async () => json({ message: 'invalid client' }, 400))
    const igdb = createIgdb({ clientId: 'x', clientSecret: 'y' }, f as typeof fetch)
    await expect(igdb.search('zelda')).rejects.toThrow(/Conexiones/)
  })
})

describe('ScreenScraper', () => {
  const games: SsGame[] = [
    {},
    {
      id: '2',
      noms: [{ region: 'eu', text: 'Silent Hill 2: Director’s Cut' }],
      medias: [],
    },
    {
      id: '1',
      noms: [{ region: 'us', text: 'Silent Hill 2' }],
      medias: [
        { type: 'box-2D-back', region: 'us', url: 'https://neoclone.screenscraper.fr/b-us' },
        { type: 'box-2D-back', region: 'eu', url: 'https://neoclone.screenscraper.fr/b-eu' },
        { type: 'box-2D-side', region: 'jp', url: 'https://neoclone.screenscraper.fr/s-jp' },
      ],
    },
  ]
  it('elige el juego con el mismo título y la cara de la región preferida', () => {
    const g = pickGame(games, 'Silent Hill 2')!
    expect(g.id).toBe('1')
    expect(pickMedia(g, 'back', 'PAL')).toEqual({
      url: 'https://neoclone.screenscraper.fr/b-eu',
      region: 'eu',
    })
    expect(pickMedia(g, 'back', 'NTSC-U')?.region).toBe('us')
    expect(pickMedia(g, 'spine', 'PAL')?.region).toBe('jp')
    expect(pickMedia(g, 'front', 'PAL')).toBeNull()
  })
})

describe('servicio de metadatos', () => {
  const temp = (): TempStore => {
    let n = 0
    return {
      save: vi.fn(async (_b: Uint8Array, ext: string) => `${String(++n).padStart(24, '0')}.${ext}`),
      resolve: () => undefined,
      remove: async () => undefined,
      clear: async () => undefined,
    }
  }

  it('solo descarga imágenes de IGDB y ScreenScraper', () => {
    expect(isImageHost('https://images.igdb.com/igdb/x.jpg')).toBe(true)
    expect(isImageHost('https://neoclone.screenscraper.fr/api2/x')).toBe(true)
    expect(isImageHost('http://images.igdb.com/x.jpg')).toBe(false)
    expect(isImageHost('https://evil.com/images.igdb.com')).toBe(false)
    expect(isImageHost('https://screenscraper.fr.evil.com/x')).toBe(false)
  })

  it('sin claves de IGDB lo dice; las claves no se devuelven nunca', async () => {
    const secrets = memorySecrets()
    const meta = createMetaService({ secrets, temp: temp(), fetch: vi.fn() as typeof fetch })
    await expect(meta.search('zelda')).rejects.toThrow(/Conexiones/)
    const s = meta.setCredentials({ igdb: { clientId: ' id ', clientSecret: 'sec' } })
    expect(s).toEqual({ igdb: true, screenscraper: false, encrypted: false })
    expect(JSON.stringify(s)).not.toContain('sec')
    expect(secrets.read().igdb).toEqual({ clientId: 'id', clientSecret: 'sec' })
    expect(meta.setCredentials({ igdb: null }).igdb).toBe(false)
  })

  it('arma la ficha con portada de IGDB y contraportada y lomo de ScreenScraper', async () => {
    const img = () =>
      new Response(new Uint8Array([1, 2, 3]), { headers: { 'content-type': 'image/jpeg' } })
    const f = vi.fn(async (url: string | URL | Request) => {
      const u = String(url)
      if (u.includes('twitch')) return json({ access_token: 't', expires_in: 5000 })
      if (u.includes('api.igdb.com')) return json([sh2])
      if (u.includes('jeuRecherche')) {
        expect(u).toContain('systemeid=58')
        return json({
          response: {
            jeux: [
              {
                id: '1',
                noms: [{ text: 'Silent Hill 2' }],
                medias: [
                  {
                    type: 'box-2D-back',
                    region: 'eu',
                    url: 'https://neoclone.screenscraper.fr/back',
                  },
                  {
                    type: 'box-2D-side',
                    region: 'eu',
                    url: 'https://neoclone.screenscraper.fr/side',
                  },
                ],
              },
            ],
          },
        })
      }
      return img()
    })
    const meta = createMetaService({
      secrets: memorySecrets({
        igdb: { clientId: 'a', clientSecret: 'b' },
        screenscraper: { devId: 'd', devPassword: 'p', user: '', password: '' },
      }),
      temp: temp(),
      fetch: f as typeof fetch,
    })
    const g = await meta.game({ igdbId: 1207, platform: 'ps2', region: 'PAL' })
    expect(g).toMatchObject({ title: 'Silent Hill 2', releaseDate: '2001-11-22', notes: [] })
    expect(g.images.front).toMatchObject({ source: 'igdb', region: 'eu' })
    expect(g.images.back).toMatchObject({ source: 'screenscraper', region: 'eu' })
    expect(g.images.spine).toMatchObject({ source: 'screenscraper' })
    const urls = f.mock.calls.map(([u]) => String(u))
    expect(urls).toContain('https://images.igdb.com/igdb/image/upload/t_original/coeu.jpg')
  })

  it('el código de barras da plataforma y título limpio', async () => {
    const f = vi.fn(async () => json({ items: [{ title: 'Silent Hill 2 (PS2) PAL - Konami' }] }))
    const meta = createMetaService({
      secrets: memorySecrets(),
      temp: temp(),
      fetch: f as typeof fetch,
    })
    expect(await meta.barcode('4012927020406')).toEqual({
      barcode: '4012927020406',
      product: 'Silent Hill 2 (PS2) PAL - Konami',
      query: 'Silent Hill 2',
      platform: 'ps2',
    })
  })
})
