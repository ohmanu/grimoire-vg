import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { delimiter, join } from 'node:path'
import {
  boxGuide,
  DomainError,
  SCRIBE_MODEL,
  type Detection,
  type MetaCandidate,
  type PlatformId,
  type ScribeUsage,
  type ScribeResult,
} from '@grimoire/core'
import { REPORT_SCHEMA, ReportInput, httpsOnly, type Scribe, type ScribeInput } from './report'

/**
 * Escriba con Claude Code (la versión de terminal) y la sesión de tu suscripción, como LIFE:
 * sin API ni claves. Claude Code abre la foto desde una carpeta vacía, solo con las herramientas
 * de leer archivos y buscar en la web, y devuelve el informe como salida estructurada.
 * IGDB se consulta después, aquí, para cada título.
 */

/** Dónde está claude.exe: el instalador oficial lo pone en %USERPROFILE%\.local\bin. */
export function findClaudeExe(env: NodeJS.ProcessEnv = process.env): string | null {
  const home = env['USERPROFILE'] ?? env['HOME']
  const exe = process.platform === 'win32' ? 'claude.exe' : 'claude'
  const local = home ? join(home, '.local', 'bin', exe) : null
  if (local && existsSync(local)) return local
  for (const dir of (env['PATH'] ?? '').split(delimiter)) {
    if (dir && existsSync(join(dir, exe))) return join(dir, exe)
  }
  return null
}

/**
 * Entorno para el proceso hijo: sin las variables CLAUDE* y ANTHROPIC*, que harían que Claude
 * Code no use tu sesión (por ejemplo, si Grimoire se arrancó desde otra sesión de Claude).
 */
export function childEnv(env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  return Object.fromEntries(Object.entries(env).filter(([k]) => !/^(CLAUDE|ANTHROPIC)/i.test(k)))
}

export interface RunResult {
  code: number | null
  lines: string[]
  stderr: string
}

/** Lanza Claude Code y devuelve sus líneas (stream-json). Se puede sustituir en los tests. */
export type Runner = (opts: {
  args: string[]
  cwd: string
  stdin?: string
  signal?: AbortSignal | undefined
  timeoutMs: number
  onLine?: (line: string) => void
}) => Promise<RunResult>

export function processRunner(exe: string): Runner {
  return ({ args, cwd, stdin, signal, timeoutMs, onLine }) =>
    new Promise((resolve, reject) => {
      const child = spawn(exe, args, {
        cwd,
        env: childEnv(),
        windowsHide: true,
        stdio: ['pipe', 'pipe', 'pipe'],
      })
      const lines: string[] = []
      let buf = ''
      let stderr = ''
      let done = false
      const finish = (fn: () => void) => {
        if (done) return
        done = true
        clearTimeout(timer)
        signal?.removeEventListener('abort', onAbort)
        fn()
      }
      const timer = setTimeout(() => {
        child.kill()
        finish(() => reject(new DomainError('unavailable', 'Claude Code tardó demasiado.')))
      }, timeoutMs)
      const onAbort = () => {
        child.kill()
        finish(() => reject(new DomainError('unavailable', 'Análisis cancelado')))
      }
      if (signal?.aborted) return onAbort()
      signal?.addEventListener('abort', onAbort)
      child.stdout.setEncoding('utf8')
      child.stdout.on('data', (chunk: string) => {
        buf += chunk
        let i: number
        while ((i = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, i).trim()
          buf = buf.slice(i + 1)
          if (line) {
            lines.push(line)
            onLine?.(line)
          }
        }
      })
      child.stderr.setEncoding('utf8')
      child.stderr.on('data', (c: string) => {
        if (stderr.length < 4000) stderr += c
      })
      child.on('error', (err) =>
        finish(() =>
          reject(new DomainError('unavailable', `No se pudo abrir Claude Code: ${err.message}`)),
        ),
      )
      child.on('close', (code) => {
        if (buf.trim()) lines.push(buf.trim())
        finish(() => resolve({ code, lines, stderr }))
      })
      child.stdin.end(stdin ?? '')
    })
}

export interface ClaudeCodeStatus {
  installed: boolean
  loggedIn: boolean
  plan: string | null
}

