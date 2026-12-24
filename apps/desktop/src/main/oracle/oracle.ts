import { mkdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { z } from 'zod'
import {
  COMPLETENESS,
  CONDITIONS,
  DomainError,
  MARKETS,
  OracleChangeSchema,
  PLATFORMS,
  PLAY_STATUS,
  type OracleChange,
  type OracleItemRef,
  type OracleReply,
  type OracleStep,
  type OracleTurn,
} from '@grimoire/core'
import { askClaude, type Runner } from '../scribe/claude-code'

export interface OracleInput {
  jobId: string
  question: string
  history: readonly OracleTurn[]
  signal?: AbortSignal | undefined
  onStep?: ((step: string) => void) | undefined
}

export interface Oracle {
  ask(input: OracleInput): Promise<OracleReply>
}

export interface OracleDeps {
  run: Runner
  /** Carpeta donde se crea una subcarpeta vacía por pregunta. */
  workDir: string
  snapshot(): { items: string; sigils: string; count: number }
  refs(ids: readonly number[]): OracleItemRef[]
  preview(changes: readonly OracleChange[]): OracleStep[]
}

const SYSTEM = `Eres el Oráculo de Grimoire.vg, el catálogo de la colección de videojuegos físicos de una persona.
Respondes a sus preguntas sobre su colección y preparas los cambios que te pida.

En la carpeta de trabajo tienes:
- coleccion.jsonl: un ejemplar por línea (JSON). Campos: id (número interno), registro (GRM-0042), titulo,
  plataforma, region, market (versión por país), edicion (si falta, la regular), año, generos, desarrolla, edita, status, completeness, condition,
  personalRating (1-10), playtimeH (horas), sigils (etiquetas), comprado, precio (lo que costó), valor_eur (lo que vale hoy, según la última tasación), acquiredFrom (dónde se compró),
  notes, imagenes (caras que tiene: front, back, spine…), añadido. Los campos vacíos no aparecen.
- sigils.json: las etiquetas («sigils») que existen y cuántos ejemplares las llevan.
- resumen.txt: cuántos ejemplares hay.

Valores:
- plataforma: ${PLATFORMS.map((p) => `${p.id} (${p.name})`).join(', ')}.
- status (partida): ${PLAY_STATUS.join(', ')} = pendiente, jugando, terminado, completado, trofeo platino (solo PS3/PS4/PS5), abandonado, aparcado.
- completeness: ${COMPLETENESS.join(', ')} = precintado, completo, caja y juego, solo juego, código digital.
- condition: ${CONDITIONS.join(', ')} = como nuevo, muy bueno, bueno, aceptable, gastado.
- market (versión por país; la región sale de ella): ${MARKETS.map((m) => `${m.id} (${m.name})`).join(', ')}.

Cómo trabajar:
1. Lee resumen.txt. Si la colección es pequeña, lee coleccion.jsonl entera con Read; si es grande, búscala
   con Grep (por ejemplo "plataforma":"ps2"). Cuenta con cuidado: la respuesta tiene que salir de los datos.
2. Responde en "answer", en español, breve y directo, como quien conoce bien la colección. Puedes usar listas
   con guiones y **negritas**; nada más de Markdown (ni tablas ni títulos). No menciones ids, nombres de
   campos ni claves internas (backlog, cib…): di «pendiente», «completo»… Nombra los juegos por su título (y plataforma si hace falta), no por su id.
3. En "itemIds" pon los ids de los ejemplares de los que hablas (los que cumplen la consulta), para que la app
   los enseñe. Si son más de 200, pon los 200 primeros y dilo.
4. Si te pide cambiar algo, prepara los cambios en "changes" y en "answer" explica lo que propones: la app le
   enseñará la diferencia y solo se aplicará si la acepta. Nunca digas que ya está hecho.
   - add_sigil / remove_sigil: "sigil" con el nombre (los sigils son etiquetas libres; si no existe,
     add_sigil lo crea). Antes de crear uno, mira sigils.json: si alguno dice lo mismo aunque sea con
     otras palabras, en inglés, en plural o más general («Terror» para «Horror»), usa ese con su nombre
     exacto. Los nuevos, en español, de 1 a 3 palabras, con mayúscula inicial y que sirvan para agrupar
     varios juegos.
   - set_field: "field" y "value" con uno de los valores de arriba (personalRating y playtimeH, números;
     notes, edition y acquiredFrom, texto; null para vaciar).
   Rellena siempre todas las claves de cada cambio, con null las que no apliquen.
5. Si no te pide cambios, "changes" va vacío.

Límites: no puedes borrar ejemplares, darlos de alta, cambiar títulos o plataformas, ni mover juegos de balda
(la estantería se ordena sola según el orden elegido en la app). Si te lo piden, explica qué pueden hacer en
la app. Si una pregunta no se puede responder con los datos, dilo en vez de inventar. Usa tu conocimiento
general de videojuegos cuando ayude (sagas, géneros, compañías), pero lo que tiene la colección sale de los datos.`

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['answer', 'itemIds', 'changes'],
  properties: {
    answer: { type: 'string' },
    itemIds: { type: 'array', items: { type: 'integer' } },
    changes: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['action', 'itemIds', 'sigil', 'field', 'value'],
        properties: {
          action: { type: 'string', enum: ['add_sigil', 'remove_sigil', 'set_field'] },
          itemIds: { type: 'array', items: { type: 'integer' } },
          sigil: { type: ['string', 'null'] },
          field: {
            type: ['string', 'null'],
            enum: [
              'status',
              'completeness',
              'condition',
              'personalRating',
              'market',
              'edition',
              'playtimeH',
              'acquiredFrom',
              'notes',
              null,
            ],
          },
          value: { type: ['string', 'number', 'null'] },
        },
      },
    },
  },
} as const

