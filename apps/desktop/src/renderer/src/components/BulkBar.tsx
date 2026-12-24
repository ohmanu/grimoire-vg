import { useState } from 'react'
import {
  COMPLETENESS,
  CONDITIONS,
  PLAY_STATUS,
  market,
  type Completeness,
  type Condition,
  type MarketId,
  type PlayStatus,
} from '@grimoire/core'
import { coversInBackground } from '../covers'
import { COMPLETENESS_LABEL, CONDITION_LABEL, STATUS_LABEL, plural } from '../labels'
import { useBulk, useDeleteItems, useScribeStatus, useSigils } from '../queries'
import { useUi } from '../store'
import { MarketOptions } from './MarketOptions'

/** Acciones sobre la selección: sigils, estado de partida, completar con Claude y borrado. */
export function BulkBar() {
  const selection = useUi((s) => s.selection)
  const setSelection = useUi((s) => s.setSelection)
  const ask = useUi((s) => s.ask)
  const notify = useUi((s) => s.notify)
  const sigils = useSigils().data ?? []
  const bulk = useBulk()
  const del = useDeleteItems()
  const claude = useScribeStatus().data
  const [adding, setAdding] = useState('')
  if (!selection.length) return null
  const n = selection.length

  const apply = (input: Omit<Parameters<typeof bulk.mutate>[0], 'ids'>, msg: string) =>
    bulk.mutate({ ids: selection, ...input }, { onSuccess: () => notify(msg) })

  return (
    <div className="bulk" role="toolbar" aria-label="Acciones en bloque">
      <b>{plural(n, 'seleccionado', 'seleccionados')}</b>
      <label className="sel">
        <span>Añadir sigil</span>
        <input
          className="bulk-sigil"
          list="bulk-sigils"
          value={adding}
          maxLength={40}
          placeholder="Añadir sigil… (Intro)"
          onChange={(e) => setAdding(e.target.value)}
          onKeyDown={(e) => {
            const name = adding.trim()
            if (e.key !== 'Enter' || !name) return
            e.preventDefault()
            setAdding('')
            apply({ addSigils: [name] }, `${name} en ${plural(n, 'ejemplar', 'ejemplares')}`)
          }}
        />
        <datalist id="bulk-sigils">
          {sigils.map((s) => (
            <option key={s.id} value={s.name} />
          ))}
        </datalist>
      </label>
      <label className="sel">
        <span>Quitar sigil</span>
        <select
          value=""
          onChange={(e) => {
            const s = sigils.find((x) => x.id === Number(e.target.value))
            if (s) apply({ removeSigils: [s.id] }, `${s.name} quitado`)
          }}
        >
          <option value="">Quitar sigil…</option>
          {sigils.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </label>
      <label className="sel">
        <span>Partida</span>
        <select
          value=""
          onChange={(e) => {
            const st = e.target.value as PlayStatus
            if (st) apply({ status: st }, `Partida: ${STATUS_LABEL[st]}`)
          }}
        >
          <option value="">Partida…</option>
          {PLAY_STATUS.map((s) => (
            <option key={s} value={s}>
              {s === 'platinum' ? `${STATUS_LABEL[s]} (PS3–PS5)` : STATUS_LABEL[s]}
            </option>
          ))}
        </select>
      </label>
      <label className="sel">
        <span>Versión</span>
        <select
          value=""
          onChange={(e) => {
            const m = e.target.value as MarketId
            if (m) apply({ market: m }, `Versión: ${market(m).name}`)
          }}
        >
          <option value="">Versión…</option>
          <MarketOptions />
        </select>
      </label>
      <label className="sel">
        <span>Completitud</span>
        <select
          value=""
          onChange={(e) => {
            const c = e.target.value as Completeness
            if (c) apply({ completeness: c }, `Completitud: ${COMPLETENESS_LABEL[c]}`)
          }}
        >
          <option value="">Completitud…</option>
          {COMPLETENESS.map((c) => (
            <option key={c} value={c}>
              {COMPLETENESS_LABEL[c]}
            </option>
          ))}
        </select>
      </label>
      <label className="sel">
        <span>Estado</span>
        <select
          value=""
          onChange={(e) => {
            const c = e.target.value as Condition
            if (c) apply({ condition: c }, `Estado: ${CONDITION_LABEL[c]}`)
          }}
        >
          <option value="">Estado…</option>
          {CONDITIONS.map((c) => (
            <option key={c} value={c}>
              {CONDITION_LABEL[c]}
            </option>
          ))}
        </select>
      </label>
      {claude?.loggedIn && (
        <button
          type="button"
          className="btn"
          title="Claude busca las carátulas que faltan y completa sigils y ficha, de uno en uno"
          onClick={() =>
            ask({
              title: `¿Completar ${plural(n, 'ejemplar', 'ejemplares')} con Claude?`,
              message:
                'Claude busca, de uno en uno, las carátulas que faltan y rellena sigils y datos vacíos. No cambia lo que ya tienen. Gasta tokens de tu plan.',
              confirmLabel: 'Completar',
              onConfirm: () => {
                for (const id of selection) coversInBackground(id)
                notify(`Claude completará ${plural(n, 'ejemplar', 'ejemplares')}`)
              },
            })
          }
        >
          Completar con Claude
        </button>
      )}
      <button
        type="button"
        className="btn danger"
        onClick={() =>
          ask({
            title: `¿Borrar ${plural(n, 'ejemplar', 'ejemplares')}?`,
            message: 'Se borran con sus imágenes. No se puede deshacer.',
            confirmLabel: 'Borrar',
            danger: true,
            onConfirm: () =>
              del.mutate(selection, {
                onSuccess: (c) => {
                  setSelection([])
                  notify(`${plural(c, 'ejemplar borrado', 'ejemplares borrados')}`)
                },
              }),
          })
        }
      >
        Borrar
      </button>
      <button type="button" className="link" onClick={() => setSelection([])}>
        × Deseleccionar
      </button>
    </div>
  )
}
