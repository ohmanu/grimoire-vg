import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import {
  SCRIBE_MAX_EDGE,
  totalTokens,
  type Detection,
  type PlatformId,
  type Region,
} from '@grimoire/core'
import { call } from './api'
import { draftInput } from './components/ItemPanel'
import { coversInBackground } from './covers'
import { importTempImages, invalidateCollection, queryClient } from './queries'
import type { Draft } from './store'

/**
 * Bandeja del Escriba: fotos en cola y juegos detectados a la espera de revisión.
 * Se guarda entre sesiones (cada análisis cuesta dinero); las fotos solo como miniatura.
 */

export type PhotoStatus = 'queued' | 'running' | 'done' | 'error' | 'cancelled'
export interface Photo {
  id: string
  name: string
  /** Miniatura en data: URL (unos 20 KB). */
  thumb: string
  status: PhotoStatus
  step: string | null
  /** Tokens de tu plan que gastó el análisis. */
  tokens: number
  error: string | null
  notes: string | null
  ms: number | null
}
export type TrayState = 'pending' | 'adding' | 'added' | 'dismissed'
export interface TrayItem extends Detection {
  key: string
  photoId: string
  state: TrayState
  itemId: number | null
}

interface ScribeState {
  photos: Photo[]
  tray: TrayItem[]
  hintPlatform: PlatformId | null
  hintRegion: Region | null
  setHints(p: { platform?: PlatformId | null; region?: Region | null }): void
  patchPhoto(id: string, patch: Partial<Photo>): void
  removePhoto(id: string): void
  patchItem(key: string, patch: Partial<TrayItem>): void
  clearDone(): void
}

export const useScribe = create<ScribeState>()(
  persist(
    (set) => ({
      photos: [],
      tray: [],
      hintPlatform: null,
      hintRegion: null,
      setHints: (p) =>
        set((s) => ({
          hintPlatform: p.platform !== undefined ? p.platform : s.hintPlatform,
          hintRegion: p.region !== undefined ? p.region : s.hintRegion,
        })),
      patchPhoto: (id, patch) =>
        set((s) => ({ photos: s.photos.map((p) => (p.id === id ? { ...p, ...patch } : p)) })),
      removePhoto: (id) =>
        set((s) => ({
          photos: s.photos.filter((p) => p.id !== id),
          tray: s.tray.filter((t) => t.photoId !== id || t.state === 'added'),
        })),
      patchItem: (key, patch) =>
        set((s) => ({ tray: s.tray.map((t) => (t.key === key ? { ...t, ...patch } : t)) })),
      clearDone: () =>
        set((s) => {
          const tray = s.tray.filter((t) => t.state === 'pending' || t.state === 'adding')
          const keep = new Set(tray.map((t) => t.photoId))
          return {
            tray,
            photos: s.photos.filter(
              (p) => keep.has(p.id) || p.status === 'queued' || p.status === 'running',
            ),
          }
        }),
    }),
    {
      name: 'grimoire-scribe',
      version: 2,
      partialize: (s) => ({
        // Un análisis a medias no sobrevive a cerrar la app: queda como cancelado.
        photos: s.photos.map((p) =>
          p.status === 'queued' || p.status === 'running'
            ? { ...p, status: 'cancelled' as const, step: null }
            : p,
        ),
        tray: s.tray.map((t) => (t.state === 'adding' ? { ...t, state: 'pending' as const } : t)),
        hintPlatform: s.hintPlatform,
        hintRegion: s.hintRegion,
      }),
    },
  ),
)

/** Las fotos reducidas esperando turno (no se guardan: solo viven mientras la app está abierta). */
const pending = new Map<string, Uint8Array<ArrayBuffer>>()
let running = false

const blobBytes = async (b: Blob) => new Uint8Array(await b.arrayBuffer())
const dataUrl = (b: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result))
    r.onerror = () => reject(r.error ?? new Error('No se pudo leer la miniatura'))
    r.readAsDataURL(b)
  })

async function shrink(bmp: ImageBitmap, edge: number, maxBytes: number): Promise<Blob> {
  const scale = Math.min(1, edge / Math.max(bmp.width, bmp.height))
  const w = Math.round(bmp.width * scale)
  const h = Math.round(bmp.height * scale)
  const canvas = new OffscreenCanvas(w, h)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('El sistema no deja dibujar la foto')
  ctx.drawImage(bmp, 0, 0, w, h)
  let q = 0.9
  let blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: q })
  while (blob.size > maxBytes && q > 0.5) {
    q -= 0.1
    blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: q })
  }
  return blob
}

/** Reduce la foto a lo que aprovecha Claude, girada según el EXIF del móvil. */
export async function preparePhoto(
  file: File,
): Promise<{ jpeg: Uint8Array<ArrayBuffer>; thumb: string }> {
  let bmp: ImageBitmap
  try {
    bmp = await createImageBitmap(file, { imageOrientation: 'from-image' })
  } catch {
    throw new Error(
      /\.hei[cf]$/i.test(file.name)
        ? 'Las fotos HEIC del iPhone no se pueden leer: expórtalas como JPEG (o pon la cámara en «Más compatible»).'
        : 'No se puede leer esta imagen.',
    )
  }
  try {
    const big = await shrink(bmp, SCRIBE_MAX_EDGE, 4.5 * 1024 * 1024)
    const small = await shrink(bmp, 360, 60 * 1024)
    return { jpeg: await blobBytes(big), thumb: await dataUrl(small) }
  } finally {
    bmp.close()
  }
}

