import { lookup } from 'node:dns/promises'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { isIP } from 'node:net'
import { join } from 'node:path'
import { z } from 'zod'
import {
  DomainError,
  PLATFORM_BOXES,
  boxGuide,
  defaultBoxFormat,
  isReissue,
  reissueOk,
  sigilKey,
  similarSigil,
  splitEdition,
  type CoverDetails,
  type CoverRequest,
  type CoverResult,
  type MetaImage,
  type PlatformId,
  type ScribeUsage,
} from '@grimoire/core'
import { findPaper, type FrameColor, type Pixels } from './frame'
import type { Fetch, TempStore } from '../metadata/http'
import { addUsage, askClaude, type Runner } from '../scribe/claude-code'

/**
 * Carátulas buscadas por Claude en internet, sin APIs de carátulas:
 * 1. Claude Code busca en la web (WebSearch/WebFetch) escaneos de la caja de verdad y devuelve
 *    las direcciones de las imágenes.
 * 2. La app las descarga (solo https, solo imágenes, nunca de la red local).
 * 3. Claude las mira (Read) y elige portada, contraportada y lomo de ese juego, esa plataforma
 *    y esa región; si lo que hay es la carátula completa, dice dónde está el lomo y la app la corta.
 */

const KINDS = ['front', 'back', 'spine', 'full'] as const
const MAX_CANDIDATES = 10
const MAX_BYTES = 15 * 1024 * 1024
/** Lado mayor mínimo para aceptar una imagen: por debajo se ve borrosa en cualquier vista. */
const MIN_EDGE = 300
/** Lado mayor de una portada que se ve bien en la vitrina; si no se llega, Claude busca otra vez. */
const GOOD_EDGE = 600

const RESOLUTION_RULES = `Resolución (importa mucho: las carátulas se ven grandes en la vitrina 3D):
- Busca escaneos GRANDES: la portada y la contraportada, de ${GOOD_EDGE} px de alto como mínimo (si las hay más grandes, mejor). Una de
  menos de ${GOOD_EDGE} px es una miniatura: no la des si existe otra más grande de la misma caja.
- Saca el ORIGINAL, no la miniatura: en Amazon quita el sufijo de tamaño (…/I/xxxx._AC_SX300_.jpg →
  …/I/xxxx.jpg); en eBay usa s-l1600.jpg; en Wikipedia/Wikimedia, el archivo original (sin /thumb/ ni
  «NNNpx-»); en WordPress quita «-300x380» del nombre; en LaunchBox, la imagen de images.launchbox-app.com;
  en GameTDB, la carpeta HQ (coverHQ, coverfullHQ).
- Buenas fuentes de escaneos grandes: thecoverproject.net (carátulas completas a 300 ppp), LaunchBox,
  GameTDB, MobyGames (sección Covers), covers.box, psxdatacenter.com.
- Si de la misma imagen hay varios tamaños, da solo el mayor.`

// ─── Paso 1: buscar ──────────────────────────────────────────────────────────

/** Qué ediciones valen para la región pedida; va en la búsqueda y en la elección, y la app lo comprueba. */
const REGION_RULES = `- PAL es la edición europea que se vendió en ESPAÑA. Orden: 1) la española (PEGI, textos en español);
  2) la del Reino Unido o la europea en inglés, con PEGI (o el sello BBFC/ELSPA en las antiguas). NUNCA la
  alemana (rombo USK, textos en alemán), ni la australiana (ACB: «MA 15+», «Not suitable for people under
  15»), la rusa, la japonesa, la italiana, la francesa, la holandesa, la polaca o cualquier otra con los
  textos en un idioma que no sea español o inglés. La app descarta todas esas aunque las elijas: mejor
  dejar la cara vacía. Las webs de carátulas mezclan países bajo «Europe»: mira cada imagen.
- La norteamericana (ESRB) solo vale de último recurso y solo para la portada; dilo en la nota.
- El lomo PAL de Switch es rojo entero con el título en blanco: el de Splatoon 2 con dibujos es el
  norteamericano.`

/** Las reediciones baratas llevan otra portada; va en la búsqueda y en la elección, y la app lo comprueba. */
const REISSUE_RULES = `- Reediciones baratas: Platinum (PS1, PS2, PS3, PSP: marco plateado, y en PS3 banda amarilla «PLATINUM · THE
  BEST OF PLAYSTATION 3» y franja lateral amarilla), Essentials, PlayStation Hits (PS4: banda roja), Greatest
  Hits, Player's Choice, Nintendo Selects. Su portada NO es la del juego normal. Si la edición pedida no es
  justo esa reedición, no valen para ninguna cara: la app las descarta aunque las elijas, porque sin edición
  escrita el ejemplar es el de salida. Ojo con GameTDB, que bajo el código del juego a veces tiene la Platinum.
  Pon en "reissue" el nombre de la reedición si la imagen es de una, y null si no. «Classics HD» y las
  ediciones GOTY no son reediciones baratas: null.`

/** Lo que distingue un escaneo de una foto de producto; va en la búsqueda y en la elección. */
const SCAN_RULES = `Solo escaneos planos del papel de la carátula (esto importa más que nada):
- Vale: el papel impreso de la carátula, escaneado o recortado de frente, de borde a borde: lo primero
  que se ve en cada borde de la imagen es el propio papel impreso.
- NO vale, aunque sea grande, nítida y de la edición buena: la foto de la caja de plástico (se ve el
  borde o las esquinas del plástico, el canto de la caja o un marco alrededor), con fondo blanco, gris o
  de cualquier color alrededor, en perspectiva o girada, con el precinto o el plástico de la tienda
  (brillos, reflejos, arrugas, la costura del precinto arriba), con sombras, o sobre una mesa. Así son
  casi todas las fotos de anuncios (eBay, Wallapop, Todocolección) y muchas de tiendas (Amazon, GAME,
  MediaMarkt, Fnac…) y de las editoras («packshots» 3D): no las des. De una tienda solo vale la imagen
  plana de la carátula, de borde a borde.
- Busca primero en las webs de carátulas (thecoverproject, LaunchBox, GameTDB, MobyGames, covers.box,
  psxdatacenter).
- La app quita sola el marco de plástico azul (PlayStation) o rojo (Switch 2) y el fondo blanco de una foto
  tomada justo de frente. Si no hay escaneo plano, da esa foto como último recurso, solo si está
  recta, nítida y sin precinto, brillos ni etiquetas.`

