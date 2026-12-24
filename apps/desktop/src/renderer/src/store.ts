import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type {
  ArchiveInfo,
  Completeness,
  ItemQuery,
  ItemSort,
  PlatformId,
  PlayStatus,
  Region,
} from '@grimoire/core'
import type { Origin, Rect } from './showcase-math'

export type View = 'shelf' | 'grid' | 'list' | 'value'
export type Panel =
  | { mode: 'closed' }
  | { mode: 'item'; id: number }
  | { mode: 'new'; draft?: Draft }
  | { mode: 'wall' }
  | { mode: 'scribe' }
  | { mode: 'oracle' }

/** Alta que llega rellena desde fuera (la bandeja del Escriba). */
export interface Draft {
  title: string
  platform: PlatformId | null
  region: Region | null
  edition: string | null
  igdbId: number | null
  /** Detección de la bandeja de la que sale, para marcarla al guardar. */
  trayKey?: string
}

export interface Filters {
  search: string
  platforms: PlatformId[]
  sigilIds: number[]
  /** all: con todos los sigils marcados; any: con alguno. */
  sigilMode: 'all' | 'any'
  statuses: PlayStatus[]
  completeness: Completeness[]
  sort: ItemSort
  desc: boolean
}
type ListKey = 'platforms' | 'sigilIds' | 'statuses' | 'completeness'

export interface Confirm {
  title: string
  message?: string
  confirmLabel: string
  danger?: boolean
  onConfirm: () => void
}
export interface Toast {
  id: number
  text: string
  kind: 'ok' | 'error'
}

/** La caja 3D abierta: de qué ejemplar, de dónde salió y si está volviendo a su sitio. */
export interface Showcase {
  id: number
  origin: Origin
  rect: Rect | null
  closing: boolean
}

interface UiState {
  view: View
  density: number
  /** Escala de la estantería en píxeles por milímetro. */
  zoom: number
  showGaps: boolean
  /** En la estantería, lomos por defecto en vez de las fotos (la caja 3D sigue con la foto). */
  plainSpines: boolean
  /** Con el orden por plataforma, cada plataforma empieza balda. */
  platformBreak: boolean
  /** Módulos que tiene ahora la pared (lo decide la estantería según el ancho). */
  wallModules: number
  filters: Filters
  panel: Panel
  /** El formulario abierto tiene cambios sin guardar. */
  dirty: boolean
  sigilsOpen: boolean
  settingsOpen: boolean
  /** Tema elegido; null sigue al del sistema. */
  theme: 'light' | 'dark' | null
  selection: number[]
  confirm: Confirm | null
  toast: Toast | null
  showcase: Showcase | null
  /** Copia elegida para restaurar, a la espera de que se confirme. */
  archive: ArchiveInfo | null

  setView(view: View): void
  setDensity(px: number): void
  setZoom(pxPerMm: number): void
  setShowGaps(show: boolean): void
  setPlainSpines(plain: boolean): void
  setPlatformBreak(on: boolean): void
  setFilters(patch: Partial<Filters>): void
  toggleFilter<K extends ListKey>(key: K, value: Filters[K][number]): void
  clearFilters(): void
  setPanel(panel: Panel): void
  setDirty(dirty: boolean): void
  setSigilsOpen(open: boolean): void
  setSettingsOpen(open: boolean): void
  setTheme(theme: 'light' | 'dark' | null): void
  setSelection(ids: number[]): void
  ask(confirm: Confirm | null): void
  notify(text: string, kind?: Toast['kind']): void
  openShowcase(id: number, origin?: Origin, rect?: Rect | null): void
  /** Pide que la caja vuelva a su sitio; la animación avisa con `endShowcase` al terminar. */
  closeShowcase(): void
  endShowcase(): void
  setArchive(archive: ArchiveInfo | null): void
}

export const EMPTY_FILTERS: Filters = {
  search: '',
  platforms: [],
  sigilIds: [],
  sigilMode: 'all',
  statuses: [],
  completeness: [],
  sort: 'platform',
  desc: false,
}

