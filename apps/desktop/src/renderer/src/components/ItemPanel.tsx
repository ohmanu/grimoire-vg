import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type CSSProperties,
  type ReactNode,
} from 'react'
import {
  BOX_FORMATS,
  CASE_COLORS,
  PLATFORM_BOXES,
  COMPLETENESS,
  CONDITIONS,
  ItemInputSchema,
  PLATFORMS,
  boxFormat as boxFormatById,
  hasPlatinum,
  statusesFor,
  DEFAULT_MARKET,
  market,
  marketFor,
  casePlastic,
  defaultBoxFormat,
  resolveBoxSize,
  spineStyle,
  type BoxSize,
  type ItemDetail,
  type ItemInput,
  type MarketId,
  type MediaKind,
  type MetaGame,
  type PlatformId,
} from '@grimoire/core'
import { COMPLETENESS_LABEL, CONDITION_LABEL, STATUS_LABEL, plural } from '../labels'
import { mediaUrl, tempUrl } from '../media'
import {
  importTempImages,
  useDeleteItems,
  useItem,
  useMedia,
  useMetaStatus,
  useSaveItem,
  useScribeStatus,
  useSigils,
} from '../queries'
import { call } from '../api'
import { requestPanel, useUi, type Draft } from '../store'
import { useScribe } from '../scribe'
import { cancelCovers, coversInBackground, faceList, useCovers } from '../covers'
import { platform as platformOf } from '@grimoire/core/platforms'
import { SigilMark } from '@grimoire/ui'
import { Cover, CoverArt } from './Cover'
import { SigilInput } from './SigilInput'
import { ItemValue } from './ItemValue'
import { MarketOptions } from './MarketOptions'
import { MetaSearch } from './MetaSearch'
import { goToNeighbour, neighbour, showBox } from './selection'

/** Estado del formulario: todo texto, como lo escribe la persona. Se convierte al guardar. */
type Form = {
  title: string
  igdbId: number | null
  originalTitle: string
  year: string
  developers: string
  publishers: string
  genres: string
  summary: string
  platform: PlatformId
  market: string
  edition: string
  releaseDate: string
  barcode: string
  productCode: string
  boxFormatId: string
  caseColor: string
  widthMm: string
  heightMm: string
  spineMm: string
  completeness: string
  condition: string
  acquiredAt: string
  price: string
  acquiredFrom: string
  status: string
  playtimeH: string
  personalRating: number | null
  notes: string
  sigils: string[]
}

const str = (v: string | number | null | undefined) => (v == null ? '' : String(v))
const list = (l: readonly string[]) => l.join(', ')

function toForm(d: ItemDetail | null, lastPlatform: PlatformId): Form {
  return {
    title: str(d?.title),
    igdbId: d?.igdbId ?? null,
    originalTitle: str(d?.originalTitle),
    year: str(d?.year),
    developers: list(d?.developers ?? []),
    publishers: list(d?.publishers ?? []),
    genres: list(d?.genres ?? []),
    summary: str(d?.summary),
    platform: d?.platform ?? lastPlatform,
    market: d?.market ?? DEFAULT_MARKET,
    edition: str(d?.edition),
    releaseDate: str(d?.releaseDate),
    barcode: str(d?.barcode),
    productCode: str(d?.productCode),
    boxFormatId: str(d?.boxFormatId),
    caseColor: str(d?.caseColor),
    widthMm: str(d?.widthMm),
    heightMm: str(d?.heightMm),
    spineMm: str(d?.spineMm),
    // Lo normal en esta colección: completo y como nuevo.
    completeness: d ? str(d.completeness) : 'cib',
    condition: d ? str(d.condition) : 'mint',
    acquiredAt: str(d?.acquiredAt),
    price: d?.acquiredPriceCents != null ? (d.acquiredPriceCents / 100).toFixed(2) : '',
    acquiredFrom: str(d?.acquiredFrom),
    status: d?.status ?? 'backlog',
    playtimeH: str(d?.playtimeH),
    personalRating: d?.personalRating ?? null,
    notes: str(d?.notes),
    sigils: d?.sigils ?? [],
  }
}

const num = (s: string) => {
  const t = s.trim().replace(',', '.')
  return t === '' ? null : Number(t)
}
const split = (s: string) =>
  s
    .split(/[,;]/)
    .map((x) => x.trim())
    .filter(Boolean)
const opt = (s: string) => (s === '' ? null : s)