/** `claude auth status`: si hay sesión con la suscripción (claude.ai). */
export async function claudeCodeStatus(run: Runner | null, cwd: string): Promise<ClaudeCodeStatus> {
  if (!run) return { installed: false, loggedIn: false, plan: null }
  try {
    const r = await run({ args: ['auth', 'status'], cwd, timeoutMs: 20_000 })
    const v = JSON.parse(r.lines.join('\n')) as {
      loggedIn?: boolean
      authMethod?: string
      subscriptionType?: string | null
    }
    return {
      installed: true,
      loggedIn: !!v.loggedIn && v.authMethod !== 'none',
      plan: v.subscriptionType ?? null,
    }
  } catch {
    return { installed: true, loggedIn: false, plan: null }
  }
}

const SYSTEM = `Eres el Escriba de Grimoire.vg, un catálogo de colecciones de videojuegos físicos.
En la carpeta de trabajo hay una foto hecha con el móvil (foto.jpg): una estantería con lomos, un montón de
cajas, cajas sueltas o cartuchos. Tu trabajo es identificar CADA juego físico visible, con su plataforma y,
si se puede, su región y edición.

Cómo trabajar:
1. Abre foto.jpg con la herramienta Read. Recórrela de forma ordenada (balda a balda, de izquierda a
   derecha) y lee cada lomo o portada. Fíjate en el formato de la caja, el color y el logotipo del lomo para
   la plataforma (PS2 negro, GameCube cuadrado, Xbox verde, Switch rojo…), y en los sellos de clasificación
   (PEGI → PAL, ESRB → NTSC-U, CERO → NTSC-J) o idiomas para la región.
2. Usa la búsqueda web solo para lo que no puedas resolver mirando (títulos cortados, ediciones especiales,
   títulos regionales). No hace falta confirmar en la web lo que se lee con claridad.
3. Entrega el resultado en el formato estructurado pedido, con todos los juegos.

Reglas:
- Un juego por caja visible. Si hay dos copias del mismo juego, repórtalo dos veces.
- No inventes: si no puedes leer un lomo, repórtalo con confidence "low", lo que se lea en "seen" y explica
  la duda en "evidence". Mejor un aviso honesto que un acierto inventado.
- "title" es el título oficial completo del juego, para buscarlo en IGDB. igdbId siempre null: la app lo
  busca después.
- confidence "high" = título y plataforma leídos con claridad; "medium" = una de las dos cosas deducida;
  "low" = conjetura.
- Ignora consolas, mandos, libros, películas y todo lo que no sea un videojuego.
- Los textos (evidence, position, notes) en español, breves.
- "edition": la edición si se nota en la caja (Platinum por la banda plateada, PlayStation Hits por la roja,
  Launch Edition…); si es la normal, null.

${boxGuide()}`

const simple = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

/** El resultado de IGDB que corresponde al título leído, o null si ninguno encaja de verdad. */
export function matchCandidate(
  hits: readonly MetaCandidate[],
  title: string,
): MetaCandidate | null {
  const t = simple(title)
  if (!t) return null
  return (
    hits.find((h) => simple(h.title) === t) ??
    hits.find((h) => {
      const n = simple(h.title)
      return n.length > 2 && (n.startsWith(t) || t.startsWith(n))
    }) ??
    null
  )
}

interface StreamLine {
  type?: string
  subtype?: string
  is_error?: boolean
  result?: string
  structured_output?: unknown
  usage?: {
    input_tokens?: number
    output_tokens?: number
    cache_read_input_tokens?: number
    cache_creation_input_tokens?: number
  }
  modelUsage?: Record<
    string,
    {
      inputTokens?: number
      outputTokens?: number
      cacheReadInputTokens?: number
      cacheCreationInputTokens?: number
      webSearchRequests?: number
    }
  >
  message?: { content?: { type?: string; name?: string; input?: Record<string, unknown> }[] }
}