/** La consulta de la colección para unos filtros (la misma en las vistas y en los recuentos). */
export function queryOf(f: Filters, search: string): ItemQuery {
  return {
    sort: f.sort,
    desc: f.desc,
    ...(search && { search }),
    ...(f.platforms.length && { platforms: f.platforms }),
    ...(f.sigilIds.length && { sigilIds: f.sigilIds, sigilMode: f.sigilMode }),
    ...(f.statuses.length && { statuses: f.statuses }),
    ...(f.completeness.length && { completeness: f.completeness }),
  }
}

export const activeFilterCount = (f: Filters) =>
  f.platforms.length +
  f.sigilIds.length +
  f.statuses.length +
  f.completeness.length +
  (f.search.trim() ? 1 : 0)

let toastId = 0

/** Estado de la interfaz: el mismo filtro y orden para las tres vistas. */
export const useUi = create<UiState>()(
  persist(
    (set) => ({
      view: 'grid',
      density: 150,
      zoom: 0.55,
      showGaps: false,
      plainSpines: false,
      platformBreak: false,
      wallModules: 1,
      filters: EMPTY_FILTERS,
      panel: { mode: 'closed' },
      dirty: false,
      sigilsOpen: false,
      settingsOpen: false,
      archive: null,
      theme: null,
      selection: [],
      confirm: null,
      toast: null,
      showcase: null,

      setView: (view) => set({ view }),
      setDensity: (density) => set({ density }),
      setZoom: (zoom) => set({ zoom }),
      setShowGaps: (showGaps) => set({ showGaps }),
      setPlainSpines: (plainSpines) => set({ plainSpines }),
      setPlatformBreak: (platformBreak) => set({ platformBreak }),
      setFilters: (patch) => set((s) => ({ filters: { ...s.filters, ...patch } })),
      toggleFilter: (key, value) =>
        set((s) => {
          const list = s.filters[key] as unknown[]
          const next = list.includes(value) ? list.filter((v) => v !== value) : [...list, value]
          return { filters: { ...s.filters, [key]: next } }
        }),
      clearFilters: () =>
        set((s) => ({
          filters: {
            ...EMPTY_FILTERS,
            sort: s.filters.sort,
            desc: s.filters.desc,
            sigilMode: s.filters.sigilMode,
          },
        })),
      setPanel: (panel) => set({ panel, dirty: false }),
      setDirty: (dirty) => set({ dirty }),
      setSigilsOpen: (sigilsOpen) => set({ sigilsOpen }),
      setSettingsOpen: (settingsOpen) => set({ settingsOpen }),
      setTheme: (theme) => set({ theme }),
      setSelection: (selection) => set({ selection }),
      ask: (confirm) => set({ confirm }),
      notify: (text, kind = 'ok') => set({ toast: { id: ++toastId, text, kind } }),
      openShowcase: (id, origin = null, rect = null) =>
        set({ showcase: { id, origin, rect, closing: false } }),
      closeShowcase: () =>
        set((s) =>
          s.showcase && !s.showcase.closing ? { showcase: { ...s.showcase, closing: true } } : s,
        ),
      endShowcase: () => set({ showcase: null }),
      setArchive: (archive) => set({ archive }),
    }),
    {
      name: 'grimoire.ui',
      version: 2,
      // Los filtros guardados de antes no tenían modo de sigils.
      migrate: (old) => {
        const o = (old ?? {}) as { filters?: Partial<Filters> }
        return { ...o, filters: { ...EMPTY_FILTERS, ...o.filters } } as never
      },
      partialize: (s) => ({
        view: s.view,
        density: s.density,
        zoom: s.zoom,
        showGaps: s.showGaps,
        plainSpines: s.plainSpines,
        platformBreak: s.platformBreak,
        theme: s.theme,
        filters: { ...s.filters, search: '' },
      }),
    },
  ),
)

/**
 * Abre otro panel, pidiendo confirmación si el formulario tiene cambios sin guardar.
 * `then` se ejecuta solo si el panel llega a abrirse.
 */
export function requestPanel(panel: Panel, then?: () => void): void {
  const { dirty, ask, setPanel } = useUi.getState()
  const go = () => {
    setPanel(panel)
    then?.()
  }
  if (!dirty) return go()
  ask({
    title: 'Hay cambios sin guardar',
    message: 'Si sigues, se pierden.',
    confirmLabel: 'Descartar cambios',
    danger: true,
    onConfirm: go,
  })
}
