# Grimoire.vg — Propuesta de diseño, arquitectura, stack y plan

> Tu biblioteca de videojuegos registrada en **tiempo** (cuándo salió, cuándo lo compraste, cuándo lo jugaste) y en **espacio** (en qué balda, de qué estantería, ocupando cuántos milímetros).

Fecha: 2026-12-04 · Estado: borrador para revisión

---

## 1. Investigación de partida

### 1.1 String® Pocket (fuente: stringfurniture.com/es, fichas de producto)

| Elemento | Medida / dato |
|---|---|
| Unidad completa | 2 paneles de pared + 3 baldas. **An 60 × Al 50 × Pr 15 cm** |
| Panel lateral (rack) | 50 cm de alto × 15 cm de fondo. Acero lacado, textura fina |
| Balda | 60 cm de ancho × 15 cm de fondo. MDF lacado (brillo 30) o chapa de madera. En la versión *Metal*, acero perforado |
| Carga | 25 kg por balda, repartidos |
| Peso | 4,9 kg (Original) · 4,7 kg (Metal) |
| Combinación | Se pueden unir 2 o 3 Pocket para formar una estantería más grande |
| Norma | EN 16121 |

**Pendiente de medir en casa** (la web no lo da): separación entre los travesaños del panel (posiciones donde se puede colgar una balda), grosor de la balda y altura del canto. En la app serán parámetros configurables con un valor por defecto.

**Combinaciones de color a la venta** (rack / balda) y códigos de color oficiales:

| Variante | Rack | Balda | Código |
|---|---|---|---|
| Nogal/Negro ← **por defecto** | Negro | Nogal | RAL 9005 |
| Fresno teñido negro/Negro | Negro | Fresno teñido negro | RAL 9005 |
| Roble/Blanco | Blanco | Roble | RAL 9016 |
| Fresno/Blanco | Blanco | Fresno | RAL 9016 |
| Blanco/Blanco | Blanco | Blanco lacado | NCS S 0500-N / RAL 9016 |
| Dark oak/Dark brown | Marrón oscuro | Roble oscuro | NCS 8505-Y80R |
| Gris oscuro | Gris oscuro | Gris oscuro lacado | NCS 7502-G / RAL 7043 |
| Sage | Sage | Sage lacado | (la web repite el código del fucsia; a verificar) |
| Fuchsia (online) | Fucsia | Fucsia lacado | NCS S 1050-R20B |
| Metal Blanco | Blanco | Acero perforado blanco | RAL 9016 |
| Metal Azul (online) | Azul | Acero perforado azul | NCS S 3060-R80B |
| Metal Poppy (online) | Poppy | Acero perforado poppy | RAL 3020 |

En la app, rack y balda se eligen **por separado** y se pueden mezclar libremente, incluso con colores distintos por módulo.

**Rasgos de diseño de la marca**: fondo blanco, texto negro, titulares enormes en *Akzidenz Grotesk* de peso fino (300), muchísimo aire, fotografía de interiorismo con luz natural y el producto como protagonista, y una retícula estricta. La línea fina del rack de String se traduce bien en una interfaz de **líneas de 1 px y ritmo modular**.

### 1.2 Medidas de cajas (valores por defecto, en mm: ancho × alto × lomo)

Son valores aproximados de referencia. Cada juego puede sobrescribirlos, y la idea es calibrarlos midiendo tus cajas reales (fase 2).

| Formato | An × Al × Lomo | Plataformas |
|---|---|---|
| Caja Switch | 105 × 170 × 11 | Switch, Switch 2 |
| Blu-ray videojuego | 135 × 170 × 12 | PS5, Xbox Series |
| Blu-ray estándar | 135 × 170 × 14 | PS4, Xbox One, PS3, Wii U |
| DVD *keepcase* | 135 × 190 × 14 | PS2, Xbox, Xbox 360, Wii, GameCube, PC DVD |
| CD *jewel* | 142 × 125 × 10 | PS1, Saturn (PAL), Dreamcast (PAL), PC |
| CD *jewel* doble | 142 × 125 × 24 | PS1 multidisco |
| Caja DS / 3DS | 125 × 137 × 14 | DS, 3DS |
| UMD | 104 × 180 × 14 | PSP |
| PS Vita | 105 × 135 × 11 | Vita |
| Cartón cartucho portátil | ~125 × 125 × 30 | Game Boy, GBA |
| Cartón N64 / SNES PAL | ~180 × 130 × 35 | N64, SNES (PAL; NTSC-U es apaisada) |
| *Clamshell* Mega Drive | ~190 × 135 × 30 | Mega Drive / Genesis |
| *Big box* PC | variable | se mide caso a caso |