/** Un paso legible a partir de una línea del flujo de Claude Code. */
export function stepOf(line: StreamLine, readStep = 'Mirando la foto'): string | null {
  if (line.type !== 'assistant') return null
  for (const b of line.message?.content ?? []) {
    if (b.type !== 'tool_use') continue
    if (b.name === 'Read') return readStep
    if (b.name === 'Grep' || b.name === 'Glob') return 'Buscando en tu colección'
    if (b.name === 'WebSearch' && typeof b.input?.['query'] === 'string')
      return `Buscando «${b.input['query']}» en la web`
    if (b.name === 'WebFetch') return 'Leyendo una página'
  }
  return null
}

/** Tokens del análisis, sumando todos los modelos que usó Claude Code. */
export function usageOf(r: StreamLine): ScribeUsage {
  const models = Object.entries(r.modelUsage ?? {})
  const sum = (
    k:
      | 'inputTokens'
      | 'outputTokens'
      | 'cacheReadInputTokens'
      | 'cacheCreationInputTokens'
      | 'webSearchRequests',
  ) => models.reduce((s, [, m]) => s + (m[k] ?? 0), 0)
  const main = models.find(([id]) => id.startsWith('claude-opus'))?.[0] ?? models[0]?.[0]
  return {
    inputTokens: models.length ? sum('inputTokens') : (r.usage?.input_tokens ?? 0),
    outputTokens: models.length ? sum('outputTokens') : (r.usage?.output_tokens ?? 0),
    cacheReadTokens: models.length
      ? sum('cacheReadInputTokens')
      : (r.usage?.cache_read_input_tokens ?? 0),
    cacheWriteTokens: models.length
      ? sum('cacheCreationInputTokens')
      : (r.usage?.cache_creation_input_tokens ?? 0),
    webSearches: sum('webSearchRequests'),
    model: main ?? SCRIBE_MODEL,
  }
}

/** Traduce un error de Claude Code a algo que se entienda. */
export function explain(r: StreamLine | undefined, stderr: string): DomainError {
  const text = `${r?.result ?? ''} ${stderr}`.toLowerCase()
  if (/authenticat|login|oauth|not logged/.test(text))
    return new DomainError(
      'auth',
      'Claude Code no tiene la sesión iniciada: en una terminal, claude auth login.',
    )
  if (/limit|quota|usage/.test(text))
    return new DomainError(
      'unavailable',
      `Has llegado al límite de tu plan de Claude por ahora. ${r?.result ?? ''}`.trim(),
    )
  const first = (r?.result || stderr).trim().split('\n')[0]?.slice(0, 200)
  return new DomainError('unavailable', `Claude Code respondió con un error. ${first ?? ''}`.trim())
}

/**
 * Una pregunta a Claude Code sin sesión guardada ni configuración del usuario: solo las
 * herramientas pedidas, en la carpeta dada, y la respuesta como salida estructurada.
 */
export async function askClaude(o: {
  run: Runner
  cwd: string
  prompt: string
  system: string
  schema: object
  tools: readonly ('Read' | 'Grep' | 'Glob' | 'WebSearch' | 'WebFetch')[]
  effort: 'low' | 'medium' | 'high'
  timeoutMs: number
  signal?: AbortSignal | undefined
  onStep?: ((step: string) => void) | undefined
  /** Cómo contar en el progreso que está mirando un archivo. */
  readStep?: string
}): Promise<{ output: unknown; usage: ScribeUsage }> {
  const res = await o.run({
    cwd: o.cwd,
    stdin: o.prompt,
    signal: o.signal,
    timeoutMs: o.timeoutMs,
    onLine: (l) => {
      try {
        const s = stepOf(JSON.parse(l) as StreamLine, o.readStep)
        if (s) o.onStep?.(s)
      } catch {
        /* línea que no es JSON: se ignora */
      }
    },
    args: [
      '-p',
      '--output-format',
      'stream-json',
      '--verbose',
      '--model',
      SCRIBE_MODEL,
      '--effort',
      o.effort,
      '--tools',
      o.tools.join(','),
      '--allowedTools',
      o.tools.join(' '),
      '--permission-mode',
      'dontAsk',
      '--no-session-persistence',
      '--strict-mcp-config',
      '--setting-sources',
      '',
      '--system-prompt',
      o.system,
      '--json-schema',
      JSON.stringify(o.schema),
    ],
  })
  const parsed = res.lines.flatMap((l) => {
    try {
      return [JSON.parse(l) as StreamLine]
    } catch {
      return []
    }
  })
  const result = parsed.findLast((l) => l.type === 'result')
  if (!result || result.is_error || result.subtype !== 'success') throw explain(result, res.stderr)
  return { output: result.structured_output, usage: usageOf(result) }
}

