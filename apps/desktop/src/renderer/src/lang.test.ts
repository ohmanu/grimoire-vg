import { describe, expect, it } from 'vitest'
import { looksEnglish } from './lang'

describe('looksEnglish', () => {
  it('reconoce el resumen de IGDB en inglés', () => {
    expect(
      looksEnglish(
        'The sequel to the acclaimed horror game, in which James Sunderland returns to the town of Silent Hill to find his wife.',
      ),
    ).toBe(true)
  })
  it('no confunde un resumen en español', () => {
    expect(
      looksEnglish(
        'James Sunderland vuelve a Silent Hill tras recibir una carta de su mujer, muerta hace tres años. Un viaje por la culpa y la niebla.',
      ),
    ).toBe(false)
  })
  it('deja en paz los textos cortos o vacíos', () => {
    expect(looksEnglish('')).toBe(false)
    expect(looksEnglish('Metal Gear Solid')).toBe(false)
  })
})
