import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { createSecretStore, type Cipher } from './secrets'

// Cifrado de juguete: invierte los bytes. Basta para comprobar que no se guarda en claro.
const cipher: Cipher = {
  available: async () => true,
  encrypt: async (s) => Buffer.from(s).reverse(),
  decrypt: async (b) => Buffer.from(b).reverse().toString(),
}

describe('claves', () => {
  it('se guardan cifradas y se recuperan al arrancar', async () => {
    const file = join(mkdtempSync(join(tmpdir(), 'grm-')), 'secrets.bin')
    const a = await createSecretStore(file, cipher)
    a.write({ igdb: { clientId: 'cliente', clientSecret: 'muy-secreto' } })
    await new Promise((r) => setTimeout(r, 50))
    expect(readFileSync(file).toString()).not.toContain('muy-secreto')
    const b = await createSecretStore(file, cipher)
    expect(b.read().igdb?.clientSecret).toBe('muy-secreto')
  })

  it('sin cifrado del sistema no tocan el disco', async () => {
    const file = join(mkdtempSync(join(tmpdir(), 'grm-')), 'secrets.bin')
    const s = await createSecretStore(file, { ...cipher, available: async () => false })
    s.write({ igdb: { clientId: 'a', clientSecret: 'b' } })
    expect(s.encrypted).toBe(false)
    expect(() => readFileSync(file)).toThrow()
  })
})