const SEARCH_SYSTEM = `Buscas carátulas para Grimoire.vg, un catálogo de colecciones de videojuegos físicos.
Te dan un juego, su plataforma, su región y quizá su edición. Encuentra en internet imágenes ESCANEADAS
de la caja física de esa edición: portada (front), contraportada (back), lomo (spine) o la carátula
completa desplegada, contraportada + lomo + portada en una sola imagen (full).

Cómo trabajar:
- Usa WebSearch y WebFetch. Sitios que suelen tener escaneos: gamesdb.launchbox-app.com (imágenes en
  images.launchbox-app.com, por región), art.gametdb.com (Nintendo y PS3, carpeta coverfullHQ),
  thecoverproject.net, psxdatacenter.com, covers.vgcollect.com, mobygames.com, covers.box, archive.org
  (escaneos completos a 1200 ppp: busca «<título> PAL», «<título> Spain», o el código del disco).
- Al leer una página con WebFetch, pide expresamente las URL completas de las imágenes de la caja.
- Devuelve URL DIRECTAS de archivos de imagen (jpg, png o webp), no páginas.
- Lo que vale: escaneos planos de la carátula real, con la banda y los logotipos de la plataforma
  (p. ej. la banda superior de PS4/PS5, el lomo negro de PS2). Lo que no vale: fotos de la caja (mira
  abajo), arte promocional sin caja, renders 3D en perspectiva, montajes, miniaturas pequeñas, carátulas
  hechas por fans.
- La región manda: PAL → sellos PEGI y textos europeos; NTSC-U → ESRB; NTSC-J → CERO. Si no encuentras
  la región exacta, da la más cercana y dilo en "note".
${REGION_RULES}
${REISSUE_RULES}
- Carátulas limpias: busca la de la venta normal, sin pegatinas añadidas. Evita las de packs y
  consolas («Not to be sold separately», «Bundle copy», «Solo con la consola»), las de demo o
  promoción, las de alquiler y las que llevan etiquetas de tienda, precios o pegatinas de regalo
  («Incluye demo de…», «Gratis…»). Solo valen si la edición pedida es justo esa. Si solo hay una
  con pegatinas, dala y dilo en "note", pero sigue buscando una limpia.
- Busca las tres caras. El lomo suelto es raro: la carátula completa (full) sirve para sacarlo.
- Como mucho ${MAX_CANDIDATES} imágenes, las mejores primero. Si no encuentras nada fiable, devuelve la lista vacía.
- Escribe "notes" y cada "note" en español, breves.

Ediciones especiales (Launch Edition, Day One, Coleccionista, Steelbook, Greatest Hits, Platinum…):
- La edición puede venir aparte o dentro del título. Busca las imágenes de ESA edición: la portada y,
  sobre todo, el lomo suelen cambiar (otro color, otro logotipo, una banda distinta).
- Si de esa edición no encuentras el lomo, no des el de la edición normal: la app pondrá uno genérico.
- La portada y la contraportada, en cambio, NUNCA se quedan vacías por la edición: si no encuentras las
  de esa edición, da las de la edición normal del mismo juego, plataforma y región, y dilo en "note".
  Incluye siempre entre los candidatos alguna portada de la edición normal por si la especial no aparece.
- La ficha sigue siendo de la edición pedida: en "details", "edition" es la que te dieron, aunque las
  imágenes sean de la normal.

${SCAN_RULES}

${RESOLUTION_RULES}

La ficha ("details"): mientras buscas, reúne los datos del juego en esa plataforma y región, de fuentes
fiables (IGDB, MobyGames, Wikipedia, PSX Datacenter, GameTDB, tiendas). Lo que no sepas con seguridad,
déjalo en null o en lista vacía: mejor vacío que inventado.
- edition: la edición de la caja si no es la normal (Platinum, PlayStation Hits, Essentials, Launch Edition,
  Coleccionista…), o null. Si te dieron una edición, repítela tal cual. Si no, mira también la portada:
  un texto impreso («Limited edition», «Day One»…) indica la edición. Nunca pongas aquí una reedición barata
  que no te hayan pedido.
- discs: cuántos discos hay en la caja de esa edición y región, contando los de regalo (Final Fantasy VII
  de PS1 lleva 3), o null. No te fíes de un número de discos que no veas en los escaneos de esa región.
  Fíjate en los escaneos: el icono «2 DISCS» de la contraportada o una caja doble lo delatan.
- doubleCase: solo en PS1 (en el resto, null). true si esa edición va en la caja doble gruesa (24 mm),
  false si va en la caja normal (17 mm), aunque lleve varios discos. El número de discos NO lo decide:
  Metal Gear Solid y Final Fantasy VII van en caja doble, pero Resident Evil 2 lleva 2 discos en la
  normal. Lo decide el lomo: el de la caja normal lleva el logotipo de PlayStation arriba; la doble
  enseña dos tiras sin ese logotipo (una con la etiqueta PAL y otra con la palabra PlayStation) y una
  franja negra en medio. También la portada: la de la caja doble es bastante más ancha que alta y no
  tiene la franja negra de la bandeja a la izquierda. Si no lo ves claro, null.
- summary: 2 a 4 frases en español, redactadas con tus palabras (no copies textos), sin destripes.
- genres en español (Acción, Rol, Aventura, Plataformas, Survival horror, Carreras…).
- releaseDate: la de salida en esa región, AAAA-MM-DD (o AAAA-MM, o AAAA si no hay más).
- productCode: el código impreso en la caja de esa región (SLES-50382, SLUS-…, BLES-…, CUSA-…, PPSA-…).
- barcode: el EAN/UPC de la caja de esa edición, solo si lo ves en una fuente fiable.
- sigils: entre 3 y 6 etiquetas que describan lo que ES el juego, para agruparlo con otros: subgénero
  o mecánica que lo define (Survival horror, Metroidvania, Sigilo, Soulslike, Mundo abierto), temática
  y ambientación (Postapocalíptico, Ciencia ficción, Fantasía oscura, Mitología), tono (Terror,
  Humor), saga (Metal Gear, Final Fantasy) y edición especial (Coleccionista). Primero mira los
  sigils de la colección que te dan: si alguno dice lo mismo, aunque sea con otras palabras, en
  inglés, en plural o más general («Terror» para «Horror», «Ciencia ficción» para «Sci-fi»), usa ese,
  con su nombre exacto. Solo crea uno nuevo si no hay ninguno parecido: como mucho 3 nuevos, en
  español, de 1 a 3 palabras, con mayúscula inicial y lo bastante generales para que encajen en
  otros juegos (nada que valga solo para este). No repitas los géneros de "genres" tal cual
  (Acción, Aventura, Rol) salvo que ya existan como sigil. Nunca etiquetas sobre si se ha jugado,
  se tiene pendiente, se está jugando o si es una joya: eso solo lo sabe el dueño.

${boxGuide()}`

