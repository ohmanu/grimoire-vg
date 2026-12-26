# Grimoire.vg

Tu biblioteca de videojuegos registrada en tiempo y espacio. App de escritorio (Windows) local-first.

- Propuesta de diseño, arquitectura, stack y plan: [docs/PROPUESTA.md](docs/PROPUESTA.md)
- Propuesta de marca interactiva: [docs/design/grimoire-vg-propuesta.html](docs/design/grimoire-vg-propuesta.html)

## Instalar

Descarga `Grimoire.vg-1.0.0-setup.exe` de la versión publicada y ejecútalo. El instalador no está
firmado, así que Windows puede avisar con SmartScreen («Más información» › «Ejecutar de todas formas»).
Los datos se guardan en `%APPDATA%/Grimoire.vg`. Novedades de cada versión: [CHANGELOG.md](CHANGELOG.md).

## Requisitos

- Node 24 o superior
- pnpm 12 (`npm install -g pnpm`)

## Desarrollo

```sh
pnpm install
pnpm dev          # abre la app con la colección de ejemplo
pnpm check        # lint + formato + tipos + tests
pnpm build        # compila main, preload y renderer en apps/desktop/out
pnpm db:generate  # genera una migración tras cambiar packages/db/src/schema.ts
```

En desarrollo los datos viven en `%APPDATA%/Grimoire.vg/data-dev` (`grimoire.db` + `media/`).
Se pueden mover con `GRIMOIRE_DATA_DIR`, y `GRIMOIRE_SEED=0` arranca sin colección de ejemplo.

Prueba de humo de la ventana real (carga datos por IPC y guarda una captura):

```sh
GRIMOIRE_DEBUG_PORT=9222 pnpm dev   # en otra terminal:
pnpm smoke 9222 smoke.png
```

Instalador de Windows (sin firmar) en `apps/desktop/release`:

```sh
pnpm --filter @grimoire/desktop dist
```

## Qué hace ya

### Fase 7: Portabilidad

- **Copias de la colección** (Configuración › Colección): un archivo `.grimoire` lleva la colección
  entera (la BBDD y las carátulas que usa, con su manifiesto). Es un ZIP normal: se puede abrir con
  cualquier programa de ZIP. Las claves de las conexiones no van dentro.
- **Copia automática** una vez al día (un minuto después de abrir la app y cada pocas horas mientras
  está abierta), en `%APPDATA%/Grimoire.vg/copias`, fuera de la carpeta de datos. Se guardan las
  últimas 7 (se puede cambiar) y se puede hacer una en cualquier momento.
- **Exportar** guarda un `.grimoire` donde elijas; **Importar** (o Restaurar una copia de la lista)
  enseña qué trae, comprueba que no está dañado y, si confirmas, hace antes una copia de lo que hay,
  deja la carpeta de antes al lado (`data-antes-…`, las dos últimas) y reinicia con la colección nueva.
- Con la app instalada, **doble clic en un `.grimoire`** la abre (o la trae al frente si ya estaba
  abierta) con esa misma confirmación.
- Texto secundario y verde de estado con contraste AA en el modo claro.

### Tasación

- **Tasación** (barra superior): lo que vale la colección en euros, los juegos más caros y el valor por
  plataforma. Claude busca el precio según la versión por país, la edición, la completitud y el estado, y
  guarda sus fuentes; el precio que pongas tú manda siempre. Las fuentes y los
  botones de tasar salen en la ficha solo dentro de esta sección; en las demás, la ficha enseña la cifra.
- **Valor en el tiempo**: una gráfica con el valor total de los juegos que se ven, día a día, a partir de
  las tasaciones guardadas.
- Las cifras en otras monedas se convierten con el cambio diario del Banco Central Europeo.

### Fase 6: Oráculo

