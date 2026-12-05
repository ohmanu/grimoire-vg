import { lookup } from 'node:dns/promises'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { isIP } from 'node:net'
import { join } from 'node:path'
import { z } from 'zod'
import {
  DomainError,
  defaultBoxFormat,
  type CoverRequest,
  type CoverResult,
  type MetaImage,
  type PlatformId,
  type ScribeUsage,
} from '@grimoire/core'
import type { Fetch, TempStore } from '../metadata/http'
import { addUsage, askClaude, type Runner } from '../scribe/claude-code'

/**
 * Carátulas buscadas por Claude en internet, sin APIs de carátulas:
 * 1. Claude Code busca en la web (WebSearch/WebFetch) escaneos de la caja de verdad y devuelve
 *    las direcciones de las imágenes.
 * 2. La app las descarga (solo https, solo imágenes, nunca de la red local).
 * 3. Claude las mira (Read) y elige portada, contraportada y lomo de ese juego, esa plataforma
 *    y esa región; si lo que hay es la carátula completa, dice dónde está el lomo y la app la corta.
 */

const KINDS = ['front', 'back', 'spine', 'full'] as const
const MAX_CANDIDATES = 10
const MAX_BYTES = 15 * 1024 * 1024
/** Lado mayor mínimo: hay cajas de las que solo circulan escaneos de unos 250 px. */
const MIN_EDGE = 200

// ─── Paso 1: buscar ──────────────────────────────────────────────────────────

const SEARCH_SYSTEM = `Buscas carátulas para Grimoire.vg, un catálogo de colecciones de videojuegos físicos.
Te dan un juego, su plataforma, su región y quizá su edición. Encuentra en internet imágenes ESCANEADAS
de la caja física de esa edición: portada (front), contraportada (back), lomo (spine) o la carátula
completa desplegada, contraportada + lomo + portada en una sola imagen (full).

Cómo trabajar:
- Usa WebSearch y WebFetch. Sitios que suelen tener escaneos: gamesdb.launchbox-app.com (imágenes en
  images.launchbox-app.com, por región), art.gametdb.com (Nintendo y PS3, carpeta coverfullHQ),
  thecoverproject.net, psxdatacenter.com, covers.vgcollect.com, tiendas y webs de coleccionistas.
- Al leer una página con WebFetch, pide expresamente las URL completas de las imágenes de la caja.
- Devuelve URL DIRECTAS de archivos de imagen (jpg, png o webp), no páginas.
- Lo que vale: escaneos o fotos de frente de la caja real, con la banda y los logotipos de la plataforma
  (p. ej. la banda superior de PS4/PS5, el lomo negro de PS2). Lo que no vale: arte promocional sin caja,
  renders 3D en perspectiva, montajes, miniaturas pequeñas, carátulas hechas por fans.
- La región manda: PAL → sellos PEGI y textos europeos (si hay versión española, mejor); NTSC-U → ESRB;
  NTSC-J → CERO. Si no encuentras la región exacta, da la más cercana y dilo en "note".
- Prefiere las imágenes más grandes (500 px de alto o más); si solo las hay pequeñas, dalas igualmente.
- Busca las tres caras. El lomo suelto es raro: la carátula completa (full) sirve para sacarlo.
- Como mucho ${MAX_CANDIDATES} imágenes, las mejores primero. Si no encuentras nada fiable, devuelve la lista vacía.`

const SEARCH_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['candidates', 'notes'],
  properties: {
    candidates: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['url', 'kind', 'page', 'region', 'note'],
        properties: {
          url: { type: 'string', description: 'URL directa de la imagen (https).' },
          kind: { type: 'string', enum: [...KINDS] },
          page: { type: 'string', description: 'Página donde la encontraste.' },
          region: { anyOf: [{ type: 'string' }, { type: 'null' }] },
          note: { type: 'string', description: 'Edición, región, dudas.' },
        },
      },
    },
    notes: { type: 'string' },
  },
}

const SearchOutput = z.object({
  candidates: z
    .array(
      z.object({
        url: z.string().max(2048),
        kind: z.enum(KINDS),
        page: z.string().max(2048),
        region: z.string().max(40).nullable(),
        note: z.string().max(500),
      }),
    )
    .max(30),
  notes: z.string().max(2000),
})

// ─── Paso 2: comprobar y elegir ─────────────────────────────────────────────