const REISSUE_FIELD = {
  anyOf: [{ type: 'string' }, { type: 'null' }],
  description: 'Reedición barata de la imagen (Platinum, PlayStation Hits…), o null si no lo es.',
}

const SEARCH_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['candidates', 'notes'],
  properties: {
    candidates: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['url', 'kind', 'page', 'region', 'reissue', 'note'],
        properties: {
          url: { type: 'string', description: 'URL directa de la imagen (https).' },
          kind: { type: 'string', enum: [...KINDS] },
          page: { type: 'string', description: 'Página donde la encontraste.' },
          region: { anyOf: [{ type: 'string' }, { type: 'null' }] },
          reissue: REISSUE_FIELD,
          note: { type: 'string', description: 'Edición, región, dudas.' },
        },
      },
    },
    details: {
      type: 'object',
      additionalProperties: false,
      required: [
        'originalTitle',
        'year',
        'edition',
        'discs',
        'doubleCase',
        'releaseDate',
        'developers',
        'publishers',
        'genres',
        'summary',
        'productCode',
        'barcode',
        'sigils',
      ],
      properties: {
        originalTitle: { anyOf: [{ type: 'string' }, { type: 'null' }] },
        year: { anyOf: [{ type: 'integer' }, { type: 'null' }] },
        edition: { anyOf: [{ type: 'string' }, { type: 'null' }] },
        discs: { anyOf: [{ type: 'integer' }, { type: 'null' }] },
        doubleCase: { anyOf: [{ type: 'boolean' }, { type: 'null' }] },
        releaseDate: { anyOf: [{ type: 'string' }, { type: 'null' }] },
        developers: { type: 'array', items: { type: 'string' } },
        publishers: { type: 'array', items: { type: 'string' } },
        genres: { type: 'array', items: { type: 'string' } },
        summary: { anyOf: [{ type: 'string' }, { type: 'null' }] },
        productCode: { anyOf: [{ type: 'string' }, { type: 'null' }] },
        barcode: { anyOf: [{ type: 'string' }, { type: 'null' }] },
        sigils: { type: 'array', items: { type: 'string' } },
      },
    },
    notes: { type: 'string' },
  },
}

const text = (max: number) =>
  z
    .string()
    .nullish()
    .transform((v) => v?.trim().slice(0, max) || null)
const list = (max: number) =>
  z
    .array(z.string())
    .nullish()
    .transform((v) =>
      [...new Set((v ?? []).map((x) => x.trim().slice(0, max)).filter(Boolean))].slice(0, 8),
    )
const RawDetails = z.object({
  originalTitle: text(200),
  year: z.number().int().min(1950).max(2100).nullish().catch(null),
  edition: text(120),
  discs: z.number().int().min(1).max(12).nullish().catch(null),
  doubleCase: z.boolean().nullish().catch(null),
  releaseDate: text(10).transform((v) =>
    v && /^\d{4}(-(0[1-9]|1[0-2])(-(0[1-9]|[12]\d|3[01]))?)?$/.test(v) ? v : null,
  ),
  developers: list(120),
  publishers: list(120),
  genres: list(60),
  summary: text(4000),
  productCode: text(32),
  barcode: text(32).transform((v) =>
    v && /^\d{8,14}$/.test(v.replace(/\s/g, '')) ? v.replace(/\s/g, '') : null,
  ),
  sigils: list(40),
})

/**
 * Los datos que trae Claude, limpios. Cada sigil va al de la colección en que encaje (aunque esté
 * dicho de otra forma); los nuevos, como mucho tres y sin repetirse entre ellos.
 */
export function cleanDetails(raw: unknown, existing: readonly string[]): CoverDetails | null {
  const r = RawDetails.safeParse(raw)
  if (!r.success) return null
  const fresh: string[] = []
  const sigils = r.data.sigils.flatMap((raw) => {
    const n = raw.trim().replace(/\s+/g, ' ')
    if (!n) return []
    const hit = similarSigil(n, existing) ?? similarSigil(n, fresh)
    if (hit) return [hit]
    if (fresh.length >= MAX_NEW_SIGILS) return []
    fresh.push(n)
    return [n]
  })
  return {
    ...r.data,
    year: r.data.year ?? null,
    discs: r.data.discs ?? null,
    doubleCase: r.data.doubleCase ?? null,
    sigils: [...new Map(sigils.map((n) => [sigilKey(n), n])).values()],
  }
}

const MAX_NEW_SIGILS = 3

const SearchOutput = z.object({
  candidates: z
    .array(
      z.object({
        url: z.string().max(2048),
        kind: z.enum(KINDS),
        page: z.string().max(2048),
        region: z.string().max(40).nullable(),
        reissue: text(60),
        note: z.string().max(500),
      }),
    )
    .max(30),
  details: z.unknown().optional(),
  notes: z.string().max(2000),
})

// ─── Paso 2: comprobar y elegir ─────────────────────────────────────────────

