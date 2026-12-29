import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import './style.css'

// 锁死 iOS Safari / PWA 双指捏合缩放与双击放大，保持原生 App 固定视口手感
if (typeof document !== 'undefined') {
  const preventGesture = (e: Event) => e.preventDefault()
  document.addEventListener('gesturestart', preventGesture, { passive: false })
  document.addEventListener('gesturechange', preventGesture, { passive: false })
  document.addEventListener('gestureend', preventGesture, { passive: false })

  document.addEventListener(
    'touchmove',
    (e: TouchEvent) => {
      if (e.touches.length > 1) {
        e.preventDefault()
      }
    },
    { passive: false }
  )

  let lastTouchEnd = 0
  document.addEventListener(
    'touchend',
    (e: TouchEvent) => {
      const now = Date.now()
      if (now - lastTouchEnd <= 280) {
        e.preventDefault()
      }
      lastTouchEnd = now
    },
    { passive: false }
  )
}

const app = createApp(App)
app.use(createPinia())
app.mount('#app')

const win = window as unknown as { __clearBootWatchdog?: () => void }
win.__clearBootWatchdog?.()
