import { keepPreviousData, QueryClient, useMutation, useQuery } from '@tanstack/react-query'
import type { BoxFormatOverrides, IpcInput, IpcOutput, ItemQuery, WallConfig } from '@grimoire/core'
import { call } from './api'
import { useUi } from './store'

export const queryClient = new QueryClient({
  defaultOptions: {
    // Los datos solo cambian desde esta ventana: no hace falta volver a pedirlos por tiempo.
    queries: { staleTime: Infinity, refetchOnWindowFocus: false, retry: false },
  },
})

const fail = (e: unknown) =>
  useUi.getState().notify(e instanceof Error ? e.message : String(e), 'error')

/** Tras cualquier cambio: listas, recuentos, sigils y fichas abiertas. */
export function invalidateCollection(): Promise<void> {
  return queryClient.invalidateQueries({
    predicate: (q) =>
      ['items', 'item', 'facets', 'stats', 'sigils', 'prices'].includes(q.queryKey[0] as string),
  })
}

export const useItems = (q: ItemQuery) =>
  useQuery({
    queryKey: ['items', q],
    queryFn: () => call('items:list', q),
    placeholderData: keepPreviousData,
  })
export const useFacets = () =>
  useQuery({ queryKey: ['facets'], queryFn: () => call('items:facets') })
export const useStats = () =>
  useQuery({ queryKey: ['stats'], queryFn: () => call('stats:summary') })
export const useSigils = () =>
  useQuery({ queryKey: ['sigils'], queryFn: () => call('sigils:list') })
export const useItem = (id: number | null) =>
  useQuery({
    queryKey: ['item', id],
    queryFn: () => call('items:get', id!),
    enabled: id != null,
  })

export const useSaveItem = () =>
  useMutation({
    mutationFn: (v: { id: number | null; data: IpcInput<'items:create'> }) =>
      v.id == null
        ? call('items:create', v.data)
        : call('items:update', { id: v.id, data: v.data }),
    onSuccess: async (item) => {
      queryClient.setQueryData(['item', item.id], item)
      await invalidateCollection()
    },
    onError: fail,
  })

/** Las tasaciones de un ejemplar; la primera es la que cuenta. */
export const usePriceHistory = (id: number) =>
  useQuery({ queryKey: ['prices', id], queryFn: () => call('prices:history', id) })

/** Las tasaciones de toda la colección, para la gráfica del valor en el tiempo. */
export const useValueTimeline = () =>
  useQuery({ queryKey: ['prices', 'timeline'], queryFn: () => call('prices:timeline') })

/** Tu precio para un ejemplar; null vuelve al de Claude. */
export const useSetValue = () =>
  useMutation({
    mutationFn: (v: IpcInput<'prices:manual'>) => call('prices:manual', v),
    onSuccess: invalidateCollection,
    onError: fail,
  })

export const useDeleteItems = () =>
  useMutation({
    mutationFn: (ids: number[]) => call('items:delete', ids),
    onSuccess: invalidateCollection,
    onError: fail,
  })

export const useBulk = () =>
  useMutation({
    mutationFn: (input: IpcInput<'items:bulk'>) => call('items:bulk', input),
    onSuccess: invalidateCollection,
    onError: fail,
  })

/** Renombra un sigil (si el nombre ya es de otro, los funde). */
export const useRenameSigil = () =>
  useMutation({
    mutationFn: (v: { id: number; name: string }) =>
      call('sigils:update', { id: v.id, data: { name: v.name } }),
    onSuccess: async (kept, v) => {
      // Si se fundió con otro, el filtro pasa al que queda.
      const { filters, setFilters } = useUi.getState()
      if (kept.id !== v.id && filters.sigilIds.includes(v.id))
        setFilters({
          sigilIds: [...new Set(filters.sigilIds.map((s) => (s === v.id ? kept.id : s)))],
        })
      await invalidateCollection()
    },
    onError: fail,
  })

export const useDeleteSigil = () =>
  useMutation({
    mutationFn: (id: number) => call('sigils:delete', id),
    onSuccess: async (_r, id) => {
      const { filters, setFilters } = useUi.getState()
      if (filters.sigilIds.includes(id))
        setFilters({ sigilIds: filters.sigilIds.filter((s) => s !== id) })
      await invalidateCollection()
    },
    onError: fail,
  })

type MediaArgs =
  | ({ via: 'pick' } & IpcInput<'media:pick'>)
  | ({ via: 'path' } & IpcInput<'media:import'>)
  | { via: 'delete'; id: number }

export const useMedia = () =>
  useMutation({
    mutationFn: (a: MediaArgs) =>
      a.via === 'pick'
        ? call('media:pick', { itemId: a.itemId, kind: a.kind })
        : a.via === 'path'
          ? call('media:import', { itemId: a.itemId, kind: a.kind, path: a.path })
          : call('media:delete', a.id),
    onSuccess: invalidateCollection,
    onError: fail,
  })

type Settings = IpcOutput<'settings:get'>
export const useSettings = () =>
  useQuery({ queryKey: ['settings'], queryFn: () => call('settings:get') })

/** La pared cambia al instante en pantalla y se guarda detrás. */
export const useSaveWall = () =>
  useMutation({
    mutationFn: (wall: WallConfig) => call('settings:wall', wall),
    onMutate: (wall) => {
      const prev = queryClient.getQueryData<Settings>(['settings'])
      if (prev) queryClient.setQueryData<Settings>(['settings'], { ...prev, wall })
      return prev
    },
    onError: (e, _w, prev) => {
      if (prev) queryClient.setQueryData(['settings'], prev)
      fail(e)
    },
  })

export const useSaveBoxFormats = () =>
  useMutation({
    mutationFn: (formats: BoxFormatOverrides) => call('settings:boxFormats', formats),
    onSuccess: async (boxFormats) => {
      const prev = queryClient.getQueryData<Settings>(['settings'])
      if (prev) queryClient.setQueryData<Settings>(['settings'], { ...prev, boxFormats })
      await invalidateCollection()
    },
    onError: fail,
  })

/* ─── Metadatos (IGDB, códigos de barras) ─────────────────── */

export const useMetaStatus = () =>
  useQuery({ queryKey: ['meta-status'], queryFn: () => call('meta:status') })

export const useSaveCredentials = () =>
  useMutation({
    mutationFn: (c: IpcInput<'meta:credentials'>) => call('meta:credentials', c),
    onSuccess: (status) => queryClient.setQueryData(['meta-status'], status),
    onError: fail,
  })

export const useMetaTest = () =>
  useMutation({ mutationFn: (source: IpcInput<'meta:test'>) => call('meta:test', source) })

/** Guarda en un ejemplar las imágenes descargadas por la búsqueda. */
export async function importTempImages(
  itemId: number,
  images: Partial<Record<'front' | 'back' | 'spine', string>>,
): Promise<void> {
  for (const [kind, tmp] of Object.entries(images))
    if (tmp) await call('media:importTemp', { itemId, kind: kind as 'front', tmp })
  await invalidateCollection()
}

/** Si Claude Code está instalado y tiene la sesión de tu suscripción. */
export const useScribeStatus = () =>
  useQuery({ queryKey: ['scribe-status'], queryFn: () => call('scribe:status'), staleTime: 30_000 })

/** Fotos analizadas y tokens de tu plan (registro en disco). */
export const useScribeUsage = () =>
  useQuery({ queryKey: ['scribe-usage'], queryFn: () => call('scribe:usage') })
