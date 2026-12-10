const EN = new Set([
  'the',
  'and',
  'of',
  'to',
  'is',
  'in',
  'with',
  'his',
  'her',
  'their',
  'a',
  'an',
  'as',
  'from',
  'by',
  'you',
  'your',
  'this',
  'that',
  'it',
])
const ES = new Set([
  'el',
  'la',
  'de',
  'que',
  'y',
  'en',
  'los',
  'las',
  'con',
  'su',
  'sus',
  'un',
  'una',
  'del',
  'al',
  'por',
  'para',
  'se',
  'es',
  'lo',
])

/** ¿El texto está en inglés? (el resumen de IGDB lo está; el de Claude, en español). */
export function looksEnglish(text: string): boolean {
  let en = 0
  let es = 0
  for (const w of text.toLowerCase().match(/[a-záéíóúñü]+/g) ?? []) {
    if (EN.has(w)) en++
    else if (ES.has(w)) es++
  }
  return en >= 3 && en > es * 2
}
