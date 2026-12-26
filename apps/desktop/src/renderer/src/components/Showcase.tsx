import { memo, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { casePlastic, market, spineStyle, type ItemSummary } from '@grimoire/core'
import { platform } from '@grimoire/core/platforms'
import { MAKER_COLOR } from '../labels'
import { mediaUrl } from '../media'
import { CoverArt, Film } from './Cover'
import { SpineArt, spinePad } from './SpineArt'
import { neighbour } from './selection'
import { useItem } from '../queries'
import {
  SPINE_ANGLE,
  centerPose,
  easeInOut,
  easeOut,
  fitScale,
  foreshorten,
  ghostPose,
  glint,
  liftedPose,
  nearestTurn,
  poseTransform,
  restPose,
  sample,
  smoothPx,
  splitPx,
  type BoxMm,
  type Leg,
  type Origin,
  type Pose,
  type Rect,
} from '../showcase-math'
import { requestPanel, useUi, type Showcase as ShowcaseState } from '../store'

const AUTO_SPIN = 36 // °/s
/** El plástico transparente a los lados del lomo de la caja de CD, sobre la bandeja negra. */
const SIDE_PLASTIC = 'rgb(120 124 130 / 0.55)'
/**
 * Lo que la portada y la contraportada pasan de la arista, en px, para tapar la junta con el lomo y el
 * canto. Con las caras a ras, el fondo asomaba entre ellas en una línea que iba y venía al girar.
 */
const LIP = 1
/** Medida par en píxeles enteros: los bordes de la cara caen justo en los de su capa. */
const even = (px: number) => 2 * Math.round(px / 2)
/** Las caras con dibujo y hacia dónde mira cada una en el prisma. */
const PRINTED = [
  ['front', 0],
  ['back', 180],
  ['spine', -SPINE_ANGLE],
] as const
/** Las caras que cubre el precinto y hacia dónde miran; la tapa y la base no cambian al girar. */
const FILMED: Record<string, number | undefined> = {
  front: 0,
  back: 180,
  spine: -SPINE_ANGLE,
  edge: SPINE_ANGLE,
  top: undefined,
  bottom: undefined,
}
const DEFAULT_BOX: BoxMm = { widthMm: 135, heightMm: 190, spineMm: 14 }

/** La caja 3D del ejemplar abierto, encima de una niebla que cubre todo menos la ficha. */
export function Showcase({ items, order }: { items: ItemSummary[]; order: readonly number[] }) {
  const sc = useUi((s) => s.showcase)
  const endShowcase = useUi((s) => s.endShowcase)
  // Si el ejemplar deja de verse (filtros, borrado) mientras la caja está fuera, se usa la última copia.
  const [last, setLast] = useState<ItemSummary | null>(null)
  const found = sc ? items.find((i) => i.id === sc.id) : undefined
  if (found && found !== last) setLast(found)
  const item = found ?? (last?.id === sc?.id ? last : null)

  useEffect(() => {
    if (sc && !item) endShowcase()
  }, [sc, item, endShowcase])

  if (!sc || !item) return null
  return <Fog sc={sc} item={item} items={items} order={order} />
}

const faces = (item: ItemSummary) =>
  [item.cover, item.spine].flatMap((f) => (f ? [mediaUrl(f)] : []))

/** Espera a que las imágenes estén descodificadas, con un tope: nunca deja la caja parada. */
function decoded(urls: readonly string[], maxMs = 400): Promise<unknown> {
  const all = urls.map((src) => {
    const img = new Image()
    img.src = src
    return img.decode().catch(() => undefined)
  })
  return Promise.race([Promise.all(all), new Promise((r) => setTimeout(r, maxMs))])
}

/**
 * La niebla y la caja que se ve. La niebla se queda puesta al pasar de un ejemplar a otro, y la caja
 * anterior no se va hasta que la siguiente tiene sus imágenes: si no, la estantería daba un fogonazo.
 */
function Fog({
  sc,
  item,
  items,
  order,
}: {
  sc: ShowcaseState
  item: ItemSummary
  items: ItemSummary[]
  order: readonly number[]
}) {
  const closeShowcase = useUi((s) => s.closeShowcase)
  const [visible, setVisible] = useState(false)
  const [stage, setStage] = useState({ sc, item, swap: false })
  const current = stage.sc.id === sc.id

  useEffect(() => {
    const raf = requestAnimationFrame(() => setVisible(true))
    return () => cancelAnimationFrame(raf)
  }, [])

  useEffect(() => {
    if (current) return
    let live = true
    void decoded(faces(item)).then(() => {
      if (live) setStage({ sc, item, swap: true })
    })
    return () => {
      live = false
    }
  }, [current, sc, item])

  // Los de al lado, preparados: ← y → cambian la caja al momento.
  useEffect(() => {
    if (!current) return
    const near = [neighbour(order, sc.id, 1), neighbour(order, sc.id, -1)]
    void decoded(items.filter((i) => near.includes(i.id)).flatMap(faces))
  }, [current, sc.id, items, order])

  return (
    <div className="showcase" data-vis={(visible && !sc.closing) || undefined}>
      <div className="sc-fog" onClick={closeShowcase} aria-hidden="true" />
      <Stage
        key={stage.sc.id}
        sc={current ? sc : stage.sc}
        item={current ? item : stage.item}
        swap={stage.swap}
      />
    </div>
  )
}

/** Zona libre: toda la ventana bajo la barra superior, salvo la ficha. */
function freeArea(): Rect {
  const top = document.querySelector('.bar')?.getBoundingClientRect().bottom ?? 0
  // offsetLeft y no getBoundingClientRect: la ficha entra deslizándose y aún no está en su sitio.
  const panel = document.querySelector<HTMLElement>('.panel')
  const right = panel && panel.offsetWidth > 0 ? panel.offsetLeft : window.innerWidth
  return { left: 0, top, width: right, height: window.innerHeight - top }
}

/** Dónde está ahora la cara de origen (puede haberse movido o haber salido de la vista). */
function sourceRect(id: number, origin: Origin): Rect | null {
  if (!origin) return null
  const host = document.querySelector<HTMLElement>(`[data-box="${id}"]`)
  const el = origin === 'front' ? host?.querySelector('.cover') : host
  if (!el) return null
  const r = el.getBoundingClientRect()
  const view = el.closest('.scroll')?.getBoundingClientRect()
  const visible =
    r.width > 0 && (!view || (r.bottom > view.top && r.top < view.bottom && r.right > view.left))
  return visible ? { left: r.left, top: r.top, width: r.width, height: r.height } : null
}

const prefersReduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

function Stage({
  sc,
  item,
  swap,
}: {
  sc: ShowcaseState
  item: ItemSummary
  /** Sustituye a otra caja que ya estaba fuera. */
  swap: boolean
}) {
  const endShowcase = useUi((s) => s.endShowcase)
  const closeShowcase = useUi((s) => s.closeShowcase)
  const back = useItem(sc.id).data?.media.find((m) => m.kind === 'back')?.file ?? null
  const box: BoxMm = {
    widthMm: item.widthMm ?? DEFAULT_BOX.widthMm,
    heightMm: item.heightMm ?? DEFAULT_BOX.heightMm,
    spineMm: item.spineMm ?? DEFAULT_BOX.spineMm,
  }
  const [area, setArea] = useState(freeArea)
  const k = fitScale(box, area)
  const perspective = Math.max(1600, box.heightMm * k * 3)

  const boxRef = useRef<HTMLDivElement>(null)
  const splitRef = useRef<HTMLDivElement>(null)
  const smoothRef = useRef<SVGSVGElement>(null)
  // Lo que el bucle de animación lee en cada fotograma sin volver a montar el efecto.
  const live = useRef({
    area,
    k,
    box,
    perspective,
    closing: false,
    faces: faces(item),
  })

  useEffect(() => {
    live.current.area = area
    live.current.k = k
    live.current.box = box
    live.current.perspective = perspective
  })

  useEffect(() => {
    const onResize = () => setArea(freeArea())
    window.addEventListener('resize', onResize)
    const raf = requestAnimationFrame(() => setArea(freeArea()))
    return () => {
      window.removeEventListener('resize', onResize)
      cancelAnimationFrame(raf)
    }
  }, [])

  // La contraportada llega con la ficha: se prepara antes de que el giro la enseñe.
  useEffect(() => {
    if (back) void decoded([mediaUrl(back)])
  }, [back])

  // El bucle: vuelo de salida, giro (automático o arrastre con inercia) y vuelta a su sitio.
  useEffect(() => {
    const el = boxRef.current
    if (!el) return
    const reduce = prefersReduced()
    const L = live.current
    const center = () => centerPose(L.area)

    let flight: { from: Pose; legs: Leg[]; t0: number; then: () => void } | null = null
    let a = 0 // ángulo durante el giro libre
    let v = 0 // velocidad angular (°/s)
    let drag = false
    let pose: Pose
    let prev: Pose | null = null
    let last = 0
    let raf = 0
    let split = 0
    // La caja espera en su sitio, de lomo, hasta que la portada se puede pintar.
    let ready = false
    void decoded(L.faces).then(() => (ready = true))

    const fly = (from: Pose, legs: Leg[], then: () => void) => {
      flight = { from, legs, t0: performance.now(), then }
    }

    // Salida.
    const end = center()
    if (sc.origin && sc.rect && !reduce) {
      const rest = restPose(sc.origin, sc.rect, L.box, L.k)
      pose = rest
      fly(
        rest,
        [
          { to: liftedPose(rest, sc.origin, L.box, L.k), ms: 240, ease: easeOut },
          { to: end, ms: 700, ease: easeInOut },
        ],
        () => (a = end.a),
      )
    } else {
      // Al cambiar de ejemplar la caja no se apaga: la nueva ocupa el sitio de la otra.
      pose = swap ? { ...end, s: reduce ? 1 : 0.95 } : reduce ? { ...end, o: 0 } : ghostPose(end)
      fly(pose, [{ to: end, ms: reduce ? 180 : 380, ease: easeOut }], () => (a = end.a))
    }

    const close = () => {
      L.closing = true
      drag = false
      const rect = reduce ? null : sourceRect(sc.id, sc.origin)
      if (sc.origin && rect) {
        const rest = restPose(sc.origin, rect, L.box, L.k)
        rest.a = nearestTurn(pose.a, rest.a)
        const out = liftedPose(rest, sc.origin, L.box, L.k)
        fly(
          pose,
          [
            { to: out, ms: 620, ease: easeInOut },
            { to: rest, ms: 200, ease: easeOut },
          ],
          endShowcase,
        )
      } else {
        fly(pose, [{ to: ghostPose(pose), ms: reduce ? 160 : 260, ease: easeOut }], endShowcase)
      }
    }

    // Cada cara, suavizada a lo ancho según lo aplastada que se ve.
    const smooth = () => {
      for (const [key, angle] of PRINTED) {
        const half = ((key === 'spine' ? L.box.widthMm : L.box.spineMm) * L.k) / 2
        const seen = foreshorten(pose, angle, half, L.perspective, window.innerWidth / 2)
        const px = smoothPx(seen, window.devicePixelRatio)
        const face = el.querySelector<HTMLElement>(`.sc-${key}`)
        if (!face) continue
        if (px)
          smoothRef.current
            ?.querySelector(`#sc-smooth-${key} feGaussianBlur`)
            ?.setAttribute('stdDeviation', `${px.toFixed(2)} 0`)
        face.style.filter = px ? `url(#sc-smooth-${key})` : ''
      }
    }

    // La luz del precinto cruza cada cara según gira la caja.
    const shine = () => {
      for (const film of el.querySelectorAll<HTMLElement>('.film[data-angle]'))
        film.style.setProperty(
          '--glint',
          `${glint(pose.a, Number(film.dataset.angle)).toFixed(1)}%`,
        )
    }

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - (last || now)) / 1000)
      last = now
      if (useUi.getState().showcase?.closing && !L.closing) close()

      if (flight && !ready && !L.closing) flight.t0 = now
      if (flight) {
        const r = sample(flight.from, flight.legs, now - flight.t0)
        pose = r.pose
        if (r.done) {
          const then = flight.then
          flight = null
          then()
          if (L.closing) return
        }
      } else {
        if (!drag) {
          const goal = reduce ? 0 : AUTO_SPIN * Math.sign(v || 1)
          v += (goal - v) * Math.min(1, dt * 1.6)
          a += v * dt
        }
        pose = { ...center(), a }
      }

      const flyV = prev && dt > 0 ? Math.hypot(pose.x - prev.x, pose.y - prev.y) / dt : 0
      const spinV = prev && dt > 0 ? (pose.a - prev.a) / dt : 0
      prev = pose
      el.style.transform = poseTransform(pose)
      el.style.opacity = String(pose.o)
      smooth()
      shine()
      const d = reduce ? 0 : splitPx(drag ? Math.max(Math.abs(v), 120) : spinV, flyV)
      // Suavizado: con la velocidad tal cual, el borde de color temblaba al arrastrar.
      split += (d - split) * Math.min(1, dt * 8)
      const px = split < 0.5 ? 0 : Math.round(split * 10) / 10
      if (splitRef.current)
        splitRef.current.style.filter = px
          ? `drop-shadow(${px}px 0 0 var(--sc-r)) drop-shadow(${-px}px 0 0 var(--sc-c))`
          : ''
      raf = requestAnimationFrame(tick)
    }
    el.style.transform = poseTransform(pose)
    raf = requestAnimationFrame(tick)

    // Arrastre con inercia.
    let px = 0
    let pt = 0
    const down = (e: PointerEvent) => {
      if (flight || e.button !== 0) return
      drag = true
      px = e.clientX
      pt = performance.now()
      el.setPointerCapture(e.pointerId)
    }
    const move = (e: PointerEvent) => {
      if (!drag) return
      const now = performance.now()
      const dx = e.clientX - px
      a += dx * 0.5
      v = (dx * 0.5) / Math.max(0.008, (now - pt) / 1000)
      px = e.clientX
      pt = now
    }
    const up = () => {
      if (!drag) return
      drag = false
      v = Math.max(-480, Math.min(480, v))
    }
    el.addEventListener('pointerdown', down)
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
    el.addEventListener('pointercancel', up)
    return () => {
      cancelAnimationFrame(raf)
      el.removeEventListener('pointerdown', down)
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', up)
      el.removeEventListener('pointercancel', up)
    }
  }, [sc.id, sc.origin, sc.rect, swap, endShowcase])

  // Si se abre otra ficha u otro panel, la caja vuelve. Su propia ficha le deja sitio.
  useEffect(() => {
    return useUi.subscribe((s, prev) => {
      if (s.showcase?.id !== sc.id) return
      const ok = s.panel.mode === 'closed' || (s.panel.mode === 'item' && s.panel.id === sc.id)
      if (!ok) s.closeShowcase()
      else if (s.panel !== prev.panel) requestAnimationFrame(() => setArea(freeArea()))
    })
  }, [sc.id])

  const p = platform(item.platform)
  const clear = !!spineStyle(item.platform, item.edition, item.title).capMm
  const detail = useUi((s) => s.panel.mode === 'item' && s.panel.id === item.id)
  return (
    <>
      <svg ref={smoothRef} width="0" height="0" aria-hidden="true">
        {PRINTED.map(([key]) => (
          <filter
            key={key}
            id={`sc-smooth-${key}`}
            x="0"
            y="0"
            width="1"
            height="1"
            colorInterpolationFilters="sRGB"
          >
            <feGaussianBlur stdDeviation="0" />
            {/* El borde se queda opaco; con cabecera transparente (PS3) no se puede. */}
            {!clear && (
              <feComponentTransfer>
                <feFuncA type="linear" slope="100" />
              </feComponentTransfer>
            )}
          </filter>
        ))}
      </svg>
      <div className="sc-split" ref={splitRef}>
        <div className="sc-scene" style={{ perspective }}>
          <div className="sc-box" ref={boxRef} title="Arrastra para girarla">
            <Prism item={item} box={box} k={k} back={back} />
          </div>
        </div>
      </div>
      <div
        className="sc-meta"
        style={{ left: area.left + 24, width: area.width - 48, top: area.top + area.height - 24 }}
      >
        <div>
          <b className="sc-title" title={item.title}>
            {item.title}
          </b>
          <span className="muted">
            {p.name}
            {` · ${market(item.market).name}`}
            {item.year ? ` · ${item.year}` : ''} · {item.registry} · caja de {fmt(box.widthMm)} ×{' '}
            {fmt(box.heightMm)} × {fmt(box.spineMm)} mm
          </span>
        </div>
        <div className="row">
          {!detail && (
            <button
              type="button"
              className="btn primary"
              onClick={() => requestPanel({ mode: 'item', id: item.id })}
            >
              Ver ficha
            </button>
          )}
          <button type="button" className="btn" onClick={closeShowcase}>
            Guardar en la balda <kbd>Esc</kbd>
          </button>
        </div>
      </div>
    </>
  )
}

