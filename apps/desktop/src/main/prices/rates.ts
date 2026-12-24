import { DomainError } from '@grimoire/core'

/** Cuántas unidades de cada moneda vale un euro (EUR: 1). */
export type Rates = Readonly<Record<string, number>>

const URL = 'https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml'
const DAY = 24 * 60 * 60 * 1000

export function parseRates(xml: string): Rates {
  const out: Record<string, number> = { EUR: 1 }
  for (const m of xml.matchAll(/currency=['"]([A-Z]{3})['"]\s+rate=['"]([\d.]+)['"]/g)) {
    const rate = Number(m[2])
    if (rate > 0) out[m[1]!] = rate
  }
  return out
}

/** El cambio oficial del Banco Central Europeo, pedido como mucho una vez al día. */
export function createRates(fetch: typeof globalThis.fetch, clock: () => number = Date.now) {
  let cache: { at: number; rates: Rates } | undefined
  return async (): Promise<Rates> => {
    if (cache && clock() - cache.at < DAY) return cache.rates
    try {
      const res = await fetch(URL, { signal: AbortSignal.timeout(15_000) })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const rates = parseRates(await res.text())
      if (!rates['USD'] || !rates['GBP']) throw new Error('respuesta sin monedas')
      cache = { at: clock(), rates }
      return rates
    } catch (err) {
      // Con el cambio de hace unos días se sigue tasando; sin ninguno, mejor no inventarlo.
      if (cache) return cache.rates
      throw new DomainError(
        'unavailable',
        `No se pudo leer el cambio del euro del BCE: ${err instanceof Error ? err.message : String(err)}`,
      )
    }
  }
}

/**
 * Céntimos de euro, o null si esa moneda no está en el cambio del BCE. Desde 10 €, en euros justos: es una
 * estimación, y unos céntimos salidos del cambio parecerían una precisión que no tiene.
 */
export function toEuroCents(amount: number, currency: string, rates: Rates): number | null {
  const rate = rates[currency.toUpperCase()]
  if (!rate) return null
  const cents = Math.round((amount / rate) * 100)
  return cents >= 1000 ? Math.round(cents / 100) * 100 : cents
}
