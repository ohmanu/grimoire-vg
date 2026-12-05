import type { Completeness, Condition, ItemSort, PlayStatus, Region } from '@grimoire/core'

export const STATUS_LABEL: Record<PlayStatus, string> = {
  backlog: 'Pendiente',
  playing: 'Jugando',
  finished: 'Terminado',
  completed: 'Completado',
  platinum: 'Trofeo platino',
  abandoned: 'Abandonado',
  shelved: 'Aparcado',
}

export const COMPLETENESS_LABEL: Record<Completeness, string> = {
  sealed: 'Precintado',
  cib: 'Completo',
  'box-game': 'Caja y juego',
  loose: 'Solo juego',
  'digital-code': 'Código digital',
}

export const CONDITION_LABEL: Record<Condition, string> = {
  mint: 'Como nuevo',
  'very-good': 'Muy bueno',
  good: 'Bueno',
  fair: 'Aceptable',
  poor: 'Gastado',
}

export const REGION_LABEL: Record<Region, string> = {
  PAL: 'PAL',
  'NTSC-U': 'NTSC-U',
  'NTSC-J': 'NTSC-J',
  'NTSC-K': 'NTSC-K',
  'NTSC-C': 'NTSC-C',
  'region-free': 'Sin región',
}

export const SORT_LABEL: Record<ItemSort, string> = {
  platform: 'Plataforma',
  title: 'Título',
  year: 'Año',
  registry: 'Registro',
  added: 'Añadido',
  rating: 'Valoración',
}

/** Color de la banda de plataforma en las portadas de reserva. */
export const MAKER_COLOR: Record<string, string> = {
  Sony: '#20263a',
  Nintendo: '#a3262a',
  Microsoft: '#2f5d33',
  Sega: '#24497a',
}

export const plural = (n: number, one: string, many: string) =>
  `${n.toLocaleString('es')} ${n === 1 ? one : many}`

/** Color de un sigil mezclado con la tinta del tema: legible en claro y en oscuro. */
export const sigilColor = (color: string | null | undefined) =>
  color ? `color-mix(in oklab, ${color} 62%, var(--grm-ink))` : 'var(--grm-accent)'