const PICK_SYSTEM = `Compruebas carátulas para Grimoire.vg. En la carpeta de trabajo hay imágenes descargadas de
internet (c1.jpg, c2.png…) que deberían ser de la caja física de un juego concreto. Ábrelas todas con Read
y elige la mejor de cada cara: portada (front), contraportada (back) y lomo (spine), y la mejor carátula
completa desplegada (full: contraportada + lomo + portada en una sola imagen), si la hay.

Reglas:
- Solo valen imágenes de ESE juego, ESA plataforma y, si se puede, ESA región y edición (mira los sellos:
  PEGI = PAL, ESRB = NTSC-U, CERO = NTSC-J, y el idioma de los textos). Descarta otras plataformas,
  remasterizaciones, arte sin caja, renders 3D, imágenes borrosas. De otras ediciones, mira abajo.
- "flatScan": true SOLO si es un escaneo plano del papel de la carátula, de borde a borde (reglas de
  abajo). Si se ve el plástico de la caja, un fondo alrededor, el precinto, reflejos o perspectiva,
  false: la app la descartará. Mejor dejar una cara vacía que poner una foto de la caja; entre un
  escaneo algo más pequeño y una foto más grande, el escaneo.
- La portada debe ser la de la caja, con su banda o logotipo de plataforma si la caja lo lleva.
- Prefiere SIEMPRE la carátula limpia de la venta normal a una con pegatinas añadidas: «Not to be
  sold separately» o «Bundle copy» (copias de packs con consola), demos o regalos anunciados en una
  pegatina, etiquetas de tienda o de precio, alquiler, promoción. Aunque sea algo más pequeña, si
  llega al mínimo de resolución. Solo si la edición pedida es justo esa (o no hay otra) vale la que
  lleva pegatinas, y dilo en la nota.
- El lomo suelto debe ser una tira vertical (más alta que ancha) y llevar SOLO el lomo: si trae pegado un
  trozo de la portada o de la contraportada, no vale.
- En las primeras carátulas de PS3 (2006-2009), la portada lleva a la izquierda una franja negra vertical con
  el logotipo de PlayStation y «PLAYSTATION 3» en gris. Esa franja es de la PORTADA, no del lomo: el lomo es
  la tira de al lado, con el título. No la incluyas entre "spineFrom" y "spineTo" ni la quites con
  "artFrom".
- Para la carátula completa da dónde empieza y acaba el lomo, en fracción del ancho de la imagen
  (de 0 a 1, medido desde la izquierda), y si la contraportada está a la izquierda (lo normal).
- Portada y contraportada sueltas: muchos escaneos llevan pegadas a los lados las tiras del lomo (las
  cajas de PS1 de varios discos, como Metal Gear Solid, llevan una a cada lado; otras, solo una). Da en
  "artFrom" y "artTo" dónde empieza y acaba la cara de verdad, en fracción del ancho de la imagen (de 0
  a 1 desde la izquierda): la app recortará las tiras y sacará de ellas el lomo si no hay otro. Si no
  hay nada pegado, 0 y 1. Mira bien el borde: la tira suele ser negra, con el título en vertical.
- Si ninguna imagen vale para una cara, deja esa cara en null. Mejor nada que una carátula de otro
  juego o de otra plataforma (otra edición u otra región sí valen como último recurso: mira abajo).
- "exactEdition": true si la imagen es de la edición pedida (o si no se pidió ninguna); false si es de
  otra edición del mismo juego (p. ej. la normal en vez de la Launch Edition). El lomo de otra edición
  no se usará, así que no lo elijas si hay uno de la edición buena.
- Edición pedida: prefiere siempre sus imágenes. Si no hay portada o contraportada de esa edición, elige
  la de la edición normal (con "exactEdition": false) antes que dejar la cara vacía.
${REGION_RULES}
${REISSUE_RULES}
- Resolución: junto a cada imagen va su tamaño en píxeles. Entre imágenes válidas de la misma cara y
  edición, elige SIEMPRE la más grande. Si la portada suelta es mucho más pequeña que la carátula
  completa (full), deja la portada en null y da la completa: la app recortará la portada de ella.
- "region" en minúsculas como la reconozcas (eu, es, uk, us, jp, ru…). Las notas, en español y breves.
- "lang": el idioma de los textos impresos en esa imagen (en el lomo, el del título), en código de dos
  letras (es, en, fr, de, it, ru, el, pl…); null si no lleva texto. Un título solo con el logotipo del
  juego en inglés cuenta como en.
- "rating": el sello de edad que se VE en esa imagen (PEGI, USK, ESRB…). Si lleva dos (PEGI y el rombo
  de la USK), pon USK: es la edición alemana. "none" si no se ve ninguno (lo normal en un lomo).
- Antes de elegir una cara, lee sus textos: "lang" es el idioma en que están escritos; si hay varios y
  uno es el español, "es". No supongas el inglés porque lo sea el título.
- Compara cada imagen con cómo es la caja de esa plataforma y edición (abajo): una portada de
  Platinum lleva su banda plateada; un lomo de Switch es rojo entero; si no cuadra, no es esa edición.

${SCAN_RULES}

${boxGuide()}`

/** Sellos de edad: dicen de qué país es la caja. */
const RATINGS = [
  'PEGI',
  'BBFC',
  'ELSPA',
  'ADESE',
  'USK',
  'ESRB',
  'CERO',
  'ACB',
  'RARS',
  'other',
  'none',
] as const
type Rating = (typeof RATINGS)[number]
const FLAT_SCAN =
  'Escaneo plano del papel, de borde a borde: sin plástico, fondo, precinto, reflejos ni perspectiva.'

const face = {
  anyOf: [
    {
      type: 'object',
      additionalProperties: false,
      required: [
        'file',
        'region',
        'lang',
        'exactEdition',
        'flatScan',
        'rating',
        'reissue',
        'artFrom',
        'artTo',
      ],
      properties: {
        file: { type: 'string' },
        flatScan: { type: 'boolean', description: FLAT_SCAN },
        rating: { type: 'string', enum: [...RATINGS] },
        reissue: REISSUE_FIELD,
        region: { anyOf: [{ type: 'string' }, { type: 'null' }] },
        lang: { anyOf: [{ type: 'string' }, { type: 'null' }] },
        exactEdition: { type: 'boolean' },
        artFrom: {
          type: 'number',
          description: 'Dónde empieza la cara (0 si no hay tira a la izquierda).',
        },
        artTo: {
          type: 'number',
          description: 'Dónde acaba la cara (1 si no hay tira a la derecha).',
        },
      },
    },
    { type: 'null' },
  ],
}

const PICK_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['front', 'back', 'spine', 'full', 'notes'],
  properties: {
    front: face,
    back: face,
    spine: face,
    full: {
      anyOf: [
        {
          type: 'object',
          additionalProperties: false,
          required: [
            'file',
            'region',
            'lang',
            'exactEdition',
            'flatScan',
            'rating',
            'reissue',
            'spineFrom',
            'spineTo',
            'backOnLeft',
          ],
          properties: {
            file: { type: 'string' },
            region: { anyOf: [{ type: 'string' }, { type: 'null' }] },
            lang: { anyOf: [{ type: 'string' }, { type: 'null' }] },
            exactEdition: { type: 'boolean' },
            flatScan: { type: 'boolean', description: FLAT_SCAN },
            rating: { type: 'string', enum: [...RATINGS] },
            reissue: REISSUE_FIELD,
            spineFrom: { type: 'number' },
            spineTo: { type: 'number' },
            backOnLeft: { type: 'boolean' },
          },
        },
        { type: 'null' },
      ],
    },
    notes: { type: 'string' },
  },
}

const Face = z
  .object({
    file: z.string().max(40),
    region: z.string().max(20).nullable(),
    lang: z.string().max(8).nullish(),
    exactEdition: z.boolean().default(true),
    flatScan: z.boolean().default(true),
    rating: z.enum(RATINGS).catch('none').default('none'),
    reissue: text(60),
    artFrom: z.number().default(0),
    artTo: z.number().default(1),
  })
  .nullable()
