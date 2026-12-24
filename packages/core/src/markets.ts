import type { Region } from './domain'

/**
 * Versión del ejemplar: para qué país se hizo la caja. De ella salen la región (PAL, NTSC…) y buena
 * parte del precio: el mismo juego vale distinto en su edición española, inglesa o alemana.
 */
export interface Market {
  id: string
  region: Region
  name: string
  /** Para las columnas estrechas. */
  short: string
  /** Cómo reconocerla en la caja y dónde mirar precios. */
  hint: string
}

export const MARKETS = [
  {
    id: 'pal-es',
    region: 'PAL',
    name: 'PAL España',
    short: 'PAL ES',
    hint: 'PEGI o ADESE, textos en español; códigos Nintendo ESP',
  },
  {
    id: 'pal-uk',
    region: 'PAL',
    name: 'PAL Reino Unido e Irlanda',
    short: 'PAL UK',
    hint: 'BBFC, ELSPA o PEGI, textos solo en inglés; códigos Nintendo UKV',
  },
  {
    id: 'pal-fr',
    region: 'PAL',
    name: 'PAL Francia',
    short: 'PAL FR',
    hint: 'textos en francés; códigos Nintendo FRA y FAH',
  },
  {
    id: 'pal-de',
    region: 'PAL',
    name: 'PAL Alemania y Austria',
    short: 'PAL DE',
    hint: 'rombo USK, textos en alemán; códigos Nintendo NOE',
  },
  {
    id: 'pal-it',
    region: 'PAL',
    name: 'PAL Italia',
    short: 'PAL IT',
    hint: 'textos en italiano; códigos Nintendo ITA',
  },
  {
    id: 'pal-pt',
    region: 'PAL',
    name: 'PAL Portugal',
    short: 'PAL PT',
    hint: 'textos en portugués, sello IGAC',
  },
  {
    id: 'pal-nl',
    region: 'PAL',
    name: 'PAL Benelux',
    short: 'PAL NL',
    hint: 'textos en neerlandés; códigos Nintendo HOL y FAH',
  },
  {
    id: 'pal-nordic',
    region: 'PAL',
    name: 'PAL países nórdicos',
    short: 'PAL SCN',
    hint: 'textos en sueco, danés, noruego o finés; códigos Nintendo SCN',
  },
  {
    id: 'pal-pl',
    region: 'PAL',
    name: 'PAL Polonia y Europa del Este',
    short: 'PAL PL',
    hint: 'textos en polaco, checo o húngaro',
  },
  {
    id: 'pal-ru',
    region: 'PAL',
    name: 'PAL Rusia',
    short: 'PAL RU',
    hint: 'textos en ruso, sello RARS',
  },
  {
    id: 'pal-eu',
    region: 'PAL',
    name: 'PAL Europa (multilingüe)',
    short: 'PAL EU',
    hint: 'la misma caja para varios países, textos en varios idiomas; códigos Nintendo EUR',
  },
  {
    id: 'pal-au',
    region: 'PAL',
    name: 'PAL Australia y Nueva Zelanda',
    short: 'PAL AU',
    hint: 'sello ACB/OFLC; códigos Nintendo AUS',
  },
  {
    id: 'ntsc-us',
    region: 'NTSC-U',
    name: 'NTSC-U Estados Unidos',
    short: 'NTSC US',
    hint: 'sello ESRB, textos en inglés; códigos Nintendo USA',
  },
  {
    id: 'ntsc-ca',
    region: 'NTSC-U',
    name: 'NTSC-U Canadá',
    short: 'NTSC CA',
    hint: 'sello ESRB, textos en inglés y francés; códigos Nintendo CAN',
  },
  {
    id: 'ntsc-latam',
    region: 'NTSC-U',
    name: 'NTSC-U Latinoamérica',
    short: 'NTSC LAT',
    hint: 'ESRB o sello mexicano, textos en español de América',
  },
  {
    id: 'ntsc-br',
    region: 'NTSC-U',
    name: 'NTSC-U Brasil',
    short: 'NTSC BR',
    hint: 'sello ClassInd, textos en portugués de Brasil',
  },
  {
    id: 'ntsc-jp',
    region: 'NTSC-J',
    name: 'NTSC-J Japón',
    short: 'NTSC JP',
    hint: 'sello CERO, textos en japonés; códigos Nintendo JPN',
  },
  {
    id: 'ntsc-asia',
    region: 'NTSC-J',
    name: 'NTSC-J Asia (Hong Kong, Taiwán, Singapur)',
    short: 'NTSC ASIA',
    hint: 'textos en inglés o chino tradicional; códigos ASI, TWN y CHT',
  },
  {
    id: 'ntsc-kr',
    region: 'NTSC-K',
    name: 'NTSC-K Corea',
    short: 'NTSC KR',
    hint: 'sello GRAC, textos en coreano; códigos Nintendo KOR',
  },
  {
    id: 'ntsc-cn',
    region: 'NTSC-C',
    name: 'NTSC-C China',
    short: 'NTSC CN',
    hint: 'textos en chino simplificado; códigos Nintendo CHN',
  },
  {
    id: 'free',
    region: 'region-free',
    name: 'Sin región',
    short: 'Sin región',
    hint: 'edición única para todo el mundo',
  },
] as const satisfies readonly Market[]

export type MarketId = (typeof MARKETS)[number]['id']
export const MARKET_IDS = MARKETS.map((m) => m.id) as [MarketId, ...MarketId[]]
/** La de casa: la que se pone si no se dice otra. */
export const DEFAULT_MARKET: MarketId = 'pal-es'

export const market = (id: MarketId): Market => MARKETS.find((m) => m.id === id)!

/** La versión más probable cuando solo se sabe la región (una foto del Escriba, datos antiguos). */
export function marketFor(region: Region | null | undefined): MarketId {
  if (!region) return DEFAULT_MARKET
  return MARKETS.find((m) => m.region === region)?.id ?? DEFAULT_MARKET
}

/** Las versiones agrupadas por región, para el desplegable. */
export const MARKET_GROUPS: readonly { region: Region; markets: readonly Market[] }[] = [
  ...new Set(MARKETS.map((m) => m.region)),
].map((region) => ({ region, markets: MARKETS.filter((m) => m.region === region) }))
