import { existsSync, mkdirSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import {
  app,
  BrowserWindow,
  dialog,
  Menu,
  nativeImage,
  nativeTheme,
  protocol,
  safeStorage,
  shell,
} from 'electron'
import {
  addValuation,
  allMediaFiles,
  getItem,
  listSigils,
  openDatabase,
  priceBasis,
  seedSample,
  type GrimoireDb,
} from '@grimoire/db'
import { createBackups } from './backup/backups'
import { exportLibrary, extractArchive, swapDataDir } from './backup/library'
import { createLibraryService } from './backup/service'
import { createHandlers } from './handlers'
import { registerIpc } from './ipc'
import { createImageDecoder } from './image-decode'
import { createMediaStore, IMAGE_EXTENSIONS, type MediaStore } from './media'
import { createCoverFinder } from './covers/finder'
import { collectionSnapshot, itemRefs, previewChanges } from './oracle/changes'
import { createOracle } from './oracle/oracle'
import { createAppraiser } from './prices/appraiser'
import { createRates } from './prices/rates'
import { createTempStore, type TempStore } from './metadata/http'
import { createMetaService } from './metadata/service'
import { createSecretStore } from './secrets'
import { DomainError } from '@grimoire/core'
import icon from '../../resources/icon.png?asset'
import { createScribeJobs, createUsageLog } from './scribe/jobs'
import {
  claudeCodeStatus,
  createClaudeCodeScribe,
  findClaudeExe,
  processRunner,
  type Runner,
} from './scribe/claude-code'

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

/** Un .grimoire entre los argumentos: Windows lo pasa así al abrirlo con doble clic. */
const archiveArg = (argv: readonly string[]) =>
  argv.slice(1).find((a) => /\.grimoire$/i.test(a) && existsSync(a))
// El que llega al arrancar (o con la app ya abierta) espera a que la interfaz lo pida.
let incoming = archiveArg(process.argv)

/** Carpeta de datos portátil: grimoire.db + media/. Se puede mover con GRIMOIRE_DATA_DIR. */
function resolveDataDir(): string {
  const dir =
    process.env['GRIMOIRE_DATA_DIR'] ?? join(app.getPath('userData'), isDev ? 'data-dev' : 'data')
  mkdirSync(join(dir, 'media'), { recursive: true })
  return dir
}

/** Alto de la barra superior de la interfaz (.bar en app.css): los botones de la ventana la ocupan entera. */
const BAR_HEIGHT = 60

/** Fondo de la ventana y botones de minimizar, maximizar y cerrar, según el tema claro u oscuro. */
const windowColors = () => {
  const dark = nativeTheme.shouldUseDarkColors
  return {
    background: dark ? '#12110F' : '#F3F0E9',
    // Fondo transparente: se ve la barra de la app (o la niebla de la caja 3D) detrás de los botones.
    overlay: {
      color: '#00000000',
      symbolColor: dark ? '#ECE7DE' : '#141312',
      height: BAR_HEIGHT - 1,
    },
  }
}

function paintWindow(): void {
  if (!win || win.isDestroyed()) return
  const c = windowColors()
  win.setBackgroundColor(c.background)
  win.setTitleBarOverlay(c.overlay)
}

function createWindow(): void {
  const colors = windowColors()
  win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 720,
    minHeight: 520,
    show: false,
    backgroundColor: colors.background,
    // Sin barra de título de Windows: los botones de la ventana van dentro de la barra de la app.
    titleBarStyle: 'hidden',
    titleBarOverlay: colors.overlay,
    title: 'Grimoire.vg',
    icon,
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
  app.on('second-instance', (_e, argv) => {
    if (win?.isMinimized()) win.restore()
    win?.focus()
    const path = archiveArg(argv)
    if (path) {
      incoming = path
      win?.webContents.send('library:incoming')
    }
  })

  void app.whenReady().then(async () => {
    if (!isDev) Menu.setApplicationMenu(null)
    const dataDir = resolveDataDir()
    db = openDatabase({ file: join(dataDir, 'grimoire.db') })
    if (isDev && process.env['GRIMOIRE_SEED'] !== '0') seedSample(db)

    const decodeImage = createImageDecoder()
    const media = createMediaStore(join(dataDir, 'media'), decodeImage)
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
    // Escriba: Claude Code con la sesión de tu suscripción, como LIFE. Sin API ni claves.
    // claude.exe se busca en cada uso: si lo instalas con la app abierta, ya vale.
    const scribeDir = join(app.getPath('userData'), 'escriba')
    mkdirSync(scribeDir, { recursive: true })
    const run = (): Runner | null => {
      const exe = findClaudeExe()
      return exe ? processRunner(exe) : null
    }
    const claude: Runner = (o) => {
      const r = run()
      if (!r)
        throw new DomainError(
          'unavailable',
          'Claude Code no está instalado: mira Configuración › Conexiones.',
        )
      return r(o)
    }
    const scribe = createClaudeCodeScribe({
      run: claude,
      workDir: scribeDir,
      igdb: (q, p) => meta.search(q, p),
      igdbReady: () => meta.status().igdb,
    })
    // Carátulas: Claude busca escaneos en la web, la app los descarga y Claude elige; se cortan
    // con nativeImage cuando lo que hay es la carátula completa.
    const library = db
    const covers = createCoverFinder({
      run: claude,
      workDir: scribeDir,
      fetch: globalThis.fetch,
      temp,
      images: {
        size: (b) => {
          const img = nativeImage.createFromBuffer(Buffer.from(b))
          return img.isEmpty() ? null : img.getSize()
        },
        crop: (b, r) =>
          new Uint8Array(nativeImage.createFromBuffer(Buffer.from(b)).crop(r).toJPEG(92)),
        decode: decodeImage,
        pixels: (b) => {
          const img = nativeImage.createFromBuffer(Buffer.from(b))
          return img.isEmpty() ? null : { data: img.toBitmap(), ...img.getSize() }
        },
      },
      sigils: () => listSigils(library).map((x) => x.name),
    })
    // Oráculo: Claude lee una copia de la colección; los cambios vuelven como propuesta.
    const oracle = createOracle({
      run: claude,
      workDir: scribeDir,
      snapshot: () => collectionSnapshot(library),
      refs: (ids) => itemRefs(library, ids),
      preview: (changes) => previewChanges(library, changes),
    })
    // Tasador: Claude busca lo que se paga por cada ejemplar; se guarda en euros.
    const appraiser = createAppraiser({
      run: claude,
      workDir: scribeDir,
      rates: createRates(globalThis.fetch),
      item: (id) => getItem(library, id),
      save: (a, item) =>
        addValuation(library, {
          ...a,
          basis: priceBasis({ ...item, market: item.market ?? null }),
        }),
    })
    // Copias: .grimoire con la BBDD y las imágenes, fuera de la carpeta de datos.
    const writeLibrary = (out: string) =>
      exportLibrary({
        db: library,
        mediaDir: join(dataDir, 'media'),
        out,
        appVersion: app.getVersion(),
        tmpDir: tempDir,
      })
    const backups = createBackups({
      dir: join(app.getPath('userData'), isDev ? 'copias-dev' : 'copias'),
      configFile: join(app.getPath('userData'), isDev ? 'copias-dev.json' : 'copias.json'),
      write: writeLibrary,
    })
    const libraryService = createLibraryService({
      backups,
      write: writeLibrary,
      saveDialog: async (defaultName) => {
        const opts: Electron.SaveDialogOptions = {
          title: 'Exportar la colección',
          defaultPath: join(app.getPath('documents'), defaultName),
          filters: [{ name: 'Colección de Grimoire.vg', extensions: ['grimoire'] }],
        }
        const r = win ? await dialog.showSaveDialog(win, opts) : await dialog.showSaveDialog(opts)
        return r.canceled ? undefined : r.filePath
      },
      openDialog: async () => {
        const opts: Electron.OpenDialogOptions = {
          title: 'Importar una colección',
          properties: ['openFile'],
          filters: [{ name: 'Colección de Grimoire.vg', extensions: ['grimoire'] }],
        }
        const r = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts)
        return r.canceled ? undefined : r.filePaths[0]
      },
      reveal: (dir) => {
        mkdirSync(dir, { recursive: true })
        void shell.openPath(dir)
      },
      takeIncoming: () => {
        const p = incoming
        incoming = undefined
        return p
      },
      restore: async (path) => {
        // Antes de nada, una copia de lo que hay ahora; luego se saca la copia aparte y se comprueba.
        await backups.run()
        const staged = `${dataDir}-importando`
        await extractArchive(path, staged)
        // Se contesta a la interfaz y, enseguida, se cierra la BBDD, se cambia la carpeta y se reinicia.
        setTimeout(() => {
          void (async () => {
            try {
              db?.$client.close()
              db = undefined
              await swapDataDir(dataDir, staged)
            } finally {
              app.relaunch()
              app.exit(0)
            }
          })()
        }, 300)
      },
    })
    const scribeJobs = createScribeJobs({
      scribe,
      covers,
      oracle,
      appraiser,
      log: createUsageLog(join(app.getPath('userData'), 'escriba-uso.jsonl')),
      send: (p) => win?.webContents.send('scribe:progress', p),
    })

    registerIpc(
      createHandlers(
        db,
        {
          version: app.getVersion(),
          dataDir,
          electron: process.versions.electron,
          platform: process.platform,
        },
        {
          media,
          pickImage,
          setTheme: (theme) => {
            nativeTheme.themeSource = theme
            paintWindow()
          },
          meta,
          temp,
          scribe: { ...scribeJobs, status: () => claudeCodeStatus(run(), scribeDir) },
          library: libraryService,
        },
      ),
    )
    createWindow()
    // Con el tema del sistema, los botones cambian cuando cambia Windows.
    nativeTheme.on('updated', paintWindow)
    // Copia automática: un minuto después de abrir (para no frenar el arranque) y, con la app
    // abierta, cada pocas horas se mira si ya toca.
    const autoBackup = () =>
      void backups.runIfDue().catch((err: unknown) => console.error('[copias]', err))
    setTimeout(autoBackup, 60_000)
    setInterval(autoBackup, 3 * 60 * 60 * 1000).unref()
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
