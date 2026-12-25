import { existsSync, mkdtempSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { Runner } from '../scribe/claude-code'
import type { Fetch, TempStore } from '../metadata/http'
import {
  cleanDetails,
  createCoverFinder,
  downloadWebImage,
  isDoubleJewelFront,
  isPrivateAddress,
  isPublicHttps,
  faceRegionOk,
  spineLangOk,
  spineTooWide,
  splitCover,
  trimFace,
  type ImageTool,
  type Lookup,
} from './finder'

const publicDns: Lookup = async () => ['93.184.216.34']
const result = (structured: unknown) =>
  JSON.stringify({
    type: 'result',
    subtype: 'success',
    is_error: false,
    result: JSON.stringify(structured),
    structured_output: structured,
    modelUsage: { 'claude-opus-5-5': { inputTokens: 10, outputTokens: 100 } },
  })
const image = (bytes: number[], type = 'image/jpeg', status = 200, headers = {}) =>
  new Response(new Uint8Array(bytes), { status, headers: { 'content-type': type, ...headers } })

describe('descargas seguras', () => {
  it('reconoce las direcciones de la red local', () => {
    for (const ip of ['127.0.0.1', '10.1.2.3', '192.168.1.10', '172.20.0.1', '169.254.1.1', '::1'])
      expect(isPrivateAddress(ip), ip).toBe(true)
    expect(isPrivateAddress('::ffff:192.168.0.1')).toBe(true)
    expect(isPrivateAddress('93.184.216.34')).toBe(false)
    expect(isPrivateAddress('no-es-ip')).toBe(true)
  })

  it('solo acepta https público', async () => {
    expect(await isPublicHttps('https://example.com/a.jpg', publicDns)).toBe(true)
    expect(await isPublicHttps('http://example.com/a.jpg', publicDns)).toBe(false)
    expect(await isPublicHttps('https://localhost/a.jpg', publicDns)).toBe(false)
    expect(await isPublicHttps('https://192.168.1.2/a.jpg', publicDns)).toBe(false)
    expect(await isPublicHttps('https://u:p@example.com/a.jpg', publicDns)).toBe(false)
    expect(await isPublicHttps('https://example.com:8443/a.jpg', publicDns)).toBe(false)
    expect(await isPublicHttps('https://intranet.example/a.jpg', async () => ['10.0.0.5'])).toBe(
      false,
    )
  })

  it('descarga imágenes, rechaza páginas y comprueba cada redirección', async () => {
    const ok: Fetch = async () => image([1, 2, 3])
    expect(await downloadWebImage(ok, 'https://example.com/a.jpg', publicDns)).toEqual({
      bytes: new Uint8Array([1, 2, 3]),
      ext: 'jpg',
    })
    const html: Fetch = async () => image([1], 'text/html')
    expect(await downloadWebImage(html, 'https://example.com/a.jpg', publicDns)).toBeNull()
    const toLocal: Fetch = async () =>
      new Response(null, { status: 302, headers: { location: 'https://192.168.1.1/x.jpg' } })
    expect(await downloadWebImage(toLocal, 'https://example.com/a.jpg', publicDns)).toBeNull()
    let hops = 0
    const redirect: Fetch = async (url) =>
      String(url).endsWith('/b.png')
        ? image([7], 'image/png')
        : (hops++, new Response(null, { status: 301, headers: { location: '/b.png' } }))
    expect(await downloadWebImage(redirect, 'https://example.com/a.jpg', publicDns)).toEqual({
      bytes: new Uint8Array([7]),
      ext: 'png',
    })
    expect(hops).toBe(1)
  })
})

describe('splitCover', () => {
  it('usa dónde ve Claude el lomo si es razonable', () => {
    const r = splitCover(1000, 600, 'ps4', { spineFrom: 0.47, spineTo: 0.53, backOnLeft: true })
    expect(r.spine).toEqual({ x: 470, y: 0, width: 60, height: 600 })
    expect(r.back.x).toBe(0)
    expect(r.front.x).toBe(530)
  })

  it('no mete en el lomo la franja negra de las primeras portadas de PS3', () => {
    // Uncharted: el lomo mide unos 100 px de 1080 y Claude vio 176, con la franja de la portada.
    const seen = { spineFrom: 950 / 2002, spineTo: 1126 / 2002, backOnLeft: true }
    const r = splitCover(2002, 1080, 'ps3', seen)
    expect(r.spine).toEqual({ x: 950, y: 0, width: 98, height: 1080 })
    expect(r.front.x).toBe(1048)
    // Con la contraportada a la derecha, la franja queda al otro lado.
    const flipped = splitCover(2002, 1080, 'ps3', {
      spineFrom: 876 / 2002,
      spineTo: 1052 / 2002,
      backOnLeft: false,
    })
    expect(flipped.spine.x + flipped.spine.width).toBe(1052)
    expect(spineTooWide(176, 1080, 'ps3')).toBe(true)
  })

  it('acepta los lomos normales de cada plataforma', () => {
    for (const [p, ratio] of [
      ['ps1', 0.107],
      ['ps2', 0.08],
      ['ps3', 0.1],
      ['ps4', 0.095],
      ['ps5', 0.091],
      ['switch', 0.064],
      ['3ds', 0.128],
      ['wii', 0.087],
      ['vita', 0.09],
      ['psp', 0.081],
    ] as const)
      expect(spineTooWide(ratio * 1000, 1000, p), p).toBe(false)
  })

  it('reparte por las medidas de la caja si no', () => {
    const r = splitCover(1000, 600, 'ps4', { spineFrom: 0.1, spineTo: 0.9, backOnLeft: false })
    expect(r.spine.width).toBeGreaterThan(20)
    expect(r.spine.width).toBeLessThan(80)
    expect(r.spine.x + r.spine.width / 2).toBeCloseTo(500, -1)
    // Contraportada a la derecha.
    expect(r.back.x).toBe(r.spine.x + r.spine.width)
    expect(r.front.x).toBe(0)
  })
})

describe('trimFace', () => {
  it('quita las dos tiras de lomo de una portada de PS1 de varios discos y da la más ancha', () => {
    // Metal Gear Solid: 1783 × 1394 con una tira de ~85 px a cada lado.
    const r = trimFace(1783, 1394, 0.048, 0.953)!
    expect(r.face).toEqual({ x: 86, y: 0, width: 1613, height: 1394 })
    expect(r.strip).toEqual({ x: 0, y: 0, width: 86, height: 1394 })
  })

  it('deja la imagen entera si no hay tiras o las fracciones no tienen sentido', () => {
    expect(trimFace(1000, 1000, 0, 1)).toBeNull()
    expect(trimFace(1000, 1000, 0.005, 0.996)).toBeNull()
    expect(trimFace(1000, 1000, 0.6, 0.4)).toBeNull()
  })

  it('una tira demasiado ancha para ser un lomo no se usa como lomo', () => {
    const r = trimFace(1000, 1000, 0.2, 1)!
    expect(r.face.x).toBe(200)
    expect(r.strip).toBeNull()
  })

  it('reconoce la portada de una caja de CD doble por su forma', () => {
    // Castlevania: Symphony of the Night PAL y Metal Gear Solid, ya sin las tiras del lomo.
    expect(isDoubleJewelFront(1619, 1383)).toBe(true)
    expect(isDoubleJewelFront(1628, 1394)).toBe(true)
    // Caja normal: casi cuadrada.
    expect(isDoubleJewelFront(1000, 980)).toBe(false)
    expect(isDoubleJewelFront(500, 0)).toBe(false)
  })
})

describe('buscador de carátulas', () => {
  it('busca, descarga, deja elegir a Claude y corta la carátula completa', async () => {
    const work = mkdtempSync(join(tmpdir(), 'covers-'))
    const calls: { tools: string; files: string[] }[] = []
    const run: Runner = async (o) => {
      const tools = o.args[o.args.indexOf('--tools') + 1]!
      calls.push({ tools, files: readdirSync(o.cwd).sort() })
      const out =
        calls.length === 1
          ? {
              candidates: [
                {
                  url: 'https://img.example/front.jpg',
                  kind: 'front',
                  page: '',
                  region: 'eu',
                  note: '',
                },
                {
                  url: 'https://img.example/full.jpg',
                  kind: 'full',
                  page: '',
                  region: 'eu',
                  note: '',
                },
                {
                  url: 'https://img.example/page.html',
                  kind: 'back',
                  page: '',
                  region: null,
                  note: '',
                },
                {
                  url: 'https://img.example/tiny.jpg',
                  kind: 'back',
                  page: '',
                  region: null,
                  note: '',
                },
              ],
              notes: '',
            }
          : {
              front: { file: 'c1.jpg', region: 'EU' },
              back: null,
              spine: null,
              full: {
                file: 'c2.jpg',
                region: 'eu',
                spineFrom: 0.475,
                spineTo: 0.525,
                backOnLeft: true,
              },
              notes: 'PAL España',
            }
      return { code: 0, lines: [result(out)], stderr: '' }
    }
    const sizes: Record<number, { width: number; height: number }> = {
      1: { width: 1200, height: 1500 },
      2: { width: 2400, height: 1500 },
      4: { width: 100, height: 120 },
    }
    const fetch: Fetch = async (url) => {
      const u = String(url)
      if (u.endsWith('front.jpg')) return image([1])
      if (u.endsWith('full.jpg')) return image([2])
      if (u.endsWith('tiny.jpg')) return image([4])
      return image([3], 'text/html')
    }
    const crops: unknown[] = []
    const images: ImageTool = {
      size: (b) => sizes[b[0]!] ?? null,
      crop: (b, rect) => (crops.push(rect), new Uint8Array([b[0]!, crops.length])),
    }
    const saved: Uint8Array[] = []
    const temp = {
      save: async (bytes: Uint8Array) => (
        saved.push(bytes),
        `${'a'.repeat(24)}${saved.length}.jpg`
      ),
    } as unknown as TempStore
    const finder = createCoverFinder({
      run,
      workDir: work,
      fetch,
      temp,
      images,
      resolve: publicDns,
    })
    const steps: string[] = []
    const r = await finder.find({
      jobId: 'cov-test1',
      title: 'Dead Space',
      platform: 'ps5',
      region: 'PAL',
      edition: null,
      onStep: (s) => steps.push(s),
    })

    expect(calls.map((c) => c.tools)).toEqual(['WebSearch,WebFetch', 'Read'])
    expect(calls[1]!.files).toEqual(['c1.jpg', 'c2.jpg'])
    expect(r.images.front).toMatchObject({ source: 'web', region: 'eu' })
    expect(saved[0]).toEqual(new Uint8Array([1]))
    // Contraportada y lomo salen de la carátula completa, con el lomo donde lo vio Claude.
    expect(crops).toContainEqual({ x: 1140, y: 0, width: 120, height: 1500 })
    expect(r.images.back && r.images.spine).toBeTruthy()
    expect(r.notes).toContain('PAL España')
    expect(r.usage.outputTokens).toBe(200)
    expect(steps).toContain('Descargando 4 imágenes')
    expect(existsSync(join(work, 'cov-test1'))).toBe(false)
  })

  it('si solo hay miniaturas busca otra vez y recorta la portada de la carátula grande', async () => {
    const work = mkdtempSync(join(tmpdir(), 'covers-'))
    const prompts: string[] = []
    const cand = (url: string, kind: string) => ({ url, kind, page: '', region: 'eu', note: '' })
    const run: Runner = async (o) => {
      const tools = o.args[o.args.indexOf('--tools') + 1]!
      const prompt = o.stdin ?? ''
      prompts.push(prompt)
      const searches = prompts.length
      const out = tools.includes('WebSearch')
        ? {
            candidates: [
              searches === 1
                ? cand('https://img.example/small.jpg', 'front')
                : cand('https://img.example/big-full.jpg', 'full'),
            ],
            notes: '',
          }
        : {
            front: { file: 'c1.jpg', region: 'eu', exactEdition: true },
            back: null,
            spine: null,
            full: {
              file: 'c2.jpg',
              region: 'eu',
              exactEdition: true,
              spineFrom: 0.475,
              spineTo: 0.525,
              backOnLeft: true,
            },
            notes: '',
          }
      return { code: 0, lines: [result(out)], stderr: '' }
    }
    const sizes: Record<number, { width: number; height: number }> = {
      1: { width: 250, height: 320 },
      2: { width: 2400, height: 1500 },
    }
    const crops: { x: number }[] = []
    const finder = createCoverFinder({
      run,
      workDir: work,
      fetch: async (url) => image([String(url).endsWith('small.jpg') ? 1 : 2]),
      temp: { save: async () => `${'b'.repeat(24)}.jpg` } as unknown as TempStore,
      images: {
        size: (b) => sizes[b[0]!] ?? null,
        crop: (_b, rect) => (crops.push(rect), new Uint8Array([9])),
      },
      resolve: publicDns,
    })
    const r = await finder.find({
      jobId: 'cov-test3',
      title: 'Persona 5 Royal',
      platform: 'ps4',
      region: 'PAL',
      edition: 'Launch Edition',
    })
    expect(prompts).toHaveLength(3)
    expect(prompts[1]).toContain('250×320 px')
    // La portada sale de la carátula completa (a la derecha del lomo), no de la miniatura.
    expect(crops.map((c) => c.x)).toContain(1260)
    expect(r.images.front).toBeTruthy()
    expect(r.notes).not.toMatch(/borrosa/)
  })

  it('descarta las fotos de la caja (plástico, fondo, precinto) aunque Claude las elija', async () => {
    const work = mkdtempSync(join(tmpdir(), 'covers-'))
    const run: Runner = async (o) => {
      const tools = o.args[o.args.indexOf('--tools') + 1]!
      const out = tools.includes('WebSearch')
        ? {
            candidates: [
              {
                url: 'https://shop.example/box.jpg',
                kind: 'front',
                page: '',
                region: 'eu',
                note: '',
              },
              {
                url: 'https://scan.example/back.jpg',
                kind: 'back',
                page: '',
                region: 'eu',
                note: '',
              },
            ],
            notes: '',
          }
        : {
            front: { file: 'c1.jpg', region: 'eu', exactEdition: true, flatScan: false },
            back: { file: 'c2.jpg', region: 'eu', exactEdition: true, flatScan: true },
            spine: null,
            full: null,
            notes: '',
          }
      return { code: 0, lines: [result(out)], stderr: '' }
    }
    const finder = createCoverFinder({
      run,
      workDir: work,
      fetch: async (url) => image([String(url).includes('box') ? 1 : 2]),
      temp: { save: async () => `${'c'.repeat(24)}.jpg` } as unknown as TempStore,
      images: { size: () => ({ width: 1000, height: 1300 }), crop: () => new Uint8Array([9]) },
      resolve: publicDns,
    })
    const r = await finder.find({
      jobId: 'cov-test4',
      title: 'Bloodborne',
      platform: 'ps4',
      region: 'PAL',
      edition: null,
    })
    expect(r.images.front).toBeNull()
    expect(r.images.back).toBeTruthy()
    expect(r.notes).toMatch(/fotos de la caja/)
  })

  it.each([
    [null, false],
    ['Platinum', true],
  ])('la portada Platinum solo vale si la ficha lo es (edición %s)', async (edition, ok) => {
    const prompts: string[] = []
    const cand = (name: string, reissue: string | null) => ({
      url: `https://scan.example/${name}.jpg`,
      kind: 'front',
      page: '',
      region: 'eu',
      reissue,
      note: '',
    })
    const run: Runner = async (o) => {
      prompts.push(o.stdin ?? '')
      const tools = o.args[o.args.indexOf('--tools') + 1]!
      const out = tools.includes('WebSearch')
        ? {
            // La segunda se cuela sin decirlo; la caza la elección.
            candidates: [cand(`avisada${prompts.length}`, 'Platinum'), cand('colada', null)],
            details: { edition: 'Platinum' },
            notes: '',
          }
        : {
            front: { file: 'c1.jpg', region: 'eu', exactEdition: ok, reissue: 'Platinum' },
            back: null,
            spine: null,
            full: null,
            notes: '',
          }
      return { code: 0, lines: [result(out)], stderr: '' }
    }
    const fetched: string[] = []
    const finder = createCoverFinder({
      run,
      workDir: mkdtempSync(join(tmpdir(), 'covers-')),
      fetch: async (url) => (fetched.push(String(url)), image([1])),
      temp: { save: async () => `${'d'.repeat(24)}.jpg` } as unknown as TempStore,
      images: { size: () => ({ width: 928, height: 1080 }), crop: () => new Uint8Array([9]) },
      resolve: publicDns,
    })
    const r = await finder.find({
      jobId: 'cov-test5',
      title: 'Gran Turismo 5 Prologue',
      platform: 'ps3',
      region: 'PAL',
      edition,
    })
    expect(!!r.images.front).toBe(ok)
    expect(fetched.some((u) => u.includes('avisada'))).toBe(ok)
    expect(r.details?.edition ?? null).toBe(edition)
    if (!ok) expect(r.notes).toMatch(/reedición/)
  })

  it('sin imágenes descargables no pregunta a Claude por segunda vez', async () => {
    const work = mkdtempSync(join(tmpdir(), 'covers-'))
    let runs = 0
    const run: Runner = async () => (
      runs++,
      { code: 0, lines: [result({ candidates: [], notes: '' })], stderr: '' }
    )
    const finder = createCoverFinder({
      run,
      workDir: work,
      fetch: async () => image([1]),
      temp: {} as TempStore,
      images: { size: () => null, crop: () => new Uint8Array() },
      resolve: publicDns,
    })
    const r = await finder.find({
      jobId: 'cov-test2',
      title: 'Ico',
      platform: 'ps2',
      region: null,
      edition: null,
    })
    expect(runs).toBe(1)
    expect(r.images).toEqual({ front: null, back: null, spine: null })
    expect(r.notes).toMatch(/no encontró/)
  })
})

describe('ficha que trae Claude', () => {
  it('limpia los datos, usa los sigils existentes y deja como mucho tres nuevos', () => {
    const d = cleanDetails(
      {
        originalTitle: '  ',
        year: 2022,
        releaseDate: '25/02/2022',
        developers: ['FromSoftware', 'FromSoftware'],
        publishers: ['Bandai Namco'],
        genres: ['Rol', 'Acción'],
        summary: 'Un mundo abierto oscuro.',
        productCode: 'PPSA-04609',
        barcode: '3391 892017 380',
        sigils: [
          'joya',
          'Noche',
          'Open world',
          'Fantasía oscura',
          'Soulslike',
          'Soulslikes',
          'Horror',
          'Mitología',
          'Viajes en el tiempo',
        ],
      },
      ['Joya', 'Noche', 'Pendiente', 'Mundo abierto', 'Terror'],
    )
    expect(d).toMatchObject({
      originalTitle: null,
      releaseDate: null,
      developers: ['FromSoftware'],
      barcode: '3391892017380',
      // «Open world» y «Horror» van a los que ya hay; «Soulslikes» es el mismo que «Soulslike», y
      // de los nuevos solo entran tres.
      sigils: [
        'Joya',
        'Noche',
        'Mundo abierto',
        'Fantasía oscura',
        'Soulslike',
        'Terror',
        'Mitología',
      ],
    })
    expect(cleanDetails(undefined, [])).toBeNull()
  })
})

describe('región de una cara', () => {
  const face = (
    rating: 'PEGI' | 'USK' | 'ESRB' | 'ACB' | 'none',
    lang: string | null,
    r = 'eu',
  ) => ({
    rating,
    lang,
    region: r,
  })
  it('en PAL vale la española o la inglesa, y nunca la de otro país', () => {
    expect(faceRegionOk('PAL', 'front', face('PEGI', 'es', 'es'))).toBe(true)
    expect(faceRegionOk('PAL', 'back', face('PEGI', 'en', 'uk'))).toBe(true)
    expect(faceRegionOk('PAL', 'front', face('PEGI', null))).toBe(true)
    // La alemana (Metal Gear Solid V, Dead Space), por el sello, por el idioma o por el país.
    expect(faceRegionOk('PAL', 'front', face('USK', 'en'))).toBe(false)
    expect(faceRegionOk('PAL', 'back', face('PEGI', 'de'))).toBe(false)
    expect(faceRegionOk('PAL', 'front', face('PEGI', 'en', 'de'))).toBe(false)
    // La australiana, también PAL (Dark Souls III), y la rusa (Dark Souls Remastered).
    expect(faceRegionOk('PAL', 'front', face('ACB', 'en', 'au'))).toBe(false)
    expect(faceRegionOk(null, 'front', face('none', 'ru', 'ru'))).toBe(false)
  })
  it('la norteamericana, solo la portada', () => {
    expect(faceRegionOk('PAL', 'front', face('ESRB', 'en', 'us'))).toBe(true)
    expect(faceRegionOk('PAL', 'back', face('ESRB', 'en', 'us'))).toBe(false)
    // El lomo con dibujos de Splatoon 2.
    expect(faceRegionOk('PAL', 'spine', face('none', 'en', 'us'))).toBe(false)
    expect(faceRegionOk('NTSC-U', 'back', face('ESRB', 'en', 'us'))).toBe(true)
  })
})

describe('idioma del lomo', () => {
  it('en PAL solo vale en español o en inglés (Journey en ruso, no)', () => {
    expect(spineLangOk('PAL', 'es')).toBe(true)
    expect(spineLangOk('PAL', 'en')).toBe(true)
    expect(spineLangOk('PAL', 'ru')).toBe(false)
    expect(spineLangOk('PAL', 'el')).toBe(false)
    expect(spineLangOk(null, 'de')).toBe(false)
    expect(spineLangOk('PAL', null)).toBe(true)
  })
  it('en Japón vale el japonés', () => {
    expect(spineLangOk('NTSC-J', 'ja')).toBe(true)
    expect(spineLangOk('NTSC-J', 'ru')).toBe(false)
  })
})
