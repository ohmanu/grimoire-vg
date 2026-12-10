import { describe, expect, it } from 'vitest'
import { PLATFORMS } from './platforms'
import { PLATFORM_BOXES, boxGuide, boxVariant, spineStyle } from './box-styles'

describe('cajas por plataforma', () => {
  it('PS2: lomo blanco con franja negra arriba; el Platinum, banda y letras plateadas sobre negro', () => {
    const normal = spineStyle('ps2', null)
    expect(normal).toMatchObject({ body: '#f4f4f2', band: '#111111', ink: '#111111' })
    const plat = spineStyle('ps2', 'Platinum')
    expect(plat.body).toBe('#111111')
    expect(plat.band).toBe(plat.ink)
    expect(plat.band).not.toBe(normal.band)
    // También si la edición va en el título.
    expect(spineStyle('ps2', null, 'Gran Turismo 4 Platinum')).toEqual(plat)
  })

  it('el Platinum de PS1 es plateado con letras oscuras y los de varios discos van en caja doble', () => {
    expect(boxVariant('ps1', 'Platino')?.name).toBe('Platinum')
    expect(spineStyle('ps1', 'Platinum').ink).toBe('#141414')
    // El título de PS1 va siempre en mayúsculas y centrado, también en el Platinum.
    expect(spineStyle('ps1', 'Platinum')).toMatchObject({ upper: true, center: true })
    expect(PLATFORM_BOXES.ps1.multiDisc?.boxFormatId).toBe('jewel-double')
    expect(PLATFORM_BOXES.ps2.multiDisc).toBeUndefined()
  })

  it('Switch: lomo rojo entero en caja transparente; Switch 2, todo rojo', () => {
    expect(spineStyle('switch', null)).toMatchObject({ body: '#e60012', bandMm: 0 })
    expect(PLATFORM_BOXES.switch.case).toBe('transparent')
    expect(PLATFORM_BOXES.switch2.case).not.toBe('transparent')
  })

  it('la guía para los agentes nombra todas las plataformas', () => {
    const g = boxGuide()
    for (const p of PLATFORMS) expect(g).toContain(`(${p.id})`)
    expect(g).toContain('Platinum')
  })
})
