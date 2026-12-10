import { create } from 'zustand'
import {
  PLATFORM_BOXES,
  defaultBoxFormat,
  sigilKey,
  type CoverDetails,
  type CoverResult,
  type ItemDetail,
  type ItemInput,
  type PlatformId,
  type Region,
} from '@grimoire/core'
import { call } from './api'
import { importTempImages, queryClient } from './queries'
import { looksEnglish } from './lang'
import { useUi } from './store'

/**
 * Carátulas con Claude: una búsqueda cada vez (son lentas y gastan tokens de tu plan).
 * Cada trabajo va por una clave: «item:12» para un ejemplar guardado, «draft» para un alta.
 */
export interface CoverJob {
  status: 'queued' | 'running' | 'done' | 'error'
  step: string | null
  jobId: string
  /** Caras encontradas (front, back, spine). */
  found: ('front' | 'back' | 'spine')[]
  notes: string
  error: string | null
}

interface CoverState {
  jobs: Record<string, CoverJob>
  patch(key: string, p: Partial<CoverJob>): void
}

export const useCovers = create<CoverState>()((set) => ({
  jobs: {},
  patch: (key, p) =>
    set((s) => {
      const prev = s.jobs[key]
      return prev ? { jobs: { ...s.jobs, [key]: { ...prev, ...p } } } : s
    }),
}))

export interface CoverQuery {
  title: string
  platform: PlatformId
  region: Region | null
  edition: string | null
}

