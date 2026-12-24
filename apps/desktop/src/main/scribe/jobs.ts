import { appendFile, readFile } from 'node:fs/promises'
import {
  DomainError,
  ScribeLogEntrySchema,
  type AppraiseRequest,
  type AppraiseResult,
  type CoverRequest,
  type CoverResult,
  type OracleReply,
  type OracleRequest,
  totalTokens,
  type ScribeLogEntry,
  type ScribeProgress,
  type ScribeRequest,
  type ScribeResult,
  type ScribeTotals,
} from '@grimoire/core'
import type { CoverFinder } from '../covers/finder'
import type { Oracle } from '../oracle/oracle'
import type { Appraiser } from '../prices/appraiser'
import type { Scribe } from './report'

/** Registro de uso: una línea JSON por pregunta a Claude (fotos, carátulas y tokens), en la carpeta de usuario. */
export interface UsageLog {
  add(entry: ScribeLogEntry): Promise<void>
  summary(): Promise<ScribeTotals>
}

const totals = (entries: readonly ScribeLogEntry[]) => ({
  runs: entries.length,
  tokens: entries.reduce((s, e) => s + totalTokens(e.usage), 0),
})

export function createUsageLog(file: string): UsageLog {
  let writing: Promise<void> = Promise.resolve()
  return {
    add(entry) {
      writing = writing
        .then(() => appendFile(file, `${JSON.stringify(entry)}\n`, 'utf8'))
        .catch((err: unknown) => console.error('[escriba] no se pudo apuntar el uso', err))
      return writing
    },
    async summary() {
      await writing
      const text = await readFile(file, 'utf8').catch(() => '')
      const entries = text
        .split('\n')
        .filter(Boolean)
        .flatMap((l) => {
          try {
            const r = ScribeLogEntrySchema.safeParse(JSON.parse(l))
            return r.success ? [r.data] : []
          } catch {
            return []
          }
        })
      return { ...totals(entries), recent: entries.slice(-20).reverse() }
    },
  }
}

export function memoryUsageLog(): UsageLog & { entries: ScribeLogEntry[] } {
  const entries: ScribeLogEntry[] = []
  return {
    entries,
    add: async (e) => void entries.push(e),
    summary: async () => ({ ...totals(entries), recent: [...entries].reverse() }),
  }
}

export interface ScribeJobs {
  analyze(req: ScribeRequest & { jpeg: Uint8Array }): Promise<ScribeResult>
  /** Busca las carátulas de un juego con Claude en la web. */
  covers(req: CoverRequest): Promise<CoverResult>
  /** Una pregunta al Oráculo sobre la colección. */
  oracle(req: OracleRequest): Promise<OracleReply>
  /** Tasa unos cuantos ejemplares y guarda el resultado. */
  appraise(req: AppraiseRequest): Promise<AppraiseResult>
  cancel(jobId: string): boolean
  usage(): Promise<ScribeTotals>
}

/** Lleva las preguntas a Claude en marcha: progreso hacia la interfaz, cancelación y registro de uso. */
export function createScribeJobs(deps: {
  scribe: Scribe
  covers: CoverFinder
  oracle: Oracle
  appraiser: Appraiser
  log: UsageLog
  send(p: ScribeProgress): void
}): ScribeJobs {
  const running = new Map<string, AbortController>()
  /** Un trabajo con su cancelación y su apunte de uso. */
  const job = async <T extends { usage: ScribeResult['usage'] }>(
    jobId: string,
    busy: string,
    work: (signal: AbortSignal, onStep: (step: string) => void) => Promise<T>,
    entry: (r: T) => { file: string; detections: number },
  ): Promise<T> => {
    if (running.has(jobId)) throw new DomainError('conflict', busy)
    const ctl = new AbortController()
    running.set(jobId, ctl)
    try {
      const r = await work(ctl.signal, (step) => deps.send({ jobId, step }))
      await deps.log.add({ at: new Date().toISOString(), ok: true, usage: r.usage, ...entry(r) })
      return r
    } catch (err) {
      if (err instanceof DomainError) throw err
      throw new DomainError('unavailable', err instanceof Error ? err.message : String(err))
    } finally {
      running.delete(jobId)
    }
  }
  return {
    analyze: (req) =>
      job(
        req.jobId,
        'Esa foto ya se está analizando',
        (signal, onStep) =>
          deps.scribe.analyze({
            jobId: req.jobId,
            jpeg: req.jpeg,
            platform: req.platform ?? null,
            region: req.region ?? null,
            signal,
            onStep,
          }),
        (r) => ({ file: req.name, detections: r.detections.length }),
      ),
    covers: (req) =>
      job(
        req.jobId,
        'Ya se están buscando esas carátulas',
        (signal, onStep) => deps.covers.find({ ...req, signal, onStep }),
        (r) => ({
          file: `Carátulas · ${req.title}`.slice(0, 300),
          detections: Object.values(r.images).filter(Boolean).length,
        }),
      ),
    oracle: (req) =>
      job(
        req.jobId,
        'Esa pregunta ya está en marcha',
        (signal, onStep) =>
          deps.oracle.ask({
            jobId: req.jobId,
            question: req.question,
            history: req.history ?? [],
            signal,
            onStep,
          }),
        (r) => ({
          file: `Oráculo · ${req.question}`.slice(0, 300),
          detections: r.items.length,
        }),
      ),
    appraise: (req) =>
      job(
        req.jobId,
        'Esa tasación ya está en marcha',
        (signal, onStep) => deps.appraiser.appraise({ ...req, signal, onStep }),
        (r) => ({
          file: `Tasación · ${req.itemIds.length} ejemplares`,
          detections: r.priced.length,
        }),
      ),
    cancel(jobId) {
      const ctl = running.get(jobId)
      ctl?.abort()
      return !!ctl
    },
    usage: () => deps.log.summary(),
  }
}
