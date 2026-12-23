import { describe, expect, it } from 'vitest'
import {
  BOX_FORMATS,
  IPC_CHANNELS,
  IPC_CHANNEL_NAMES,
  ItemInputSchema,
  sigilKey,
  similarSigil,
  ItemQuerySchema,
  PLATFORMS,
  defaultBoxFormat,
  formatRegistry,
  ipcContract,
  resolveBoxSize,
  sortTitle,
} from './index'

describe('formatos de caja', () => {
  it('cada plataforma con caja estándar tiene formato por defecto', () => {
    for (const id of ['ps2', 'ps5', 'switch', 'gc', 'n64', 'ps1', 'psp'] as const) {
      expect(defaultBoxFormat(id), id).toBeDefined()
    }
    expect(defaultBoxFormat('ps2')?.heightMm).toBe(190)
    expect(defaultBoxFormat('switch')?.spineMm).toBe(11)
    expect(defaultBoxFormat('ps5')?.spineMm).toBe(defaultBoxFormat('ps4')?.spineMm)
  })

  it('ninguna caja es más profunda que una balda de String Pocket (150 mm)', () => {
    for (const f of BOX_FORMATS) expect(f.widthMm, f.id).toBeLessThanOrEqual(150)
  })

  it('ninguna plataforma aparece en dos formatos', () => {
    const seen = new Set<string>()
    for (const f of BOX_FORMATS)
      for (const p of f.platforms) {
        expect(seen.has(p), p).toBe(false)
        seen.add(p)
      }
  })

  it('las medidas del ejemplar mandan sobre las del formato', () => {
    const f = defaultBoxFormat('ps2')
    expect(resolveBoxSize({ spineMm: 24 }, f)).toEqual({ widthMm: 135, heightMm: 190, spineMm: 24 })
    expect(resolveBoxSize({}, undefined)).toBeUndefined()
  })
})

describe('dominio', () => {
  it('número de registro', () => {
    expect(formatRegistry(42)).toBe('GRM-0042')
    expect(formatRegistry(12345)).toBe('GRM-12345')
    expect(() => formatRegistry(0)).toThrow()
  })

  it('título para ordenar sin artículo', () => {
    expect(sortTitle('The Last of Us')).toBe('last of us')
    expect(sortTitle('La Abadía del Crimen')).toBe('abadía del crimen')
    expect(sortTitle('ICO')).toBe('ico')
  })

  it('las sagas se ordenan por su número, también en romanos', () => {
    const sagas = [
      [
        'Dark Souls',
        'Dark Souls: Remastered',
        'Dark Souls II: Scholar of the First Sin',
        'Dark Souls III',
      ],
      [
        'Final Fantasy I-VI Collection',
        'Final Fantasy VII',
        'Final Fantasy VIII',
        'Final Fantasy IX',
        'Final Fantasy X',
      ],
      [
        'Metal Gear Solid',
        'Metal Gear Solid 2: Substance',
        'Metal Gear Solid 4',
        'Metal Gear Solid V',
      ],
      ['The Last of Us', 'The Last of Us Part I', 'The Last of Us Part II Remastered'],
      ['Death Stranding', "Death Stranding: Director's Cut", 'Death Stranding 2: On the Beach'],
      ['Street Fighter 2', 'Street Fighter 10'],
    ]
    for (const saga of sagas) {
      const sorted = saga.toReversed().sort((a, b) => (sortTitle(a) < sortTitle(b) ? -1 : 1))
      expect(sorted).toEqual(saga)
    }
    // Una palabra que empieza el título o parece romana no se toca.
    expect(sortTitle('XIII')).toBe('xiii')
    expect(sortTitle('Mix')).toBe('mix')
  })

  it('ids de plataforma únicos', () => {
    expect(new Set(PLATFORMS.map((p) => p.id)).size).toBe(PLATFORMS.length)
  })

  it('la consulta de ejemplares valida y pone orden por defecto', () => {
    expect(ItemQuerySchema.parse({})).toEqual({ sort: 'platform', desc: false, sigilMode: 'all' })
    expect(() => ItemQuerySchema.parse({ platforms: ['atari-jaguar'] })).toThrow()
  })
})

describe('contrato IPC', () => {
  it('la lista ligera de canales coincide con el contrato', () => {
    expect([...IPC_CHANNEL_NAMES].sort()).toEqual([...IPC_CHANNELS].sort())
  })

  it('declara entrada y salida en cada canal', () => {
    expect(IPC_CHANNELS.length).toBeGreaterThan(0)
    for (const c of IPC_CHANNELS) {
      expect(ipcContract[c].input).toBeDefined()
      expect(ipcContract[c].output).toBeDefined()
    }
  })
})

describe('esquema de ejemplar', () => {
  it('rellena valores por defecto y normaliza textos', () => {
    const d = ItemInputSchema.parse({
      title: ' ICO ',
      platform: 'ps2',
      edition: '  ',
      genres: ['A', 'A'],
    })
    expect(d).toMatchObject({ title: 'ICO', edition: null, status: 'backlog', genres: ['A'] })
  })
  it('rechaza fechas y valoraciones imposibles', () => {
    const ok = { title: 'ICO', platform: 'ps2' }
    expect(ItemInputSchema.safeParse({ ...ok, releaseDate: '2001-11-31' }).success).toBe(true)
    expect(ItemInputSchema.safeParse({ ...ok, releaseDate: '2001-00' }).success).toBe(false)
    expect(ItemInputSchema.safeParse({ ...ok, personalRating: 0 }).success).toBe(false)
    expect(ItemInputSchema.safeParse({ ...ok, platform: 'amiga-cd64' }).success).toBe(false)
  })
  it('los sigils se comparan sin mayúsculas ni acentos (la ñ sí cuenta) y no se repiten', () => {
    const ok = { title: 'ICO', platform: 'ps2' }
    expect(sigilKey('  Fantasía   Épica ')).toBe('fantasia epica')
    expect(sigilKey('Año')).not.toBe(sigilKey('Ano'))
    const have = ['Survival horror', 'Terror', 'Ciencia ficción', 'Metroidvania', 'Rol', 'Acción']
    expect(similarSigil('survival-horror', have)).toBe('Survival horror')
    expect(similarSigil('Horror', have)).toBe('Terror')
    expect(similarSigil('Sci-fi', have)).toBe('Ciencia ficción')
    expect(similarSigil('Metroidvanias', have)).toBe('Metroidvania')
    expect(similarSigil('Metroidvaina', have)).toBe('Metroidvania')
    expect(similarSigil('RPG', have)).toBe('Rol')
    expect(similarSigil('Ficción', have)).toBeUndefined()
    expect(similarSigil('Sigilo', have)).toBeUndefined()
    const d = ItemInputSchema.parse({ ...ok, sigils: ['Joya', ' joya ', 'Noche', 'JÓYA'] })
    expect(d.sigils).toEqual(['Joya', 'Noche'])
    expect(ItemInputSchema.safeParse({ ...ok, sigils: ['  '] }).success).toBe(false)
  })
})