const PickOutput = z.object({
  front: Face,
  back: Face,
  spine: Face,
  full: z
    .object({
      file: z.string().max(40),
      region: z.string().max(20).nullable(),
      lang: z.string().max(8).nullish(),
      exactEdition: z.boolean().default(true),
      flatScan: z.boolean().default(true),
      rating: z.enum(RATINGS).catch('none').default('none'),
      reissue: text(60),
      spineFrom: z.number(),
      spineTo: z.number(),
      backOnLeft: z.boolean(),
    })
    .nullable(),
  notes: z.string().max(2000),
})

// ─── Descargas seguras ──────────────────────────────────────────────────────

/** Direcciones de la red local, del propio equipo o reservadas: nunca se descarga de ahí. */
export function isPrivateAddress(ip: string): boolean {
  const v = isIP(ip)
  if (v === 4) {
    const [a, b] = ip.split('.').map(Number) as [number, number]
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      a >= 224
    )
  }
  if (v === 6) {
    const x = ip.toLowerCase()
    if (x.startsWith('::ffff:')) return isPrivateAddress(x.slice(7))
    return x === '::' || x === '::1' || /^f[cd]/.test(x) || /^fe[89ab]/.test(x)
  }
  return true
}

export type Lookup = (host: string) => Promise<string[]>
export const dnsLookup: Lookup = async (host) =>
  (await lookup(host, { all: true })).map((a) => a.address)

/** ¿Se puede descargar de esta URL? https, sin credenciales ni puertos raros y fuera de la red local. */
export async function isPublicHttps(url: string, resolve: Lookup): Promise<boolean> {
  let u: URL
  try {
    u = new URL(url)
  } catch {
    return false
  }
  if (u.protocol !== 'https:' || u.username || u.password) return false
  if (u.port && u.port !== '443') return false
  const host = u.hostname.replace(/^\[|\]$/g, '')
  if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.localhost'))
    return false
  if (isIP(host)) return !isPrivateAddress(host)
  const addrs = await resolve(host).catch(() => [] as string[])
  return addrs.length > 0 && addrs.every((a) => !isPrivateAddress(a))
}

const EXT: Record<string, 'jpg' | 'png' | 'webp'> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
}

/** Descarga una imagen de la web, o null si no es una imagen válida o no se puede. */
export async function downloadWebImage(
  f: Fetch,
  url: string,
  resolve: Lookup,
  signal?: AbortSignal,
): Promise<{ bytes: Uint8Array; ext: 'jpg' | 'png' | 'webp' } | null> {
  let current = url
  // Las redirecciones se siguen a mano para comprobar cada destino.
  for (let hop = 0; hop < 4; hop++) {
    if (!(await isPublicHttps(current, resolve))) return null
    let res: Response
    try {
      res = await f(current, {
        redirect: 'manual',
        headers: { accept: 'image/avif,image/webp,image/png,image/jpeg,*/*;q=0.5' },
        signal: signal
          ? AbortSignal.any([signal, AbortSignal.timeout(20_000)])
          : AbortSignal.timeout(20_000),
      })
    } catch {
      return null
    }
    if (res.status >= 300 && res.status < 400) {
      const next = res.headers.get('location')
      if (!next) return null
      current = new URL(next, current).toString()
      continue
    }
    if (!res.ok) return null
    const type = (res.headers.get('content-type') ?? '').split(';')[0]!.trim().toLowerCase()
    const ext = EXT[type]
    if (!ext) return null
    const length = Number(res.headers.get('content-length') ?? 0)
    if (length > MAX_BYTES) return null
    const bytes = new Uint8Array(await res.arrayBuffer())
    if (bytes.byteLength === 0 || bytes.byteLength > MAX_BYTES) return null
    return { bytes, ext }
  }
  return null
}

// ─── Recortes ───────────────────────────────────────────────────────────────

export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

/** Medir y recortar imágenes (en la app, con nativeImage de Electron). El recorte sale en JPEG. */
export interface ImageTool {
  size(bytes: Uint8Array): { width: number; height: number } | null
  crop(bytes: Uint8Array, rect: Rect): Uint8Array
  /** Pasa a PNG lo que size/crop no entienden (WebP…); null si tampoco así se puede. */
  decode?(bytes: Uint8Array): Promise<Uint8Array | null>
  /** Los píxeles, para buscar el plástico de la caja alrededor de la carátula. */
  pixels?(bytes: Uint8Array): Pixels | null
}

/** Ancho del lomo entre el alto del papel, según las medidas de la caja. */
function spineRatio(platform: PlatformId): number {
  const fmt = defaultBoxFormat(platform)
  return fmt ? fmt.spineMm / (fmt.art?.h ?? fmt.heightMm) : 14 / 170
}

/** Cuánto puede pasarse un lomo de lo que mide el de su caja (los escaneos varían un poco). */
const SPINE_SLACK = 1.35

/**
 * ¿Es demasiado ancho para ser solo el lomo? Entonces lleva pegado un trozo de otra cara, como la franja
 * negra «PLAYSTATION 3» de las primeras portadas de PS3.
 */
export function spineTooWide(width: number, height: number, platform: PlatformId): boolean {
  return width > height * spineRatio(platform) * SPINE_SLACK
}

/**
 * Corta una carátula completa en contraportada, lomo y portada. Usa dónde ve Claude el lomo si es
 * razonable; si no, reparte el ancho según las medidas de la caja. Si lo ve demasiado ancho, se queda con
 * el borde que cuadra con el centro de la carátula, donde siempre está el lomo, y mide desde ahí.
 */
export function splitCover(
  width: number,
  height: number,
  platform: PlatformId,
  seen?: { spineFrom: number; spineTo: number; backOnLeft: boolean },
): { back: Rect; spine: Rect; front: Rect } {
  const fmt = defaultBoxFormat(platform) ?? { widthMm: 135, spineMm: 14 }
  let from: number
  let to: number
  const w = seen ? seen.spineTo - seen.spineFrom : 0
  if (seen && seen.spineFrom > 0.3 && seen.spineTo < 0.7 && w > 0.015 && w < 0.2) {
    from = Math.round(seen.spineFrom * width)
    to = Math.round(seen.spineTo * width)
    if (spineTooWide(to - from, height, platform)) {
      const spine = Math.round(height * spineRatio(platform))
      const centred = (width - spine) / 2
      if (Math.abs(from - centred) <= Math.abs(to - spine - centred)) to = from + spine
      else from = to - spine
    }
  } else {
    const spine = Math.max(1, Math.round((width * fmt.spineMm) / (2 * fmt.widthMm + fmt.spineMm)))
    from = Math.floor((width - spine) / 2)
    to = width - from
  }
  const left = { x: 0, y: 0, width: from, height }
  const right = { x: to, y: 0, width: width - to, height }
  const backOnLeft = seen?.backOnLeft ?? true
  return {
    back: backOnLeft ? left : right,
    spine: { x: from, y: 0, width: to - from, height },
    front: backOnLeft ? right : left,
  }
}

