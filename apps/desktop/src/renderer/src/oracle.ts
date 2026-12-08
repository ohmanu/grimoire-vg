import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { totalTokens, type OracleItemRef, type OracleStep } from '@grimoire/core'
import { call } from './api'
import { invalidateCollection, queryClient } from './queries'
import { useUi } from './store'

/**
 * Conversación con el Oráculo. Se guarda entre sesiones; los cambios propuestos quedan
 * pendientes hasta que los aplicas o los descartas.
 */
export interface OracleMessage {
  id: string
  role: 'user' | 'oracle'
  text: string
  items?: OracleItemRef[]
  steps?: OracleStep[]
  /** Qué pasó con los cambios propuestos. */
  outcome?: 'pending' | 'applying' | 'applied' | 'dismissed'
  error?: boolean
  tokens?: number
}

interface OracleState {
  messages: OracleMessage[]
  running: { jobId: string; step: string } | null
  patch(id: string, p: Partial<OracleMessage>): void
  clear(): void
}

export const useOracle = create<OracleState>()(
  persist(
    (set) => ({
      messages: [],
      running: null,
      patch: (id, p) =>
        set((s) => ({ messages: s.messages.map((m) => (m.id === id ? { ...m, ...p } : m)) })),
      clear: () => set((s) => (s.running ? s : { messages: [] })),
    }),
    {
      name: 'grimoire-oracle',
      version: 1,
      partialize: (s) => ({
        messages: s.messages
          .slice(-60)
          .map((m) => (m.outcome === 'applying' ? { ...m, outcome: 'pending' as const } : m)),
      }),
    },
  ),
)

const newId = () => `orc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`

/** Hace una pregunta (una cada vez). */
export async function askOracle(question: string): Promise<void> {
  const q = question.trim()
  const { running, messages } = useOracle.getState()
  if (!q || running) return
  const jobId = newId()
  // La conversación que ve Claude: solo lo que se dijo, sin los errores.
  const history = messages
    .filter((m) => !m.error)
    .slice(-10)
    .map((m) => ({ role: m.role, text: m.text.slice(0, 4000) }))
  useOracle.setState((s) => ({
    messages: [...s.messages, { id: `${jobId}-q`, role: 'user', text: q }],
    running: { jobId, step: 'Abriendo Claude Code' },
  }))
  try {
    const r = await call('oracle:ask', { jobId, question: q, history })
    const steps = r.steps.filter((st) => st.rows.length)
    useOracle.setState((s) => ({
      messages: [
        ...s.messages,
        {
          id: jobId,
          role: 'oracle',
          text: r.answer,
          items: r.items,
          steps,
          ...(steps.length && { outcome: 'pending' as const }),
          tokens: totalTokens(r.usage),
        },
      ],
    }))
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    useOracle.setState((s) => ({
      messages: [
        ...s.messages,
        {
          id: jobId,
          role: 'oracle',
          text: /cancelado/i.test(msg) ? 'Pregunta cancelada.' : msg,
          error: true,
        },
      ],
    }))
  } finally {
    useOracle.setState({ running: null })
    void queryClient.invalidateQueries({ queryKey: ['scribe-usage'] })
  }
}

export function cancelOracle(): void {
  const r = useOracle.getState().running
  if (r) void call('scribe:cancel', r.jobId)
}

/** Aplica los cambios propuestos en una respuesta. */
export async function applyOracle(id: string): Promise<void> {
  const { messages, patch } = useOracle.getState()
  const m = messages.find((x) => x.id === id)
  if (!m?.steps?.length || m.outcome !== 'pending') return
  patch(id, { outcome: 'applying' })
  try {
    const n = await call(
      'oracle:apply',
      m.steps.map((s) => s.change),
    )
    patch(id, { outcome: 'applied' })
    await invalidateCollection()
    useUi
      .getState()
      .notify(n === 1 ? 'Cambios aplicados a 1 ejemplar' : `Cambios aplicados a ${n} ejemplares`)
  } catch (err) {
    patch(id, { outcome: 'pending' })
    useUi.getState().notify(err instanceof Error ? err.message : String(err), 'error')
  }
}

export const dismissOracle = (id: string) =>
  useOracle.getState().patch(id, { outcome: 'dismissed' })

/** El avance llega por el mismo canal que el del Escriba. */
export function listenOracleProgress(): () => void {
  return window.grimoire.onScribeProgress((p) => {
    const r = useOracle.getState().running
    if (r?.jobId === p.jobId) useOracle.setState({ running: { ...r, step: p.step } })
  })
}