const newJobId = () => `cov-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
let chain: Promise<unknown> = Promise.resolve()

/** Pone en la cola una búsqueda; devuelve el resultado cuando llega su turno y termina. */
export function findCovers(key: string, q: CoverQuery): Promise<CoverResult> {
  const jobId = newJobId()
  useCovers.setState((s) => ({
    jobs: {
      ...s.jobs,
      [key]: { status: 'queued', step: null, jobId, found: [], notes: '', error: null },
    },
  }))
  const run = async () => {
    useCovers.getState().patch(key, { status: 'running', step: 'Abriendo Claude Code' })
    try {
      const r = await call('covers:find', { jobId, ...q })
      const found = (['front', 'back', 'spine'] as const).filter((k) => r.images[k])
      useCovers.getState().patch(key, { status: 'done', step: null, found, notes: r.notes })
      void queryClient.invalidateQueries({ queryKey: ['scribe-usage'] })
      return r
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err)
      useCovers.getState().patch(key, { status: 'error', step: null, error })
      throw err
    }
  }
  const p = chain.then(run, run)
  chain = p.catch(() => undefined)
  return p
}

export function cancelCovers(key: string): void {
  const j = useCovers.getState().jobs[key]
  if (j?.status === 'running') void call('scribe:cancel', j.jobId)
}

const FACE: Record<'front' | 'back' | 'spine', string> = {
  front: 'portada',
  back: 'contraportada',
  spine: 'lomo',
}
export const faceList = (faces: readonly ('front' | 'back' | 'spine')[]) =>
  faces.map((f) => FACE[f]).join(', ')

type Face = 'front' | 'back' | 'spine'

const FIELD_LABEL = {
  summary: 'resumen',
  originalTitle: 'título original',
  edition: 'edición',
  year: 'año',
  releaseDate: 'fecha',
  developers: 'estudio',
  publishers: 'editora',
  genres: 'géneros',
  productCode: 'código',
  barcode: 'código de barras',
} as const

/**
 * Lo que trae Claude para la ficha, sobre la ficha actual: solo rellena lo que está vacío (nunca
 * pisa lo que ya escribiste) y añade los sigils que faltan. La excepción es el resumen en inglés
 * (el de IGDB), que se cambia por el de Claude en español. Devuelve null si no cambia nada.
 */
export function mergeDetails(
  item: ItemDetail,
  d: CoverDetails,
): { input: ItemInput; filled: string[]; sigils: string[] } | null {
  const input: ItemInput = { ...item }
  const filled: string[] = []
  for (const k of Object.keys(FIELD_LABEL) as (keyof typeof FIELD_LABEL)[]) {
    const cur = item[k]
    const next = d[k]
    const empty = cur == null || cur === '' || (Array.isArray(cur) && !cur.length)
    const has = next != null && next !== '' && !(Array.isArray(next) && !next.length)
    const english =
      k === 'summary' &&
      typeof cur === 'string' &&
      typeof next === 'string' &&
      looksEnglish(cur) &&
      !looksEnglish(next)
    if ((empty || english) && has) {
      Object.assign(input, { [k]: next })
      filled.push(FIELD_LABEL[k])
    }
  }
  // Varios discos: caja doble, si la plataforma la tiene y el ejemplar lleva la normal (o ninguna).
  const multi = PLATFORM_BOXES[item.platform].multiDisc
  const normal = !item.boxFormatId || item.boxFormatId === defaultBoxFormat(item.platform)?.id
  if (multi && (d.discs ?? 1) > 1 && normal && item.boxFormatId !== multi.boxFormatId) {
    input.boxFormatId = multi.boxFormatId
    filled.push(`caja de ${d.discs} discos`)
  }
  const have = new Set(item.sigils.map(sigilKey))
  const sigils = d.sigils.filter((n) => !have.has(sigilKey(n))).slice(0, 32 - item.sigils.length)
  if (sigils.length) input.sigils = [...item.sigils, ...sigils]
  return filled.length || sigils.length ? { input, filled, sigils } : null
}

/**
 * Busca y guarda las carátulas de un ejemplar guardado. Rellena las caras que le faltan y sustituye
 * las indicadas en `replace` (todas, o p. ej. solo la portada provisional de IGDB).
 */
export async function coversForItem(
  itemId: number,
  replace: 'all' | readonly Face[] = [],
): Promise<void> {
  const key = `item:${itemId}`
  if (['queued', 'running'].includes(useCovers.getState().jobs[key]?.status ?? '')) return
  const item = await call('items:get', itemId)
  if (!item) throw new Error('Este ejemplar ya no existe')
  const r = await findCovers(key, {
    title: item.title,
    platform: item.platform,
    region: item.region ?? null,
    edition: item.edition ?? null,
  })
  // Al volver puede que el ejemplar ya tenga otras imágenes (o que se haya borrado).
  const now = await call('items:get', itemId).catch(() => null)
  if (!now) return
  const got: Partial<Record<'front' | 'back' | 'spine', string>> = {}
  for (const k of ['front', 'back', 'spine'] as const) {
    const img = r.images[k]
    const swap = replace === 'all' || replace.includes(k)
    if (img && (swap || !now.media.some((m) => m.kind === k))) got[k] = img.tmp
  }
  const faces = Object.keys(got) as ('front' | 'back' | 'spine')[]
  if (faces.length) await importTempImages(itemId, got)
  const merged = r.details && mergeDetails(now, r.details)
  if (merged) {
    await call('items:update', { id: itemId, data: merged.input })
    void queryClient.invalidateQueries()
  }
  const parts = [
    faces.length && faceList(faces),
    merged?.filled.length && merged.filled.join(', '),
    merged?.sigils.length &&
      `sigil${merged.sigils.length > 1 ? 's' : ''} ${merged.sigils.join(', ')}`,
  ].filter(Boolean)
  useUi
    .getState()
    .notify(
      parts.length
        ? `${item.title}: ${parts.join(' · ')} con Claude`
        : `${item.title}: Claude no encontró nada nuevo`,
      parts.length ? 'ok' : 'error',
    )
}

/** Lo mismo, en segundo plano: los errores se avisan con un mensaje. */
export function coversInBackground(itemId: number, replace: 'all' | readonly Face[] = []): void {
  coversForItem(itemId, replace).catch((err: unknown) =>
    useUi
      .getState()
      .notify(`Carátulas: ${err instanceof Error ? err.message : String(err)}`, 'error'),
  )
}

/** El progreso de las búsquedas llega por el mismo canal que el del Escriba. */
export function listenCoverProgress(): () => void {
  return window.grimoire.onScribeProgress((p) => {
    const { jobs, patch } = useCovers.getState()
    const key = Object.keys(jobs).find((k) => jobs[k]!.jobId === p.jobId)
    if (key && jobs[key]!.status === 'running') patch(key, { step: p.step })
  })
}
