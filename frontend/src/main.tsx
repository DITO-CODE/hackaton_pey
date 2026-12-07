import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { App } from './App'
import { CelebrationHost } from './effects/CelebrationHost'
import { unlockAudio } from './effects/sounds'
import { IdentityProvider } from './identity/IdentityContext'
import { Demo } from './pages/Demo'
import './index.css'

// El audio se habilita con la primera interacción del usuario.
// En pantallas táctiles solo pointerup/touchend cuentan como interacción.
window.addEventListener('pointerup', unlockAudio)
window.addEventListener('touchend', unlockAudio)
window.addEventListener('pointerdown', unlockAudio)
window.addEventListener('keydown', unlockAudio)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/* La demo crea un router por panel, así que va fuera del router principal. */}
    {window.location.pathname.replace(/\/+$/, '').toLowerCase() === '/demo' ? (
      <Demo />
    ) : (
      <BrowserRouter>
        <IdentityProvider>
          <App />
        </IdentityProvider>
      </BrowserRouter>
    )}
    <CelebrationHost />
  </StrictMode>,
)
