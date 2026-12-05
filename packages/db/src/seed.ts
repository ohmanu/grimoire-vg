import type { PlatformId, PlayStatus } from '@grimoire/core'
import type { GrimoireDb } from './client'
import { createItem, statsSummary } from './repo'
import { sigils } from './schema'

/** Sigils iniciales. glyph es la clave del glifo SVG en @grimoire/ui. */
export const DEFAULT_SIGILS = [
  { name: 'Joya', glyph: 'star', color: '#6B4A33' },
  { name: 'Noche', glyph: 'moon', color: '#3D3A4A' },
  { name: 'Coleccionista', glyph: 'diamond', color: '#8A6D3B' },
  { name: 'Pendiente', glyph: 'eye', color: '#7F8C79' },
  { name: 'Jugando', glyph: 'flame', color: '#B4532A' },
] as const

type SigilName = (typeof DEFAULT_SIGILS)[number]['name']
type SampleRow = [
  title: string,
  platform: PlatformId,
  year: number,
  sigils?: SigilName[],
  status?: PlayStatus,
]

/** Colección de ejemplo (la misma de la propuesta de marca). Solo para desarrollo. */
export const SAMPLE_COLLECTION: SampleRow[] = [
  ['Silent Hill 3', 'ps2', 2003, ['Noche', 'Joya'], 'finished'],
  ['Silent Hill 2', 'ps2', 2001, ['Noche', 'Joya'], 'finished'],
  ['Shadow of the Colossus', 'ps2', 2005, ['Joya'], 'finished'],
  ['ICO', 'ps2', 2001, ['Joya'], 'finished'],
  ['Okami', 'ps2', 2006, ['Pendiente']],
  ['Final Fantasy X', 'ps2', 2001],
  ['Kingdom Hearts', 'ps2', 2002],
  ['Metal Gear Solid 3', 'ps2', 2004, ['Joya'], 'completed'],
  ['Ratchet & Clank', 'ps2', 2002],
  ['Rule of Rose', 'ps2', 2006, ['Noche', 'Coleccionista']],
  ['Fatal Frame II', 'ps2', 2003, ['Noche']],
  ['Persona 4', 'ps2', 2008],
  ['Resident Evil 2', 'ps1', 1998, ['Noche'], 'finished'],
  ['Final Fantasy VII', 'ps1', 1997, ['Coleccionista'], 'finished'],
  ['Castlevania: Symphony of the Night', 'ps1', 1997, ['Joya'], 'completed'],
  ['Silent Hill', 'ps1', 1999, ['Noche'], 'finished'],
  ['Metal Gear Solid', 'ps1', 1998],
  ["Demon's Souls", 'ps3', 2009, ['Noche']],
  ['The Last of Us', 'ps3', 2013],
  ['Journey', 'ps3', 2012, ['Joya'], 'finished'],
  ['Bloodborne', 'ps4', 2015, ['Noche', 'Joya'], 'completed'],
  ['Persona 5', 'ps4', 2017, ['Pendiente']],
  ['Death Stranding', 'ps4', 2019, ['Pendiente']],
  ['Elden Ring', 'ps5', 2022, ['Joya'], 'finished'],
  ['Astro Bot', 'ps5', 2024, ['Jugando'], 'playing'],
  ['Silent Hill 2 Remake', 'ps5', 2024, ['Noche']],
  ['Returnal', 'ps5', 2021, ['Pendiente']],
  ['Zelda: Breath of the Wild', 'switch', 2017, ['Joya'], 'finished'],
  ['Zelda: Tears of the Kingdom', 'switch', 2023],
  ['Hollow Knight', 'switch', 2018, ['Coleccionista']],
  ['Metroid Dread', 'switch', 2021],
  ['Hades', 'switch', 2020, ['Joya'], 'finished'],
  ['Animal Crossing', 'switch', 2020],
  ['Super Mario Odyssey', 'switch', 2017],
  ['Xenoblade Chronicles 3', 'switch', 2022, ['Pendiente']],
  ['Metroid Prime', 'gc', 2002, ['Joya'], 'finished'],
  ['Zelda: The Wind Waker', 'gc', 2003],
  ['Eternal Darkness', 'gc', 2002, ['Noche']],
  ['Resident Evil 4', 'gc', 2005, ['Noche'], 'finished'],
  ['Pikmin', 'gc', 2001],
  ['Super Mario Galaxy', 'wii', 2007, ['Joya'], 'finished'],
  ['Xenoblade Chronicles', 'wii', 2011, ['Jugando'], 'playing'],
  ['Alan Wake', 'x360', 2010, ['Noche']],
  ['Mass Effect 2', 'x360', 2010, ['Pendiente']],
  ['Zelda: Ocarina of Time', 'n64', 1998, ['Joya', 'Coleccionista'], 'completed'],
  ['Super Mario 64', 'n64', 1997],
  ['Phoenix Wright', 'ds', 2006],
  ['Professor Layton', 'ds', 2008],
  ['Persona 3 Portable', 'psp', 2010],
  ['Lumines', 'psp', 2005],
]

export function seedSigils(db: GrimoireDb): void {
  db.insert(sigils)
    .values([...DEFAULT_SIGILS])
    .onConflictDoNothing()
    .run()
}

/** Siembra la colección de ejemplo solo si la BBDD está vacía. Devuelve cuántos ejemplares creó. */
export function seedSample(db: GrimoireDb): number {
  seedSigils(db)
  if (statsSummary(db).items > 0) return 0
  const ids = new Map(
    db
      .select({ id: sigils.id, name: sigils.name })
      .from(sigils)
      .all()
      .map((s) => [s.name, s.id]),
  )
  for (const [title, platform, year, sg = [], status] of SAMPLE_COLLECTION) {
    createItem(db, {
      title,
      region: 'PAL',
      platform,
      year,
      ...(status && { status }),
      sigilIds: sg.map((n) => ids.get(n)!).filter(Boolean),
    })
  }
  return SAMPLE_COLLECTION.length
}
