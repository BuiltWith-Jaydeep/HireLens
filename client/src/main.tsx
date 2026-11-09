import './zodSetup'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import './index.css'
import App from './App.tsx'
import { startMonitoring } from './lib/monitoring'
import { startAnalytics } from './lib/analytics'

// Until B19 the app used hash URLs (/#/verify-email). Emails already sent and
// old bookmarks still carry them: turn /#/x into /x before the router reads it.
if (window.location.hash.startsWith('#/')) {
  window.history.replaceState(null, '', window.location.hash.slice(1))
}

startMonitoring()
startAnalytics()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
)