**Comprobación rápida de encaje**: con 15 cm de fondo, cualquier caja colocada de lomo cabe (la más ancha, el CD *jewel*, mide 142 mm). Lo que limita es la **altura libre entre baldas**: las cajas DVD (190 mm) piden más separación que las de Switch o PS5 (170 mm). Por eso es clave poder ajustar la distancia entre baldas.

### 1.3 Fuentes de metadatos

| Fuente | Qué aporta | Condiciones |
|---|---|---|
| **IGDB** (Twitch) | Ficha canónica: plataformas, fechas por región, compañías, franquicias, clasificación por edades, portada (también por región) | Gratis para uso no comercial; 4 peticiones por segundo |
| **ScreenScraper** | Arte de caja 2D y 3D por región (eu/us/jp…), probablemente con contraportada | Requiere registro; licencia CC BY-NC-SA |
| **TheGamesDB** | Arte de caja, entradas por región | Requiere API key |
| **Búsqueda web (IA)** | Contraportadas, ediciones, códigos de producto, EAN, medidas | Lo que no cubran las anteriores |

Ninguna fuente garantiza la contraportada de cada región, así que la IA se usa para **rellenar huecos**, no como fuente principal. Todas las imágenes se guardan en local para uso personal.

---

## 2. Concepto de diseño: «el mueble es la interfaz»

- **Tipografía**: IBM Plex Mono (OFL) en toda la app, autoalojada (sin CDN). Titulares en 300 y grandes, a lo String; datos en 400 y 500, tabulares. El monoespaciado da un aire de **ficha de catálogo** o inventario técnico, que encaja con lo de grimorio.
- **Paleta**: papel cálido `#F4F1EA` sobre negro rack `#111` (RAL 9005); nogal `#6B4A33` como acento cálido; sage `#9AA595` como acento secundario. Habrá modo oscuro con la «pared» en grafito. La pared de la vista Estantería se puede configurar (blanco, yeso, verde salvia…) para ver tu salón.
- **Retícula**: módulo base de 8 px y líneas de 1 px como los travesaños del rack. Sin sombras gratuitas; la profundidad solo aparece en la estantería y en la animación.
- **Sigils**: etiquetas con un glifo monoespaciado (◆ ✶ ☽ △ …) y color, que se pueden combinar y usar como filtro. Ejemplos: `✶ joya`, `☽ pendiente`, `◆ edición coleccionista`.
- **Lenguaje**: catálogo, no tienda. Cada juego es una entrada del grimorio, con número de registro (`GRM-0042`).

### Las 3 vistas

1. **Estantería**: pared con módulos Pocket a escala real (mm → px). Los juegos se ven de lomo, con la imagen o el color y el título del lomo. Se puede hacer zoom y desplazar la vista.
2. **Cuadrícula**: portadas en mosaico virtualizado, con densidad ajustable.
3. **Lista**: tabla densa con columnas configurables y ordenables. Ideal para editar en bloque.

Los tres comparten **el mismo estado de filtros y orden**: cambiar de vista no altera la selección.

### Animación al pulsar un juego

Referencia acordada: la caja sale de la estantería y **gira sobre su eje vertical en 3D**, enseñando portada, lomo y contraportada, flotando sobre un fondo neblinoso con un leve **desdoblamiento RGB** (aberración cromática) en los bordes.
1. La caja **se desliza hacia fuera** de la balda (eje Z), con las vecinas inmóviles.
2. Viaja al centro y crece; el resto de la app se desvanece en una niebla cálida.
3. **Gira en bucle lento** sobre el eje Y (portada → lomo → contraportada → lomo). Arrastrar con el ratón la controla y la suelta con inercia; ← → la voltea.
4. Al cerrar, vuelve a su hueco con el movimiento inverso.

La caja es un prisma con CSS 3D (6 caras con texturas reales y el grosor del lomo a escala). Va a 60 fps sin WebGL. El desdoblamiento RGB se consigue con dos copias de color desplazadas con `mix-blend-mode`, solo durante el giro, y se desactiva con `prefers-reduced-motion`.

---

## 3. Modelo de datos

