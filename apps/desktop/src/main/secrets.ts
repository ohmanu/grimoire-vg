import { existsSync } from 'node:fs'
import { readFile, writeFile } from 'node:fs/promises'

/** Claves de las fuentes de metadatos. Nunca salen del proceso principal. */
export interface Secrets {
  igdb?: { clientId: string; clientSecret: string }
  screenscraper?: { devId: string; devPassword: string; user: string; password: string }
}

export interface Cipher {
  available(): Promise<boolean>
  encrypt(text: string): Promise<Buffer>
  decrypt(data: Buffer): Promise<string>
}

export interface SecretStore {
  read(): Secrets
  /** Cambia las claves al momento; el guardado cifrado en disco va detrás, en orden. */
  write(next: Secrets): void
  /** Se guardan cifradas en disco (DPAPI en Windows). Si no, solo viven en memoria. */
  readonly encrypted: boolean
}

/**
 * Claves cifradas con el almacén del sistema (Electron safeStorage) en un archivo de la carpeta
 * de usuario, fuera de la carpeta de datos portátil: copiar el grimorio no copia las claves.
 */
export async function createSecretStore(file: string, cipher: Cipher): Promise<SecretStore> {
  const encrypted = await cipher.available().catch(() => false)
  let cache: Secrets = {}
  if (encrypted && existsSync(file)) {
    try {
      cache = JSON.parse(await cipher.decrypt(await readFile(file))) as Secrets
    } catch {
      cache = {} // Cifrado de otro usuario o archivo dañado: se vuelven a pedir.
    }
  }
  let saving: Promise<void> = Promise.resolve()
  return {
    encrypted,
    read: () => cache,
    write(next) {
      cache = next
      if (!encrypted) return
      saving = saving
        .then(async () => writeFile(file, await cipher.encrypt(JSON.stringify(next))))
        .catch((err: unknown) => console.error('[secrets] no se pudieron guardar', err))
    },
  }
}

/** Almacén en memoria, para tests. */
export function memorySecrets(initial: Secrets = {}): SecretStore {
  let s = initial
  return { encrypted: false, read: () => s, write: (n) => void (s = n) }
}
