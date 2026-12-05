import { Component, type ReactNode } from 'react'

/** Si algo de la interfaz falla, se muestra el error con un botón para recargar (nunca una ventana en blanco). */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  override state = { error: null as Error | null }

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  override componentDidCatch(error: Error) {
    console.error('[interfaz]', error)
  }

  override render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="empty-state" role="alert">
        <h2>Algo se ha torcido en la interfaz</h2>
        <p className="muted">{this.state.error.message}</p>
        <p className="muted">Tus datos están a salvo en la base de datos.</p>
        <button type="button" className="btn primary" onClick={() => location.reload()}>
          Recargar
        </button>
      </div>
    )
  }
}
