import { mkdtempSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import {
  addValuation,
  createItem,
  getItem,
  listItems,
  listValuations,
  openDatabase,
  priceBasis,
} from '@grimoire/db'
import { createAppraiser, describeItem, toAppraisal } from './appraiser'
import { createRates, parseRates, toEuroCents } from './rates'

const XML = `<Cube time='2026-12-18'><Cube currency='USD' rate='1.0704'/><Cube currency='GBP' rate='0.85'/></Cube>`
const rates = parseRates(XML)
const row = (id: number, more: object = {}) => ({
  id,
  currency: 'USD',
  low: 53.52,
  value: 107.04,
  high: 160.56,
  basis: 'sold',
  confidence: 'high',
  note: 'Ventas de este año.',
  sources: [{ title: 'PriceCharting', url: 'https://www.pricecharting.com/game/41250' }],
  ...more,
})

describe('cambio a euros', () => {
  it('lee el cambio del BCE y convierte a céntimos de euro', () => {
    expect(rates).toEqual({ EUR: 1, USD: 1.0704, GBP: 0.85 })
    expect(toEuroCents(107.04, 'usd', rates)).toBe(10000)
    expect(toEuroCents(4.5, 'EUR', rates)).toBe(450)
    expect(toEuroCents(10, 'XXX', rates)).toBeNull()
  })

  it('se pide una vez al día y, si falla, vale el último', async () => {
    let now = 0
    const fetch = vi.fn(async () => new Response(XML))
    const get = createRates(fetch as unknown as typeof globalThis.fetch, () => now)
    await get()
    await get()
    expect(fetch).toHaveBeenCalledTimes(1)
    now = 2 * 24 * 60 * 60 * 1000
    fetch.mockRejectedValueOnce(new Error('sin red'))
    expect((await get())['USD']).toBe(1.0704)
    const none = createRates((async () => {
      throw new Error('sin red')
    }) as unknown as typeof globalThis.fetch)
    await expect(none()).rejects.toThrow(/cambio del euro/)
  })
})

describe('tasaciones de Claude', () => {
  it('pasa a euros, ordena la horquilla y desconfía de los precios pedidos', () => {
    expect(toAppraisal(row(1), rates)).toMatchObject({
      valueCents: 10000,
      lowCents: 5000,
      highCents: 15000,
      confidence: 'high',
    })
    expect(toAppraisal(row(1, { low: 200, high: null }), rates)).toMatchObject({
      lowCents: 10000,
      highCents: 18700,
    })
    expect(toAppraisal(row(1, { basis: 'asking' }), rates)?.confidence).toBe('low')
  })

  it('sin fuente, sin cifra o con una moneda desconocida no hay precio', () => {
    for (const more of [{ sources: [] }, { value: null }, { value: 0 }, { currency: 'XXX' }])
      expect(toAppraisal(row(1, more), rates)?.valueCents).toBeNull()
    expect(
      toAppraisal(row(1, { sources: [{ title: 'x', url: 'javascript:alert(1)' }] }), rates),
    ).toMatchObject({ valueCents: null, sources: [] })
    expect(toAppraisal({ id: 1 }, rates)).toBeNull()
  })

  it('pregunta con versión, edición, completitud y estado, y guarda solo lo que se pidió', async () => {
    const db = openDatabase({ file: ':memory:' })
    const a = createItem(db, { title: 'Haunting Ground', platform: 'ps2' })
    const b = createItem(db, {
      title: 'Silent Hill 2',
      platform: 'ps2',
      market: 'pal-uk',
      edition: 'Platinum',
      completeness: 'loose',
      condition: 'good',
    })
    expect(describeItem(getItem(db, a)!)).toMatch(
      /versión PAL España · edición regular · completo .* · estado como nuevo/,
    )
    expect(describeItem(getItem(db, b)!)).toMatch(
      /versión PAL Reino Unido e Irlanda · edición «Platinum» · solo el disco .* · estado bueno/,
    )
    const workDir = mkdtempSync(join(tmpdir(), 'tasador-'))
    const run = vi.fn(async (_o: { args: string[]; stdin?: string }) => ({
      code: 0,
      stderr: '',
      lines: [
        JSON.stringify({
          type: 'result',
          subtype: 'success',
          structured_output: {
            items: [row(a), row(a, { value: 1 }), row(b, { value: null }), row(999)],
          },
        }),
      ],
    }))
    const appraiser = createAppraiser({
      run,
      workDir,
      rates: async () => rates,
      item: (id) => getItem(db, id),
      save: (v, item) =>
        addValuation(db, { ...v, basis: priceBasis({ ...item, market: item.market ?? null }) }),
    })
    const r = await appraiser.appraise({ jobId: 'val-1', itemIds: [a, b] })
    expect(r).toMatchObject({ priced: [a], unpriced: [b] })
    expect(run.mock.calls[0]![0].stdin).toContain('Haunting Ground')
    expect(listValuations(db, a)).toHaveLength(1)
    const value = listItems(db).find((i) => i.id === a)!.value
    expect(value).toMatchObject({ cents: 10000, stale: false, manual: false })
    expect(readdirSync(workDir)).toEqual([])
  })
})