function toInput(f: Form, currency: string): ItemInput {
  const price = num(f.price)
  return {
    title: f.title,
    igdbId: f.igdbId,
    originalTitle: f.originalTitle,
    year: num(f.year),
    developers: split(f.developers),
    publishers: split(f.publishers),
    genres: split(f.genres),
    summary: f.summary,
    platform: f.platform,
    market: f.market as MarketId,
    edition: f.edition,
    releaseDate: opt(f.releaseDate.trim()),
    barcode: f.barcode,
    productCode: f.productCode,
    boxFormatId: opt(f.boxFormatId) as ItemInput['boxFormatId'],
    caseColor: opt(f.caseColor) as ItemInput['caseColor'],
    widthMm: num(f.widthMm),
    heightMm: num(f.heightMm),
    spineMm: num(f.spineMm),
    completeness: opt(f.completeness) as ItemInput['completeness'],
    condition: opt(f.condition) as ItemInput['condition'],
    acquiredAt: opt(f.acquiredAt.trim()),
    acquiredPriceCents: price == null ? null : Math.round(price * 100),
    acquiredCurrency: currency,
    acquiredFrom: f.acquiredFrom,
    status: f.status as ItemInput['status'],
    playtimeH: num(f.playtimeH),
    personalRating: f.personalRating,
    notes: f.notes,
    sigils: f.sigils,
  }
}

const FIELD_OF: Partial<Record<string, keyof Form>> = { acquiredPriceCents: 'price' }

type Pending = Partial<Record<'front' | 'back' | 'spine', string>>

/**
 * Vuelca una ficha de IGDB en el formulario. En el alta lo rellena todo; al editar solo completa
 * lo que está vacío, para no pisar lo que ya escribiste. Si al editar eliges otra ficha (otro juego u
 * otra edición), el título y la edición pasan a ser los de esa ficha.
 */
function applyMeta(p: Form, m: MetaGame, editing: boolean): Form {
  const fill = (cur: string, v: string | null) => (editing && cur.trim() ? cur : (v ?? ''))
  const other = !editing || p.igdbId !== m.igdbId
  return {
    ...p,
    igdbId: m.igdbId,
    title: other || !p.title.trim() ? m.title : p.title,
    edition: (other && m.edition) || p.edition || (m.edition ?? ''),
    originalTitle: fill(p.originalTitle, m.originalTitle),
    year: fill(p.year, m.year == null ? null : String(m.year)),
    developers: fill(p.developers, list(m.developers)),
    publishers: fill(p.publishers, list(m.publishers)),
    genres: fill(p.genres, list(m.genres)),
    summary: fill(p.summary, m.summary),
    releaseDate: fill(p.releaseDate, m.releaseDate),
  }
}

/** Formulario de alta a partir de un borrador (y de su ficha de IGDB, si ya se trajo). */
function draftForm(d: Draft, m: MetaGame | null): Form {
  const base = {
    ...toForm(null, d.platform ?? lastPlatform),
    title: d.title,
    igdbId: d.igdbId,
    edition: d.edition ?? '',
    market: marketFor(d.region),
  }
  return m ? applyMeta(base, m, false) : base
}

/** El ejemplar listo para guardar desde un borrador, sin pasar por el formulario. */
export function draftInput(d: Draft, m: MetaGame | null): ItemInput {
  return toInput(draftForm(d, m), 'EUR')
}

/** Ficha lateral: alta y edición de un ejemplar y de su obra. */
export function ItemPanel({ order }: { order: readonly number[] }) {
  const panel = useUi((s) => s.panel)
  const id = panel.mode === 'item' ? panel.id : null
  const q = useItem(id)

  if (panel.mode !== 'item' && panel.mode !== 'new') return null
  if (id != null && q.isPending) return <aside className="panel" aria-busy="true" />
  if (id != null && !q.data)
    return (
      <aside className="panel">
        <p className="muted pad">Este ejemplar ya no existe.</p>
      </aside>
    )
  const detail = q.data ?? null
  // La clave reinicia el formulario al cambiar de ejemplar; los cambios de fuera se mezclan dentro.
  const draft = panel.mode === 'new' ? (panel.draft ?? null) : null
  return (
    <ItemForm
      key={detail ? `item:${detail.id}` : `new:${JSON.stringify(draft)}`}
      detail={detail}
      draft={draft}
      order={order}
    />
  )
}

let lastPlatform: PlatformId = 'ps2'

/** Mezcla lo que llega de fuera con lo que se está editando: gana lo tocado a mano. */
function mergeForm(was: Form, cur: Form, next: Form): Form {
  const out = { ...next }
  for (const k of Object.keys(next) as (keyof Form)[]) {
    if (JSON.stringify(cur[k]) !== JSON.stringify(was[k]))
      (out as Record<keyof Form, unknown>)[k] = cur[k]
  }
  return out
}

