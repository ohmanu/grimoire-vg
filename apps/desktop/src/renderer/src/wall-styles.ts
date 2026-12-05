import type { PlatformId, RackColor, ShelfMaterial, WallColor } from '@grimoire/core'
import { RACK_COLORS, WALL_COLORS } from '@grimoire/core/shelf'

const grain =
  'repeating-linear-gradient(90deg,rgb(0 0 0/.07) 0 1px,transparent 1px 5px,rgb(255 255 255/.05) 5px 6px,transparent 6px 11px)'
const wood = (a: string, b: string) => `${grain},linear-gradient(${a},${b})`
const lacquer = (a: string, b: string) => `linear-gradient(${a},${b})`
const metal = (a: string, b: string) =>
  `radial-gradient(circle at 3px 3px,rgb(0 0 0/.28) 1.1px,transparent 1.4px) 0 0/7px 7px,linear-gradient(${a},${b})`

/** Aspecto de cada material de balda (canto visto de frente). */
export const SHELF_BG: Record<ShelfMaterial, string> = {
  walnut: wood('#7B563B', '#5B3D29'),
  oak: wood('#CFA676', '#B38757'),
  ash: wood('#E2CDA8', '#CDB389'),
  'ash-black': wood('#2A2624', '#1A1716'),
  'dark-oak': wood('#56402E', '#3E2D20'),
  white: lacquer('#F4F3EE', '#E2E1DB'),
  'dark-grey': lacquer('#5A605D', '#474C4A'),
  sage: lacquer('#A6B09E', '#8E9887'),
  fuchsia: lacquer('#CE5A92', '#B23F76'),
  'metal-white': metal('#F1F1EE', '#DADAD6'),
  'metal-blue': metal('#3B6AAE', '#2C568F'),
  'metal-poppy': metal('#D23C36', '#B42C27'),
}

const rackHex = new Map<string, string>(RACK_COLORS.map((r) => [r.id, r.hex]))
export const rackColor = (id: RackColor) => rackHex.get(id) ?? '#131313'

const wallHex = new Map<string, string | null>(WALL_COLORS.map((w) => [w.id, w.hex]))
export const wallColor = (id: WallColor) => wallHex.get(id) ?? 'var(--grm-wall)'

/** ¿La pared es oscura? (para el color del texto que va encima). */
export function isDarkWall(id: WallColor): boolean | null {
  const hex = wallHex.get(id)
  if (!hex) return null
  const n = parseInt(hex.slice(1), 16)
  const l = 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)
  return l < 128
}

/** Lomo de reserva por plataforma: cuerpo, banda superior y tinta, como las cajas reales. */
export const SPINE: Record<PlatformId, [body: string, band: string, ink: string]> = {
  ps1: ['#202020', '#3a3a3a', '#ddd'],
  ps2: ['#f2f2f2', '#111', '#111'],
  ps3: ['#1b1b1b', '#7d7d7d', '#eee'],
  ps4: ['#1d1d1f', '#1f4fa3', '#fff'],
  ps5: ['#f3f3f3', '#0b3d91', '#111'],
  psp: ['#1a1a1a', '#5a5a5a', '#eee'],
  vita: ['#1b2a4a', '#3b5998', '#eee'],
  nes: ['#2a2a2a', '#c8102e', '#eee'],
  snes: ['#d9d2c3', '#6f5ba7', '#111'],
  n64: ['#d9d2c3', '#c8102e', '#111'],
  gc: ['#1e1e1e', '#5b4fbf', '#eee'],
  wii: ['#f4f4f4', '#9a9a9a', '#111'],
  wiiu: ['#f4f4f4', '#0aa3cf', '#111'],
  switch: ['#f2f2f2', '#e60012', '#111'],
  switch2: ['#f2f2f2', '#e60012', '#111'],
  gb: ['#d9d2c3', '#3d3d8f', '#111'],
  gba: ['#e8e4da', '#4b3f8f', '#111'],
  ds: ['#efefef', '#8c8c8c', '#111'],
  '3ds': ['#efefef', '#c8102e', '#111'],
  xbox: ['#1e1e1e', '#3a8d2f', '#eee'],
  x360: ['#f4f4f4', '#5dc21e', '#111'],
  xone: ['#f4f4f4', '#107c10', '#111'],
  xsx: ['#f4f4f4', '#107c10', '#111'],
  md: ['#111', '#c8102e', '#eee'],
  saturn: ['#111', '#1e4aa0', '#eee'],
  dc: ['#f2f2f2', '#f26522', '#111'],
  pc: ['#2b2b2b', '#555', '#eee'],
}
