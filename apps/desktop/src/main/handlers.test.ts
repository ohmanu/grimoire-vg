import { describe, expect, it } from 'vitest'
import { ipcContract } from '@grimoire/core'
import { openDatabase, seedSample } from '@grimoire/db'
import { createHandlers } from './handlers'

const info = { version: '0.0.0-test', dataDir: ':memory:', electron: 'test', platform: 'test' }

describe('handlers IPC', () => {
  const db = openDatabase({ file: ':memory:' })
  seedSample(db)
  const h = createHandlers(db, info)

  it('cada respuesta cumple el esquema de salida del contrato', async () => {
    ipcContract['app:info'].output.parse(await h['app:info']())
    ipcContract['stats:summary'].output.parse(await h['stats:summary']())
    ipcContract['sigils:list'].output.parse(await h['sigils:list']())
    const items = ipcContract['items:list'].output.parse(await h['items:list']({ sort: 'title' }))
    expect(items).toHaveLength(50)
  })

  it('la entrada inválida no pasa la validación del contrato', () => {
    expect(ipcContract['items:list'].input.safeParse({ sort: 'precio' }).success).toBe(false)
    expect(ipcContract['items:list'].input.safeParse({ search: 'x'.repeat(201) }).success).toBe(
      false,
    )
  })
})
