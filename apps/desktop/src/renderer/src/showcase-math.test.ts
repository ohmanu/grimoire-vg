import { describe, expect, it } from 'vitest'
import {
  centerPose,
  easeOut,
  fitScale,
  liftedPose,
  nearestTurn,
  restPose,
  sample,
  splitPx,
} from './showcase-math'

const ps2 = { widthMm: 135, heightMm: 190, spineMm: 14 }
const area = { left: 0, top: 0, width: 1200, height: 800 }

describe('caja 3D', () => {
  it('cabe holgada en la zona libre sin pasar de 3,2 px/mm', () => {
    const k = fitScale(ps2, area)
    expect(ps2.heightMm * k).toBeLessThanOrEqual(800 * 0.58 + 0.01)
    expect(fitScale(ps2, { ...area, width: 9000, height: 9000 })).toBe(3.2)
  })

  it('en reposo el lomo coincide con el de la estantería y la cara queda en z = 0', () => {
    const k = 2
    const rect = { left: 100, top: 50, width: 7, height: 95 }
    const p = restPose('spine', rect, ps2, k)
    expect(p).toMatchObject({ x: 103.5, y: 97.5, a: 90 })
    // Altura en pantalla = alto de la caja × k × escala.
    expect(ps2.heightMm * k * p.s).toBeCloseTo(95)
    // El lomo está a media anchura del centro: el prisma retrocede eso.
    expect(p.z + (ps2.widthMm / 2) * k * p.s).toBeCloseTo(0)
    const front = restPose('front', rect, ps2, k)
    expect(front.a).toBe(0)
    expect(front.z + (ps2.spineMm / 2) * k * front.s).toBeCloseTo(0)
  })

  it('al sacarla de la balda solo avanza en profundidad', () => {
    const rest = restPose('spine', { left: 0, top: 0, width: 7, height: 95 }, ps2, 2)
    const out = liftedPose(rest, 'spine', ps2, 2)
    expect(out.z).toBeGreaterThan(rest.z)
    expect({ ...out, z: 0 }).toEqual({ ...rest, z: 0 })
  })

  it('vuelve por el camino más corto', () => {
    expect(nearestTurn(725, 90)).toBe(810)
    expect(nearestTurn(-200, 90)).toBe(-270)
    expect(nearestTurn(0, 0)).toBe(0)
  })

  it('recorre los tramos en orden y termina en el último', () => {
    const from = centerPose(area)
    const to = { ...from, x: 0 }
    const legs = [{ to, ms: 100, ease: easeOut }]
    expect(sample(from, legs, 0).pose.x).toBe(600)
    expect(sample(from, legs, 50).done).toBe(false)
    expect(sample(from, legs, 150)).toEqual({ pose: to, done: true })
  })

  it('el desdoblamiento RGB solo aparece con giro o vuelo rápido', () => {
    expect(splitPx(40, 0)).toBe(0)
    expect(splitPx(300, 0)).toBeGreaterThan(3)
    expect(splitPx(5000, 0)).toBe(5)
  })
})
