import { existsSync, mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import type { MetaCandidate } from '@grimoire/core'
import {
  childEnv,
  claudeCodeStatus,
  createClaudeCodeScribe,
  matchCandidate,
  type Runner,
} from './claude-code'

const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 9, 9])
const cand = (igdbId: number, title: string, year = 2001): MetaCandidate => ({
  igdbId,
  title,
  year,
  platforms: ['ps2'],
  cover: `https://images.igdb.com/igdb/image/upload/t_cover_small_2x/${igdbId}.jpg`,
})
const game = (over: Record<string, unknown> = {}) => ({
  seen: 'SILENT HILL 2',
  title: 'Silent Hill 2',
  platform: 'ps2',
  region: 'PAL',
  edition: null,
  igdbId: null,
  confidence: 'high',
  position: 'balda de arriba, 1.º',
  evidence: 'Lomo negro de PS2',
  sources: [],
  ...over,
})
const result = (structured: unknown, extra: Record<string, unknown> = {}) =>
  JSON.stringify({
    type: 'result',
    subtype: 'success',
    is_error: false,
    result: JSON.stringify(structured),
    structured_output: structured,
    total_cost_usd: 0.31,
    modelUsage: {
      'claude-opus-5-5': {
        inputTokens: 10,
        outputTokens: 2000,
        cacheReadInputTokens: 30000,
        cacheCreationInputTokens: 6000,
        webSearchRequests: 1,
      },
      'claude-haiku-5-5': { inputTokens: 500, outputTokens: 100 },
    },
    ...extra,
  })

