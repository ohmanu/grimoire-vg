import { mkdirSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import {
  app,
  BrowserWindow,
  dialog,
  Menu,
  nativeTheme,
  protocol,
  safeStorage,
  shell,
} from 'electron'
import { allMediaFiles, openDatabase, seedSample, seedSigils, type GrimoireDb } from '@grimoire/db'
import { createHandlers } from './handlers'
import { registerIpc } from './ipc'
import { createMediaStore, IMAGE_EXTENSIONS, type MediaStore } from './media'
import { createTempStore, type TempStore } from './metadata/http'
import { createMetaService } from './metadata/service'
import { createSecretStore } from './secrets'

const isDev = !app.isPackaged
// Carpeta de usuario estable: %APPDATA%/Grimoire.vg (y no el nombre del paquete del monorepo).
app.setName('Grimoire.vg')

// Solo en desarrollo: abre el puerto de DevTools para pruebas de humo automáticas (GRIMOIRE_DEBUG_PORT=9222).
const debugPort = process.env['GRIMOIRE_DEBUG_PORT']
if (isDev && debugPort && /^\d+$/.test(debugPort)) {
  app.commandLine.appendSwitch('remote-debugging-port', debugPort)
  app.commandLine.appendSwitch('remote-debugging-address', '127.0.0.1')
}

// Las imágenes se sirven por grimoire-media://m/<archivo>: la interfaz nunca ve rutas del disco.
protocol.registerSchemesAsPrivileged([
  { scheme: 'grimoire-media', privileges: { standard: true, secure: true, supportFetchAPI: true } },
])

let db: GrimoireDb | undefined
let win: BrowserWindow | undefined

/** Carpeta de datos portátil: grimoire.db + media/. Se puede mover con GRIMOIRE_DATA_DIR. */
function resolveDataDir(): string {
  const dir =
    process.env['GRIMOIRE_DATA_DIR'] ?? join(app.getPath('userData'), isDev ? 'data-dev' : 'data')
  mkdirSync(join(dir, 'media'), { recursive: true })
  return dir
}

function createWindow(): void {
  win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 720,
    minHeight: 520,
    show: false,
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#12110F' : '#F3F0E9',
    title: 'Grimoire.vg',
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(import.meta.dirname, '../preload/index.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true,
      spellcheck: false,
    },
  })
  win.once('ready-to-show', () => win?.show())

  // Enlaces externos al navegador del sistema; nada de abrir ventanas nuevas ni navegar fuera.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) void shell.openExternal(url)
    return { action: 'deny' }
  })
  // La interfaz es una sola página: solo puede recargarse a sí misma. Nunca navega a otra URL
  // (tampoco a un archivo soltado en la ventana, que en producción también sería file://).
  const page = (u: string) => u.split('#')[0]
  win.webContents.on('will-navigate', (e, url) => {
    if (page(url) !== page(win?.webContents.getURL() ?? '')) e.preventDefault()
  })

  const devUrl = process.env['ELECTRON_RENDERER_URL']
  if (isDev && devUrl) void win.loadURL(devUrl)
  else void win.loadFile(join(import.meta.dirname, '../renderer/index.html'))
}

const IMAGE_TYPE: Record<string, string> = {
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
}

/** grimoire-media://m/<archivo> sirve la carpeta media; grimoire-media://t/<archivo>, las descargas temporales. */
function serveMedia(media: MediaStore, temp: TempStore): void {
  protocol.handle('grimoire-media', (req) => {
    const url = new URL(req.url)
    const name = decodeURIComponent(url.pathname.slice(1))
    const path = url.hostname === 't' ? temp.resolve(name) : media.resolve(name)
    if (!path) return new Response('No encontrado', { status: 404 })
    const ext = name.split('.').pop() ?? 'jpg'
    // El nombre es el hash del contenido (o aleatorio): la respuesta puede cachearse para siempre.
    return readFile(path).then(
      (body) =>
        new Response(body, {
          headers: {
            'content-type': IMAGE_TYPE[ext] ?? 'image/jpeg',
            'cache-control': 'public, max-age=31536000, immutable',
          },
        }),
      () => new Response('No encontrado', { status: 404 }),
    )
  })
}

async function pickImage(): Promise<string | undefined> {
  const opts: Electron.OpenDialogOptions = {
    title: 'Elegir imagen',
    properties: ['openFile'],
    filters: [{ name: 'Imágenes', extensions: IMAGE_EXTENSIONS }],
  }
  const r = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts)
  return r.canceled ? undefined : r.filePaths[0]
}

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (win?.isMinimized()) win.restore()
    win?.focus()
  })

  void app.whenReady().then(async () => {
    if (!isDev) Menu.setApplicationMenu(null)
    const dataDir = resolveDataDir()
    db = openDatabase({ file: join(dataDir, 'grimoire.db') })
    if (isDev && process.env['GRIMOIRE_SEED'] !== '0') seedSample(db)
    else seedSigils(db)

    const media = createMediaStore(join(dataDir, 'media'))
    // Las claves y las descargas a medias viven en la carpeta de usuario, no en la de datos portátil.
    const tempDir = join(app.getPath('userData'), 'tmp')
    mkdirSync(tempDir, { recursive: true })
    const temp = createTempStore(tempDir)
    void temp.clear()
    serveMedia(media, temp)
    void media.sweep(allMediaFiles(db))
    const secrets = await createSecretStore(join(app.getPath('userData'), 'secrets.bin'), {
      available: () => safeStorage.isAsyncEncryptionAvailable(),
      encrypt: (s) => safeStorage.encryptStringAsync(s),
      decrypt: async (b) => (await safeStorage.decryptStringAsync(b)).result,
    })
    const meta = createMetaService({ secrets, temp, fetch: globalThis.fetch })

    registerIpc(
      createHandlers(
        db,
        {
          version: app.getVersion(),
          dataDir,
          electron: process.versions.electron,
          platform: process.platform,
        },
        { media, pickImage, meta, temp },
      ),
    )
    createWindow()
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })
  app.on('will-quit', () => {
    db?.$client.close()
  })
}
