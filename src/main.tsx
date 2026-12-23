import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import App from './App'
import './styles/global.css'
import './styles/components.css'

registerSW({ onOfflineReady() { console.info('SolidTipid ready for offline use…') } })

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
