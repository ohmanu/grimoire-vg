import { describe, expect, it } from 'vitest'
import { SIGIL_GLYPH_KEYS } from '@grimoire/core'
import { SIGIL_GLYPHS } from './Sigil'

describe('glifos de sigil', () => {
  it('cada clave del dominio tiene dibujo y no sobra ninguno', () => {
    expect(Object.keys(SIGIL_GLYPHS).sort()).toEqual([...SIGIL_GLYPH_KEYS].sort())
  })
})
