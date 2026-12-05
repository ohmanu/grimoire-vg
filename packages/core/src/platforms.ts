/** Plataformas conocidas. El id es estable: se guarda en la BBDD. */
export const PLATFORMS = [
  { id: 'ps1', name: 'PlayStation', short: 'PS1', maker: 'Sony', year: 1994 },
  { id: 'ps2', name: 'PlayStation 2', short: 'PS2', maker: 'Sony', year: 2000 },
  { id: 'ps3', name: 'PlayStation 3', short: 'PS3', maker: 'Sony', year: 2006 },
  { id: 'ps4', name: 'PlayStation 4', short: 'PS4', maker: 'Sony', year: 2013 },
  { id: 'ps5', name: 'PlayStation 5', short: 'PS5', maker: 'Sony', year: 2020 },
  { id: 'psp', name: 'PlayStation Portable', short: 'PSP', maker: 'Sony', year: 2004 },
  { id: 'vita', name: 'PlayStation Vita', short: 'Vita', maker: 'Sony', year: 2011 },
  { id: 'nes', name: 'NES', short: 'NES', maker: 'Nintendo', year: 1983 },
  { id: 'snes', name: 'Super Nintendo', short: 'SNES', maker: 'Nintendo', year: 1990 },
  { id: 'n64', name: 'Nintendo 64', short: 'N64', maker: 'Nintendo', year: 1996 },
  { id: 'gc', name: 'GameCube', short: 'GC', maker: 'Nintendo', year: 2001 },
  { id: 'wii', name: 'Wii', short: 'Wii', maker: 'Nintendo', year: 2006 },
  { id: 'wiiu', name: 'Wii U', short: 'Wii U', maker: 'Nintendo', year: 2012 },
  { id: 'switch', name: 'Nintendo Switch', short: 'Switch', maker: 'Nintendo', year: 2017 },
  { id: 'switch2', name: 'Nintendo Switch 2', short: 'Switch 2', maker: 'Nintendo', year: 2025 },
  { id: 'gb', name: 'Game Boy', short: 'GB', maker: 'Nintendo', year: 1989 },
  { id: 'gba', name: 'Game Boy Advance', short: 'GBA', maker: 'Nintendo', year: 2001 },
  { id: 'ds', name: 'Nintendo DS', short: 'DS', maker: 'Nintendo', year: 2004 },
  { id: '3ds', name: 'Nintendo 3DS', short: '3DS', maker: 'Nintendo', year: 2011 },
  { id: 'xbox', name: 'Xbox', short: 'Xbox', maker: 'Microsoft', year: 2001 },
  { id: 'x360', name: 'Xbox 360', short: 'X360', maker: 'Microsoft', year: 2005 },
  { id: 'xone', name: 'Xbox One', short: 'XOne', maker: 'Microsoft', year: 2013 },
  { id: 'xsx', name: 'Xbox Series X|S', short: 'XSX', maker: 'Microsoft', year: 2020 },
  { id: 'md', name: 'Mega Drive', short: 'MD', maker: 'Sega', year: 1988 },
  { id: 'saturn', name: 'Saturn', short: 'Saturn', maker: 'Sega', year: 1994 },
  { id: 'dc', name: 'Dreamcast', short: 'DC', maker: 'Sega', year: 1998 },
  { id: 'pc', name: 'PC', short: 'PC', maker: '—', year: 1981 },
] as const

export type PlatformId = (typeof PLATFORMS)[number]['id']
export const PLATFORM_IDS = PLATFORMS.map((p) => p.id) as [PlatformId, ...PlatformId[]]

const byId = new Map<string, (typeof PLATFORMS)[number]>(PLATFORMS.map((p) => [p.id, p]))
export function platform(id: PlatformId) {
  const p = byId.get(id)
  if (!p) throw new Error(`Plataforma desconocida: ${id}`)
  return p
}
