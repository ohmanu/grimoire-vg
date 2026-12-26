import { describe, expect, it } from 'vitest'
import { valueByDay, type ValuePoint } from './prices'

const point = (
  id: number,
  itemId: number,
  cents: number | null,
  day: number,
  manual = false,
): ValuePoint => ({ id, itemId, cents, manual, at: new Date(2026, 11, day, 12).toISOString() })
const all = new Set([1, 2])

describe('valor en el tiempo', () => {
  it('suma lo último de cada ejemplar al acabar cada día, y sigue hasta hoy', () => {
    const points = [
      point(1, 1, 1000, 1),
      point(2, 2, 5000, 1),
      point(3, 1, 1500, 1),
      point(4, 2, 4000, 5),
    ]
    expect(valueByDay(points, all, '2026-12-09')).toEqual([
      { day: '2026-12-01', cents: 6500, count: 2 },
      { day: '2026-12-05', cents: 5500, count: 2 },
      { day: '2026-12-09', cents: 5500, count: 2 },
    ])
    expect(valueByDay(points, new Set([1]), '2026-12-01')).toEqual([
      { day: '2026-12-01', cents: 1500, count: 1 },
    ])
  })

  it('tu precio manda sobre las tasaciones posteriores, y «sin precio» deja de sumar', () => {
    const points = [
      point(1, 1, 1000, 1),
      point(2, 1, 9000, 2, true),
      point(3, 1, 1200, 3),
      point(4, 2, 500, 3),
      point(5, 2, null, 4),
    ]
    expect(valueByDay(points, all, '2026-12-04').map((d) => [d.cents, d.count])).toEqual([
      [1000, 1],
      [9000, 1],
      [9500, 2],
      [9000, 1],
    ])
  })

  it('sin tasaciones no hay nada que dibujar', () => {
    expect(valueByDay([], all, '2026-12-04')).toEqual([])
  })
})