/**
 * ¿Vale un lomo con el título en este idioma? En PAL (o sin región), solo en español o en inglés: los de
 * otras ediciones europeas llevan el título traducido. En NTSC-J, también en japonés.
 */
export function spineLangOk(
  region: string | null | undefined,
  lang: string | null | undefined,
): boolean {
  const l = lang?.trim().toLowerCase().slice(0, 2)
  if (!l) return true
  if (region === 'NTSC-U') return l === 'en' || l === 'es' || l === 'fr'
  if (region === 'NTSC-J') return l === 'ja' || l === 'en'
  if (region && region !== 'PAL' && region !== 'region-free') return true
  return l === 'es' || l === 'en'
}

const PAL_RATINGS: readonly Rating[] = ['PEGI', 'BBFC', 'ELSPA', 'ADESE', 'none']

/** Países cuya caja no es la que se vendió en España, aunque sea PAL. */
const NOT_SPAIN = /^(de|at|ch|au|nz|ru|jp|kr|cn|tw|hk|br|it|fr|nl|pl)\b/
const AMERICA = /^(us|usa|ca|na|ntsc-u)\b/

/**
 * ¿Es esta cara de la región pedida? En PAL (o sin región), la que se vendió en España: sello europeo y
 * textos en español o en inglés. De último recurso, la portada norteamericana (el resto de caras, no).
 */
export function faceRegionOk(
  region: string | null | undefined,
  kind: 'front' | 'back' | 'spine',
  seen: { rating: Rating; lang?: string | null | undefined; region?: string | null | undefined },
): boolean {
  const { rating } = seen
  const from = seen.region?.trim().toLowerCase() ?? ''
  const l = seen.lang?.trim().toLowerCase().slice(0, 2)
  if (region === 'NTSC-U') return rating === 'ESRB' || rating === 'none'
  if (region === 'NTSC-J') return rating === 'CERO' || rating === 'none'
  if (region && region !== 'PAL' && region !== 'region-free') return true
  if (l && l !== 'es' && l !== 'en') return false
  if (NOT_SPAIN.test(from)) return false
  if (rating === 'ESRB' || AMERICA.test(from)) return kind === 'front' && rating !== 'USK'
  return PAL_RATINGS.includes(rating)
}

/** Plástico que se puede recortar por color, y si la carátula lleva arriba una banda igual. */
const FRAMES: Partial<Record<PlatformId, { color: FrameColor; topBand: boolean }>> = {
  ps2: { color: 'blue', topBand: false },
  ps4: { color: 'blue', topBand: true },
  ps5: { color: 'blue', topBand: false },
  switch2: { color: 'red', topBand: true },
}

/** Portada de caja de CD doble: unos 142 × 125 mm frente a los 123 × 120 de la normal. */
export function isDoubleJewelFront(width: number, height: number): boolean {
  return height > 0 && width / height >= 1.1
}

/**
 * Quita a una portada o contraportada las tiras del lomo que trae pegadas a los lados (las cajas de
 * PS1 de varios discos llevan una a cada lado). Las fracciones las da Claude; si no son razonables,
 * la imagen se deja entera. Devuelve también la tira más ancha, que sirve de lomo.
 */
export function trimFace(
  width: number,
  height: number,
  artFrom: number,
  artTo: number,
): { face: Rect; strip: Rect | null } | null {
  const min = 0.012
  const from = artFrom >= min && artFrom <= 0.25 ? Math.round(artFrom * width) : 0
  const to = artTo <= 1 - min && artTo >= 0.75 ? Math.round(artTo * width) : width
  if (from === 0 && to === width) return null
  const left = from > 0 ? { x: 0, y: 0, width: from, height } : null
  const right = to < width ? { x: to, y: 0, width: width - to, height } : null
  const strip = [left, right]
    .filter((r): r is Rect => r != null && r.height > r.width * 8)
    .sort((a, b) => b.width - a.width)[0]
  return { face: { x: from, y: 0, width: to - from, height }, strip: strip ?? null }
}

// ─── El buscador ────────────────────────────────────────────────────────────

interface Downloaded {
  file: string
  bytes: Uint8Array
  kind: string
  url: string
  width: number
  height: number
}

/**
 * Alto de la mejor portada (o contraportada) posible: la suelta, o la que saldría al cortar una
 * carátula completa.
 */
export function faceEdge(
  files: readonly Pick<Downloaded, 'kind' | 'width' | 'height'>[],
  kind: 'front' | 'back',
): number {
  return Math.max(
    0,
    ...files.map((f) =>
      f.kind === kind ? Math.max(f.width, f.height) : f.kind === 'full' ? f.height : 0,
    ),
  )
}

export interface CoverInput extends CoverRequest {
  signal?: AbortSignal | undefined
  onStep?: (step: string) => void
}

export interface CoverFinder {
  find(input: CoverInput): Promise<CoverResult>
}

