import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'

// Los paquetes del monorepo (@grimoire/*) son TypeScript sin compilar: se empaquetan dentro.
// Las dependencias nativas (better-sqlite3) se quedan fuera y se cargan de node_modules.
const root = fileURLToPath(new URL('.', import.meta.url))
const workspace = ['@grimoire/core', '@grimoire/db', '@grimoire/ui']

export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin({ exclude: [...workspace, 'drizzle-orm', 'zod'] })],
  },
  preload: {
    plugins: [externalizeDepsPlugin({ exclude: [...workspace, 'zod'] })],
    build: {
      rollupOptions: {
        output: { format: 'cjs', entryFileNames: '[name].cjs' },
      },
    },
  },
  renderer: {
    root: resolve(root, 'src/renderer'),
    plugins: [react()],
    build: {
      minify: true,
      rollupOptions: { input: resolve(root, 'src/renderer/index.html') },
    },
  },
})