- **Oráculo** (barra superior): pregúntale a tu colección en lenguaje natural («¿cuántos juegos de PS2
  tengo sin empezar?», «¿qué juegos no tienen contraportada?») o pídele cambios («pon el sigil Favoritos a
  los que tienen un 9 o más», «marca como terminados los Zelda»).
- Claude Code (con tu suscripción) lee una copia de solo lectura de la colección en una carpeta vacía,
  solo con las herramientas de leer y buscar archivos, y responde con los juegos de los que habla: cada uno
  abre su ficha, y «Seleccionar» los deja listos para editarlos juntos.
- Los cambios vuelven como **propuesta** con la diferencia ejemplar a ejemplar (antes → después). No se
  toca nada hasta que pulsas **Aplicar**, y entonces se valida todo otra vez y se aplica en una sola
  transacción. Puede poner y quitar sigils (y crearlos), y cambiar partida, completitud, estado, nota,
  región, edición, horas, tienda y notas; no borra, no da de alta ni cambia títulos o plataformas.
- La conversación se guarda entre sesiones; cada pregunta apunta sus tokens en `escriba-uso.jsonl`.

### Fase 5: Escriba

- **Escriba** (barra superior): suelta fotos de tus estanterías (o elígelas). Cada foto se reduce en
  la app a 2576 px, girada según el EXIF del móvil, y Claude Opus 5.5 lee lomos y portadas, los confirma
  en IGDB (y en la web si hace falta) y devuelve plataforma, región, edición, dónde está en
  la foto, qué lo identifica y una confianza: Seguro, Probable o Dudoso.
- **Bandeja de revisión**: **Añadir** da de alta el juego con la ficha y las imágenes de IGDB;
  **Revisar** abre el alta rellena para corregirla; **Descartar** lo aparta. «Añadir los seguros» da
  de alta de golpe los que tienen confianza alta y ficha de IGDB. La bandeja se guarda entre sesiones.
- El Escriba solo acepta ids de IGDB que la búsqueda le devolvió de verdad (no puede inventarse una ficha).
- **Motor**: Claude Code con la sesión de tu suscripción de Claude (`claude auth login`), como LIFE:
  Claude Opus 5.5 abre la foto desde una carpeta vacía con solo las herramientas de leer archivos y
  buscar en la web (WebSearch/WebFetch de Claude Code), devuelve el informe como salida estructurada y
  Grimoire lo cruza con IGDB. **Configuración › Conexiones** explica cómo instalarlo e iniciar sesión; no hay claves.
- **Uso**: cada análisis apunta tokens y búsquedas web en `escriba-uso.jsonl`, en la carpeta de
  usuario. El panel enseña los tokens de la sesión y el total.
- Las fotos HEIC del iPhone hay que exportarlas como JPEG.

### Fase 4: Metadatos

- En la ficha, **Buscar en IGDB** por nombre: elige el resultado y se rellenan título, título
  original, año, fecha de esa edición (según plataforma y región), compañías, géneros y resumen.
  En el alta se rellena todo; al editar solo lo que está vacío.
- **Carátulas con Claude**, sin APIs de carátulas: Claude Code (con tu suscripción) busca en
  internet escaneos de la caja de esa plataforma y región, la app los descarga (solo https, solo
  imágenes, nunca de la red local) y Claude los mira y elige portada, contraportada y lomo. Si solo
  hay carátula completa, la app la corta por donde Claude ve el lomo (o con las medidas de la caja).
  Se lanza sola al dar de alta un juego y desde **Buscar carátulas con Claude** en la ficha. IGDB
  solo pone una portada provisional mientras tanto.
- **Código de barras**: escribe o escanea el EAN/UPC en el mismo buscador (un lector USB escribe
  las cifras y pulsa Intro). Se traduce a nombre y plataforma con UPCitemdb y se busca en IGDB.
- **Configuración** (barra superior): modo claro u oscuro (o el del sistema) y **Conexiones**. Las claves de IGDB se guardan cifradas por
  Windows en la carpeta de usuario, fuera de la carpeta de datos; la interfaz nunca las recibe.