export function createCoverFinder(deps: {
  run: Runner
  workDir: string
  fetch: Fetch
  temp: TempStore
  images: ImageTool
  resolve?: Lookup
  /** Nombres de los sigils de la colección, para que Claude elija entre ellos. */
  sigils?: () => readonly string[]
}): CoverFinder {
  const resolve = deps.resolve ?? dnsLookup
  return {
    async find({ jobId, title, platform, region, edition: given, signal, onStep }) {
      // La edición puede venir pegada al título («Persona 5 Royal: Launch Edition»).
      const edition = given || splitEdition(title).edition
      const started = Date.now()
      const dir = join(deps.workDir, jobId)
      await mkdir(dir, { recursive: true })
      const notes: string[] = []
      try {
        // 1. Buscar.
        onStep?.('Abriendo Claude Code')
        const what = [
          `Juego: ${title}`,
          `Plataforma: ${platform}`,
          `Región: ${region ?? 'la que se encuentre (preferible PAL España)'}`,
          edition && `Edición: ${edition}`,
        ]
          .filter(Boolean)
          .join('\n')
        const existing = deps.sigils?.() ?? []
        const sigilList = existing.length ? existing.join(', ') : '(todavía no hay ninguno)'
        const searched = await askClaude({
          run: deps.run,
          cwd: dir,
          prompt: `Busca las carátulas y la ficha de este juego.\n${what}\n\nSigils de la colección: ${sigilList}`,
          system: SEARCH_SYSTEM,
          schema: SEARCH_SCHEMA,
          tools: ['WebSearch', 'WebFetch'],
          effort: 'medium',
          timeoutMs: 6 * 60_000,
          signal,
          onStep,
        })
        let usage: ScribeUsage = searched.usage
        const search = SearchOutput.safeParse(searched.output)
        if (!search.success)
          throw new DomainError(
            'unavailable',
            'Claude no devolvió las carátulas en el formato pedido.',
          )
        if (search.data.notes) notes.push(search.data.notes)
        const details = cleanDetails(search.data.details, existing)
        // Sin edición escrita el ejemplar es el normal, aunque se haya visto la reedición.
        if (details && !edition && isReissue(details.edition)) details.edition = null
        const found = [...new Map(search.data.candidates.map((c) => [c.url, c])).values()]
        // Las de una reedición que no se ha pedido ni se descargan.
        const urls = found.filter((c) => reissueOk(edition, c.reissue)).slice(0, MAX_CANDIDATES)
        const reissues = found.filter((c) => !reissueOk(edition, c.reissue))

        // 2. Descargar.
        onStep?.(
          urls.length ? `Descargando ${urls.length} imágenes` : 'No hay imágenes que descargar',
        )
        const files: Downloaded[] = []
        const tried = reissues.map((c) => `- ${c.kind} · no vale, es de ${c.reissue} · ${c.url}`)
        const download = (list: readonly { url: string; kind: string }[]) =>
          Promise.all(
            list.map(async (c) => {
              let img = await downloadWebImage(deps.fetch, c.url, resolve, signal)
              if (img && !deps.images.size(img.bytes) && deps.images.decode) {
                const png = await deps.images.decode(img.bytes)
                img = png && { bytes: png, ext: 'png' }
              }
              // La foto de la caja entera se queda en la carátula: fuera el plástico y el fondo.
              const frame = FRAMES[platform]
              const pixels =
                img && frame && c.kind !== 'spine' ? deps.images.pixels?.(img.bytes) : null
              const paper = pixels && frame && findPaper(pixels, frame.color, frame.topBand)
              if (img && paper) img = { bytes: deps.images.crop(img.bytes, paper), ext: 'jpg' }
              const size = img && deps.images.size(img.bytes)
              if (size) tried.push(`- ${c.kind} · ${size.width}×${size.height} px · ${c.url}`)
              if (!img || !size || Math.max(size.width, size.height) < MIN_EDGE) {
                console.warn(
                  '[carátulas] descartada',
                  c.url,
                  img ? (size ?? 'ilegible') : 'no descarga',
                )
                return
              }
              const file = `c${files.length + 1}.${img.ext}`
              files.push({ file, bytes: img.bytes, kind: c.kind, url: c.url, ...size })
              await writeFile(join(dir, file), img.bytes)
            }),
          )
        await download(urls)

        // 2b. Si ninguna portada llega a verse bien, una segunda búsqueda solo de tamaños grandes.
        const small = (['front', 'back'] as const).filter((k) => {
          const edge = faceEdge(files, k)
          // La contraportada solo cuenta si se encontró alguna (pequeña); la portada, siempre.
          return edge < GOOD_EDGE && (k === 'front' || edge > 0)
        })
        if (found.length && small.length) {
          onStep?.('Buscando versiones más grandes')
          const again = await askClaude({
            run: deps.run,
            cwd: dir,
            prompt: [
              `Busca versiones MÁS GRANDES (o de la edición buena) de la ${small.map((k) => (k === 'front' ? 'portada (front)' : 'contraportada (back)')).join(' y la ')} de esta caja, o la carátula completa (full).`,
              what,
              '',
              tried.length
                ? `Lo que ya tengo no vale o es demasiado pequeño (quiero ${GOOD_EDGE} px de alto o más):\n${tried.join('\n')}`
                : 'No tengo ninguna imagen todavía.',
              '',
              'Esta vez no hace falta la ficha ("details"): solo imágenes nuevas, más grandes que esas.',
            ].join('\n'),
            system: SEARCH_SYSTEM,
            schema: SEARCH_SCHEMA,
            tools: ['WebSearch', 'WebFetch'],
            effort: 'medium',
            timeoutMs: 5 * 60_000,
            signal,
            onStep,
          }).catch((err: unknown) => {
            if (signal?.aborted) throw err
            console.warn('[carátulas] segunda búsqueda', err)
            return null
          })
          const more = again && SearchOutput.safeParse(again.output)
          if (again) usage = addUsage(usage, again.usage)
          if (more?.success) {
            const seen = new Set(found.map((u) => u.url))
            const fresh = more.data.candidates
              .filter((c) => !seen.has(c.url) && reissueOk(edition, c.reissue))
              .slice(0, MAX_CANDIDATES)
            if (fresh.length) {
              onStep?.(`Descargando ${fresh.length} imágenes más`)
              await download(fresh)
            }
          }
        }
        const empty = { front: null, back: null, spine: null }
        if (!files.length) {
          notes.push('Claude no encontró escaneos de esta caja que se puedan descargar.')
          return {
            jobId,
            images: empty,
            details,
            notes: notes.join(' '),
            usage,
            ms: Date.now() - started,
          }
        }

        // 3. Comprobar y elegir.
        onStep?.('Comprobando las imágenes')
        const list = files
          .map((x) => `- ${x.file}: ${x.kind} · ${x.width}×${x.height} px · ${x.url}`)
          .join('\n')
        const picked = await askClaude({
          run: deps.run,
          cwd: dir,
          prompt: `Comprueba estas imágenes y elige.\n${what}\n\nImágenes:\n${list}`,
          system: PICK_SYSTEM,
          schema: PICK_SCHEMA,
          tools: ['Read'],
          effort: 'high',
          timeoutMs: 5 * 60_000,
          signal,
          onStep,
          readStep: 'Mirando las imágenes',
        })
        usage = addUsage(usage, picked.usage)
        const pick = PickOutput.safeParse(picked.output)
        if (!pick.success)
          throw new DomainError(
            'unavailable',
            'Claude no eligió las carátulas en el formato pedido.',
          )
        if (pick.data.notes) notes.push(pick.data.notes)

        const byName = new Map(files.map((x) => [x.file, x]))
        const save = async (bytes: Uint8Array, ext: 'jpg' | 'png' | 'webp', reg: string | null) =>
          ({
            tmp: await deps.temp.save(bytes, ext),
            source: 'web',
            region: reg?.toLowerCase().slice(0, 12) ?? null,
          }) satisfies MetaImage
        // La portada o contraportada de otro país (la alemana, la australiana…) nunca se guarda.
        const foreign: ('front' | 'back' | 'spine')[] = []
        for (const k of ['front', 'back', 'spine'] as const) {
          const p = pick.data[k]
          if (p && !faceRegionOk(region, k, p)) {
            pick.data[k] = null
            foreign.push(k)
          }
        }
        const sheetPick = pick.data.full
        if (sheetPick && !faceRegionOk(region, 'back', sheetPick)) pick.data.full = null
        // Ni la de una reedición barata (Platinum, PlayStation Hits…) si la ficha no dice que lo sea.
        const cheap = (['front', 'back', 'spine', 'full'] as const).filter(
          (k) => !reissueOk(edition, pick.data[k]?.reissue),
        )
        for (const k of cheap) pick.data[k] = null
        // Un lomo de otra edición, o con el título en otro idioma, no vale: mejor el genérico de la app.
        const strict = (exact: boolean, k: 'front' | 'back' | 'spine', lang?: string | null) =>
          k !== 'spine' || ((!edition || exact) && spineLangOk(region, lang))
        // Una foto de la caja (plástico, fondo, precinto) nunca se guarda, por buena que sea.
        const photos = (['front', 'back', 'spine', 'full'] as const).filter(
          (k) => pick.data[k]?.flatScan === false,
        )
        for (const k of photos) pick.data[k] = null
        // Un lomo suelto con un trozo de otra cara pegado tampoco: se saca de la carátula completa o se
        // queda el genérico.
        const loose = pick.data.spine && byName.get(pick.data.spine.file)
        const wide = !!loose && spineTooWide(loose.width, loose.height, platform)
        if (wide) pick.data.spine = null
        const full = pick.data.full
        const sheet = full && byName.get(full.file)
        const chosen = (['front', 'back', 'spine'] as const).map((k) => {
          const p = pick.data[k]
          const f = p && strict(p.exactEdition, k, p.lang) ? byName.get(p.file) : undefined
          return { k, f, p }
        })
        const images: Record<'front' | 'back' | 'spine', MetaImage | null> = {
          front: null,
          back: null,
          spine: null,
        }
        const height = { front: 0, back: 0 }
        let frontExact = true
        let frontSize: { width: number; height: number } | null = null
        // Tira de lomo que venía pegada a una portada o contraportada.
        let strip: {
          bytes: Uint8Array
          exact: boolean
          region: string | null
          lang: string | null
        } | null = null
        for (const { k, f, p } of chosen) {
          const exact = p?.exactEdition ?? true
          // Si la carátula completa es bastante más grande, la cara se recorta de ella (salvo que
          // la suelta sea de la edición pedida y la completa no).
          const fromSheet =
            sheet &&
            full &&
            strict(full.exactEdition, k, full.lang) &&
            (!f || (sheet.height > f.height * 1.25 && (full.exactEdition || !exact)))
          if (fromSheet) {
            const parts = splitCover(sheet.width, sheet.height, platform, full)
            const crop = deps.images.crop(sheet.bytes, parts[k])
            images[k] = await save(crop, 'jpg', full.region)
            if (k !== 'spine') height[k] = sheet.height
            if (k === 'front') {
              frontExact = full.exactEdition
              frontSize = parts.front
            }
          } else if (f && p) {
            const trim = k === 'spine' ? null : trimFace(f.width, f.height, p.artFrom, p.artTo)
            if (trim) {
              images[k] = await save(deps.images.crop(f.bytes, trim.face), 'jpg', p.region)
              if (
                trim.strip &&
                !spineTooWide(trim.strip.width, trim.strip.height, platform) &&
                (!strip || (exact && !strip.exact))
              )
                strip = {
                  bytes: deps.images.crop(f.bytes, trim.strip),
                  exact,
                  region: p.region,
                  lang: p.lang ?? null,
                }
            } else images[k] = await save(f.bytes, f.file.split('.').pop() as 'jpg', p.region)
            if (k !== 'spine') height[k] = Math.max(f.width, f.height)
            if (k === 'front') {
              frontExact = exact
              frontSize = trim?.face ?? f
            }
          } else if (k === 'spine' && strip && strict(strip.exact, 'spine', strip.lang)) {
            images.spine = await save(strip.bytes, 'jpg', strip.region)
          }
        }
        // La portada de una caja de CD doble es bastante más ancha que alta (la normal, casi cuadrada):
        // si lo es, el juego va en caja doble diga lo que diga la búsqueda.
        if (details && !PLATFORM_BOXES[platform].multiDisc) details.doubleCase = null
        else if (
          details &&
          frontSize &&
          details.doubleCase !== true &&
          isDoubleJewelFront(frontSize.width, frontSize.height)
        ) {
          details.doubleCase = true
          notes.push('La portada es de caja doble: va en la caja gruesa.')
        }
        if (wide && !images.spine)
          notes.push('El lomo encontrado traía pegado un trozo de otra cara: va el genérico.')
        if (edition && images.front && !frontExact)
          notes.push(`No hay portada de la ${edition}: va la de la edición normal.`)
        if (!images.front && photos.includes('front'))
          notes.push('Solo había fotos de la caja, no escaneos de la portada: se queda sin ella.')
        else if (!images.front && (cheap.length || reissues.length))
          notes.push(
            'Solo había portadas de una reedición (Platinum, PlayStation Hits…) y la ficha es de la edición normal: se queda sin ella.',
          )
        else if (foreign.some((k) => !images[k]))
          notes.push('Lo que había era de la edición de otro país: esa cara se queda vacía.')
        else if (!images.front && !images.back && !images.spine)
          notes.push('Ninguna imagen encontrada era de esta caja.')
        for (const [k, name] of [
          ['front', 'portada'],
          ['back', 'contraportada'],
        ] as const)
          if (images[k] && height[k] < GOOD_EDGE)
            notes.push(
              `La mejor ${name} que hay en internet mide ${height[k]} px de alto: se verá algo borrosa.`,
            )
        return { jobId, images, details, notes: notes.join(' '), usage, ms: Date.now() - started }
      } finally {
        await rm(dir, { recursive: true, force: true }).catch(() => undefined)
      }
    },
  }
}
