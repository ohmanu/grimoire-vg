import { BrowserWindow, nativeImage } from 'electron'

/**
 * nativeImage solo entiende JPEG y PNG. Para el resto (WebP, AVIF, GIF, BMP…) la imagen se
 * descodifica con Chromium en una ventana oculta y vuelve como PNG. La ventana se cierra al
 * acabar para que no mantenga viva la app.
 */
export type ImageDecoder = (bytes: Uint8Array) => Promise<Uint8Array | null>

const SCRIPT = (b64: string) => `(async () => {
  const bytes = Uint8Array.from(atob(${JSON.stringify(b64)}), (c) => c.charCodeAt(0))
  const bmp = await createImageBitmap(new Blob([bytes]))
  const canvas = new OffscreenCanvas(bmp.width, bmp.height)
  canvas.getContext('2d').drawImage(bmp, 0, 0)
  const out = new Uint8Array(await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer())
  let s = ''
  for (let i = 0; i < out.length; i += 0x8000) s += String.fromCharCode(...out.subarray(i, i + 0x8000))
  return btoa(s)
})()`

export function createImageDecoder(): ImageDecoder {
  let queue: Promise<unknown> = Promise.resolve()

  const run = async (bytes: Uint8Array): Promise<Uint8Array | null> => {
    const win = new BrowserWindow({
      show: false,
      width: 64,
      height: 64,
      webPreferences: {
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        javascript: true,
      },
    })
    win.webContents.on('will-navigate', (e) => e.preventDefault())
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    try {
      await win.loadURL('about:blank')
      const b64: unknown = await win.webContents.executeJavaScript(
        SCRIPT(Buffer.from(bytes).toString('base64')),
      )
      return typeof b64 === 'string' ? new Uint8Array(Buffer.from(b64, 'base64')) : null
    } catch {
      return null
    } finally {
      win.destroy()
    }
  }

  return (bytes) => {
    const next = queue.then(() => run(bytes))
    queue = next.catch(() => undefined)
    return next
  }
}

/** Carga una imagen con nativeImage; si no la entiende, la convierte antes a PNG. */
export async function loadImage(
  bytes: Uint8Array,
  decode: ImageDecoder | undefined,
): Promise<Electron.NativeImage> {
  const img = nativeImage.createFromBuffer(Buffer.from(bytes))
  if (!img.isEmpty() || !decode) return img
  const png = await decode(bytes)
  return png ? nativeImage.createFromBuffer(Buffer.from(png)) : img
}
