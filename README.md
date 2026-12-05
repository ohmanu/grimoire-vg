# Grimoire.vg

Tu biblioteca de videojuegos registrada en tiempo y espacio. App de escritorio (Windows) local-first.

- Propuesta de diseño, arquitectura, stack y plan: [docs/PROPUESTA.md](docs/PROPUESTA.md)
- Propuesta de marca interactiva: [docs/design/grimoire-vg-propuesta.html](docs/design/grimoire-vg-propuesta.html)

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

## Qué hace ya

### Fase 4: Metadatos

- En la ficha, **Buscar en IGDB** por nombre: elige el resultado y se rellenan título, título
  original, año, fecha de esa edición (según plataforma y región), compañías, géneros y resumen.
  En el alta se rellena todo; al editar solo lo que está vacío.
- Portada de la región del ejemplar desde IGDB; contraportada y lomo desde ScreenScraper si está
  configurado. Las imágenes se descargan solo de esos dos servidores y se guardan con la ficha.
- **Código de barras**: escribe o escanea el EAN/UPC en el mismo buscador (un lector USB escribe
  las cifras y pulsa Intro). Se traduce a nombre y plataforma con UPCitemdb y se busca en IGDB.
- **Conexiones** (barra superior): las claves de IGDB y ScreenScraper se guardan cifradas por
  Windows en la carpeta de usuario, fuera de la carpeta de datos; la interfaz nunca las recibe.

### Fase 3: Caja 3D

- Al pulsar un lomo de la estantería o una portada de la cuadrícula, la caja sale de su sitio, viaja
  al centro y gira despacio en 3D sobre una niebla cálida, mientras la ficha se abre al lado.
- Es un prisma a escala real (ancho, alto y grosor del lomo) con la portada, la contraportada y el
  lomo del ejemplar; sin fotos, caras generadas con los colores de su plataforma.
- Arrastra para girarla (la suelta con inercia), `←` `→` para voltearla cara a cara y `Esc` o clic en
  la niebla para devolverla a su hueco con el movimiento inverso. **Ver caja** en la ficha la abre
  desde cualquier vista.
- Desdoblamiento RGB solo mientras gira deprisa. Con «reducir movimiento» del sistema aparece sin
  vuelo ni giro automático.

### Fase 2: Estantería

- Pared con módulos String Pocket a escala real (mm → px). La app decide cuántos módulos van en
  cada fila según el ancho de la ventana y el zoom, y recoloca las cajas con una transición.
- Las cajas siguen el orden y los filtros de la colección: si una no cabe, se deja el hueco y pasa
  a la siguiente balda (por filas, como se lee, o módulo a módulo). Algoritmo puro en
  `packages/core/src/shelf.ts`.
- Altura automática de balda (el travesaño más bajo que deja pasar la caja más alta) o baldas fijas.
- Colores de rack, balda y pared, para todo el mueble o por módulo.
- Medidas del mueble configurables (paso de travesaños, grosor de balda, holgura) y calibración de
  cada formato de caja con tus medidas reales.

### Fase 1: Colección

- Alta, edición y borrado de ejemplares y de su obra (los ejemplares con el mismo título comparten obra).
- Portada, contraportada y lomo: suelta una imagen en la ficha o haz clic para elegirla. Se guardan
  normalizadas a JPEG en `media/` con su miniatura; los archivos que nadie usa se borran solos.
- Vistas **Cuadrícula** (portadas a escala real, tamaño ajustable) y **Lista** (ordenable, selección
  múltiple para editar en bloque). Comparten filtros y orden.
- Filtros por sigils (todos a la vez), plataforma, partida y completitud; búsqueda de texto completo.
- **Sigils**: crear, renombrar, elegir glifo y color, borrar.

Atajos: `/` o `Ctrl+F` buscar · `Ctrl+N` añadir · `Ctrl+S` guardar la ficha · `Ctrl+1`/`2`/`3`
estantería/cuadrícula/lista · `Ctrl`/`Mayús`+clic seleccionar · `←` `→` voltear la caja · `Esc`
cerrar la caja, deseleccionar o cerrar la ficha.

## Estructura

```
apps/desktop      Electron: main (BBDD, IPC), preload (puente) y renderer (React)
packages/core     dominio, plataformas, formatos de caja y contrato IPC (Zod)
packages/db       esquema SQLite (Drizzle), migraciones, repositorio y datos de ejemplo
packages/ui       tokens, IBM Plex Mono autoalojada, símbolo y sigils
```