const fmt = (mm: number) => mm.toLocaleString('es', { maximumFractionDigits: 1 })

/** Prisma de 6 caras al tamaño real de la caja (mm × k): portada, contra, lomo, canto, tapa y base. */
const Prism = memo(function Prism({
  item,
  box,
  k,
  back,
}: {
  item: ItemSummary
  box: BoxMm
  k: number
  back: string | null
}) {
  const W = even(box.widthMm * k)
  const H = even(box.heightMm * k)
  const D = Math.max(2, box.spineMm * k)
  const { body, capMm } = spineStyle(item.platform, item.edition, item.title)
  const sealed = item.completeness === 'sealed'
  const face = (
    key: string,
    w: number,
    h: number,
    transform: string,
    child: ReactNode,
    bg: string = body,
    cls = '',
    extra?: CSSProperties,
  ) => (
    <div
      key={key}
      className={`sc-face sc-${key} ${cls}`}
      style={{
        width: w,
        height: h,
        margin: `${-h / 2}px 0 0 ${-w / 2}px`,
        transform,
        background: bg,
        ...extra,
      }}
    >
      {child}
      {sealed && key in FILMED && <Film angle={FILMED[key]} />}
    </div>
  )
  const edge = `color-mix(in srgb, ${body} 82%, #000)`
  // Caja con cabecera de plástico transparente (PS3): las caras dejan ver a través de esos milímetros
  // de arriba, y por dentro se ven la cabecera del otro lado y el borde de la carátula.
  const pad = spinePad(item, k)
  const side = pad.x + pad.y > 0
  const C = capMm ? Math.min(H / 3, capMm * k) : 0
  const plastic = casePlastic(item.platform, item.caseColor)
  // El canto de detrás, la tapa y la base son plástico; el transparente se pinta sobre un gris claro
  // para que no se vea el fondo a través de la caja.
  const shell = `linear-gradient(${plastic}, ${plastic}), #b4b9bf`
  const below = (color: string) =>
    C ? `linear-gradient(to bottom, transparent ${C}px, ${color} ${C}px)` : color
  const capY = `translateY(${(C - H) / 2}px)`
  const at = {
    front: `translateZ(${D / 2}px)`,
    back: `rotateY(180deg) translateZ(${D / 2}px)`,
    spine: `rotateY(${-SPINE_ANGLE}deg) translateZ(${W / 2}px)`,
    edge: `rotateY(${SPINE_ANGLE}deg) translateZ(${W / 2}px)`,
  }
  const sides: [keyof typeof at, number][] = [
    ['front', W],
    ['back', W],
    ['spine', D],
    ['edge', D],
  ]
  return (
    <>
      {face(
        'front',
        W + 2 * LIP,
        H + 2 * LIP,
        at.front,
        <Front item={item} w={W} h={H} cap={C} plastic={plastic} />,
        below(body),
      )}
      {face(
        'back',
        W + 2 * LIP,
        H + 2 * LIP,
        at.back,
        <Back item={item} w={W} file={back} cap={C} plastic={plastic} />,
        below(body),
      )}
      {face(
        'spine',
        D,
        H,
        at.spine,
        <SpineArt item={item} k={k} fontSize={Math.min(15, (D - 2 * pad.x) * 0.58)} min={4} sync />,
        side ? SIDE_PLASTIC : below(body),
        side ? 'sc-side' : '',
        side ? { padding: `${pad.y}px ${pad.x}px`, boxSizing: 'border-box' } : undefined,
      )}
      {face(
        'edge',
        D,
        H,
        at.edge,
        null,
        C
          ? `linear-gradient(to bottom, ${plastic} ${C}px, transparent ${C}px), linear-gradient(to bottom, transparent ${C}px, ${plastic} ${C}px), linear-gradient(to bottom, transparent ${C}px, #b4b9bf ${C}px)`
          : shell,
        'sc-shell',
      )}
      {face(
        'top',
        W,
        D,
        `rotateX(90deg) translateZ(${H / 2}px)`,
        null,
        C ? plastic : shell,
        C ? 'sc-plastic' : 'sc-shell',
      )}
      {face('bottom', W, D, `rotateX(-90deg) translateZ(${H / 2}px)`, null, shell, 'sc-shell')}
      {C > 0 && (
        <>
          {sides.map(([key, w]) =>
            face(
              `in-${key}`,
              w,
              C,
              `${capY} ${at[key]} rotateY(180deg)`,
              null,
              plastic,
              'sc-plastic',
            ),
          )}
          {face(
            'in-top',
            W,
            D,
            `rotateX(-90deg) translateZ(${-H / 2}px)`,
            null,
            plastic,
            'sc-plastic',
          )}
          {face('floor', W, D, `rotateX(90deg) translateZ(${H / 2 - C}px)`, null, edge)}
        </>
      )}
    </>
  )
})

