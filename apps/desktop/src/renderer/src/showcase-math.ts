/**
 * Cálculos de la caja 3D, sin DOM: posturas, encaje en pantalla y trayectorias.
 * Una postura es dónde está la caja (centro en px de la ventana), su profundidad,
 * su escala sobre el tamaño de reposo, el giro sobre el eje vertical y la opacidad.
 */

export interface Pose {
  x: number
  y: number
  z: number
  s: number
  /** Grados sobre el eje Y: 0 portada, 90 lomo, 180 contraportada. */
  a: number
  o: number
}

export interface BoxMm {
  widthMm: number
  heightMm: number
  spineMm: number
}

export interface Rect {
  left: number
  top: number
  width: number
  height: number
}

/** De dónde sale la caja: un lomo de la estantería, una portada o ningún sitio (ficha). */
export type Origin = 'spine' | 'front' | null

export const SPINE_ANGLE = 90
const MAX_PX_PER_MM = 3.2

/** Escala de reposo (px por mm) para que la caja quepa holgada en la zona libre. */
export function fitScale(box: BoxMm, area: Rect): number {
  return Math.max(
    0.5,
    Math.min(
      MAX_PX_PER_MM,
      (area.height * 0.58) / box.heightMm,
      (area.width * 0.42) / Math.max(box.widthMm, box.spineMm),
    ),
  )
}

/** Centro de la zona libre, un poco alto para dejar sitio al rótulo. */
export function centerPose(area: Rect, a = 0): Pose {
  return {
    x: area.left + area.width / 2,
    y: area.top + area.height * 0.46,
    z: 0,
    s: 1,
    a,
    o: 1,
  }
}

/**
 * La caja en su sitio: la cara visible (lomo o portada) coincide al píxel con el rectángulo
 * de origen. La profundidad compensa que esa cara está a media caja del centro del prisma.
 */
export function restPose(origin: Exclude<Origin, null>, rect: Rect, box: BoxMm, k: number): Pose {
  const s = rect.height / (box.heightMm * k)
  const half = origin === 'spine' ? box.widthMm / 2 : box.spineMm / 2
  return {
    x: rect.left + rect.width / 2,
    y: rect.top + rect.height / 2,
    z: -half * k * s,
    s,
    a: origin === 'spine' ? SPINE_ANGLE : 0,
    o: 1,
  }
}

/** La caja sacada de la balda hacia el espectador (eje Z), sin moverse en la pared. */
export function liftedPose(rest: Pose, origin: Exclude<Origin, null>, box: BoxMm, k: number): Pose {
  const out = origin === 'spine' ? box.widthMm * 0.9 : box.spineMm * 4 + 20
  return { ...rest, z: rest.z + out * k * rest.s }
}

/** Sin origen: aparece desde el centro, algo más pequeña y transparente. */
export function ghostPose(center: Pose): Pose {
  return { ...center, s: 0.82, o: 0 }
}

/** El ángulo equivalente a `target` (módulo 360) más cercano a `a`: vuelve por el camino corto. */
export function nearestTurn(a: number, target: number): number {
  return target + 360 * Math.round((a - target) / 360)
}

export function mix(p: Pose, q: Pose, t: number): Pose {
  const l = (a: number, b: number) => a + (b - a) * t
  return {
    x: l(p.x, q.x),
    y: l(p.y, q.y),
    z: l(p.z, q.z),
    s: l(p.s, q.s),
    a: l(p.a, q.a),
    o: l(p.o, q.o),
  }
}

export const easeOut = (t: number) => 1 - (1 - t) ** 3
export const easeInOut = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2)

export interface Leg {
  to: Pose
  ms: number
  ease: (t: number) => number
}

/** Trayectoria por tramos: la postura en el instante `ms` desde el inicio, y si ha terminado. */
export function sample(
  from: Pose,
  legs: readonly Leg[],
  ms: number,
): { pose: Pose; done: boolean } {
  let start = from
  let t = ms
  for (const leg of legs) {
    if (t < leg.ms) return { pose: mix(start, leg.to, leg.ease(t / leg.ms)), done: false }
    t -= leg.ms
    start = leg.to
  }
  return { pose: start, done: true }
}

export const poseTransform = (p: Pose) =>
  `translate3d(${p.x.toFixed(2)}px, ${p.y.toFixed(2)}px, ${p.z.toFixed(2)}px) scale(${p.s.toFixed(4)}) rotateY(${p.a.toFixed(2)}deg)`

/**
 * Cuánto se ve de ancha una cara vertical respecto a su ancho real (1 de frente, 0 de canto, negativo
 * de espaldas), con la perspectiva: `angle` es hacia dónde mira en el prisma (0 portada, -90 lomo),
 * `half` lo que dista del centro y `cx` el centro de la vista.
 */
export function foreshorten(
  p: Pose,
  angle: number,
  half: number,
  perspective: number,
  cx: number,
): number {
  const t = ((p.a + angle) * Math.PI) / 180
  const nx = Math.sin(t)
  const nz = Math.cos(t)
  const x = p.x - cx + p.s * half * nx
  const depth = perspective - p.z - p.s * half * nz
  return (p.s * perspective * (depth * nz - x * nx)) / depth ** 2
}

/**
 * Suavizado a lo ancho, en px de la cara, para que al encogerse no baile lo que lleva impreso: el
 * navegador se salta columnas enteras y las letras parpadean. De frente no hace falta.
 */
export function smoothPx(shrink: number, dpr = 1): number {
  if (shrink <= 0 || shrink >= 0.8) return 0
  return Math.min(40, (0.5 * Math.sqrt((0.8 / shrink) ** 2 - 1)) / dpr)
}

/**
 * Dónde cae la luz del precinto en una cara (`background-position`, en %), según el ángulo de la caja
 * y hacia dónde mira la cara: centrada de frente, y pasa de un lado al otro mientras la cara se ve.
 */
export function glint(a: number, angle: number): number {
  const seen = ((((a + angle + 180) % 360) + 360) % 360) - 180
  return 50 - seen * 0.62
}

/** Desdoblamiento RGB en px según la velocidad de giro (°/s) y de vuelo (px/s). */
export function splitPx(spinDegPerS: number, flyPxPerS: number): number {
  const d = Math.abs(spinDegPerS) * 0.012 + Math.abs(flyPxPerS) * 0.002
  return d < 0.5 ? 0 : Math.min(5, d)
}
