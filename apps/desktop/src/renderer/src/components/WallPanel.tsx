import { useState, type ReactNode } from 'react'
import {
  BOX_FORMATS,
  DEFAULT_WALL,
  RACK_COLORS,
  SHELF_MATERIALS,
  WALL_COLORS,
  evenShelfPositions,
  manualShelfPositions,
  rungPositions,
  type BoxFormatOverrides,
  type RackColor,
  type ShelfMaterial,
  type WallConfig,
} from '@grimoire/core'
import { useSaveBoxFormats, useSaveWall, useSettings } from '../queries'
import { requestPanel, useUi } from '../store'
import { SHELF_BG } from '../wall-styles'

/** Configurador de la pared: colores (todo el mueble o un módulo), baldas, recorrido y medidas. */
export function WallPanel() {
  const open = useUi((s) => s.panel.mode === 'wall')
  const settings = useSettings().data
  if (!open || !settings) return null
  return <WallForm wall={settings.wall} formats={settings.boxFormats} />
}

function WallForm({ wall, formats }: { wall: WallConfig; formats: BoxFormatOverrides }) {
  const save = useSaveWall()
  const modules = useUi((s) => s.wallModules)
  const [target, setTarget] = useState<number | 'all'>('all')
  const set = (patch: Partial<WallConfig>) => save.mutate({ ...wall, ...patch })

  const own = target === 'all' ? undefined : wall.modules[target]
  const rack = target === 'all' ? wall.rack : (own?.rack ?? wall.rack)
  const shelf = target === 'all' ? wall.shelf : (own?.shelf ?? wall.shelf)
  const paint = (patch: { rack?: RackColor; shelf?: ShelfMaterial }) => {
    if (target === 'all') return set(patch)
    set({ modules: { ...wall.modules, [target]: { ...wall.modules[target], ...patch } } })
  }
  const unpaint = () => {
    if (target === 'all') return
    const { [target]: _drop, ...rest } = wall.modules
    set({ modules: rest })
  }
  const positions = manualShelfPositions(wall)
  const rungs = rungPositions(wall)

  return (
    <aside className="panel" aria-label="Montaje de la estantería">
      <div className="panel-form">
        <header className="panel-head">
          <span className="eyebrow">Estantería · String Pocket</span>
          <button
            type="button"
            className="icon"
            aria-label="Cerrar"
            onClick={() => requestPanel({ mode: 'closed' })}
          >
            ×
          </button>
        </header>
        <div className="panel-body">
          <p className="hint">
            La app decide cuántos módulos van en cada fila según el ancho de la ventana y el zoom.
            Los cambios se ven al momento.
          </p>

          <Group title="Colores">
            <label className="field wide">
              <span className="lbl">Aplicar a</span>
              <select
                value={String(target)}
                onChange={(e) =>
                  setTarget(e.target.value === 'all' ? 'all' : Number(e.target.value))
                }
              >
                <option value="all">Todo el mueble</option>
                {Array.from({ length: modules }, (_, i) => (
                  <option key={i} value={i}>
                    Módulo {i + 1}
                    {wall.modules[i] ? ' · colores propios' : ''}
                  </option>
                ))}
              </select>
            </label>
            <Swatches label={`Rack · ${RACK_COLORS.find((r) => r.id === rack)!.name}`}>
              {RACK_COLORS.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  role="radio"
                  aria-checked={rack === r.id}
                  aria-label={`Rack ${r.name}`}
                  title={`${r.name} · ${r.code}`}
                  style={{ background: r.hex }}
                  onClick={() => paint({ rack: r.id })}
                />
              ))}
            </Swatches>
            <Swatches label={`Balda · ${SHELF_MATERIALS.find((s) => s.id === shelf)!.name}`}>
              {SHELF_MATERIALS.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  role="radio"
                  aria-checked={shelf === s.id}
                  aria-label={`Balda ${s.name}`}
                  title={s.name}
                  style={{ background: SHELF_BG[s.id] }}
                  onClick={() => paint({ shelf: s.id })}
                />
              ))}
            </Swatches>
            {target === 'all' ? (
              <Swatches label={`Pared · ${WALL_COLORS.find((w) => w.id === wall.wall)!.name}`}>
                {WALL_COLORS.map((w) => (
                  <button
                    key={w.id}
                    type="button"
                    role="radio"
                    className={w.hex ? undefined : 'none'}
                    aria-checked={wall.wall === w.id}
                    aria-label={`Pared ${w.name}`}
                    title={w.name}
                    style={w.hex ? { background: w.hex } : undefined}
                    onClick={() => set({ wall: w.id })}
                  />
                ))}
              </Swatches>
            ) : (
              own && (
                <button type="button" className="link" onClick={unpaint}>
                  Quitar los colores propios del módulo {target + 1}
                </button>
              )
            )}
          </Group>

          <Group title="Baldas">
            <label className="check wide">
              <input
                type="checkbox"
                checked={wall.autoHeight}
                onChange={(e) =>
                  set({
                    autoHeight: e.target.checked,
                    shelfPositionsMm: e.target.checked ? [] : positions,
                  })
                }
              />
              Altura automática: cada módulo lleva las baldas que necesita, cada una en el travesaño
              que deja pasar su caja más alta
            </label>
            {!wall.autoHeight && (
              <div className="field wide">
                <span className="lbl">Baldas por módulo</span>
                <div className="seg small" role="radiogroup" aria-label="Baldas por módulo">
                  {[2, 3, 4, 5].map((n) => (
                    <button
                      key={n}
                      type="button"
                      role="radio"
                      aria-checked={wall.shelvesPerModule === n}
                      aria-selected={wall.shelvesPerModule === n}
                      onClick={() => set({ shelvesPerModule: n, shelfPositionsMm: [] })}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {!wall.autoHeight &&
              positions.map((p, j) => (
                <label key={j} className="field">
                  <span className="lbl">
                    Balda {j + 1}
                    {j > 0 &&
                      ` · ${Math.round(p - positions[j - 1]! - wall.shelfThicknessMm)} mm libres`}
                  </span>
                  <select
                    value={p}
                    onChange={(e) => {
                      const next = [...positions]
                      next[j] = Number(e.target.value)
                      set({ shelfPositionsMm: next })
                    }}
                  >
                    {rungs
                      .filter(
                        (r) =>
                          (j === 0 || r > positions[j - 1]!) &&
                          (j === positions.length - 1 || r < positions[j + 1]!),
                      )
                      .map((r) => (
                        <option key={r} value={r}>
                          Travesaño {rungs.indexOf(r) + 1} · {r} mm del borde superior
                        </option>
                      ))}
                  </select>
                </label>
              ))}
            {!wall.autoHeight && (
              <button
                type="button"
                className="link wide"
                onClick={() => set({ shelfPositionsMm: evenShelfPositions(wall) })}
              >
                Repartir por igual
              </button>
            )}
            <Mm
              label="Pared libre sobre el panel"
              value={wall.headroomMm}
              min={130}
              max={600}
              onChange={(headroomMm) => set({ headroomMm })}
            />
          </Group>

          <Group title="Recorrido">
            <div className="field wide">
              <div className="seg small" role="radiogroup" aria-label="Recorrido">
                {(
                  [
                    ['rows', 'Por filas, como se lee'],
                    ['columns', 'Módulo a módulo'],
                  ] as const
                ).map(([v, l]) => (
                  <button
                    key={v}
                    type="button"
                    role="radio"
                    aria-checked={wall.order === v}
                    aria-selected={wall.order === v}
                    onClick={() => set({ order: v })}
                  >
                    {l}
                  </button>
                ))}
              </div>
              <span className="hint">
                Las cajas siguen el orden de la colección. Si una no cabe, se deja el hueco y pasa a
                la siguiente balda.
              </span>
            </div>
          </Group>

          <Group title="Medidas del mueble" note="String Pocket: 9 travesaños cada 50 mm">
            <Mm
              label="Paso entre travesaños"
              value={wall.rungPitchMm}
              min={10}
              max={250}
              step={0.5}
              onChange={(rungPitchMm) => set({ rungPitchMm, shelfPositionsMm: [] })}
            />
            <Mm
              label="Grosor de balda"
              value={wall.shelfThicknessMm}
              min={4}
              max={40}
              step={0.5}
              onChange={(shelfThicknessMm) => set({ shelfThicknessMm })}
            />
            <Mm
              label="Holgura entre cajas"
              value={wall.gapMm}
              min={0}
              max={20}
              step={0.5}
              onChange={(gapMm) => set({ gapMm })}
            />
            <Mm
              label="Margen a cada lado"
              value={wall.insetMm}
              min={0}
              max={60}
              step={0.5}
              onChange={(insetMm) => set({ insetMm })}
            />
            <button
              type="button"
              className="link wide"
              onClick={() => save.mutate({ ...DEFAULT_WALL })}
            >
              Volver a la configuración de fábrica
            </button>
          </Group>

          <Calibration formats={formats} />
        </div>
      </div>
    </aside>
  )
}

/** Medidas reales de cada formato de caja. Mide 3 o 4 cajas tuyas y apunta la media. */
function Calibration({ formats }: { formats: BoxFormatOverrides }) {
  const save = useSaveBoxFormats()
  const notify = useUi((s) => s.notify)
  type Key = keyof BoxFormatOverrides
  const commit = (id: Key, dim: 'widthMm' | 'heightMm' | 'spineMm', raw: string) => {
    const f = BOX_FORMATS.find((b) => b.id === id)!
    const cur = formats[id] ?? { widthMm: f.widthMm, heightMm: f.heightMm, spineMm: f.spineMm }
    const v = raw.trim() === '' ? f[dim] : Number(raw.replace(',', '.'))
    if (!Number.isFinite(v) || v <= 0 || v === cur[dim]) return
    const next = { ...cur, [dim]: v }
    const same =
      next.widthMm === f.widthMm && next.heightMm === f.heightMm && next.spineMm === f.spineMm
    const { [id]: _drop, ...rest } = formats
    save.mutate(same ? rest : { ...rest, [id]: next }, {
      onSuccess: () => notify(`${f.name}: ${next.widthMm} × ${next.heightMm} × ${next.spineMm} mm`),
    })
  }
  return (
    <Group title="Calibrar cajas" note="ancho × alto × lomo, en mm">
      <p className="hint wide">
        Mide varias cajas reales de cada formato y apunta la media. Cambia todas las que usan ese
        formato (salvo las que tengan medidas propias en su ficha).
      </p>
      <div className="calib wide">
        {BOX_FORMATS.map((f) => {
          const own = formats[f.id as Key]
          return (
            <div key={f.id} className="calib-row" data-own={own ? true : undefined}>
              <span className="calib-name" title={f.platforms.join(', ')}>
                {f.name}
              </span>
              {(['widthMm', 'heightMm', 'spineMm'] as const).map((dim) => (
                <input
                  key={`${dim}-${own?.[dim] ?? f[dim]}`}
                  defaultValue={own?.[dim] ?? f[dim]}
                  inputMode="decimal"
                  aria-label={`${f.name}: ${{ widthMm: 'ancho', heightMm: 'alto', spineMm: 'lomo' }[dim]}`}
                  onBlur={(e) => commit(f.id as Key, dim, e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
                />
              ))}
              {own ? (
                <button
                  type="button"
                  className="icon small"
                  aria-label={`Volver a las medidas de referencia de ${f.name}`}
                  title="Volver a las medidas de referencia"
                  onClick={() => {
                    const { [f.id as Key]: _drop, ...rest } = formats
                    save.mutate(rest)
                  }}
                >
                  ↺
                </button>
              ) : (
                <span />
              )}
            </div>
          )
        })}
      </div>
    </Group>
  )
}

function Group({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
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

function Swatches({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="field wide">
      <span className="lbl">{label}</span>
      <div className="swatches" role="radiogroup" aria-label={label}>
        {children}
      </div>
    </div>
  )
}

/** Número en mm que se guarda al salir del campo o al pulsar Intro. */
function Mm({
  label,
  value,
  min,
  max,
  step = 1,
  onChange,
}: {
  label: string
  value: number
  min: number
  max: number
  step?: number
  onChange: (v: number) => void
}) {
  return (
    <label className="field">
      <span className="lbl">{label}</span>
      <span className="unit">
        <input
          key={value}
          type="number"
          defaultValue={value}
          min={min}
          max={max}
          step={step}
          onBlur={(e) => {
            const v = Number(e.target.value)
            if (Number.isFinite(v) && v !== value) onChange(Math.min(max, Math.max(min, v)))
          }}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        />
        <span>mm</span>
      </span>
    </label>
  )
}
