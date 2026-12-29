import type { EncryptedEnvelope } from '@/types/finance'

const DB_NAME = 'qingzhang_encrypted_vault_db'
const DB_VERSION = 1
const STORE_NAME = 'vault_blobs'
const PRIMARY_KEY = 'primary_vault'
const FALLBACK_STORAGE_KEY = 'qingzhang_encrypted_vault_fallback_v1'
const IDB_TIMEOUT_MS = 2200

function withTimeout<T>(promise: Promise<T>, ms = IDB_TIMEOUT_MS): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('IndexedDB timeout')), ms)
    promise
      .then((val) => {
        clearTimeout(timer)
        resolve(val)
      })
      .catch((err) => {
        clearTimeout(timer)
        reject(err)
      })
  })
}

function readFallbackStorage(): EncryptedEnvelope | null {
  try {
    const raw = localStorage.getItem(FALLBACK_STORAGE_KEY)
    if (!raw) return null
    return JSON.parse(raw) as EncryptedEnvelope
  } catch {
    return null
  }
}

function writeFallbackStorage(envelope: EncryptedEnvelope): void {
  try {
    localStorage.setItem(FALLBACK_STORAGE_KEY, JSON.stringify(envelope))
  } catch {
    // 若超出 localStorage 限额则仅依赖 IndexedDB
  }
}

function removeFallbackStorage(): void {
  try {
    localStorage.removeItem(FALLBACK_STORAGE_KEY)
  } catch {
    // ignore
  }
}

function openDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('IndexedDB unavailable'))
  }
  return withTimeout(
    new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION)
      request.onupgradeneeded = () => {
        const db = request.result
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME)
        }
      }
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error ?? new Error('无法打开本地 IndexedDB 数据库'))
      request.onblocked = () => reject(new Error('IndexedDB blocked'))
    })
  )
}

export async function hasLocalVault(): Promise<boolean> {
  const envelope = await readEncryptedVault()
  return envelope !== null
}

export async function readEncryptedVault(): Promise<EncryptedEnvelope | null> {
  try {
    const db = await openDatabase()
    const fromIdb = await withTimeout<EncryptedEnvelope | null>(
      new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly')
        const store = tx.objectStore(STORE_NAME)
        const req = store.get(PRIMARY_KEY)
        req.onsuccess = () => {
          resolve((req.result as EncryptedEnvelope | undefined) ?? null)
        }
        req.onerror = () => reject(req.error)
      })
    )
    if (fromIdb) return fromIdb
    return readFallbackStorage()
  } catch {
    // iOS 独立 PWA 首次冷启动偶发 IndexedDB 阻塞时，无缝回退同源密文 localStorage
    return readFallbackStorage()
  }
}

export async function writeEncryptedVault(envelope: EncryptedEnvelope): Promise<void> {
  // 始终先同步写入密文兜底，确保 iOS 独立模式绝不丢数
  writeFallbackStorage(envelope)
  try {
    const db = await openDatabase()
    await withTimeout<void>(
      new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite')
        const store = tx.objectStore(STORE_NAME)
        const req = store.put(envelope, PRIMARY_KEY)
        req.onsuccess = () => resolve()
        req.onerror = () => reject(req.error)
      })
    )
  } catch {
    // IndexedDB 不可用时已由加密 localStorage 持久化
  }
}

export async function destroyLocalVault(): Promise<void> {
  removeFallbackStorage()
  try {
    const db = await openDatabase()
    await withTimeout<void>(
      new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite')
        const store = tx.objectStore(STORE_NAME)
        const req = store.delete(PRIMARY_KEY)
        req.onsuccess = () => resolve()
        req.onerror = () => reject(req.error)
      })
    )
  } catch {
    // ignore
  }
}

export function triggerVaultFileDownload(envelope: EncryptedEnvelope, filenamePrefix = 'qingzhang-backup'): void {
  const now = new Date()
  const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}-${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}`
  const blob = new Blob([JSON.stringify(envelope, null, 2)], {
    type: 'application/octet-stream'
  })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `${filenamePrefix}-${stamp}.vault.json`
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}