Hay que distinguir el **juego** (la obra) del **ejemplar** que tienes (una copia física concreta). Un mismo juego puede estar en varias plataformas o ediciones.

```
Game (obra)            id, title, sortTitle, originalTitle, igdbId, summary, storyline,
                       genres[], themes[], modes[], perspectives[], franchise, series,
                       developers[], publishers[], firstReleaseDate, rating

Item (ejemplar)        id, gameId, registry ("GRM-0042"), platform, region (PAL|NTSC-U|NTSC-J|…),
                       edition, releaseDateRegion, barcode (EAN/UPC), productCode (SLES-…, HAC-P-…),
                       ageRating (PEGI/ESRB/CERO), languages[], boxFormatId, widthMm/heightMm/spineMm
                       (override), completeness (CIB|caja+juego|suelto|precintado), condition,
                       acquiredAt, acquiredPrice, acquiredFrom, status (pendiente|jugando|
                       completado|100%|abandonado), playtimeH, personalRating, notes

Media                  id, itemId|gameId, kind (front|back|spine|disc|manual|photo), path, w, h,
                       source, sourceUrl, region
BoxFormat              id, name, widthMm, heightMm, spineMm, platforms[]
Sigil                  id, name, glyph, color   ·  ItemSigil (itemId, sigilId)
PlayLog                id, itemId, startedAt, finishedAt, note          ← «tiempo»
Shelf config           Wall → Module[] (rackColor, shelfMaterial) → ShelfSlot[] (rung, heightMm)
Placement (cache)      itemId, moduleId, shelfIndex, xMm                ← «espacio»
AiJob / AiProposal     trabajos de IA y propuestas pendientes de revisión
```

Búsqueda de texto completo con **SQLite FTS5** (título, título original, compañías, notas, sigils).

---

## 4. Algoritmo de estantería

Entrada: lista de ejemplares **ya filtrada y ordenada** y configuración de la pared. Salida: posición de cada caja en mm.

```
para cada caja en orden:
  balda = baldaActual
  mientras balda existe:
    si caja.alto ≤ alturaLibre(balda) y caja.ancho ≤ fondoBalda y caja.lomo ≤ anchoRestante(balda):
        colocar en x = 60 cm − anchoRestante; anchoRestante -= caja.lomo + holgura
        siguiente caja
    si no cabe por ancho  → se deja el hueco y se pasa a la siguiente balda (se respeta el orden, sin rellenar huecos)
    si no cabe por altura → se marca «no cabe en esta balda» y se pasa a la siguiente
  si se acaban las baldas → añadir un módulo Pocket más en horizontal
```

- **Orden de recorrido**: por filas a lo largo de todos los módulos, como se lee un libro (por defecto), o por columnas de módulo en módulo. Configurable.
- **La app decide el montaje** según el ancho de la ventana: calcula cuántos módulos Pocket caben de lado a lado a la escala elegida y añade filas de módulos hacia abajo si la colección no cabe. Al redimensionar, se recoloca con una transición suave.
- **Altura de balda automática**: cada balda se cuelga en el travesaño más bajo que deja pasar la caja más alta de esa fila (por ejemplo, 190 mm para DVD y 170 mm para Switch o PS5), así que no se desperdicia espacio. Se puede fijar a mano si se quiere.
- Los colores se eligen para todo el mueble (por defecto, nogal con rack negro) y se pueden cambiar por módulo.
- **Rendimiento**: es una función pura, O(n), en el paquete `core` con tests unitarios. Con 2.000 juegos tarda menos de 5 ms. Se recalcula con *memo* al cambiar filtros y solo se pintan los módulos visibles.
- **Huecos**: se dibujan como espacio vacío (sin marcar, o como contorno punteado si se activa la depuración).

---

## 5. Arquitectura y stack

**App de escritorio local-first** hecha con **Electron**: tus datos viven en tu máquina, en un archivo SQLite y una carpeta de imágenes. Las fotos del móvil se **arrastran a la ventana** (una o muchas a la vez) y se procesan. El proceso principal (Node) guarda la BBDD, las imágenes y la clave de la IA; la interfaz (React) solo habla con él por IPC tipado, así que la clave nunca llega a la interfaz.

¿Por qué Electron y no Tauri? Porque mantiene TypeScript en todo y permite usar el SDK oficial de Anthropic, better-sqlite3 y sharp sin puentes. Tauri pesa menos, pero obligaría a escribir el núcleo en Rust y a llamar a la API sin SDK oficial.

