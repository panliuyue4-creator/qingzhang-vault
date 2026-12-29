/// <reference types="vite/client" />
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

// 主动注册 PWA Service Worker（禁用 HTTP 缓存拉取 sw.js，并在新版本激活前确保当前账本已完全落盘）
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  let reloading = false
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloading) return
    reloading = true
    const flushWin = window as unknown as { __flushVaultBeforeReload?: () => Promise<void> }
    Promise.resolve(flushWin.__flushVaultBeforeReload?.())
      .catch(() => {})
      .finally(() => {
        window.location.reload()
      })
  })

  window.addEventListener('load', () => {
    const base = import.meta.env.BASE_URL || '/'
    const swUrl = `${base.endsWith('/') ? base : `${base}/`}sw.js`
    navigator.serviceWorker
      .register(swUrl, { scope: base, updateViaCache: 'none' })
      .then((reg) => {
        void reg.update()
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') {
            void reg.update()
          }
        })
      })
      .catch(() => {})
  })
}
