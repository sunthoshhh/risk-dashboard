import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App'
import './index.css'

// Demo build: downloads are generated in the browser instead of fetched from a server.
if (import.meta.env.VITE_MOCK === 'true') {
  void import('./mock/mockApi').then(({ mockDownload }) => {
    document.addEventListener('click', (e) => {
      const a = (e.target as Element).closest('a[href^="/api/"]')
      if (a) {
        e.preventDefault()
        mockDownload(a.getAttribute('href')!)
      }
    })
  })
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
)
