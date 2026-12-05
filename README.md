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

## Estructura

```
apps/desktop      Electron: main (BBDD, IPC), preload (puente) y renderer (React)
packages/core     dominio, plataformas, formatos de caja y contrato IPC (Zod)
packages/db       esquema SQLite (Drizzle), migraciones, repositorio y datos de ejemplo
packages/ui       tokens, IBM Plex Mono autoalojada, símbolo y sigils
```
