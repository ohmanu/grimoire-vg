// Prueba de humo: se conecta por DevTools a la ventana de la app (arrancada con GRIMOIRE_DEBUG_PORT),
// comprueba que la interfaz ha cargado datos por IPC y guarda una captura.
// Uso: node scripts/smoke.mjs [puerto] [salida.png]
import { writeFileSync } from 'node:fs'

const port = process.argv[2] ?? '9222'
const out = process.argv[3] ?? 'smoke.png'
let targets = []
for (let i = 0; i < 40 && !targets.some((t) => t.type === 'page'); i++) {
  try {
    targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json()
  } catch {
    /* la app aún arranca */
  }
  if (!targets.some((t) => t.type === 'page')) await new Promise((r) => setTimeout(r, 500))
}
const page = targets.find((t) => t.type === 'page')
if (!page) throw new Error(`No hay ninguna ventana en el puerto ${port}`)

const ws = new WebSocket(page.webSocketDebuggerUrl)
await new Promise((r, j) => ((ws.onopen = r), (ws.onerror = j)))
let id = 0
const pending = new Map()
ws.onmessage = (e) => {
  const m = JSON.parse(e.data)
  if (pending.has(m.id)) pending.get(m.id)(m)
}
const send = (method, params = {}) =>
  new Promise((r) => {
    pending.set(++id, r)
    ws.send(JSON.stringify({ id, method, params }))
  })

let rows = 0
for (let i = 0; i < 40 && rows === 0; i++) {
  const r = await send('Runtime.evaluate', {
    expression: 'document.querySelectorAll(".tile, .spine, .lrow:not(.lhead)").length',
    returnByValue: true,
  })
  rows = r.result?.result?.value ?? 0
  if (!rows) await new Promise((res) => setTimeout(res, 250))
}
const info = await send('Runtime.evaluate', {
  expression: `JSON.stringify({ title: document.title, h1: document.querySelector('h1')?.textContent, stats: document.querySelector('.head p')?.textContent, error: document.querySelector('.error')?.textContent ?? null, font: getComputedStyle(document.body).fontFamily, fontsReady: document.fonts.check('300 16px "IBM Plex Mono"') })`,
  returnByValue: true,
})
const shot = await send('Page.captureScreenshot', { format: 'png' })
writeFileSync(out, Buffer.from(shot.result.data, 'base64'))
ws.close()
console.log(
  JSON.stringify({ rows, ...JSON.parse(info.result.result.value), screenshot: out }, null, 2),
)
if (!rows) process.exit(1)