/** Suma el uso de varias preguntas a Claude Code. */
export function addUsage(a: ScribeUsage, b: ScribeUsage): ScribeUsage {
  return {
    inputTokens: a.inputTokens + b.inputTokens,
    outputTokens: a.outputTokens + b.outputTokens,
    cacheReadTokens: a.cacheReadTokens + b.cacheReadTokens,
    cacheWriteTokens: a.cacheWriteTokens + b.cacheWriteTokens,
    webSearches: a.webSearches + b.webSearches,
    model: a.model,
  }
}

export interface ClaudeCodeDeps {
  run: Runner
  /** Carpeta donde se crea una subcarpeta vacía por análisis. */
  workDir: string
  igdb(query: string, platform?: PlatformId): Promise<MetaCandidate[]>
  igdbReady(): boolean
}

export function createClaudeCodeScribe(deps: ClaudeCodeDeps): Scribe {
  return {
    async analyze({
      jobId,
      jpeg,
      platform,
      region,
      signal,
      onStep,
    }: ScribeInput): Promise<ScribeResult> {
      const started = Date.now()
      const dir = join(deps.workDir, jobId)
      await mkdir(dir, { recursive: true })
      await writeFile(join(dir, 'foto.jpg'), jpeg)
      onStep?.('Abriendo Claude Code')
      const prompt = [
        'Identifica todos los videojuegos de la foto foto.jpg.',
        platform && `Pista: casi todo lo de la foto es de la plataforma «${platform}».`,
        region && `Pista: la colección es mayormente ${region}.`,
      ]
        .filter(Boolean)
        .join('\n')
      let asked: { output: unknown; usage: ScribeUsage }
      try {
        asked = await askClaude({
          run: deps.run,
          cwd: dir,
          prompt,
          system: SYSTEM,
          schema: REPORT_SCHEMA,
          tools: ['Read', 'WebSearch', 'WebFetch'],
          effort: 'high',
          timeoutMs: 8 * 60_000,
          signal,
          onStep,
        })
      } finally {
        await rm(dir, { recursive: true, force: true }).catch(() => undefined)
      }
      const report = ReportInput.safeParse(asked.output)
      if (!report.success)
        throw new DomainError(
          'unavailable',
          'Claude Code no devolvió el informe en el formato pedido.',
        )
      const usage = asked.usage

      // Cruce con IGDB: el título que dio Claude, y si no hay ficha, lo que se lee en la caja.
      const notes: string[] = report.data.notes ? [report.data.notes] : []
      const ready = deps.igdbReady()
      if (!ready) notes.push('IGDB no está conectado: los juegos llegan sin ficha ni portada.')
      const detections: Detection[] = []
      let igdbFailed = false
      for (const g of report.data.games) {
        let hit: MetaCandidate | null = null
        if (ready && !igdbFailed) {
          onStep?.(`Buscando «${g.title || g.seen}» en IGDB`)
          try {
            const p = g.platform ?? platform ?? undefined
            hit = matchCandidate(await deps.igdb(g.title || g.seen, p), g.title || g.seen)
            if (!hit && g.seen && simple(g.seen) !== simple(g.title))
              hit = matchCandidate(await deps.igdb(g.seen, p), g.seen)
          } catch (err) {
            igdbFailed = true
            notes.push(`IGDB falló: ${err instanceof Error ? err.message : String(err)}`)
          }
        }
        detections.push({
          seen: g.seen,
          title: hit?.title ?? (g.title || g.seen),
          platform: g.platform,
          region: g.region,
          edition: g.edition || null,
          igdbId: hit?.igdbId ?? null,
          year: hit?.year ?? null,
          cover: hit?.cover ?? null,
          confidence: g.confidence,
          position: g.position,
          evidence: g.evidence,
          sources: httpsOnly(g.sources),
        })
      }
      return { jobId, detections, notes: notes.join(' '), usage, ms: Date.now() - started }
    },
  }
}
