import { createRoot } from 'react-dom/client'
import { StoreProvider } from './store'
import { App } from './App'
import './index.css'
try{document.documentElement.dataset.theme=localStorage.getItem('gce.theme')==='light'?'light':'dark'}catch{}
createRoot(document.getElementById('root')!).render(<StoreProvider><App /></StoreProvider>)
import './fiscal.css'
import './theme.css'
