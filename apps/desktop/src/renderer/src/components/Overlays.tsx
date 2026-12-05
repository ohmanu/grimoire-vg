import { useEffect, useRef } from 'react'
import { useUi } from '../store'

/** Confirmación modal para acciones que no se pueden deshacer. */
export function ConfirmDialog() {
  const confirm = useUi((s) => s.confirm)
  const ask = useUi((s) => s.ask)
  const ref = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const d = ref.current
    if (confirm && d && !d.open) d.showModal()
    if (!confirm && d?.open) d.close()
  }, [confirm])

  return (
    <dialog
      ref={ref}
      className="modal confirm"
      onClose={() => ask(null)}
      aria-labelledby="confirm-title"
    >
      {confirm && (
        <form
          method="dialog"
          onSubmit={() => {
            confirm.onConfirm()
          }}
        >
          <h2 id="confirm-title">{confirm.title}</h2>
          {confirm.message && <p className="muted">{confirm.message}</p>}
          <footer className="row">
            <span className="grow" />
            <button type="button" className="btn ghost" onClick={() => ask(null)}>
              Cancelar
            </button>
            <button
              type="submit"
              className={confirm.danger ? 'btn danger' : 'btn primary'}
              autoFocus
            >
              {confirm.confirmLabel}
            </button>
          </footer>
        </form>
      )}
    </dialog>
  )
}

/** Aviso breve abajo a la izquierda; los errores duran más. */
export function Toast() {
  const toast = useUi((s) => s.toast)
  useEffect(() => {
    if (!toast) return
    const t = setTimeout(
      () => {
        if (useUi.getState().toast?.id === toast.id) useUi.setState({ toast: null })
      },
      toast.kind === 'error' ? 6000 : 2600,
    )
    return () => clearTimeout(t)
  }, [toast])
  if (!toast) return null
  return (
    <div
      key={toast.id}
      className="toast"
      data-kind={toast.kind}
      role={toast.kind === 'error' ? 'alert' : 'status'}
    >
      {toast.text}
    </div>
  )
}
