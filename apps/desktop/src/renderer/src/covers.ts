import { create } from 'zustand'
import type { CoverResult, PlatformId, Region } from '@grimoire/core'
import { call } from './api'
import { importTempImages, queryClient } from './queries'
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
  useUi
    .getState()
    .notify(
      faces.length
        ? `${item.title}: ${faceList(faces)} con Claude`
        : `${item.title}: Claude no encontró carátulas nuevas`,
      faces.length ? 'ok' : 'error',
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
