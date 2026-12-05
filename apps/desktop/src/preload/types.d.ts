import type { GrimoireBridge } from '@grimoire/core'

declare global {
  interface Window {
    grimoire: GrimoireBridge
  }
}