```
grimoire-vg/                    (monorepo, pnpm workspaces, TypeScript estricto)
├─ apps/
│  └─ desktop/    Electron (electron-vite)
│     ├─ main/      Node · Drizzle ORM · better-sqlite3 · sharp · SDK de Anthropic · IPC tipado
│     └─ renderer/  React 19 · TanStack Router/Query/Virtual · Zustand · Motion · CSS Modules
├─ packages/
│  ├─ core/       tipos de dominio, esquemas Zod, algoritmo de estantería, formatos de caja, filtros
│  ├─ ui/         design tokens + componentes (Plex Mono, botones, sigils, caja 3D)
│  └─ ai/         prompts, esquemas de salida, pipeline (detección → enriquecimiento → revisión)
├─ data/          grimoire.db + media/ (fuera de git)  ← la «BBDD portátil»
└─ docs/
```

| Decisión | Elección | Por qué |
|---|---|---|
| Lenguaje | TypeScript en todo | Tipos compartidos de punta a punta (`core`) |
| UI | React 19 + Vite | Ecosistema, Motion para la animación y compilación muy rápida |
| Estado | TanStack Query (servidor) + Zustand (UI y filtros) | Caché, invalidación y un estado de filtros único para las 3 vistas |
| Listas | TanStack Virtual | Cuadrícula y lista fluidas con miles de juegos |
| Estantería | DOM + CSS 3D, escala mm→px | Nítido a cualquier zoom, accesible, sin coste de WebGL |
| Escritorio | Electron + electron-vite + electron-builder | Instalador de Windows, actualizaciones y arrastrar y soltar nativo |
| Comunicación | IPC tipado (contrato en `core` con Zod) | Seguro (contextIsolation, sin Node en la interfaz) y con tipos de punta a punta |
| BBDD | SQLite + Drizzle + FTS5 | Un único archivo portable, transacciones y migraciones versionadas |
| Imágenes | sharp → WebP en 3 tamaños (lomo, miniatura, completa) | Carga instantánea en la estantería |
| Calidad | Vitest, Playwright, ESLint, Prettier y CI en GitHub Actions | Robustez |

**Portabilidad**: copiar `data/` es una copia completa de la biblioteca. Además habrá *Exportar/Importar* `.grimoire` (zip con la base de datos y las imágenes) y exportación a CSV/JSON. Copias automáticas con rotación.

**Distribución**: instalador de Windows (`.exe`) generado con electron-builder. En desarrollo, `pnpm dev`. La carpeta de datos se puede mover (por ejemplo, a OneDrive) y se elige en Ajustes.

**Objetivos de rendimiento**: arranque en frío en menos de 2 s, la ventana usable en menos de 1 s (el chat y las vistas pesadas se cargan de forma diferida), 60 fps al desplazarse por la estantería y filtros con respuesta en menos de 50 ms.

---

## 6. IA: «el Escriba» (registro) y «el Oráculo» (consultas)

**Modelo: Claude Opus 5.5** (`claude-opus-5-5`, el más reciente de la gama Opus: visión excelente, búsqueda web nativa y 4 $/20 $ por millón de tokens). El nivel de razonamiento se ajusta por tarea con `effort`:

| Tarea | Modelo / effort | Herramientas |
|---|---|---|
| **1. Detección en foto**: identificar cada caja (título, plataforma, región por el logo PEGI/ESRB, edición), con la zona de la imagen y su confianza | Opus 5.5 · `medium` | Visión + salida estructurada (Zod) |
| **2. Enriquecimiento** por juego: primero IGDB (determinista); después la IA completa lo que falte y busca portada y contraportada de la región correcta, EAN, código de producto y formato de caja | Opus 5.5 · `high` | `web_search` + `web_fetch` (variantes 2026), herramientas propias `igdb_search`, `screenscraper_media` |
| **3. Oráculo** (chat): «¿cuántos juegos de PS2 tengo sin empezar?», «pon el sigil ✶ a todos los Zelda», «mueve los JRPG a la balda de arriba» | Opus 5.5 · `medium` | Herramientas propias sobre la BBDD: `search_items`, `get_item`, `update_items`, `add_sigil`, `enrich_item`, `shelf_layout` |
| Importaciones masivas | Opus 5.5 vía **Batch API** | −50 % de coste |

