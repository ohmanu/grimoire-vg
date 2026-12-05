import { existsSync, mkdtempSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { Runner } from '../scribe/claude-code'
import type { Fetch, TempStore } from '../metadata/http'
import {
  createCoverFinder,
  downloadWebImage,
  isPrivateAddress,
  isPublicHttps,
  splitCover,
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
                spineFrom: 0.46,
                spineTo: 0.54,
                backOnLeft: true,
              },
              notes: 'PAL España',
            }
      return { code: 0, lines: [result(out)], stderr: '' }
    }
    const sizes: Record<number, { width: number; height: number }> = {
      1: { width: 600, height: 750 },
      2: { width: 1200, height: 750 },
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
    expect(crops).toContainEqual({ x: 552, y: 0, width: 96, height: 750 })
    expect(r.images.back && r.images.spine).toBeTruthy()
    expect(r.notes).toContain('PAL España')
    expect(r.usage.outputTokens).toBe(200)
    expect(steps).toContain('Descargando 4 imágenes')
    expect(existsSync(join(work, 'cov-test1'))).toBe(false)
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
