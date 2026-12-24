import { create } from 'zustand'
import { APPRAISE_BATCH, needsAppraisal, type ItemSummary } from '@grimoire/core'
import { call } from './api'
import { plural } from './labels'
import { invalidateCollection, queryClient } from './queries'
import { useUi } from './store'

/**
 * Tasación con Claude: una cola de ejemplares que se pregunta por tandas de la misma plataforma
 * (comparten búsquedas). Cada tanda se guarda al terminar: se puede parar y seguir otro día.
 */
interface Running {
  jobId: string
  ids: number[]
  step: string
}
interface PriceState {
  queue: number[][]
  running: Running[]
  /** Ejemplares ya resueltos y pedidos en esta ronda. */
  done: number
  total: number
  error: string | null
}

const PARALLEL = 2
export const usePrices = create<PriceState>()(() => ({
  queue: [],
  running: [],
  done: 0,
  total: 0,
  error: null,
}))

export const isAppraising = (s: PriceState, id: number) =>
  s.running.some((r) => r.ids.includes(id)) || s.queue.some((b) => b.includes(id))

/** Los que faltan por tasar (o cambiaron desde entonces) entre los que se ven. */
export const pendingAppraisal = (items: readonly ItemSummary[]) =>
  items.filter((i) => needsAppraisal(i.value))

const newJobId = () => `val-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
let failures = 0

/** Pone ejemplares en la cola, agrupados por plataforma. */
export function appraise(items: readonly Pick<ItemSummary, 'id' | 'platform'>[]): void {
  const s = usePrices.getState()
  const fresh = items.filter((i) => !isAppraising(s, i.id))
  if (!fresh.length) return
  const groups = new Map<string, number[]>()
  for (const i of fresh) groups.set(i.platform, [...(groups.get(i.platform) ?? []), i.id])
  const batches = [...groups.values()].flatMap((ids) =>
    Array.from({ length: Math.ceil(ids.length / APPRAISE_BATCH) }, (_, n) =>
      ids.slice(n * APPRAISE_BATCH, (n + 1) * APPRAISE_BATCH),
    ),
  )
  const idle = !s.running.length && !s.queue.length
  if (idle) failures = 0
  usePrices.setState({
    queue: [...s.queue, ...batches],
    done: idle ? 0 : s.done,
    total: (idle ? 0 : s.total) + fresh.length,
    error: null,
  })
  pump()
}

function pump(): void {
  for (;;) {
    const { queue, running } = usePrices.getState()
    const ids = queue[0]
    if (!ids || running.length >= PARALLEL) return
    const job = { jobId: newJobId(), ids, step: 'Abriendo Claude Code' }
    usePrices.setState({ queue: queue.slice(1), running: [...running, job] })
    void run(job)
  }
}

async function run(job: Running): Promise<void> {
  let error: string | null = null
  try {
    await call('prices:appraise', { jobId: job.jobId, itemIds: job.ids })
    failures = 0
    await invalidateCollection()
    void queryClient.invalidateQueries({ queryKey: ['scribe-usage'] })
  } catch (err) {
    error = err instanceof Error ? err.message : String(err)
    failures++
  }
  const s = usePrices.getState()
  // Una tanda suelta puede fallar; con el límite del plan o dos fallos seguidos, se para todo.
  const halt = !!error && (failures >= 2 || /límite|sesión|instalado|cancelado/i.test(error))
  usePrices.setState({
    running: s.running.filter((r) => r.jobId !== job.jobId),
    done: s.done + (error ? 0 : job.ids.length),
    ...(halt && { queue: [] }),
    ...(error && !/cancelado/i.test(error) && { error }),
  })
  pump()
  const now = usePrices.getState()
  if (!now.running.length && !now.queue.length && now.done)
    useUi.getState().notify(`${plural(now.done, 'ejemplar consultado', 'ejemplares consultados')}`)
}

/** Para la cola y las tandas en marcha. Lo ya tasado se queda guardado. */
export function stopAppraisal(): void {
  const { running } = usePrices.getState()
  usePrices.setState({ queue: [] })
  for (const r of running) void call('scribe:cancel', r.jobId)
}

export function listenPriceProgress(): () => void {
  return window.grimoire.onScribeProgress((p) =>
    usePrices.setState((s) =>
      s.running.some((r) => r.jobId === p.jobId)
        ? { running: s.running.map((r) => (r.jobId === p.jobId ? { ...r, step: p.step } : r)) }
        : s,
    ),
  )
}
