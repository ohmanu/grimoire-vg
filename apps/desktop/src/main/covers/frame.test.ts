import { describe, expect, it } from 'vitest'
import { findPaper, type Pixels } from './frame'

type Rgb = readonly [number, number, number]
const BLUE: Rgb = [30, 90, 190]
const RED: Rgb = [215, 30, 30]
const WHITE: Rgb = [250, 250, 250]
const ART: Rgb = [90, 70, 60]

/** Dibuja rectángulos uno encima de otro: el primero llena la imagen. */
function draw(width: number, height: number, layers: [Rgb, number, number, number, number][]) {
  const data = new Uint8Array(width * height * 4)
  for (const [[r, g, b], x0, y0, w, h] of layers)
    for (let y = y0; y < y0 + h; y++)
      for (let x = x0; x < x0 + w; x++) data.set([b, g, r, 255], (y * width + x) * 4)
  return { data, width, height } satisfies Pixels
}

describe('plástico alrededor de la carátula', () => {
  it('recorta el marco azul y el fondo blanco de una caja de PS5', () => {
    // Fondo de 60 px, plástico de 12 px y el papel con su banda blanca arriba.
    const img = draw(520, 620, [
      [WHITE, 0, 0, 520, 620],
      [BLUE, 60, 60, 400, 500],
      [ART, 72, 72, 376, 476],
      [WHITE, 72, 72, 376, 50],
    ])
    const r = findPaper(img, 'blue', false)!
    expect(r.x).toBeGreaterThanOrEqual(72)
    expect(r.x).toBeLessThan(76)
    expect(r.y).toBeGreaterThanOrEqual(72)
    expect(r.x + r.width).toBeLessThanOrEqual(448)
    expect(r.x + r.width).toBeGreaterThan(444)
    expect(r.y + r.height).toBeLessThanOrEqual(548)
  })

  it('con la banda del color del plástico (PS4, Switch 2) quita arriba lo mismo que abajo', () => {
    for (const [color, rgb] of [
      ['blue', BLUE],
      ['red', RED],
    ] as const) {
      const img = draw(400, 500, [
        [rgb, 0, 0, 400, 500],
        [ART, 0, 60, 388, 428],
      ])
      expect(findPaper(img, color, true)).toMatchObject({ x: 0, y: 14 })
    }
  })

  it('no toca un escaneo limpio, ni una carátula azul o blanca de borde a borde', () => {
    const scan = draw(400, 500, [
      [ART, 0, 0, 400, 500],
      [WHITE, 0, 0, 400, 50],
    ])
    expect(findPaper(scan, 'blue', false)).toBeNull()
    expect(findPaper(draw(400, 500, [[BLUE, 0, 0, 400, 500]]), 'blue', true)).toBeNull()
    expect(findPaper(draw(400, 500, [[WHITE, 0, 0, 400, 500]]), 'blue', false)).toBeNull()
  })
})