const PICK_SYSTEM = `Compruebas carátulas para Grimoire.vg. En la carpeta de trabajo hay imágenes descargadas de
internet (c1.jpg, c2.png…) que deberían ser de la caja física de un juego concreto. Ábrelas todas con Read
y elige la mejor de cada cara: portada (front), contraportada (back) y lomo (spine), y la mejor carátula
completa desplegada (full: contraportada + lomo + portada en una sola imagen), si la hay.

Reglas:
- Solo valen imágenes de ESE juego, ESA plataforma y, si se puede, ESA región y edición (mira los sellos:
  PEGI = PAL, ESRB = NTSC-U, CERO = NTSC-J, y el idioma de los textos). Descarta otras plataformas,
  remasterizaciones, otras ediciones si hay alternativa, arte sin caja, renders 3D, imágenes borrosas.
- La portada debe ser la de la caja, con su banda o logotipo de plataforma si la caja lo lleva.
- El lomo suelto debe ser una tira vertical (más alta que ancha).
- Para la carátula completa da dónde empieza y acaba el lomo, en fracción del ancho de la imagen
  (de 0 a 1, medido desde la izquierda), y si la contraportada está a la izquierda (lo normal).
- Si ninguna imagen vale para una cara, deja esa cara en null. Mejor nada que una carátula equivocada.
- "region" en minúsculas como la reconozcas (eu, es, us, jp…). Las notas, en español y breves.`

const face = {
  anyOf: [
    {
      type: 'object',
      additionalProperties: false,
      required: ['file', 'region'],
      properties: {
        file: { type: 'string' },
        region: { anyOf: [{ type: 'string' }, { type: 'null' }] },
      },
    },
    { type: 'null' },
  ],
}

const PICK_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['front', 'back', 'spine', 'full', 'notes'],
  properties: {
    front: face,
    back: face,
    spine: face,
    full: {
      anyOf: [
        {
          type: 'object',
          additionalProperties: false,
          required: ['file', 'region', 'spineFrom', 'spineTo', 'backOnLeft'],
          properties: {
            file: { type: 'string' },
            region: { anyOf: [{ type: 'string' }, { type: 'null' }] },
            spineFrom: { type: 'number' },
            spineTo: { type: 'number' },
            backOnLeft: { type: 'boolean' },
          },
        },
        { type: 'null' },
      ],
    },
    notes: { type: 'string' },
  },
}

const Face = z
  .object({ file: z.string().max(40), region: z.string().max(20).nullable() })
  .nullable()
const PickOutput = z.object({
  front: Face,
  back: Face,
  spine: Face,
  full: z
    .object({
      file: z.string().max(40),
      region: z.string().max(20).nullable(),
      spineFrom: z.number(),
      spineTo: z.number(),
      backOnLeft: z.boolean(),
    })
    .nullable(),
  notes: z.string().max(2000),
})

// ─── Descargas seguras ──────────────────────────────────────────────────────

/** Direcciones de la red local, del propio equipo o reservadas: nunca se descarga de ahí. */
export function isPrivateAddress(ip: string): boolean {
  const v = isIP(ip)
  if (v === 4) {
    const [a, b] = ip.split('.').map(Number) as [number, number]
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      a >= 224
    )
  }
  if (v === 6) {
    const x = ip.toLowerCase()
    if (x.startsWith('::ffff:')) return isPrivateAddress(x.slice(7))
    return x === '::' || x === '::1' || /^f[cd]/.test(x) || /^fe[89ab]/.test(x)
  }
  return true
}

export type Lookup = (host: string) => Promise<string[]>
export const dnsLookup: Lookup = async (host) =>
  (await lookup(host, { all: true })).map((a) => a.address)

/** ¿Se puede descargar de esta URL? https, sin credenciales ni puertos raros y fuera de la red local. */
export async function isPublicHttps(url: string, resolve: Lookup): Promise<boolean> {
  let u: URL
  try {
    u = new URL(url)
  } catch {
    return false
  }
  if (u.protocol !== 'https:' || u.username || u.password) return false
  if (u.port && u.port !== '443') return false
  const host = u.hostname.replace(/^\[|\]$/g, '')
  if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.localhost'))
    return false
  if (isIP(host)) return !isPrivateAddress(host)
  const addrs = await resolve(host).catch(() => [] as string[])
  return addrs.length > 0 && addrs.every((a) => !isPrivateAddress(a))
}

const EXT: Record<string, 'jpg' | 'png' | 'webp'> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
}