const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`

/** Añade fotos a la cola y arranca el análisis (de una en una). */
export async function addPhotos(files: readonly File[]): Promise<string[]> {
  const errors: string[] = []
  for (const file of files) {
    if (!file.type.startsWith('image/') && !/\.(hei[cf]|jpe?g|png|webp)$/i.test(file.name)) continue
    try {
      const { jpeg, thumb } = await preparePhoto(file)
      const id = newId()
      pending.set(id, jpeg)
      useScribe.setState((s) => ({
        photos: [
          ...s.photos,
          {
            id,
            name: file.name,
            thumb,
            status: 'queued',
            step: null,
            tokens: 0,
            error: null,
            notes: null,
            ms: null,
          },
        ],
      }))
    } catch (err) {
      errors.push(`${file.name}: ${err instanceof Error ? err.message : String(err)}`)
    }
  }
  void runQueue()
  return errors
}

async function runQueue(): Promise<void> {
  if (running) return
  running = true
  try {
    for (;;) {
      const s = useScribe.getState()
      const next = s.photos.find((p) => p.status === 'queued' && pending.has(p.id))
      if (!next) break
      const jpeg = pending.get(next.id)!
      s.patchPhoto(next.id, { status: 'running', step: 'Enviando la foto', error: null })
      try {
        const r = await call('scribe:analyze', {
          jobId: next.id,
          name: next.name,
          jpeg,
          platform: s.hintPlatform,
          region: s.hintRegion,
        })
        pending.delete(next.id)
        useScribe.setState((st) => ({
          photos: st.photos.map((p) =>
            p.id === next.id
              ? {
                  ...p,
                  status: 'done',
                  step: null,
                  tokens: totalTokens(r.usage),
                  notes: r.notes,
                  ms: r.ms,
                }
              : p,
          ),
          tray: [
            ...st.tray,
            ...r.detections.map((d, i) => ({
              ...d,
              platform: d.platform ?? st.hintPlatform,
              key: `${next.id}:${i}`,
              photoId: next.id,
              state: 'pending' as const,
              itemId: null,
            })),
          ],
        }))
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err)
        const cancelled = /cancelado/i.test(msg)
        useScribe.getState().patchPhoto(next.id, {
          status: cancelled ? 'cancelled' : 'error',
          step: null,
          error: cancelled ? null : msg,
        })
      }
      void queryClient.invalidateQueries({ queryKey: ['scribe-usage'] })
    }
  } finally {
    running = false
  }
}

export function retryPhoto(id: string): void {
  if (!pending.has(id)) return
  useScribe.getState().patchPhoto(id, { status: 'queued', error: null })
  void runQueue()
}
export const canRetry = (id: string) => pending.has(id)

export function cancelPhoto(id: string): void {
  const p = useScribe.getState().photos.find((x) => x.id === id)
  if (p?.status === 'queued') useScribe.getState().patchPhoto(id, { status: 'cancelled' })
  else if (p?.status === 'running') void call('scribe:cancel', id)
}

export function forgetPhoto(id: string): void {
  cancelPhoto(id)
  pending.delete(id)
  useScribe.getState().removePhoto(id)
}

export const draftOf = (t: TrayItem): Draft => ({
  title: t.title,
  platform: t.platform,
  region: t.region,
  edition: t.edition,
  igdbId: t.igdbId,
  trayKey: t.key,
})

/** Da de alta un juego de la bandeja sin abrir el formulario: ficha de IGDB, imágenes y listo. */
export async function addFromTray(t: TrayItem): Promise<number> {
  if (!t.platform) throw new Error('Elige la plataforma antes de añadirlo')
  const { patchItem } = useScribe.getState()
  patchItem(t.key, { state: 'adding' })
  try {
    const meta = t.igdbId
      ? await call('meta:game', { igdbId: t.igdbId, platform: t.platform, region: t.region })
      : null
    const item = await call('items:create', draftInput(draftOf(t), meta))
    if (meta)
      await importTempImages(item.id, {
        ...(meta.images.front && { front: meta.images.front.tmp }),
        ...(meta.images.back && { back: meta.images.back.tmp }),
        ...(meta.images.spine && { spine: meta.images.spine.tmp }),
      })
    else await invalidateCollection()
    patchItem(t.key, { state: 'added', itemId: item.id })
    // Las carátulas de la caja las busca Claude después; la portada de IGDB era provisional.
    coversInBackground(item.id, ['front'])
    return item.id
  } catch (err) {
    patchItem(t.key, { state: 'pending' })
    throw err
  }
}

/** Escucha el avance de los análisis. Devuelve la función para dejar de escuchar. */
export function listenScribeProgress(): () => void {
  return window.grimoire.onScribeProgress((p) => {
    const ph = useScribe.getState().photos.find((x) => x.id === p.jobId)
    if (ph?.status === 'running') useScribe.getState().patchPhoto(p.jobId, { step: p.step })
  })
}
