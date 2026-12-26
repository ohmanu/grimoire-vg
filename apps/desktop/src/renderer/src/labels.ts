import type {
  Completeness,
  Condition,
  ItemSort,
  PlayStatus,
  PriceConfidence,
  Region,
} from '@grimoire/core'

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
  value: 'Valor',
}

export const CONFIDENCE_LABEL: Record<PriceConfidence, string> = {
  high: 'Fiable',
  medium: 'Orientativo',
  low: 'Poco fiable',
}

/** Céntimos en euros; los céntimos sueltos solo se enseñan si los hay (y nunca con `decimals` 0). */
export const euros = (cents: number, decimals = cents % 100 ? 2 : 0) =>
  (cents / 100).toLocaleString('es', {
    style: 'currency',
    currency: 'EUR',
    useGrouping: 'always',
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })
/** Un cambio de valor, con su signo y sin céntimos. */
export const signedEuros = (cents: number) => `${cents > 0 ? '+' : ''}${euros(cents, 0)}`

/** Color de la banda de plataforma en las portadas de reserva. */
export const MAKER_COLOR: Record<string, string> = {
  Sony: '#20263a',
  Nintendo: '#a3262a',
  Microsoft: '#2f5d33',
  Sega: '#24497a',
}

export const plural = (n: number, one: string, many: string) =>
  `${n.toLocaleString('es')} ${n === 1 ? one : many}`
