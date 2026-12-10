import type { RackColor, ShelfMaterial, WallColor } from '@grimoire/core'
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
