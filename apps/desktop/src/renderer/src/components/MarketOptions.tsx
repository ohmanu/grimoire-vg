import { MARKET_GROUPS } from '@grimoire/core'
import { REGION_LABEL } from '../labels'

/** Las versiones por país, agrupadas por región, para cualquier desplegable. */
export function MarketOptions() {
  return MARKET_GROUPS.map((g) => (
    <optgroup key={g.region} label={REGION_LABEL[g.region]}>
      {g.markets.map((m) => (
        <option key={m.id} value={m.id}>
          {m.name}
        </option>
      ))}
    </optgroup>
  ))
}
