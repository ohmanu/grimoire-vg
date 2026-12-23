/**
 * Muchas «carátulas» de internet son fotos de frente de la caja entera: alrededor del papel se ve el
 * plástico (azul en PlayStation, rojo en Switch 2) y, a veces, un fondo blanco. Aquí se busca ese
 * marco mirando los píxeles, para recortarlo justo por el papel. Función pura, sin Electron.
 */

/** Imagen sin comprimir, 4 bytes por píxel en orden BGRA (lo que da nativeImage.toBitmap). */
export interface Pixels {
  data: Uint8Array
  width: number
  height: number
}

export type FrameColor = 'blue' | 'red'

interface Box {
  x: number
  y: number
  width: number
  height: number
}

/** Un canto es de plástico si casi todos sus píxeles son de ese color… */
const PLASTIC = 0.93
/** …y el marco nunca pasa de esta parte del lado (más allá, el color es de la propia carátula). */
const MAX_FRAME = 0.06

const isPlastic: Record<FrameColor, (r: number, g: number, b: number) => boolean> = {
  blue: (r, g, b) => b - r > 24 && b >= g + 6 && b > r * 1.25,
  red: (r, g, b) => r - g > 50 && r - b > 40 && r > g * 1.6,
}
const isWhite = (r: number, g: number, b: number) => Math.min(r, g, b) >= 236

type Side = 'left' | 'right' | 'top' | 'bottom'
type Test = (r: number, g: number, b: number) => boolean

/** Parte de los píxeles de la línea `n` contada desde ese lado que cumplen `test`. */
function share({ data, width }: Pixels, box: Box, side: Side, n: number, test: Test): number {
  const vertical = side === 'left' || side === 'right'
  const length = vertical ? box.height : box.width
  // Las puntas no cuentan: las esquinas de la caja son redondas, y arriba está la banda.
  const from = Math.floor(length * (vertical ? 0.25 : 0.12))
  const to = Math.floor(length * (vertical ? 0.9 : 0.88))
  let hits = 0
  for (let i = from; i < to; i++) {
    const x = side === 'left' ? box.x + n : side === 'right' ? box.x + box.width - 1 - n : box.x + i
    const y =
      side === 'top' ? box.y + n : side === 'bottom' ? box.y + box.height - 1 - n : box.y + i
    const p = (y * width + x) * 4
    if (test(data[p + 2]!, data[p + 1]!, data[p]!)) hits++
  }
  return hits / Math.max(1, to - from)
}

/** Líneas blancas seguidas desde ese lado: el fondo de la foto. */
function whiteRun(img: Pixels, box: Box, side: Side): number {
  const size = side === 'left' || side === 'right' ? box.width : box.height
  let n = 0
  while (n < size * 0.35 && share(img, box, side, n, isWhite) >= 0.985) n++
  return n
}

/** Grosor del plástico en ese lado, o 0 si no hay: tiene que empezar en el borde y cortarse de golpe. */
function plasticRun(img: Pixels, box: Box, side: Side, test: Test): number {
  const size = side === 'left' || side === 'right' ? box.width : box.height
  const limit = Math.ceil(size * MAX_FRAME)
  // El primer filo puede ser un brillo o la sombra de la caja.
  let start = 0
  while (start < size * 0.012 && share(img, box, side, start, test) < PLASTIC) start++
  let n = start
  while (n < limit && share(img, box, side, n, test) >= PLASTIC) n++
  if (n === start || n >= limit) return 0
  return n - start >= Math.max(2, size * 0.004) ? n : 0
}

/**
 * Dónde está el papel dentro de la foto de una caja, o null si la imagen no tiene marco de plástico.
 * `topBand`: la carátula lleva arriba una banda del mismo color que el plástico (la azul de PS4, la roja
 * de Switch 2); ahí el canto de arriba no se ve, y se quita lo mismo que abajo.
 */
export function findPaper(img: Pixels, color: FrameColor, topBand: boolean): Box | null {
  const whole: Box = { x: 0, y: 0, width: img.width, height: img.height }
  if (Math.min(img.width, img.height) < 100) return null
  const inside = (b: Box, l: number, t: number, r: number, bo: number): Box => ({
    x: b.x + l,
    y: b.y + t,
    width: b.width - l - r,
    height: b.height - t - bo,
  })
  const white = (['left', 'top', 'right', 'bottom'] as const).map((s) =>
    whiteRun(img, whole, s),
  ) as [number, number, number, number]
  const box = white.every((n) => n > 0) ? inside(whole, ...white) : whole
  if (box.width < 100 || box.height < 100) return null

  const test = isPlastic[color]
  const left = plasticRun(img, box, 'left', test)
  const right = plasticRun(img, box, 'right', test)
  const bottom = plasticRun(img, box, 'bottom', test)
  const top = topBand ? bottom : plasticRun(img, box, 'top', test)
  // Por el lado de la bisagra el papel puede llegar al borde: basta con el otro.
  if (!bottom || !top || !(left || right)) return null
  // Un pelo más adentro, para no dejar el filo entre el plástico y el papel.
  const nudge = (n: number, size: number) => (n ? n + Math.max(1, Math.round(size * 0.003)) : 0)
  return inside(
    box,
    nudge(left, box.width),
    nudge(top, box.height),
    nudge(right, box.width),
    nudge(bottom, box.height),
  )
}
