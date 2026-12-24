import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { DomainError, ScribeRequestSchema, type ScribeUsage } from '@grimoire/core'
import { createScribeJobs, createUsageLog, memoryUsageLog } from './jobs'
import type { Scribe } from './report'

const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3])
const usage: ScribeUsage = {
  inputTokens: 10,
  outputTokens: 900,
  cacheReadTokens: 4000,
  cacheWriteTokens: 7000,
  webSearches: 0,
  model: 'claude-opus-5-5',
}

describe('trabajos del Escriba', () => {
  it('apunta fotos y tokens, avisa del progreso y se puede cancelar', async () => {
    const log = memoryUsageLog()
    const send = vi.fn()
    const scribe: Scribe = {
      analyze: async ({ jobId, signal, onStep }) => {
        onStep?.('Mirando la foto')
        if (jobId === 'lento')
          await new Promise((_, reject) =>
            signal?.addEventListener('abort', () =>
              reject(new DomainError('unavailable', 'Análisis cancelado')),
            ),
          )
        return { jobId, detections: [], notes: '', usage, ms: 1 }
      },
    }
    const covers = {
      find: vi.fn(async ({ jobId }: { jobId: string }) => ({
        jobId,
        images: {
          front: null,
          back: { tmp: 'a'.repeat(24) + '.jpg', source: 'web' as const, region: 'es' },
          spine: null,
        },
        details: null,
        notes: '',
        usage,
        ms: 1,
      })),
    }
    const jobs = createScribeJobs({
      scribe,
      covers,
      oracle: { ask: vi.fn() },
      appraiser: { appraise: vi.fn() },
      log,
      send,
    })
    await jobs.analyze({ jobId: 'j1', name: 'balda.jpg', jpeg, platform: null, region: null })
    expect(log.entries).toMatchObject([{ file: 'balda.jpg', ok: true, usage }])
    expect(send).toHaveBeenCalledWith({ jobId: 'j1', step: 'Mirando la foto' })
    expect(await jobs.usage()).toMatchObject({ runs: 1, tokens: 11910 })

    const running = jobs.analyze({
      jobId: 'lento',
      name: 'b.jpg',
      jpeg,
      platform: null,
      region: null,
    })
    await Promise.resolve()
    expect(jobs.cancel('lento')).toBe(true)
    await expect(running).rejects.toThrow(/cancelado/)
    expect(jobs.cancel('lento')).toBe(false)
    expect((await jobs.usage()).runs).toBe(1)

    // Las carátulas también apuntan sus tokens.
    const c = await jobs.covers({
      jobId: 'cov-1',
      title: 'Dead Space',
      platform: 'ps5',
      region: 'PAL',
      edition: null,
    })
    expect(c.images.back).toMatchObject({ source: 'web' })
    expect(log.entries.at(-1)).toMatchObject({ file: 'Carátulas · Dead Space', detections: 1 })
    expect((await jobs.usage()).runs).toBe(2)
  })

  it('el registro de uso sobrevive en disco y suma tokens', async () => {
    const file = join(mkdtempSync(join(tmpdir(), 'escriba-')), 'uso.jsonl')
    const a = createUsageLog(file)
    await a.add({ at: '2026-12-05T10:00:00Z', file: 'a.jpg', detections: 3, ok: true, usage })
    await a.add({ at: '2026-12-05T10:01:00Z', file: 'b.jpg', detections: 1, ok: true, usage })
    const s = await createUsageLog(file).summary()
    expect(s).toMatchObject({ runs: 2, tokens: 23820 })
    expect(s.recent[0]!.file).toBe('b.jpg')
  })

  it('la foto tiene que llegar en JPEG', () => {
    const base = { jobId: 'j', name: 'f.jpg', platform: null, region: null }
    expect(ScribeRequestSchema.safeParse({ ...base, jpeg }).success).toBe(true)
    expect(
      ScribeRequestSchema.safeParse({ ...base, jpeg: new Uint8Array([0x89, 0x50, 0x4e, 0x47]) })
        .success,
    ).toBe(false)
  })
})
