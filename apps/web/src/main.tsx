import '@fontsource-variable/instrument-sans/wght.css'
import '@fontsource-variable/newsreader/opsz.css'
import { createRoot } from 'react-dom/client'
import { loadDiary } from './diary'
import { runtime } from './runtime'
import { set } from './store'
import './styles.css'
import { App } from './ui/App'

if (matchMedia('(max-width: 900px)').matches) set({ tab: null })
loadDiary()
createRoot(document.getElementById('root')!).render(<App />)
void runtime.start()

if (import.meta.env.PROD && 'serviceWorker' in navigator)
  addEventListener('load', () => void navigator.serviceWorker.register('./sw.js').catch(() => {}))