describe('Escriba con Claude Code', () => {
  it('le pasa la foto en una carpeta vacía, sigue el progreso y cruza con IGDB', async () => {
    const work = mkdtempSync(join(tmpdir(), 'escriba-cc-'))
    let seenArgs: string[] = []
    let photoInside = false
    let cwd = ''
    const run: Runner = async (o) => {
      seenArgs = o.args
      cwd = o.cwd
      photoInside = existsSync(join(o.cwd, 'foto.jpg'))
      expect(readFileSync(join(o.cwd, 'foto.jpg'))).toEqual(Buffer.from(jpeg))
      expect(o.stdin).toContain('«ps2»')
      const lines = [
        JSON.stringify({ type: 'system', subtype: 'init' }),
        JSON.stringify({
          type: 'assistant',
          message: {
            content: [{ type: 'tool_use', name: 'Read', input: { file_path: 'foto.jpg' } }],
          },
        }),
        JSON.stringify({
          type: 'assistant',
          message: {
            content: [{ type: 'tool_use', name: 'WebSearch', input: { query: 'ico ps2 pal' } }],
          },
        }),
        'no es json',
        result({
          games: [
            game(),
            game({ seen: 'ICO', title: 'Ico (PAL)', confidence: 'medium' }),
            game({ seen: 'GHOST', title: 'Ghosthunter', confidence: 'low' }),
          ],
          notes: 'Foto nítida',
        }),
      ]
      for (const l of lines) o.onLine?.(l)
      return { code: 0, lines, stderr: '' }
    }
    const igdb = vi.fn(async (q: string) =>
      q.startsWith('Silent')
        ? [cand(2, 'Silent Hill 2: Director’s Cut'), cand(1207, 'Silent Hill 2')]
        : q.startsWith('Ico')
          ? [cand(7170, 'ICO')]
          : [],
    )
    const steps: string[] = []
    const cc = createClaudeCodeScribe({ run, workDir: work, igdb, igdbReady: () => true })
    const r = await cc.analyze({
      jobId: 'job-1',
      jpeg,
      platform: 'ps2',
      region: null,
      onStep: (s) => steps.push(s),
    })

    expect(photoInside).toBe(true)
    expect(existsSync(cwd)).toBe(false) // la carpeta del análisis se borra al terminar
    expect(seenArgs).toEqual(
      expect.arrayContaining(['-p', '--model', 'claude-opus-5-5', '--permission-mode', 'dontAsk']),
    )
    expect(seenArgs[seenArgs.indexOf('--tools') + 1]).toBe('Read,WebSearch,WebFetch')
    expect(JSON.parse(seenArgs[seenArgs.indexOf('--json-schema') + 1]!)).toMatchObject({
      required: ['games', 'notes'],
    })
    expect(steps).toEqual(
      expect.arrayContaining(['Mirando la foto', 'Buscando «ico ps2 pal» en la web']),
    )

    // Silent Hill 2: el título idéntico, no el Director’s Cut que IGDB daba primero.
    expect(r.detections[0]).toMatchObject({ igdbId: 1207, title: 'Silent Hill 2', year: 2001 })
    // «Ico (PAL)» no está en IGDB tal cual; lo que se lee en la caja («ICO») sí.
    expect(r.detections[1]).toMatchObject({ igdbId: 7170, title: 'ICO', confidence: 'medium' })
    // Sin ficha que encaje: se queda el título leído, sin id inventado.
    expect(r.detections[2]).toMatchObject({ igdbId: null, title: 'Ghosthunter', cover: null })
    expect(r.notes).toBe('Foto nítida')
    expect(r.usage).toEqual({
      inputTokens: 510,
      outputTokens: 2100,
      cacheReadTokens: 30000,
      cacheWriteTokens: 6000,
      webSearches: 1,
      model: 'claude-opus-5-5',
    })
  })

  it('sin sesión o con el plan agotado lo dice claro', async () => {
    const work = mkdtempSync(join(tmpdir(), 'escriba-cc-'))
    const failing =
      (text: string): Runner =>
      async () => ({
        code: 1,
        lines: [
          JSON.stringify({ type: 'result', subtype: 'success', is_error: true, result: text }),
        ],
        stderr: '',
      })
    const deps = { workDir: work, igdb: vi.fn(), igdbReady: () => true }
    const a = createClaudeCodeScribe({ ...deps, run: failing('Not logged in · Please run /login') })
    await expect(
      a.analyze({ jobId: 'a', jpeg, platform: null, region: null }),
    ).rejects.toMatchObject({
      code: 'auth',
    })
    const b = createClaudeCodeScribe({ ...deps, run: failing('Claude usage limit reached') })
    await expect(b.analyze({ jobId: 'b', jpeg, platform: null, region: null })).rejects.toThrow(
      /límite de tu plan/,
    )
    const c = createClaudeCodeScribe({
      ...deps,
      run: async () => ({ code: 0, lines: [result({ games: 'nada' })], stderr: '' }),
    })
    await expect(c.analyze({ jobId: 'c', jpeg, platform: null, region: null })).rejects.toThrow(
      /formato/,
    )
  })

  it('sin IGDB los juegos llegan sin ficha y con un aviso', async () => {
    const work = mkdtempSync(join(tmpdir(), 'escriba-cc-'))
    const igdb = vi.fn()
    const cc = createClaudeCodeScribe({
      workDir: work,
      igdb,
      igdbReady: () => false,
      run: async () => ({ code: 0, lines: [result({ games: [game()], notes: '' })], stderr: '' }),
    })
    const r = await cc.analyze({ jobId: 'd', jpeg, platform: null, region: null })
    expect(igdb).not.toHaveBeenCalled()
    expect(r.detections[0]!.igdbId).toBeNull()
    expect(r.notes).toMatch(/IGDB no está conectado/)
  })

  it('el proceso hijo no hereda las variables de Claude ni de la API', () => {
    const env = childEnv({
      PATH: 'C:/bin',
      USERPROFILE: 'C:/u',
      ANTHROPIC_API_KEY: 'sk-ant-x',
      CLAUDECODE: '1',
      CLAUDE_CODE_ENTRYPOINT: 'cli',
    })
    expect(env).toEqual({ PATH: 'C:/bin', USERPROFILE: 'C:/u' })
  })

  it('encaja títulos con IGDB sin aceptar cualquier cosa', () => {
    const hits = [cand(1, 'Metal Gear Solid 2: Sons of Liberty'), cand(2, 'Metal Gear')]
    expect(matchCandidate(hits, 'Metal Gear Solid 2')?.igdbId).toBe(1)
    expect(matchCandidate(hits, 'metal gear')?.igdbId).toBe(2)
    expect(matchCandidate(hits, 'Zelda')).toBeNull()
    expect(matchCandidate([cand(3, 'Ōkami')], 'Okami')?.igdbId).toBe(3)
  })
})

describe('estado de Claude Code', () => {
  it('lee el estado de `claude auth status`', async () => {
    const run: Runner = async () => ({
      code: 0,
      lines: ['{', '"loggedIn": true, "authMethod": "claude.ai", "subscriptionType": "pro"', '}'],
      stderr: '',
    })
    expect(await claudeCodeStatus(run, '.')).toEqual({
      installed: true,
      loggedIn: true,
      plan: 'pro',
    })
    expect(await claudeCodeStatus(null, '.')).toEqual({
      installed: false,
      loggedIn: false,
      plan: null,
    })
    const broken: Runner = async () => {
      throw new Error('x')
    }
    expect(await claudeCodeStatus(broken, '.')).toMatchObject({ installed: true, loggedIn: false })
  })
})