function ItemForm({
  detail,
  draft,
  order,
}: {
  detail: ItemDetail | null
  draft: Draft | null
  order: readonly number[]
}) {
  const initial = useMemo(
    () => (draft && !detail ? draftForm(draft, null) : toForm(detail, lastPlatform)),
    [detail, draft],
  )
  const [f, setF] = useState<Form>(initial)
  // Un ejemplar guardado se abre para leer; el alta, directamente para editar.
  const [editing, setEditing] = useState(!detail)
  // Si la ficha cambia por fuera (la rellena Claude, se edita en bloque…), cada campo que no
  // habías tocado toma el valor nuevo y los que estabas editando se quedan como los dejaste.
  const shown = useRef(initial)
  // Tras guardar, la ficha que vuelve de la BBDD es la buena (normalizada): se toma entera.
  const adopt = useRef(false)
  useEffect(() => {
    const was = shown.current
    shown.current = initial
    if (was === initial) return
    if (adopt.current) {
      adopt.current = false
      setF(initial)
    } else setF((cur) => mergeForm(was, cur, initial))
  }, [initial])
  const [errors, setErrors] = useState<Partial<Record<keyof Form, string>>>({})
  const setDirty = useUi((s) => s.setDirty)
  const setPanel = useUi((s) => s.setPanel)
  const notify = useUi((s) => s.notify)
  const ask = useUi((s) => s.ask)
  const sigils = useSigils().data ?? []
  const save = useSaveItem()
  const del = useDeleteItems()
  const titleRef = useRef<HTMLInputElement>(null)
  const formRef = useRef<HTMLFormElement>(null)
  // Imágenes ya descargadas que se guardarán con el alta.
  const [pending, setPending] = useState<Pending>({})
  const meta = useMetaStatus().data
  const claude = useScribeStatus().data
  // En el alta se empieza por la búsqueda de IGDB; sin IGDB, por el título.
  useEffect(() => {
    if (!detail && meta && !meta.igdb) titleRef.current?.focus()
  }, [detail, meta])

  const dirty = useMemo(() => JSON.stringify(f) !== JSON.stringify(initial), [f, initial])
  useEffect(() => setDirty(dirty), [dirty, setDirty])

  const set = <K extends keyof Form>(k: K, v: Form[K]) => {
    setF((p) => ({ ...p, [k]: v }))
    if (errors[k]) setErrors((e) => ({ ...e, [k]: undefined }))
  }
  const fmt = defaultBoxFormat(f.platform)

  function onMeta(m: MetaGame) {
    setF((p) => applyMeta(p, m, !!detail))
    const got: Pending = {}
    for (const k of ['front', 'back', 'spine'] as const) {
      const img = m.images[k]
      // Al editar no se sustituye una imagen que ya tenga el ejemplar.
      if (img && !detail?.media.some((x) => x.kind === k)) got[k] = img.tmp
    }
    if (detail) {
      if (Object.keys(got).length)
        importTempImages(detail.id, got).catch((e: unknown) =>
          notify(e instanceof Error ? e.message : String(e), 'error'),
        )
    } else setPending(got)
  }

  // Un borrador con ficha de IGDB trae la ficha completa (con imágenes) nada más abrirse.
  const fetched = useRef(false)
  useEffect(() => {
    if (detail || !draft?.igdbId || fetched.current) return
    fetched.current = true
    call('meta:game', {
      igdbId: draft.igdbId,
      platform: draft.platform ?? lastPlatform,
      region: draft.region,
    }).then(onMeta, (e: unknown) => notify(e instanceof Error ? e.message : String(e), 'error'))
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo al abrir
  }, [])

  function onBarcode(code: string, platform: PlatformId | null) {
    setF((p) => ({
      ...p,
      barcode: detail && p.barcode.trim() ? p.barcode : code,
      platform: !detail && platform ? platform : p.platform,
    }))
  }
  const caseOptions = PLATFORM_BOXES[f.platform].caseOptions
  const caseDefault =
    Object.values(CASE_COLORS).find((c) => c.color === PLATFORM_BOXES[f.platform].case)?.name ??
    'el de la plataforma'
  const box = BOX_FORMATS.find((b) => b.id === (f.boxFormatId || fmt?.id))

  // La caja tal como está en el formulario: cambia al momento con la plataforma, el formato o las medidas.
  const own = (k: 'widthMm' | 'heightMm' | 'spineMm') => {
    const n = num(f[k])
    return n != null && n > 0 ? { [k]: n } : {}
  }
  const look: BoxLook = {
    platform: f.platform,
    format: box?.id ?? null,
    caseColor: f.caseColor || null,
    capMm: spineStyle(f.platform, f.edition, f.title).capMm ?? 0,
    size: resolveBoxSize({ ...own('widthMm'), ...own('heightMm'), ...own('spineMm') }, box) ?? {
      widthMm: 135,
      heightMm: 190,
      spineMm: 14,
    },
  }

  function submit() {
    const input = toInput(f, detail?.acquiredCurrency ?? 'EUR')
    const parsed = ItemInputSchema.safeParse(input)
    if (!parsed.success) {
      const errs: Partial<Record<keyof Form, string>> = {}
      for (const i of parsed.error.issues) {
        const k = String(i.path[0])
        const field = (FIELD_OF[k] ?? k) as keyof Form
        errs[field] ??= i.code === 'invalid_type' ? 'Número no válido' : i.message
      }
      setErrors(errs)
      return
    }
    lastPlatform = f.platform
    save.mutate(
      { id: detail?.id ?? null, data: input },
      {
        onSuccess: async (item) => {
          if (detail) {
            adopt.current = true
            setEditing(false)
          }
          notify(detail ? 'Guardado' : `${item.registry} · ${item.title} añadido`)
          setDirty(false)
          if (!detail && Object.keys(pending).length)
            await importTempImages(item.id, pending).catch((e: unknown) =>
              notify(e instanceof Error ? e.message : String(e), 'error'),
            )
          // La portada de IGDB es provisional: Claude busca las de la caja de verdad.
          if (!detail && claude?.loggedIn) coversInBackground(item.id, ['front'])
          if (!detail && draft?.trayKey)
            useScribe.getState().patchItem(draft.trayKey, { state: 'added', itemId: item.id })
          if (!detail) setPanel({ mode: 'item', id: item.id })
        },
      },
    )
  }

  function remove() {
    if (!detail) return
    ask({
      title: `¿Borrar ${detail.title}?`,
      message: `${detail.registry} se borra con sus imágenes. No se puede deshacer.`,
      confirmLabel: 'Borrar',
      danger: true,
      onConfirm: () =>
        del.mutate([detail.id], {
          onSuccess: () => {
            setPanel({ mode: 'closed' })
            notify(`${detail.registry} borrado`)
          },
        }),
    })
  }

  const text = (
    k: keyof Form,
    label: string,
    props: ComponentProps<'input'> = {},
    wide = false,
  ) => (
    <Field label={label} error={errors[k]} wide={wide}>
      <input
        value={f[k] as string}
        onChange={(e) => set(k, e.target.value as never)}
        aria-invalid={!!errors[k]}
        {...props}
      />
    </Field>
  )
  const select = (k: keyof Form, label: string, options: [string, string][], blank = '—') => (
    <Field label={label} error={errors[k]}>
      <select value={f[k] as string} onChange={(e) => set(k, e.target.value as never)}>
        {blank && <option value="">{blank}</option>}
        {options.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    </Field>
  )

  if (detail && !editing)
    return (
      <ItemRead detail={detail} order={order} onEdit={() => setEditing(true)} onRemove={remove} />
    )

  return (
    <aside className="panel" aria-label={detail ? `Ficha de ${detail.title}` : 'Nuevo ejemplar'}>
      <form
        ref={formRef}
        className="panel-form"
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
        onKeyDown={(e) => {
          if ((e.ctrlKey || e.metaKey) && (e.key === 's' || e.key === 'Enter')) {
            e.preventDefault()
            submit()
          }
        }}
      >
        <header className="panel-head">
          <span className="eyebrow">{detail ? detail.registry : 'Nuevo ejemplar'}</span>
          {detail && (
            <button
              type="button"
              className="btn ghost panel-box"
              title="Ver la caja en 3D"
              onClick={() => showBox(detail.id)}
            >
              Ver caja
            </button>
          )}
          <button
            type="button"
            className="icon"
            aria-label="Cerrar ficha"
            onClick={() => requestPanel({ mode: 'closed' })}
          >
            ×
          </button>
        </header>

        <div className="panel-body">
          <MetaSearch
            key={detail?.id ?? 'new'}
            platform={f.platform}
            region={market(f.market as MarketId).region}
            initial={detail?.title ?? draft?.title ?? ''}
            autoFocus={!detail}
            onApply={onMeta}
            onBarcode={onBarcode}
          />
          <input
            ref={titleRef}
            className="title-input"
            value={f.title}
            placeholder="Título del juego"
            aria-label="Título"
            aria-invalid={!!errors.title}
            onChange={(e) => set('title', e.target.value)}
          />
          {errors.title && <p className="err">{errors.title}</p>}
          {detail && detail.siblings > 0 && (
            <p className="hint">
              Comparte la obra con {plural(detail.siblings, 'ejemplar más', 'ejemplares más')}:
              título, compañías y resumen cambian en todos.
            </p>
          )}

          {!detail && Object.keys(pending).length > 0 && (
            <PendingImages
              pending={pending}
              look={look}
              onRemove={(k) =>
                setPending((p) => {
                  const { [k]: _gone, ...rest } = p
                  return rest
                })
              }
            />
          )}

          <Group title="Ejemplar">
            <Field label="Plataforma">
              <select
                value={f.platform}
                onChange={(e) => {
                  const next = e.target.value as PlatformId
                  set('platform', next)
                  if (f.status === 'platinum' && !hasPlatinum(next)) set('status', 'completed')
                }}
              >
                {PLATFORMS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Versión">
              <select value={f.market} onChange={(e) => set('market', e.target.value)}>
                <MarketOptions />
              </select>
            </Field>
            {text('edition', 'Edición', { placeholder: 'Regular' })}
            {select(
              'completeness',
              'Completitud',
              COMPLETENESS.map((c) => [c, COMPLETENESS_LABEL[c]]),
            )}
            {select(
              'condition',
              'Estado',
              CONDITIONS.map((c) => [c, CONDITION_LABEL[c]]),
            )}
            {text('releaseDate', 'Fecha de esta edición', { placeholder: 'AAAA-MM-DD' })}
            {text('productCode', 'Código de producto', { placeholder: 'SLES-51156' })}
            {text('barcode', 'Código de barras', { inputMode: 'numeric' })}
          </Group>

          <Group
            title="Caja"
            note={box ? `${box.widthMm} × ${box.heightMm} × ${box.spineMm} mm` : undefined}
          >
            {select(
              'boxFormatId',
              'Formato',
              BOX_FORMATS.map((b) => [b.id, b.name]),
              fmt ? `Por defecto (${fmt.name})` : '—',
            )}
            {caseOptions &&
              select(
                'caseColor',
                'Plástico',
                caseOptions.map((c) => [c, CASE_COLORS[c].name]),
                `Por defecto (${caseDefault})`,
              )}
            <Field label="Medidas propias (mm)" wide>
              <div className="mm">
                {(['widthMm', 'heightMm', 'spineMm'] as const).map((k, i) => (
                  <input
                    key={k}
                    value={f[k]}
                    inputMode="decimal"
                    placeholder={box ? String([box.widthMm, box.heightMm, box.spineMm][i]) : ''}
                    aria-label={['Ancho', 'Alto', 'Lomo'][i]}
                    aria-invalid={!!errors[k]}
                    onChange={(e) => set(k, e.target.value)}
                  />
                ))}
              </div>
            </Field>
          </Group>

          <Group title="Obra">
            {text('originalTitle', 'Título original')}
            {text('year', 'Año', { inputMode: 'numeric', placeholder: 'AAAA' })}
            {text('developers', 'Desarrolla', { placeholder: 'Separadas por comas' })}
            {text('publishers', 'Edita')}
            {text('genres', 'Géneros', {}, true)}
            <Field label="Resumen" wide error={errors.summary}>
              <textarea
                rows={3}
                value={f.summary}
                onChange={(e) => set('summary', e.target.value)}
              />
            </Field>
          </Group>

          <Group title="Tu partida">
            {select(
              'status',
              'Partida',
              statusesFor(f.platform).map((s) => [s, STATUS_LABEL[s]]),
              '',
            )}
            {text('playtimeH', 'Horas', { inputMode: 'decimal' })}
            <Field label="Valoración" wide>
              <div className="rating" role="radiogroup" aria-label="Valoración de 1 a 10">
                {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
                  <button
                    key={n}
                    type="button"
                    role="radio"
                    aria-checked={f.personalRating === n}
                    data-on={(f.personalRating ?? 0) >= n || undefined}
                    onClick={() => set('personalRating', f.personalRating === n ? null : n)}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </Field>
            <Field label="Sigils" wide>
              <SigilInput
                value={f.sigils}
                onChange={(v) => set('sigils', v)}
                suggestions={sigils.map((x) => x.name)}
              />
            </Field>
            <Field label="Notas" wide error={errors.notes}>
              <textarea rows={3} value={f.notes} onChange={(e) => set('notes', e.target.value)} />
            </Field>
          </Group>

          <Group title="Adquisición">
            {text('acquiredAt', 'Fecha', { placeholder: 'AAAA-MM-DD' })}
            {text('price', `Precio (${detail?.acquiredCurrency ?? 'EUR'})`, {
              inputMode: 'decimal',
            })}
            {text('acquiredFrom', 'Dónde', { placeholder: 'Tienda, mercadillo, regalo…' }, true)}
          </Group>

          {detail && (
            <fieldset className="group">
              <legend>Carátulas</legend>
              <Images detail={detail} look={look} />
              <CoverSearch detail={detail} />
            </fieldset>
          )}

          {detail && (
            <p className="stamp">
              Registrado el {new Date(detail.createdAt).toLocaleDateString('es')} · modificado el{' '}
              {new Date(detail.updatedAt).toLocaleDateString('es')}
            </p>
          )}
        </div>

        <footer className="panel-foot">
          {detail && (
            <button type="button" className="btn ghost danger" onClick={remove}>
              Borrar
            </button>
          )}
          <span className="grow" />
          {detail && (
            <button
              type="button"
              className="btn ghost"
              onClick={() => {
                setF(initial)
                setErrors({})
                setEditing(false)
              }}
            >
              {dirty ? 'Descartar' : 'Volver'}
            </button>
          )}
          <span className="kbd">Ctrl+S</span>
          <button
            type="submit"
            className="btn primary"
            disabled={save.isPending || (!!detail && !dirty)}
          >
            {detail ? 'Guardar' : 'Añadir al grimorio'}
          </button>
        </footer>
      </form>
    </aside>
  )
}

/** La ficha para leer: la portada, el título y lo que se sabe del ejemplar, sin campos. */
function ItemRead({
  detail: d,
  order,
  onEdit,
  onRemove,
}: {
  detail: ItemDetail
  /** Los ejemplares a la vista, en su orden: por ahí se pasa al anterior y al siguiente. */
  order: readonly number[]
  onEdit: () => void
  onRemove: () => void
}) {
  const fmt = (d.boxFormatId && boxFormatById(d.boxFormatId)) || defaultBoxFormat(d.platform)
  const w = d.widthMm ?? fmt?.widthMm ?? 135
  const h = d.heightMm ?? fmt?.heightMm ?? 190
  const front = d.media.find((m) => m.kind === 'front')?.file ?? null
  const p = platformOf(d.platform)
  const price =
    d.acquiredPriceCents != null
      ? (d.acquiredPriceCents / 100).toLocaleString('es', {
          style: 'currency',
          currency: d.acquiredCurrency ?? 'EUR',
        })
      : null
  const date = (s: string | null) => {
    if (!s) return null
    const [y, m, day] = s.split('-').map(Number)
    if (!m) return String(y)
    return new Date(y!, m - 1, day ?? 1).toLocaleDateString('es', {
      year: 'numeric',
      month: 'long',
      ...(day && { day: 'numeric' }),
    })
  }
  const rows = (list: [string, ReactNode][]) => list.filter(([, v]) => v != null && v !== '')
  const sections: [string, [string, ReactNode][]][] = [
    [
      'Ejemplar',
      rows([
        ['Versión', market(d.market ?? DEFAULT_MARKET).name],
        ['Edición', d.edition ?? 'Regular'],
        ['Completitud', d.completeness && COMPLETENESS_LABEL[d.completeness]],
        ['Estado', d.condition && CONDITION_LABEL[d.condition]],
        ['Caja', fmt?.name],
        ['Esta edición', date(d.releaseDate)],
        ['Código', d.productCode],
        ['Código de barras', d.barcode],
      ]),
    ],
    [
      'Obra',
      rows([
        ['Título original', d.originalTitle !== d.title ? d.originalTitle : null],
        ['Desarrolla', d.developers.join(', ')],
        ['Edita', d.publishers.join(', ')],
        ['Géneros', d.genres.join(', ')],
      ]),
    ],
    [
      'Adquisición',
      rows([
        ['Fecha', date(d.acquiredAt)],
        ['Precio', price],
        ['Dónde', d.acquiredFrom],
      ]),
    ],
  ]
  const facts = [p.name, market(d.market ?? DEFAULT_MARKET).name, d.edition, d.year].filter(Boolean)

  return (
    <aside className="panel read" aria-label={`Ficha de ${d.title}`}>
      <header className="panel-head">
        <span className="eyebrow">{d.registry}</span>
        <button
          type="button"
          className="btn ghost panel-box"
          title="Ver la caja en 3D"
          onClick={() => showBox(d.id)}
        >
          Ver caja
        </button>
        <button
          type="button"
          className="icon"
          aria-label="Cerrar ficha"
          onClick={() => requestPanel({ mode: 'closed' })}
        >
          ×
        </button>
      </header>

      <div className="panel-body">
        <div className="read-hero">
          <button
            type="button"
            className="read-cover"
            title="Ver la caja en 3D"
            onClick={() => showBox(d.id)}
          >
            <Cover
              item={{
                title: d.title,
                platform: d.platform,
                cover: front,
                widthMm: w,
                heightMm: h,
                registry: d.registry,
                boxFormat: fmt?.id ?? null,
                caseColor: d.caseColor,
              }}
              scale={Math.min(240 / w, 300 / h)}
            />
          </button>
          <h1 className="read-title">{d.title}</h1>
          <p className="read-facts">{facts.join(' · ')}</p>
          <div className="read-play">
            <span className="read-status" data-status={d.status}>
              {STATUS_LABEL[d.status]}
            </span>
            {d.playtimeH != null && <span>{d.playtimeH} h</span>}
            {d.personalRating != null && (
              <span className="read-rating" title="Tu valoración">
                {d.personalRating}
                <small>/10</small>
              </span>
            )}
          </div>
          {d.sigils.length > 0 && (
            <ul className="read-sigils">
              {d.sigils.map((s) => (
                <li key={s}>
                  <SigilMark />
                  {s}
                </li>
              ))}
            </ul>
          )}
        </div>

        {d.summary && <p className="read-summary">{d.summary}</p>}
        {d.notes && (
          <blockquote className="read-notes">
            <span className="lbl">Tus notas</span>
            {d.notes}
          </blockquote>
        )}

        <ItemValue key={d.id} detail={d} />

        {sections.map(
          ([title, list]) =>
            list.length > 0 && (
              <section key={title} className="read-section">
                <h2 className="lbl">{title}</h2>
                <dl>
                  {list.map(([k, v]) => (
                    <div key={k}>
                      <dt>{k}</dt>
                      <dd>{v}</dd>
                    </div>
                  ))}
                </dl>
              </section>
            ),
        )}

        {d.siblings > 0 && (
          <p className="hint">
            Comparte la obra con {plural(d.siblings, 'ejemplar más', 'ejemplares más')}.
          </p>
        )}
        <p className="stamp">
          Registrado el {new Date(d.createdAt).toLocaleDateString('es')} · modificado el{' '}
          {new Date(d.updatedAt).toLocaleDateString('es')}
        </p>
      </div>

      <footer className="panel-foot">
        <button type="button" className="btn ghost danger" onClick={onRemove}>
          Borrar
        </button>
        <span className="grow" />
        <button type="button" className="btn primary" onClick={onEdit}>
          Editar
        </button>
        <span className="pager">
          <button
            type="button"
            className="icon"
            aria-label="Ejemplar anterior"
            title="Anterior (←)"
            disabled={neighbour(order, d.id, -1) == null}
            onClick={() => goToNeighbour(order, d.id, -1)}
          >
            ‹
          </button>
          <button
            type="button"
            className="icon"
            aria-label="Ejemplar siguiente"
            title="Siguiente (→)"
            disabled={neighbour(order, d.id, 1) == null}
            onClick={() => goToNeighbour(order, d.id, 1)}
          >
            ›
          </button>
        </span>
      </footer>
    </aside>
  )
}

function Group({
  title,
  note,
  children,
}: {
  title: string
  note?: string | undefined
  children: ReactNode
}) {
  return (
    <fieldset className="group">
      <legend>
        {title}
        {note && <span className="muted"> · {note}</span>}
      </legend>
      <div className="fields">{children}</div>
    </fieldset>
  )
}

function Field({
  label,
  error,
  wide,
  children,
}: {
  label: string
  error?: string | undefined
  wide?: boolean
  children: ReactNode
}) {
  return (
    <label className={wide ? 'field wide' : 'field'}>
      <span className="lbl">{label}</span>
      {children}
      {error && <span className="err">{error}</span>}
    </label>
  )
}

/** Cómo es la caja del ejemplar, para dibujar sus caras con su proporción y su plástico. */
interface BoxLook {
  platform: PlatformId
  format: string | null
  caseColor: string | null
  /** Cabecera de plástico sin carátula (PS3). */
  capMm: number
  size: BoxSize
}

/** Las tres caras en fila y a la misma escala: cada hueco tiene la proporción de esa cara de la caja. */
function Slots({ look, children }: { look: BoxLook; children: ReactNode }) {
  const { widthMm, heightMm, spineMm } = look.size
  const vars = { '--w': widthMm, '--h': heightMm, '--s': spineMm } as CSSProperties
  return (
    <div className="slots-box" style={vars}>
      <div className="slots">{children}</div>
    </div>
  )
}

/** La imagen de una cara, entera y sin deformar; lo que no cubre es el plástico de la caja. */
function FaceArt({ kind, src, look }: { kind: MediaKind; src: string; look: BoxLook }) {
  const { platform, format, caseColor, capMm, size } = look
  if (kind !== 'spine')
    return (
      <CoverArt
        src={src}
        platform={platform}
        format={format}
        caseColor={caseColor}
        side={kind === 'back' ? 'back' : 'front'}
      />
    )
  const cap = `${(capMm / size.heightMm) * 100}%`
  return (
    <span className="cover-art" style={{ background: casePlastic(platform, caseColor) }}>
      <img
        src={src}
        alt=""
        draggable={false}
        style={{ left: 0, top: cap, width: '100%', height: `calc(100% - ${cap})` }}
      />
    </span>
  )
}

/** Imágenes de la búsqueda, a la espera del alta. */
function PendingImages({
  pending,
  look,
  onRemove,
}: {
  pending: Pending
  look: BoxLook
  onRemove: (kind: keyof Pending) => void
}) {
  return (
    <Slots look={look}>
      {SLOTS.map(([kind, label]) => {
        const tmp = pending[kind as keyof Pending]
        return (
          <div key={kind} className="slot" data-kind={kind}>
            <div className="drop" data-pending>
              {tmp ? <FaceArt kind={kind} src={tempUrl(tmp)} look={look} /> : <span>—</span>}
            </div>
            <span className="slot-label">
              {label}
              {tmp && (
                <button
                  type="button"
                  className="link"
                  aria-label={`Quitar ${label.toLowerCase()}`}
                  onClick={() => onRemove(kind as keyof Pending)}
                >
                  quitar
                </button>
              )}
            </span>
          </div>
        )
      })}
    </Slots>
  )
}

const SLOTS: [MediaKind, string][] = [
  ['front', 'Portada'],
  ['back', 'Contraportada'],
  ['spine', 'Lomo'],
]

/** Portada, contraportada y lomo: suelta una imagen encima o haz clic para elegirla. */
function Images({ detail, look }: { detail: ItemDetail; look: BoxLook }) {
  const media = useMedia()
  const [over, setOver] = useState<MediaKind | null>(null)
  return (
    <Slots look={look}>
      {SLOTS.map(([kind, label]) => {
        const m = detail.media.find((x) => x.kind === kind)
        const busy =
          media.isPending && media.variables?.via !== 'delete' && media.variables?.kind === kind
        return (
          <div key={kind} className="slot" data-kind={kind}>
            <button
              type="button"
              className="drop"
              data-over={over === kind || undefined}
              aria-busy={busy}
              aria-label={m ? `Cambiar ${label.toLowerCase()}` : `Añadir ${label.toLowerCase()}`}
              onClick={() => media.mutate({ via: 'pick', itemId: detail.id, kind })}
              onDragOver={(e) => {
                e.preventDefault()
                setOver(kind)
              }}
              onDragLeave={() => setOver(null)}
              onDrop={(e) => {
                e.preventDefault()
                setOver(null)
                const file = e.dataTransfer.files[0]
                if (!file) return
                const path = window.grimoire.pathForFile(file)
                if (path) media.mutate({ via: 'path', itemId: detail.id, kind, path })
              }}
            >
              {m ? <FaceArt kind={kind} src={mediaUrl(m.file)} look={look} /> : <span>+</span>}
            </button>
            <span className="slot-label">
              {label}
              {m && (
                <button
                  type="button"
                  className="link"
                  aria-label={`Quitar ${label.toLowerCase()}`}
                  onClick={() => media.mutate({ via: 'delete', id: m.id })}
                >
                  quitar
                </button>
              )}
            </span>
          </div>
        )
      })}
    </Slots>
  )
}

/** Búsqueda de carátulas con Claude para un ejemplar guardado. */
function CoverSearch({ detail }: { detail: ItemDetail }) {
  const key = `item:${detail.id}`
  const job = useCovers((s) => s.jobs[key])
  const claude = useScribeStatus().data
  const ask = useUi((s) => s.ask)
  const busy = job?.status === 'queued' || job?.status === 'running'
  if (!claude?.loggedIn && !job) return null

  const start = () => {
    const has = (['front', 'back', 'spine'] as const).filter((k) =>
      detail.media.some((m) => m.kind === k),
    )
    if (!has.length) return coversInBackground(detail.id, 'all')
    ask({
      title: 'Buscar con Claude',
      message: `Ya tiene ${faceList(has)}. Las que encuentre Claude las sustituirán. De la ficha solo rellena lo que esté vacío.`,
      confirmLabel: 'Buscar y sustituir',
      onConfirm: () => coversInBackground(detail.id, 'all'),
    })
  }

  return (
    <div className="cover-search row">
      {busy ? (
        <>
          <span className="hint" role="status">
            {job.status === 'queued' ? 'En cola…' : (job.step ?? 'Buscando…')}
          </span>
          <button type="button" className="btn ghost" onClick={() => cancelCovers(key)}>
            Cancelar
          </button>
        </>
      ) : (
        <>
          <button
            type="button"
            className="btn ghost"
            disabled={!claude?.loggedIn}
            title="Claude busca en internet la portada, la contraportada y el lomo de esta caja, rellena los datos que falten en la ficha y propone sus sigils"
            onClick={start}
          >
            Buscar con Claude
          </button>
          {job?.status === 'error' && <span className="err">{job.error}</span>}
          {job?.status === 'done' && (
            <span className="hint">
              {job.found.length ? `Encontró ${faceList(job.found)}` : job.notes || 'Sin resultados'}
            </span>
          )}
        </>
      )}
    </div>
  )
}
