import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import './style.css'

const app = createApp(App)
app.use(createPinia())
app.mount('#app')

const win = window as unknown as { __clearBootWatchdog?: () => void }
win.__clearBootWatchdog?.()
