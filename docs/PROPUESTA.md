# Grimoire.vg — Propuesta de diseño, arquitectura, stack y plan

> Tu biblioteca de videojuegos registrada en **tiempo** (cuándo salió, cuándo lo compraste, cuándo lo jugaste) y en **espacio** (en qué balda, de qué estantería, ocupando cuántos milímetros).

Fecha: 2026-12-04 · Revisión 2: 2026-12-09 · Estado: v2, con todas las decisiones tomadas durante el desarrollo (fases 0 a 7). El registro completo está en la [sección 8](#8-decisiones-tomadas).

---

## 1. Investigación de partida

### 1.1 String® Pocket (fuente: stringfurniture.com/es, fichas de producto)

| Elemento | Medida / dato |
|---|---|
| Unidad completa | 2 paneles de pared + 3 baldas. **An 60 × Al 50 × Pr 15 cm** |
| Panel lateral (rack) | 50 cm de alto × 15 cm de fondo. Escalera de alambre de acero lacado: varilla de atrás contra la pared, varilla de delante y travesaños entre ellas |
| Ganchos y travesaños | Un **gancho** (el círculo) arriba y otro abajo, que son los que se cuelgan de la pared. Entre ellos, **9 travesaños cada 50 mm**, que son las posiciones donde se puede colgar una balda |
| Balda | 60 cm de ancho × 15 cm de fondo. MDF lacado (brillo 30) o chapa de madera. En la versión *Metal*, acero perforado |
| Carga | 25 kg por balda, repartidos |
| Peso | 4,9 kg (Original) · 4,7 kg (Metal) |
| Combinación | Se pueden unir 2 o 3 Pocket para formar una estantería más grande |
| Norma | EN 16121 |

El paso de los travesaños, el grosor de la balda y la holgura entre cajas son parámetros configurables (por defecto 50 mm de paso).

**Cómo se unen los módulos** (decidido al ver el mueble real):
- **En vertical**, las filas se cuelgan unas de otras **por el gancho**: el gancho de abajo de un panel es el de arriba del siguiente. No queda pared libre entre filas.
- **En horizontal**, dos módulos vecinos comparten el panel cuando hay sitio a lo ancho.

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

En la app, rack y balda se eligen **por separado** y se pueden mezclar libremente, incluso con colores distintos por módulo. La **pared** también tiene color: según el tema, papel, yeso, blanco, salvia, arcilla, tinta o grafito.

**Rasgos de diseño de la marca**: fondo blanco, texto negro, titulares enormes en *Akzidenz Grotesk* de peso fino (300), muchísimo aire, fotografía de interiorismo con luz natural y el producto como protagonista, y una retícula estricta. La línea fina del rack de String se traduce bien en una interfaz de **líneas de 1 px y ritmo modular**.

### 1.2 Medidas de cajas (valores por defecto, en mm: ancho × alto × lomo)

Son valores aproximados de referencia. Cada juego puede sobrescribirlos, y cada formato se puede **calibrar** con tus medidas reales (Estantería › Medidas).

| Formato | An × Al × Lomo | Plataformas |
|---|---|---|
| Caja Switch | 105 × 170 × 11 | Switch, Switch 2 |
| Blu-ray videojuego | 135 × 170 × 12 | PS5, Xbox Series |
| Blu-ray estándar | 135 × 170 × 14 | PS4, Xbox One, PS3, Wii U |
| DVD *keepcase* | 135 × 190 × 14 | PS2, Xbox, Xbox 360, Wii, GameCube, PC DVD |
| CD *jewel* | 142 × 125 × 10 | PS1, Saturn (PAL), Dreamcast (PAL), PC |
| CD *jewel* doble | 142 × 125 × 24 | PS1 en caja doble (Metal Gear Solid, Final Fantasy VII); no todos los de varios discos |
| Caja DS / 3DS | 125 × 137 × 14 | DS, 3DS |
| UMD | 104 × 180 × 14 | PSP |
| PS Vita | 105 × 135 × 11 | Vita |
| Cartón cartucho portátil | ~125 × 125 × 30 | Game Boy, GBA |
| Cartón N64 / SNES PAL | ~180 × 130 × 35 | N64, SNES (PAL; NTSC-U es apaisada) |
| *Clamshell* Mega Drive | ~190 × 135 × 30 | Mega Drive / Genesis |
| *Big box* PC | variable | se mide caso a caso |

**Comprobación rápida de encaje**: con 15 cm de fondo, cualquier caja colocada de lomo cabe (la más ancha, el CD *jewel*, mide 142 mm). Lo que limita es la **altura libre entre baldas**: las cajas DVD (190 mm) piden más separación que las de Switch o PS5 (170 mm). Por eso es clave poder ajustar la distancia entre baldas.

### 1.3 Fuentes de metadatos (decisión final)

| Fuente | Qué aporta | Condiciones |
|---|---|---|
| **IGDB** (Twitch) | La ficha: título, título original, fechas por plataforma y región, compañías, géneros, resumen y una portada provisional | Gratis para uso no comercial; claves cifradas por Windows |
| **Claude con búsqueda web** | Carátulas (portada, contraportada y lomo de la región y la edición), sigils, resumen en español y el resto de datos de la ficha | Con tu suscripción de Claude, sin API |
| **UPCitemdb** | Traduce un código de barras (EAN/UPC) a nombre y plataforma | Sin clave |

**Descartadas**: ScreenScraper, TheGamesDB y GameTDB. Las APIs de carátulas no daban lomos ni contraportadas fiables, así que todo lo que es imagen lo busca Claude en internet. Todas las imágenes se guardan en local para uso personal.

---

## 2. Concepto de diseño: «el mueble es la interfaz»

- **Tipografía**: IBM Plex Mono (OFL) en toda la app, autoalojada (sin CDN). Titulares en 300 y grandes, a lo String; datos en 400 y 500, tabulares. El monoespaciado da un aire de **ficha de catálogo** o inventario técnico, que encaja con lo de grimorio. Escala de 4 tamaños: 52 / 36 / 15 / 13 px.
- **Paleta**: papel cálido `#F3F0E9` y tinta `#141312` (RAL 9005); nogal `#6B4A33` como acento (`#BD8A5E` en oscuro); salvia para los estados tranquilos (`#5F6B5A` en claro, `#A3B09C` en oscuro); niebla `#D8D2C8` y grafito `#12110F`. La señal RGB (rojo `#FF2E4D`, cian `#22E6CC`) solo aparece mientras una caja gira… y en el símbolo.
- **Modo claro y oscuro**: el del sistema por defecto, o fijo desde **Configuración**. El texto secundario usa tinta al 64 % en el claro para cumplir el contraste AA (4,5:1) sobre el papel y sobre la pared.
- **Retícula**: módulo base de 8 px, líneas de 1 px como los travesaños del rack y esquinas de 2 px. Sin sombras gratuitas: la profundidad solo aparece en la estantería (las sombras del sol) y en la caja 3D.
- **Símbolo**: los **bloques de guardado de una tarjeta de memoria**: **9 bloques iguales (3 × 3) en rojo señal, sobre fondo transparente** y con esquinas rectas. Es lo más simple posible, se reconoce a 16 px y queda bien cuadrado en la barra de tareas. Sustituye al símbolo de la v1 (la balda con cuatro cajas), que tenía demasiadas piezas y no parecía de videojuegos.
- **Logotipo**: `grimoire` en Plex Mono 300 y `.vg` en 500 y nogal, a la derecha del símbolo.
- **Sigils**: son **las etiquetas de la colección**, con el mismo concepto que los *tags* de Grimoire. Se escriben en la ficha (Intro o coma, con autocompletado) y, si no existen, se crean. Todos llevan **la misma marca, un rombo de lacre**; no hay glifos ni colores por sigil. «Fantasía» y «fantasia» son el mismo sigil. Sirven de filtro en modo **Todos** o **Alguno**, con recuentos.
- **Lenguaje**: catálogo, no tienda. Cada juego es una entrada del grimorio, con número de registro (`GRM-0042`).

### Las 3 vistas

1. **Estantería**: pared con módulos Pocket a escala real (mm → px). Los juegos se ven de lomo, con la foto del lomo o un lomo generado con el estilo real de su plataforma. Se puede hacer zoom y desplazar la vista.
2. **Cuadrícula**: portadas a escala real en mosaico virtualizado, con tamaño ajustable.
3. **Lista**: tabla densa, ordenable y con selección múltiple para editar en bloque.

Los tres comparten **el mismo estado de filtros y orden**: cambiar de vista no altera la selección.

### Lomos generados: solo colores, como los reales

Cuando no hay foto del lomo, la app lo dibuja con los colores de la caja real de su plataforma (PAL). Se decidió **no usar logotipos** de las marcas, solo color, bandas y tipografía. El texto va en el sentido de las cajas originales. Algunos ejemplos:

| Plataforma | Lomo por defecto |
|---|---|
| PS1 | Negro, con el logotipo de PlayStation arriba y la etiqueta PAL gris; título **siempre en mayúsculas y centrado**. *Platinum*: plateado con letras negras. **Caja doble** (24 mm): dos tiras sin el logotipo de PlayStation arriba y, en medio, una **franja negra de 7 mm** (la bisagra) |
| PS2 | **Blanco con la parte de arriba negra** (como el Silent Hill 3 original). *Platinum*: plateado arriba, letras plateadas y el resto negro |
| PS3 | Negro con la cabecera de plástico transparente arriba (15 mm) y la línea roja fina. La carátula **no ocupa toda la caja**: deja libre ese hueco de arriba en la portada y en la contraportada |
| PS4 / PS5 | Banda azul PlayStation / banda blanca sobre negro. *PlayStation Hits* en PS4 |
| Switch | Lomo **completamente rojo** y caja de plástico transparente |
| Switch 2 | Lomo rojo y **caja también roja** |
| Xbox, 360, One, Series | Verde de cada generación en la banda |

Esta tabla vive en el código como única fuente (`packages/core/src/box-styles.ts`). De ella salen los lomos de la estantería y las normas que leen los agentes de Claude cuando miran fotos o buscan carátulas.

### La luz: el sol entra por la derecha

La vista es frontal, así que el String se dibuja como líneas. Pero el mueble tiene fondo, y cuando entra el sol por la derecha proyecta sobre la pared las sombras de lo que está a la profundidad: la varilla de delante y los travesaños de cada panel, la balda y las cajas. Con el acimut (40°) y la altura (25°) del sol, cada punto a *z* mm de la pared deja su sombra desplazada a la izquierda y hacia abajo. Se calcula en mm, con las medidas reales del Pocket, sin tocar el diseño de la estantería.

### Animación al pulsar un juego

Referencia acordada: la caja sale de la estantería y **gira sobre su eje vertical en 3D**, enseñando portada, lomo y contraportada, flotando sobre un fondo neblinoso con un leve **desdoblamiento RGB** (aberración cromática) en los bordes.
1. La caja **se desliza hacia fuera** de la balda (eje Z), con las vecinas inmóviles.
2. Viaja al centro y crece; el resto de la app se desvanece en una niebla cálida.
3. **Gira en bucle lento** sobre el eje Y (portada → lomo → contraportada → lomo). Arrastrar con el ratón la controla y la suelta con inercia; ← → la voltea.
4. **Solo sale la caja.** La ficha no se abre a la vez: debajo hay un botón **Ver ficha**.
5. Al cerrar (Esc o clic en la niebla), vuelve a su hueco con el movimiento inverso.

La caja es un prisma con CSS 3D (6 caras con texturas reales y el grosor del lomo a escala). Va a 60 fps sin WebGL. El desdoblamiento RGB se consigue con dos copias de color desplazadas, solo mientras gira deprisa, y se desactiva con `prefers-reduced-motion`.

---

## 3. Modelo de datos

Hay que distinguir el **juego** (la obra) del **ejemplar** que tienes (una copia física concreta). Un mismo juego puede estar en varias plataformas o ediciones.

```
Game (obra)            id, title, sortTitle, originalTitle, igdbId, summary, genres[], developers[],
                       publishers[], firstReleaseDate
Item (ejemplar)        id, gameId, registry ("GRM-0042"), platform, region (PAL|NTSC-U|NTSC-J|…),
                       edition, releaseDateRegion, barcode (EAN/UPC), productCode, discs,
                       boxFormatId, widthMm/heightMm/spineMm (override), completeness
                       (precintado|completo|caja y juego|solo juego|código digital), condition,
                       acquiredAt, acquiredPrice, acquiredFrom, status, playtimeH,
                       personalRating, notes
Partida (status)       pendiente · jugando · terminado · completado · trofeo platino
                       (solo PS3, PS4 y PS5) · abandonado · aparcado
Media                  itemId, kind (front|back|spine|…), archivo JPEG + miniatura
BoxFormat              id, name, widthMm, heightMm, spineMm, platforms[]  (calibrable)
Sigil                  id, name (sin distinguir tildes salvo la ñ)  ·  ItemSigil (itemId, sigilId)
Settings               pared, módulos, colores por pieza, recorrido, medidas
```

Búsqueda de texto completo con **SQLite FTS5** (título, título original, compañías, notas, sigils). La base de datos es un único archivo, `grimoire.db`, junto a la carpeta `media/`.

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
  si se acaban las baldas → añadir un módulo Pocket más
```

- **Orden de recorrido**: por filas a lo largo de todos los módulos, como se lee un libro (por defecto), o por columnas de módulo en módulo. Configurable.
- **La app decide el montaje** según el ancho de la ventana y el zoom: calcula cuántos módulos Pocket caben de lado a lado y añade filas de módulos hacia abajo si la colección no cabe. Al redimensionar, se recoloca con una transición suave.
- **Altura de balda automática, módulo a módulo**: cada balda se cuelga en el travesaño más bajo que deja pasar la caja más alta de esa balda, con el mínimo necesario. **Cada módulo lleva las baldas que necesita**: si hay tres módulos en vertical, uno puede tener 3 baldas y otro 2, porque no todos guardan cajas del mismo alto. También se pueden fijar las baldas a mano.
- **Filas enganchadas**: como las filas se cuelgan por los ganchos, la balda de arriba de una fila inferior solo cuenta con el hueco que deja libre la balda más baja del módulo de encima.
- Los colores se eligen para todo el mueble (por defecto, nogal con rack negro) y se pueden cambiar por módulo.
- **Rendimiento**: es una función pura, O(n), en el paquete `core` con tests unitarios. Con 2.000 juegos tarda menos de 5 ms.
- **Huecos**: se dibujan como espacio vacío.

---

## 5. Arquitectura y stack

**App de escritorio local-first** hecha con **Electron**: tus datos viven en tu máquina, en un archivo SQLite y una carpeta de imágenes. Las fotos del móvil se **arrastran a la ventana** (una o muchas a la vez) y se procesan. El proceso principal (Node) guarda la BBDD, las imágenes y las claves; la interfaz (React) solo habla con él por IPC tipado, así que las claves nunca llegan a la interfaz y la interfaz nunca manda rutas de archivos.

```
grimoire-vg/                    (monorepo, pnpm workspaces, TypeScript estricto)
├─ apps/
│  └─ desktop/    Electron (electron-vite + electron-builder)
│     ├─ main/      Node · Drizzle ORM · better-sqlite3 · IPC tipado · Escriba, carátulas y
│     │             Oráculo (Claude Code) · copias .grimoire
│     ├─ preload/   puente con lista blanca de canales
│     └─ renderer/  React 19 · TanStack Query/Virtual · Zustand
├─ packages/
│  ├─ core/       dominio, esquemas Zod, plataformas, formatos y estilos de caja, estantería,
│  │              sombras, contrato IPC
│  ├─ db/         esquema SQLite, migraciones, repositorio y datos de ejemplo
│  └─ ui/         design tokens, Plex Mono autoalojada, símbolo y sigils
└─ docs/
```

| Decisión | Elección | Por qué |
|---|---|---|
| Lenguaje | TypeScript en todo | Tipos compartidos de punta a punta (`core`) |
| UI | React 19 + Vite | Ecosistema y compilación muy rápida |
| Estado | TanStack Query (datos) + Zustand (UI y filtros) | Caché, invalidación y un estado de filtros único para las 3 vistas |
| Listas | TanStack Virtual | Cuadrícula y lista fluidas con miles de juegos |
| Estantería | DOM + CSS 3D, escala mm→px | Nítido a cualquier zoom, accesible, sin coste de WebGL |
| Escritorio | Electron + electron-vite + electron-builder | Instalador de Windows, asociación de archivos y arrastrar y soltar nativo |
| Comunicación | IPC tipado (contrato en `core` con Zod) | Seguro (contextIsolation, sandbox, CSP, sin Node en la interfaz) |
| BBDD | SQLite + Drizzle + FTS5 | Un único archivo, transacciones y migraciones versionadas |
| Imágenes | JPEG normalizado + miniatura de 480 px, servidos por `grimoire-media://` | Carga instantánea en la estantería |
| IA | Claude Code con la suscripción de Claude | Sin API ni claves; solo se cuentan tokens |
| Calidad | Vitest, ESLint, Prettier, prueba de humo por CDP y CI en GitHub Actions | Robustez |

**Portabilidad** (fase 7):
- Un archivo **`.grimoire`** lleva la colección entera: la BBDD, solo las carátulas que usa y un manifiesto. Es un ZIP normal, sin comprimir, que se abre con cualquier programa de ZIP. Las claves de las conexiones no van dentro.
- **Copia automática diaria** en `%APPDATA%/Grimoire.vg/copias`, fuera de la carpeta de datos. Se guardan las últimas 7 (configurable).
- **Restaurar** enseña qué trae la copia y comprueba que no está dañada. Antes de reiniciar con la colección nueva, hace una copia de lo que hay y deja la carpeta anterior al lado (`data-antes-…`, las dos últimas).
- Con la app instalada, **doble clic en un `.grimoire`** la abre (o la trae al frente) con la misma confirmación.

**Distribución**: instalador de Windows (`.exe`, sin firmar) generado con electron-builder, con el icono del símbolo. En desarrollo, `pnpm dev`.

**Objetivos de rendimiento**: arranque en frío en menos de 2 s, 60 fps en la estantería y en la caja, y filtros con respuesta en menos de 50 ms (medido: la lista tarda de 1 a 3 ms).

---

## 6. IA: «el Escriba» (registro), las carátulas y «el Oráculo» (consultas)

**Motor: Claude Code con la sesión de tu suscripción de Claude** (`claude auth login`), igual que en LIFE. Usa el modelo **Claude Opus 5.5** con búsqueda web (WebSearch y WebFetch de Claude Code). Se decidió **quitar todo lo de la API**: no hay claves de Anthropic, no se habla de dinero y solo se cuentan **tokens**, que se apuntan en `escriba-uso.jsonl`. En Configuración › Conexiones solo hay instrucciones para instalar Claude Code e iniciar sesión.

Cada agente se ejecuta en una **carpeta vacía**, solo con las herramientas de leer archivos y buscar en la web, y devuelve una **salida estructurada** que la app valida con Zod.

| Agente | Qué hace |
|---|---|
| **Escriba** | Mira una foto de la estantería (reducida a 2576 px y girada según el EXIF), lee lomos y portadas, confirma cada juego en IGDB y devuelve plataforma, región, edición, dónde está en la foto y una confianza: Seguro, Probable o Dudoso. Solo acepta ids de IGDB que la búsqueda le devolvió de verdad |
| **Carátulas y ficha** | Se lanza solo al dar de alta un juego, o desde «Buscar carátulas con Claude». Busca escaneos de la caja, la app los descarga de forma segura (solo https, solo imágenes, nunca de la red local) y Claude elige portada, contraportada y lomo. También rellena sigils, resumen y datos de la ficha |
| **Oráculo** | Responde preguntas sobre la colección sobre una copia de solo lectura. Los cambios vuelven como **propuesta** con la diferencia antes → después, y solo se aplican al pulsar **Aplicar**, en una única transacción |

**Normas de las carátulas** (decididas tras revisar casos reales):
- La **edición importa**: se buscan las imágenes de esa edición (por ejemplo, *Persona 5 Royal Launch Edition* o *Elden Ring Launch Edition*). Si no aparecen la portada o la contraportada de la edición, se usan las de la edición normal, **pero la ficha conserva la edición**. Si no aparece su lomo, se pone el lomo por defecto, nunca el de otra edición.
- **Resolución mínima de 600 px** de alto, tanto para portadas como para contraportadas.
- **Carátulas limpias**: la de la venta normal, sin pegatinas añadidas, etiquetas de tienda ni avisos de «prohibida su venta por separado» cuando la edición no es limitada.
- Si el lomo viene **dentro de la carátula completa** (como en Metal Gear Solid), se detecta, se corta y se coloca. Si solo hay carátula completa, se corta por donde Claude ve el lomo o con las medidas de la caja.
- Se respeta la **forma real de cada caja**: la banda negra de la bandeja en PS1, el hueco transparente de arriba en PS3 (la portada no va centrada en vertical, sino que deja ese hueco igual que el lomo) y la banda superior de PS5.

**Normas de los sigils**: entre 3 y 6 por juego, que digan lo que **es** el juego (subgénero, ambientación, tono, saga o edición especial). Antes de crear uno nuevo se busca si ya existe uno parecido en el que encaje. Nunca sigils sobre si se ha jugado.

Todas estas normas viven en el código, junto a los estilos de caja de `core`, para que el Escriba, el buscador de carátulas y el Oráculo apliquen las mismas.

---

## 7. Plan de implementación (iterativo, cada fase deja algo usable)

| Fase | Entrega | Estado |
|---|---|---|
| **0. Cimientos** | Monorepo, app Electron con IPC tipado, TS estricto, lint, tests, CI, design tokens, Plex Mono autoalojada, esquema de BBDD, migraciones y datos de prueba | Hecha |
| **1. Colección** | Alta y edición de juegos y ejemplares, imágenes, vistas **Lista** y **Cuadrícula**, filtros, orden, búsqueda FTS y **Sigils** | Hecha |
| **2. Estantería** | String Pocket con ganchos y travesaños reales, configurador de pared y colores, algoritmo de colocación, montaje automático y calibración de medidas | Hecha |
| **3. Animación** | Caja 3D y transición deslizar → girar → voltear → volver | Hecha |
| **4. Metadatos** | IGDB para la ficha, carátulas con Claude, alta por código de barras y Configuración con modo claro u oscuro | Hecha |
| **5. Escriba** | Arrastrar fotos → detección → bandeja de revisión, con recuento de tokens | Hecha |
| **6. Oráculo** | Chat con consultas y cambios con vista previa | Hecha |
| **7. Portabilidad y pulido** | `.grimoire`, copias automáticas, instalador de Windows con asociación de archivos, accesibilidad y rendimiento | Hecha (falta probar la asociación con el instalador instalado) |
| 8. (Opcional) | Historial de partidas, estadísticas («tiempo»), sincronización entre equipos | Pendiente |

---

## 8. Decisiones tomadas

### Producto
1. **Escritorio**: app de Windows local-first. Las fotos se hacen con el móvil y se arrastran a la ventana.
2. **Antes de programar**: propuesta de diseño e imagen de marca interactiva en `docs/design/`.
3. **Git**: todos los commits solo a nombre de `ohmanu`. Se hace commit y push cuando se pide.

### Marca
4. **Símbolo**: bloques de guardado de una tarjeta de memoria, **9 bloques iguales (3 × 3) en rojo sobre fondo transparente**, con esquinas **rectas**. Antes se probaron y se descartaron: la tarjeta de 3 × 3 bloques sobre un cuadrado de tinta (con las esquinas redondeadas, con solo el bloque de abajo a la derecha en rojo y con todos en rojo), la versión de 2 × 2 bloques, el símbolo de la balda con cajas y otras propuestas con demasiadas piezas que no parecían de videojuegos.
5. **Icono de la app**: el mismo símbolo, transparente, en la barra de tareas, el instalador y los archivos `.grimoire`. En los tamaños pequeños los bloques se ajustan a píxeles enteros para que se vean nítidos.
6. **Tipografía, paleta y retícula**: Plex Mono, papel, tinta y nogal, líneas de 1 px. La señal RGB se reserva para el giro de la caja y para los bloques del símbolo.
7. **Modo claro y oscuro** en Configuración. El texto secundario y la salvia se oscurecieron en el modo claro para cumplir AA.

### Estantería
8. **Montaje automático** según el ancho de la ventana y el zoom.
9. **String fiel al real**: 9 travesaños cada 50 mm entre los dos ganchos; las filas se enganchan por el gancho, sin separación, y los módulos vecinos se unen en horizontal cuando hay espacio.
10. **Baldas automáticas módulo a módulo**: el mínimo necesario para la caja más alta, y cada módulo con su propio número de baldas.
11. **Sombras del sol** entrando por la derecha, calculadas en mm a partir de la profundidad real del mueble (varillas, travesaños, baldas y cajas), sin cambiar el dibujo frontal.
12. **PS1, caja doble o normal**: la caja doble lleva una franja negra de 7 mm en el lomo, también cuando el lomo es una foto. No la decide el número de discos (Resident Evil 2 trae dos en la caja normal): la caja normal lleva el logotipo de PlayStation arriba del lomo y la doble no. Claude lo mira al buscar las carátulas y cambia la caja si hace falta.
13. **Lomos por defecto solo con colores**, sin logotipos, fieles a las cajas PAL de cada plataforma y a sus variantes (Platinum, PlayStation Hits, multidisco). El texto va en el sentido de las cajas reales.

### Caja 3D
14. **Giro 3D** sobre el eje vertical con portada, lomo y contraportada, en una niebla cálida.
15. **Solo sale la caja**: la ficha se abre aparte con **Ver ficha**.

### Colección
16. **Sigils = etiquetas**, como los *tags* de Grimoire: se escriben, se crean al vuelo, se renombran, se funden y se borran. Todos con el mismo rombo de lacre.
17. **Partida** con la opción **Trofeo platino**, solo para PS3, PS4 y PS5.

### IA y fuentes
18. **Solo la suscripción de Claude** a través de Claude Code: nada de API, de claves de Anthropic ni de dinero; solo tokens.
19. **Carátulas buscadas por Claude en internet**: fuera ScreenScraper, TheGamesDB y GameTDB. IGDB se queda para la ficha.
20. **Normas de carátulas**: la edición correcta (con la normal como reserva sin cambiar la ficha), un mínimo de 600 px, carátulas limpias, lomos cortados de la carátula completa y la forma real de PS1, PS3 y PS5.
21. **Claude rellena también** los sigils (reutilizando los que ya existen), el resumen y los datos de la ficha.
22. **Las mismas normas para todos los agentes**: viven en el código como única fuente.
23. **Nada se escribe sin tu visto bueno**: el Escriba deja propuestas en una bandeja de revisión y el Oráculo, una diferencia que hay que aplicar.

### Portabilidad
24. **Formato `.grimoire`** (ZIP con la BBDD, las carátulas y un manifiesto), copias automáticas diarias, restauración con copia previa y doble clic para abrir.