const Output = z.object({
  answer: z.string(),
  itemIds: z.array(z.number()).default([]),
  changes: z.array(z.unknown()).default([]),
})

/** El texto que recibe Claude: la conversación anterior (recortada) y la pregunta nueva. */
export function buildPrompt(question: string, history: readonly OracleTurn[]): string {
  const past = history
    .slice(-10)
    .map((t) => `${t.role === 'user' ? 'Coleccionista' : 'Oráculo'}: ${t.text.slice(0, 2000)}`)
  return [
    past.length && `Conversación hasta ahora:\n${past.join('\n\n')}\n`,
    `Pregunta nueva:\n${question}`,
  ]
    .filter(Boolean)
    .join('\n')
}

export function createOracle(deps: OracleDeps): Oracle {
  return {
    async ask({ jobId, question, history, signal, onStep }) {
      const started = Date.now()
      const dir = join(deps.workDir, jobId)
      await mkdir(dir, { recursive: true })
      const snap = deps.snapshot()
      await writeFile(join(dir, 'coleccion.jsonl'), snap.items, 'utf8')
      await writeFile(join(dir, 'sigils.json'), snap.sigils, 'utf8')
      await writeFile(
        join(dir, 'resumen.txt'),
        `${snap.count} ejemplares. Hoy es ${new Date().toISOString().slice(0, 10)}.\n`,
        'utf8',
      )
      onStep?.('Abriendo Claude Code')
      let asked: Awaited<ReturnType<typeof askClaude>>
      try {
        asked = await askClaude({
          run: deps.run,
          cwd: dir,
          prompt: buildPrompt(question, history),
          system: SYSTEM,
          schema: SCHEMA,
          tools: ['Read', 'Grep', 'Glob'],
          effort: 'medium',
          timeoutMs: 5 * 60_000,
          signal,
          onStep,
          readStep: 'Leyendo tu colección',
        })
      } finally {
        await rm(dir, { recursive: true, force: true }).catch(() => undefined)
      }
      const out = Output.safeParse(asked.output)
      if (!out.success)
        throw new DomainError('unavailable', 'Claude Code no respondió en el formato pedido.')

      // Cada cambio se valida y se previsualiza por separado: uno malo no tumba los demás.
      const problems: string[] = []
      const steps: OracleStep[] = []
      for (const raw of out.data.changes.slice(0, 20)) {
        const c = OracleChangeSchema.safeParse(raw)
        if (!c.success) {
          problems.push('un cambio venía mal formado')
          continue
        }
        try {
          const [step] = deps.preview([c.data])
          if (step) steps.push(step)
        } catch (err) {
          problems.push(err instanceof Error ? err.message : String(err))
        }
      }
      const answer = problems.length
        ? `${out.data.answer}\n\n(No se pudo preparar todo: ${problems.join('; ')}.)`
        : out.data.answer
      return {
        jobId,
        answer,
        items: deps.refs(out.data.itemIds.filter((n) => Number.isInteger(n) && n > 0)),
        steps,
        usage: asked.usage,
        ms: Date.now() - started,
      }
    },
  }
}
