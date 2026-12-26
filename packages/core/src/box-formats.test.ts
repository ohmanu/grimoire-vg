import { describe, expect, it } from 'vitest'
import { boxFormat, calibratedFormat, defaultBoxFormat } from './box-formats'

describe('medidas de las cajas', () => {
  it('la caja de DS y 3DS es más ancha que alta', () => {
    for (const id of ['ds', '3ds'] as const) {
      const f = defaultBoxFormat(id)!
      expect(f.widthMm / f.heightMm).toBeCloseTo(1.1, 1)
    }
  })

  it('las medidas calibradas sustituyen a las de referencia solo en su formato', () => {
    const own = { ds: { widthMm: 136, heightMm: 124, spineMm: 15 } }
    expect(calibratedFormat(boxFormat('ds'), own)).toMatchObject({ id: 'ds', ...own.ds })
    expect(calibratedFormat(boxFormat('dvd'), own)).toBe(boxFormat('dvd'))
    expect(calibratedFormat(boxFormat('dvd'), undefined)).toBe(boxFormat('dvd'))
    expect(calibratedFormat(undefined, own)).toBeUndefined()
  })
})
