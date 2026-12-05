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
estantería/cuadrícula/lista · `Ctrl`/`Mayús`+clic seleccionar · `Esc` cerrar o deseleccionar.

## Estructura

```
apps/desktop      Electron: main (BBDD, IPC), preload (puente) y renderer (React)
packages/core     dominio, plataformas, formatos de caja y contrato IPC (Zod)
packages/db       esquema SQLite (Drizzle), migraciones, repositorio y datos de ejemplo
packages/ui       tokens, IBM Plex Mono autoalojada, símbolo y sigils
```
