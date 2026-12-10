import { mkdtempSync, readdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { OracleReplySchema, type OracleChange } from '@grimoire/core'
import { getItem, listItems, listSigils, openDatabase, seedSample } from '@grimoire/db'
import type { Runner } from '../scribe/claude-code'
import { applyChanges, collectionSnapshot, itemRefs, previewChanges } from './changes'
import { buildPrompt, createOracle } from './oracle'

function setup() {
  const db = openDatabase({ file: ':memory:' })
  seedSample(db)
  const items = listItems(db, { sort: 'registry' })
  return { db, items }
}

const change = (c: Partial<OracleChange>): OracleChange => ({
  action: 'set_field',
  itemIds: [],
  sigil: null,
  field: null,
  value: null,
  ...c,
})

const result = (structured: unknown) =>
  JSON.stringify({
    type: 'result',
    subtype: 'success',
    is_error: false,
    result: '',
    structured_output: structured,
    modelUsage: { 'claude-opus-5-5': { inputTokens: 5, outputTokens: 50 } },
  })

describe('cambios del Oráculo', () => {
  it('la copia de la colección tiene una línea por ejemplar, sin campos vacíos', () => {
    const { db, items } = setup()
    const snap = collectionSnapshot(db)
    const lines = snap.items.trim().split('\n')
    expect(snap.count).toBe(items.length)
    expect(lines).toHaveLength(items.length)
    const first = JSON.parse(lines[0]!) as Record<string, unknown>
    expect(first).toMatchObject({ id: items[0]!.id, registro: 'GRM-0001' })
    expect(Object.values(first)).not.toContain(null)
  })

  it('previsualiza sin tocar nada y aplica solo lo que cambia', () => {
    const { db, items } = setup()
    const [a, b] = items
    const changes = [
      change({ field: 'personalRating', value: 9, itemIds: [a!.id, b!.id, 99999] }),
      change({
        action: 'add_sigil',
        sigil: 'Favoritos del Oráculo',
        itemIds: [a!.id],
      }),
    ]
    const steps = previewChanges(db, changes)
    expect(steps[0]!.rows.map((r) => r.id)).toEqual(
      [a, b].filter((x) => x!.personalRating !== 9).map((x) => x!.id),
    )
    expect(steps[0]!.skipped).toBe(3 - steps[0]!.rows.length)
    expect(steps[1]).toMatchObject({
      newSigil: true,
      rows: [{ id: a!.id, after: 'Favoritos del Oráculo' }],
    })
    // Nada ha cambiado todavía.
    expect(listSigils(db).some((s) => s.name === 'Favoritos del Oráculo')).toBe(false)

    expect(applyChanges(db, changes)).toBe(steps[0]!.rows.length || 1)
    const s = listSigils(db).find((x) => x.name === 'Favoritos del Oráculo')!
    expect(s).toMatchObject({ count: 1 })
    expect(getItem(db, a!.id)).toMatchObject({ personalRating: 9 })
    expect(getItem(db, a!.id)!.sigils).toContain('Favoritos del Oráculo')
    // El resto de la ficha sigue igual.
    expect(getItem(db, a!.id)!.title).toBe(a!.title)
    // Aplicarlo otra vez no cambia nada.
    expect(applyChanges(db, changes)).toBe(0)
  })

  it('el platino solo se apunta donde hay trofeos y los valores se validan', () => {
    const { db, items } = setup()
    const ps2 = items.find((i) => i.platform === 'ps2')!
    const step = previewChanges(db, [
      change({ field: 'status', value: 'platinum', itemIds: [ps2.id] }),
    ])
    expect(step[0]!.rows).toEqual([])
    expect(() =>
      previewChanges(db, [change({ field: 'status', value: 'regular', itemIds: [ps2.id] })]),
    ).toThrow(/no vale/)
    expect(() =>
      previewChanges(db, [change({ action: 'remove_sigil', itemIds: [ps2.id] })]),
    ).toThrow(/sigil/)
    // Un sigil que ya existe dicho de otra forma no se crea otra vez: se usa el que hay.
    const known = listSigils(db)[0]!.name
    const steps = previewChanges(db, [
      change({ action: 'add_sigil', sigil: `${known.toUpperCase()}S`, itemIds: [ps2.id] }),
    ])
    expect(steps[0]!).toMatchObject({ newSigil: false, change: { sigil: known } })
    expect(itemRefs(db, [ps2.id, ps2.id, 99999])).toEqual([
      { id: ps2.id, registry: ps2.registry, title: ps2.title, platform: 'ps2' },
    ])
  })
})

describe('Oráculo', () => {
  it('lee la copia en una carpeta vacía, responde y prepara la vista previa', async () => {
    const { db, items } = setup()
    const work = mkdtempSync(join(tmpdir(), 'oracle-'))
    const seen: { args: string[]; files: string[]; stdin: string; jsonl: string }[] = []
    const run: Runner = async (o) => {
      seen.push({
        args: o.args,
        files: readdirSync(o.cwd).sort(),
        stdin: o.stdin ?? '',
        jsonl: readFileSync(join(o.cwd, 'coleccion.jsonl'), 'utf8'),
      })
      return {
        code: 0,
        stderr: '',
        lines: [
          result({
            answer: 'Tienes dos. Te propongo ponerles el sigil Zelda.',
            itemIds: [items[0]!.id, items[1]!.id, 424242],
            changes: [
              {
                action: 'add_sigil',
                itemIds: [items[0]!.id],
                sigil: 'Zelda',
                field: null,
                value: null,
              },
              {
                action: 'set_field',
                itemIds: [items[1]!.id],
                sigil: null,
                field: 'condition',
                value: 'roto',
              },
              { action: 'borrar' },
            ],
          }),
        ],
      }
    }
    const oracle = createOracle({
      run,
      workDir: work,
      snapshot: () => collectionSnapshot(db),
      refs: (ids) => itemRefs(db, ids),
      preview: (c) => previewChanges(db, c),
    })
    const r = OracleReplySchema.parse(
      await oracle.ask({
        jobId: 'orc-1',
        question: '¿Cuántos Zelda tengo?',
        history: [
          { role: 'user', text: 'Hola' },
          { role: 'oracle', text: 'Dime.' },
        ],
      }),
    )
    expect(seen[0]!.files).toEqual(['coleccion.jsonl', 'resumen.txt', 'sigils.json'])
    expect(seen[0]!.jsonl.trim().split('\n')).toHaveLength(items.length)
    const tools = seen[0]!.args[seen[0]!.args.indexOf('--tools') + 1]
    expect(tools).toBe('Read,Grep,Glob')
    expect(seen[0]!.stdin).toContain('Oráculo: Dime.')
    expect(r.items.map((i) => i.id)).toEqual([items[0]!.id, items[1]!.id])
    expect(r.steps).toHaveLength(1)
    expect(r.steps[0]).toMatchObject({ newSigil: true, change: { sigil: 'Zelda' } })
    expect(r.answer).toMatch(/No se pudo preparar todo/)
    expect(readdirSync(work)).toEqual([])
    // Preguntar no cambia la colección.
    expect(listSigils(db).some((s) => s.name === 'Zelda')).toBe(false)
  })

  it('recorta la conversación larga', () => {
    const history = Array.from({ length: 20 }, (_, i) => ({ role: 'user' as const, text: `m${i}` }))
    const p = buildPrompt('¿Y ahora?', history)
    expect(p).not.toContain('m9\n')
    expect(p).toContain('m19')
    expect(p.endsWith('¿Y ahora?')).toBe(true)
  })
})
