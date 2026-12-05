import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClientProvider } from '@tanstack/react-query'
import '@grimoire/ui/styles.css'
import './app.css'
import { App } from './App'
import { ErrorBoundary } from './components/ErrorBoundary'
import { queryClient } from './queries'

// Soltar un archivo fuera de una zona de imagen no hace nada (y nunca abre el archivo en la ventana).
for (const type of ['dragover', 'drop'] as const)
  window.addEventListener(type, (e) => e.preventDefault())

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <App />
      </QueryClientProvider>
    </ErrorBoundary>
  </StrictMode>,
)
