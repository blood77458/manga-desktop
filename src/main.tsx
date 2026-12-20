import { toast } from './studio/store'

import { createRoot } from 'react-dom/client'
import { App } from './app/App'
import { init } from './app/init'
import './stylesheets/index.css'

window.addEventListener('unhandledrejection', (e) => toast(e.reason))

window.addEventListener('error', (e) => toast(e.message))

createRoot(document.getElementById('root')!).render(<App />)

void init()
