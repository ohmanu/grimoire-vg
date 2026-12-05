import type { IpcChannel, IpcInput, IpcOutput } from '@grimoire/core'

export class IpcError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message)
  }
}

/** Llama a un canal del contrato y devuelve los datos o lanza IpcError. */
export async function call<C extends IpcChannel>(
  channel: C,
  ...input: IpcInput<C> extends void ? [] : [IpcInput<C>]
): Promise<IpcOutput<C>> {
  const res = await window.grimoire.invoke(channel, ...input)
  if (!res.ok) throw new IpcError(res.error.code, res.error.message)
  return res.data
}
