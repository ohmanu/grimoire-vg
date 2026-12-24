import { describe, expect, it } from 'vitest'
import { PLATFORMS } from './platforms'
import {
  CASE_COLORS,
  PLATFORM_BOXES,
  boxGuide,
  boxVariant,
  caseFormat,
  casePlastic,
  spineStyle,
} from './box-styles'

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
    expect(PLATFORM_BOXES.switch.case).toBe(CASE_COLORS.clear.color)
    expect(PLATFORM_BOXES.switch2.case).toBe(CASE_COLORS.red.color)
  })

  it('plástico: azul en PS2, PS4 y PS5; la PS2 puede llevar uno especial', () => {
    for (const p of ['ps2', 'ps4', 'ps5'] as const)
      expect(casePlastic(p, null)).toBe(CASE_COLORS.blue.color)
    expect(casePlastic('ps2', 'red')).toBe(CASE_COLORS.red.color)
    expect(casePlastic('ps2', 'black')).toBe(CASE_COLORS.black.color)
    expect(casePlastic('ps2', 'clear')).toBe(CASE_COLORS.clear.color)
    // Un plástico que la plataforma no tiene no cuenta.
    expect(casePlastic('ps4', 'red')).toBe(CASE_COLORS.blue.color)
  })

  it('la guía para los agentes nombra todas las plataformas', () => {
    const g = boxGuide()
    for (const p of PLATFORMS) expect(g).toContain(`(${p.id})`)
    expect(g).toContain('Platinum')
  })
})

describe('caja normal o doble de PS1', () => {
  it('lo decide el lomo, no el número de discos', () => {
    // Metal Gear Solid: caja doble.
    expect(caseFormat('ps1', 'jewel', true)).toBe('jewel-double')
    expect(caseFormat('ps1', null, true)).toBe('jewel-double')
    // Resident Evil 2: 2 discos en la caja normal; si estaba en la doble, vuelve a la normal.
    expect(caseFormat('ps1', 'jewel-double', false)).toBe('jewel')
    expect(caseFormat('ps1', 'jewel', false)).toBeNull()
  })
  it('sin dato, en otras plataformas o con un formato elegido a mano, no cambia', () => {
    expect(caseFormat('ps1', 'jewel', null)).toBeNull()
    expect(caseFormat('ps2', 'dvd', true)).toBeNull()
    expect(caseFormat('ps1', 'clamshell', true)).toBeNull()
  })
  it('la caja doble lleva la franja negra de 7 mm y la guía lo explica', () => {
    expect(PLATFORM_BOXES.ps1.multiDisc?.hingeMm).toBe(7)
    expect(boxGuide()).toMatch(/logotipo de PlayStation arriba/)
  })
})
