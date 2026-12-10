import { describe, expect, it } from 'vitest'
import { PLATFORM_IDS } from './platforms'
import { IGDB_PLATFORM, parseProductTitle, platformFromIgdb, splitEdition } from './metadata'

describe('metadatos', () => {
  it('cada plataforma tiene su id de IGDB y se puede volver de él', () => {
    for (const p of PLATFORM_IDS) expect(platformFromIgdb(IGDB_PLATFORM[p])).toBe(p)
    expect(platformFromIgdb(99)).toBe('nes') // Famicom
  })

  it.each([
    ['Silent Hill 2 (PS2) PAL', 'Silent Hill 2', 'ps2'],
    [
      'Nintendo Switch - The Legend of Zelda: Tears of the Kingdom',
      'The Legend of Zelda: Tears of the Kingdom',
      'switch',
    ],
    ['Super Mario 64 (Nintendo 64)', 'Super Mario 64', 'n64'],
    ['Gran Turismo 7 PS5 Juego Nuevo Precintado', 'Gran Turismo 7', 'ps5'],
    ['Halo 3 Xbox 360 [Import UK]', 'Halo 3', 'x360'],
    ['Okami', 'Okami', null],
  ])('«%s» → %s', (product, query, platform) => {
    expect(parseProductTitle(product)).toEqual({ query, platform })
  })
})

describe('splitEdition', () => {
  it.each([
    ['Persona 5 Royal: Launch Edition', 'Persona 5 Royal', 'Launch Edition'],
    ['Elden Ring - Launch Edition', 'Elden Ring', 'Launch Edition'],
    ['Silent Hill: Townfall (Day One Edition)', 'Silent Hill: Townfall', 'Day One Edition'],
    ['Metal Gear Solid: Snake Eater', 'Metal Gear Solid: Snake Eater', null],
    ['Final Fantasy VII', 'Final Fantasy VII', null],
    ['Uncharted: The Nathan Drake Collection', 'Uncharted: The Nathan Drake Collection', null],
  ])('«%s»', (input, title, edition) => {
    expect(splitEdition(input)).toEqual({ title, edition })
  })
})