/** Descarga una imagen de la web, o null si no es una imagen válida o no se puede. */
export async function downloadWebImage(
  f: Fetch,
  url: string,
  resolve: Lookup,
  signal?: AbortSignal,
): Promise<{ bytes: Uint8Array; ext: 'jpg' | 'png' | 'webp' } | null> {
  let current = url
  // Las redirecciones se siguen a mano para comprobar cada destino.
  for (let hop = 0; hop < 4; hop++) {
    if (!(await isPublicHttps(current, resolve))) return null
    let res: Response
    try {
      res = await f(current, {
        redirect: 'manual',
        headers: { accept: 'image/avif,image/webp,image/png,image/jpeg,*/*;q=0.5' },
        signal: signal
          ? AbortSignal.any([signal, AbortSignal.timeout(20_000)])
          : AbortSignal.timeout(20_000),
      })
    } catch {
      return null
    }
    if (res.status >= 300 && res.status < 400) {
      const next = res.headers.get('location')
      if (!next) return null
      current = new URL(next, current).toString()
      continue
    }
    if (!res.ok) return null
    const type = (res.headers.get('content-type') ?? '').split(';')[0]!.trim().toLowerCase()
    const ext = EXT[type]
    if (!ext) return null
    const length = Number(res.headers.get('content-length') ?? 0)
    if (length > MAX_BYTES) return null
    const bytes = new Uint8Array(await res.arrayBuffer())
    if (bytes.byteLength === 0 || bytes.byteLength > MAX_BYTES) return null
    return { bytes, ext }
  }
  return null
}

// ─── Recortes ───────────────────────────────────────────────────────────────

export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

/** Medir y recortar imágenes (en la app, con nativeImage de Electron). El recorte sale en JPEG. */
export interface ImageTool {
  size(bytes: Uint8Array): { width: number; height: number } | null
  crop(bytes: Uint8Array, rect: Rect): Uint8Array
}

/**
 * Corta una carátula completa en contraportada, lomo y portada. Usa dónde ve Claude el lomo si es
 * razonable; si no, reparte el ancho según las medidas de la caja.
 */
export function splitCover(
  width: number,
  height: number,
  platform: PlatformId,
  seen?: { spineFrom: number; spineTo: number; backOnLeft: boolean },
): { back: Rect; spine: Rect; front: Rect } {
  const fmt = defaultBoxFormat(platform) ?? { widthMm: 135, spineMm: 14 }
  let from: number
  let to: number
  const w = seen ? seen.spineTo - seen.spineFrom : 0
  if (seen && seen.spineFrom > 0.3 && seen.spineTo < 0.7 && w > 0.015 && w < 0.2) {
    from = Math.round(seen.spineFrom * width)
    to = Math.round(seen.spineTo * width)
  } else {
    const spine = Math.max(1, Math.round((width * fmt.spineMm) / (2 * fmt.widthMm + fmt.spineMm)))
    from = Math.floor((width - spine) / 2)
    to = width - from
  }
  const left = { x: 0, y: 0, width: from, height }
  const right = { x: to, y: 0, width: width - to, height }
  const backOnLeft = seen?.backOnLeft ?? true
  return {
    back: backOnLeft ? left : right,
    spine: { x: from, y: 0, width: to - from, height },
    front: backOnLeft ? right : left,
  }
}

// ─── El buscador ────────────────────────────────────────────────────────────

export interface CoverInput extends CoverRequest {
  signal?: AbortSignal | undefined
  onStep?: (step: string) => void
}

export interface CoverFinder {
  find(input: CoverInput): Promise<CoverResult>
}