Opus 5.5 es el modelo por defecto recomendado. Si el coste llegara a importar, el siguiente paso sería medir Sonnet 5.5 para la detección.

**Pautas del Escriba** (irán en el *system prompt*, que queda en caché):
- Identificar por evidencia: logo de plataforma, franja de color del lomo, clasificación por edades, idioma del texto. Si duda entre ediciones, **dar varias candidatas con su confianza** en vez de inventar.
- Preferir fuentes oficiales y bases de datos (IGDB, ScreenScraper, MobyGames, PlayStation Store/eShop) frente a tiendas de segunda mano. **Citar la URL** de cada dato y de cada imagen.
- La imagen de portada debe coincidir con región y edición (PAL ≠ NTSC). Rechazar fotos de usuario, montajes o imágenes con marca de agua; la resolución mínima es de 600 px de alto.
- **Nunca se escribe directamente en la BBDD**: todo genera una `AiProposal` que tú apruebas en una **bandeja de revisión** (aceptar, editar o descartar, campo a campo).
- Los cambios masivos del Oráculo muestran una vista previa con la diferencia antes de aplicarse.

**Detalles técnicos**: *streaming*, *prompt caching* del system prompt y de las herramientas, *fallbacks* del lado del servidor ante rechazos, límite de búsquedas por juego (`max_uses`) y registro de coste por trabajo. Credenciales: `ant auth login` o `ANTHROPIC_API_KEY` en el `.env` del servidor. Para IGDB hace falta una app de Twitch (ID de cliente y secreto).

El bucle de herramientas del Oráculo se ejecuta en el proceso principal de la app (Messages API + *tool runner*), porque las herramientas trabajan sobre tu SQLite local. Una alternativa sería *Managed Agents*, en la que Anthropic aloja el bucle, pero aquí añade complejidad sin aportar nada.

---

## 7. Plan de implementación (iterativo, cada fase deja algo usable)

| Fase | Entrega | Hecho cuando… |
|---|---|---|
| **0. Cimientos** | Monorepo, app Electron vacía con IPC tipado, TS estricto, lint, tests, CI, design tokens, Plex Mono autoalojada, esquema de BBDD y migraciones, datos de prueba | `pnpm dev` abre la ventana y los tests pasan en CI |
| **1. Colección** | CRUD de juegos y ejemplares, subida de imágenes, vistas **Lista** y **Cuadrícula**, filtros, orden, búsqueda FTS y **Sigils** | Alta manual de 50 juegos; filtros con respuesta en menos de 50 ms |
| **2. Estantería** | Modelo String Pocket (paneles, travesaños, baldas), configurador de pared (módulos, posición de baldas, colores por pieza), algoritmo de colocación con tests, render a escala, montaje automático según el ancho, calibración de medidas | La estantería se recoloca al redimensionar y las cajas encajan al milímetro |
| **3. Animación** | Caja 3D (portada, contraportada y lomo) y transición deslizar → girar → voltear → volver | 60 fps en la ventana a pantalla completa |
| **4. Metadatos** | Integración con IGDB (búsqueda, ficha, portadas por región), ScreenScraper para contraportadas, alta por código de barras | Alta de un juego en menos de 10 s buscándolo por nombre |
| **5. Escriba (IA)** | Arrastrar fotos → detección → enriquecimiento → bandeja de revisión, con registro de coste | Una foto de una balda con 15 juegos da ≥ 90 % de aciertos tras la revisión |
| **6. Oráculo** | Chat con consultas y cambios con vista previa | Consultas y ediciones masivas con confirmación |
| **7. Portabilidad y pulido** | Exportar/importar `.grimoire`, copias automáticas, instalador de Windows, accesibilidad y presupuesto de rendimiento | Restaurar la biblioteca en otro PC en menos de 1 minuto |
| 8. (Opcional) | Historial de partidas, estadísticas («tiempo»), sincronización entre equipos | — |

---

## 8. Decisiones tomadas

1. **Animación**: giro 3D sobre el eje vertical con portada, lomo y contraportada (ver sección 2).
2. **Estantería**: el montaje lo decide la app según el ancho de la ventana.
3. **Fotos**: se hacen con el móvil y se arrastran a la app de escritorio.
4. **Git**: commits a nombre de `ohmanu`.
5. **Antes de programar**: propuesta de diseño e imagen de marca interactiva en `docs/design/`.