/** La cabecera de plástico sobre una cara sin carátula (PS3): el resto de la cara va debajo. */
function Cap({ cap, plastic }: { cap: number; plastic: string }) {
  return cap > 0 ? <i className="sc-cap" style={{ height: cap, background: plastic }} /> : null
}
const underCap = (cap: number): CSSProperties =>
  cap > 0 ? { height: 'auto', flex: 1, minHeight: 0 } : {}

type CapProps = { cap: number; plastic: string }

function Front({
  item,
  w,
  h,
  cap,
  plastic,
}: { item: ItemSummary; w: number; h: number } & CapProps) {
  if (item.cover)
    return (
      <CoverArt
        src={mediaUrl(item.cover)}
        platform={item.platform}
        format={item.boxFormat}
        caseColor={item.caseColor}
        sync
      />
    )
  const p = platform(item.platform)
  const style: CSSProperties = { fontSize: Math.max(10, w * 0.035), ...underCap(cap) }
  return (
    <>
      <Cap cap={cap} plastic={plastic} />
      <div className="sc-blank" style={style}>
        <span
          className="band"
          style={{ background: MAKER_COLOR[p.maker] ?? 'var(--grm-tinta)', height: h * 0.08 }}
        >
          {p.short}
          <span>{market(item.market).short}</span>
        </span>
        <b style={{ fontSize: Math.max(14, w * 0.09) }}>{item.title}</b>
        <span className="foot">
          <span>{item.year ?? ''}</span>
          <span>{item.registry}</span>
        </span>
      </div>
    </>
  )
}

function Back({
  item,
  w,
  file,
  cap,
  plastic,
}: { item: ItemSummary; w: number; file: string | null } & CapProps) {
  if (file)
    return (
      <CoverArt
        src={mediaUrl(file)}
        platform={item.platform}
        format={item.boxFormat}
        caseColor={item.caseColor}
        side="back"
        sync
      />
    )
  const p = platform(item.platform)
  const lines = (n: number, seed: number) =>
    Array.from({ length: n }, (_, i) => (
      <i key={i} className="ln" style={{ width: `${60 + ((seed * (i + 3) * 7) % 38)}%` }} />
    ))
  return (
    <>
      <Cap cap={cap} plastic={plastic} />
      <div className="sc-backblank" style={{ fontSize: Math.max(9, w * 0.028), ...underCap(cap) }}>
        <b>{item.title}</b>
        {lines(5, item.id)}
        <span className="shots">
          {[0, 1, 2, 3].map((i) => (
            <i key={i} />
          ))}
        </span>
        {lines(3, item.id + 7)}
        <span className="foot">
          <span>
            {p.name}
            {` · ${market(item.market).name}`}
          </span>
          <span>{item.registry}</span>
        </span>
      </div>
    </>
  )
}