export function createCoverFinder(deps: {
  run: Runner
  workDir: string
  fetch: Fetch
  temp: TempStore
  images: ImageTool
  resolve?: Lookup
}): CoverFinder {
  const resolve = deps.resolve ?? dnsLookup
  return {
    async find({ jobId, title, platform, region, edition, signal, onStep }) {
      const started = Date.now()
      const dir = join(deps.workDir, jobId)
      await mkdir(dir, { recursive: true })
      const notes: string[] = []
      try {
        // 1. Buscar.
        onStep?.('Abriendo Claude Code')
        const what = [
          `Juego: ${title}`,
          `Plataforma: ${platform}`,
          `Región: ${region ?? 'la que se encuentre (preferible PAL España)'}`,
          edition && `Edición: ${edition}`,
        ]
          .filter(Boolean)
          .join('\n')
        const searched = await askClaude({
          run: deps.run,
          cwd: dir,
          prompt: `Busca las carátulas de este juego.\n${what}`,
          system: SEARCH_SYSTEM,
          schema: SEARCH_SCHEMA,
          tools: ['WebSearch', 'WebFetch'],
          effort: 'medium',
          timeoutMs: 6 * 60_000,
          signal,
          onStep,
        })
        let usage: ScribeUsage = searched.usage
        const search = SearchOutput.safeParse(searched.output)
        if (!search.success)
          throw new DomainError(
            'unavailable',
            'Claude no devolvió las carátulas en el formato pedido.',
          )
        if (search.data.notes) notes.push(search.data.notes)
        const urls = [...new Map(search.data.candidates.map((c) => [c.url, c])).values()].slice(
          0,
          MAX_CANDIDATES,
        )

        // 2. Descargar.
        onStep?.(
          urls.length ? `Descargando ${urls.length} imágenes` : 'No hay imágenes que descargar',
        )
        const files: { file: string; bytes: Uint8Array; kind: string; url: string }[] = []
        await Promise.all(
          urls.map(async (c) => {
            const img = await downloadWebImage(deps.fetch, c.url, resolve, signal)
            const size = img && deps.images.size(img.bytes)
            if (!img || !size || Math.max(size.width, size.height) < MIN_EDGE) {
              console.warn(
                '[carátulas] descartada',
                c.url,
                img ? (size ?? 'ilegible') : 'no descarga',
              )
              return
            }
            const file = `c${files.length + 1}.${img.ext}`
            files.push({ file, bytes: img.bytes, kind: c.kind, url: c.url })
            await writeFile(join(dir, file), img.bytes)
          }),
        )
        const empty = { front: null, back: null, spine: null }
        if (!files.length) {
          notes.push('Claude no encontró escaneos de esta caja que se puedan descargar.')
          return { jobId, images: empty, notes: notes.join(' '), usage, ms: Date.now() - started }
        }

        // 3. Comprobar y elegir.
        onStep?.('Comprobando las imágenes')
        const list = files.map((x) => `- ${x.file}: ${x.kind} · ${x.url}`).join('\n')
        const picked = await askClaude({
          run: deps.run,
          cwd: dir,
          prompt: `Comprueba estas imágenes y elige.\n${what}\n\nImágenes:\n${list}`,
          system: PICK_SYSTEM,
          schema: PICK_SCHEMA,
          tools: ['Read'],
          effort: 'high',
          timeoutMs: 5 * 60_000,
          signal,
          onStep,
          readStep: 'Mirando las imágenes',
        })
        usage = addUsage(usage, picked.usage)
        const pick = PickOutput.safeParse(picked.output)
        if (!pick.success)
          throw new DomainError(
            'unavailable',
            'Claude no eligió las carátulas en el formato pedido.',
          )
        if (pick.data.notes) notes.push(pick.data.notes)

        const byName = new Map(files.map((x) => [x.file, x]))
        const save = async (bytes: Uint8Array, ext: 'jpg' | 'png' | 'webp', reg: string | null) =>
          ({
            tmp: await deps.temp.save(bytes, ext),
            source: 'web',
            region: reg?.toLowerCase().slice(0, 12) ?? null,
          }) satisfies MetaImage
        const direct = async (k: 'front' | 'back' | 'spine') => {
          const p = pick.data[k]
          const f = p && byName.get(p.file)
          return f ? save(f.bytes, f.file.split('.').pop() as 'jpg', p.region) : null
        }
        const images = {
          front: await direct('front'),
          back: await direct('back'),
          spine: await direct('spine'),
        }
        const full = pick.data.full
        const sheet = full && byName.get(full.file)
        if (sheet && (!images.front || !images.back || !images.spine)) {
          const size = deps.images.size(sheet.bytes)
          if (size) {
            const parts = splitCover(size.width, size.height, platform, full)
            for (const k of ['front', 'back', 'spine'] as const)
              if (!images[k])
                images[k] = await save(deps.images.crop(sheet.bytes, parts[k]), 'jpg', full.region)
          }
        }
        if (!images.front && !images.back && !images.spine)
          notes.push('Ninguna imagen encontrada era de esta caja.')
        return { jobId, images, notes: notes.join(' '), usage, ms: Date.now() - started }
      } finally {
        await rm(dir, { recursive: true, force: true }).catch(() => undefined)
      }
    },
  }
}