### Fase 3: Caja 3D

- Al pulsar un lomo de la estantería o una portada de la cuadrícula, la caja sale de su sitio, viaja
  al centro y gira despacio en 3D sobre una niebla cálida; **Ver ficha**, debajo, abre el detalle.
  Con una ficha ya abierta, sigue abierta y pasa a ser la del juego que sale.
- Es un prisma a escala real (ancho, alto y grosor del lomo) con la portada, la contraportada y el
  lomo del ejemplar; sin fotos, caras generadas con los colores de su plataforma.
- Arrastra para girarla (la suelta con inercia), `←` `→` para pasar
  al ejemplar anterior o siguiente y `Esc` o clic en
  la niebla para devolverla a su hueco con el movimiento inverso. La portada de la ficha también
  la abre, desde cualquier vista.
- Desdoblamiento RGB solo mientras gira deprisa. Con «reducir movimiento» del sistema aparece sin
  vuelo ni giro automático.

### Fase 2: Estantería

- Pared con módulos String Pocket a escala real (mm → px). La app decide cuántos módulos van en
  cada fila según el ancho de la ventana y el zoom, y recoloca las cajas con una transición.
- Las cajas siguen el orden y los filtros de la colección: si una no cabe, se deja el hueco y pasa
  a la siguiente balda (en horizontal, de un módulo al de al lado, como se lee). Algoritmo puro en
  `packages/core/src/shelf.ts`.
- Altura automática: cada módulo lleva las baldas que necesita, cada una justo por debajo de su caja más alta (dos módulos de la misma pared pueden tener distinto número de baldas), o baldas fijas.
- Colores de rack, balda y pared, para todo el mueble o por módulo.
- Medidas del mueble configurables (paso de travesaños, grosor de balda, holgura) y calibración de
  cada formato de caja con tus medidas reales.

### Fase 1: Colección

- Alta, edición y borrado de ejemplares y de su obra (los ejemplares con el mismo título comparten obra).
- Portada, contraportada y lomo: suelta una imagen en la ficha o haz clic para elegirla. Se guardan
  normalizadas a JPEG en `media/` con su miniatura; los archivos que nadie usa se borran solos.
- Vistas **Cuadrícula** (portadas a escala real, tamaño ajustable) y **Lista** (ordenable, selección
  múltiple para editar en bloque). Comparten filtros y orden.
- Filtros por sigils, plataforma, partida y completitud; búsqueda de texto completo.
- **Sigils**: las etiquetas de la colección, como en Grimoire. Se escriben en la ficha y se pulsa Intro
  (o coma), con autocompletado; si no existen se crean. «Fantasía» y «fantasia» son el mismo sigil (la ñ
  sí cuenta). Todos llevan el mismo rombo de lacre.
- En la barra lateral se combinan en modo **Todos** o **Alguno**; cada sigil enseña cuántos juegos
  quedarían al marcarlo y los que darían cero se atenúan.
- **Gestionar sigils**: renombrar, fundir (renombrar a un nombre que ya existe une los dos) y borrar.
  En la selección múltiple se añaden escribiendo el nombre.

Atajos: `/` o `Ctrl+F` buscar · `Ctrl+N` añadir · `Ctrl+S` guardar la ficha · `Ctrl+1`/`2`/`3`
estantería/cuadrícula/lista · `Ctrl`/`Mayús`+clic seleccionar · `←` `→` ejemplar anterior o
siguiente · `Esc` cerrar la caja, deseleccionar o cerrar la ficha.

## Estructura

```
apps/desktop      Electron: main (BBDD, IPC), preload (puente) y renderer (React)
packages/core     dominio, plataformas, formatos de caja y contrato IPC (Zod)
packages/db       esquema SQLite (Drizzle), migraciones, repositorio y datos de ejemplo
packages/ui       tokens, IBM Plex Mono autoalojada, símbolo y sigils
```
