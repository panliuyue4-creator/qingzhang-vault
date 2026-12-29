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

export function selectNewestEnvelope(
  a: EncryptedEnvelope | null,
  b: EncryptedEnvelope | null
): EncryptedEnvelope | null {
  if (a && !b) return a
  if (!a && b) return b
  if (!a || !b) return null
  const ta = Date.parse(a.exportedAt || '') || 0
  const tb = Date.parse(b.exportedAt || '') || 0
  return tb > ta ? b : a
}

async function writeIdbOnly(envelope: EncryptedEnvelope): Promise<void> {
  const db = await openDatabase()
  try {
    await withTimeout<void>(
      new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite')
        const store = tx.objectStore(STORE_NAME)
        store.put(envelope, PRIMARY_KEY)
        // 必须等待事务真正落盘完成（oncomplete），绝不在 req.onsuccess 提前返回
        tx.oncomplete = () => resolve()
        tx.onerror = () => reject(tx.error ?? new Error('IndexedDB write error'))
        tx.onabort = () => reject(tx.error ?? new Error('IndexedDB write aborted'))
      })
    )
  } finally {
    db.close()
  }
}

export async function hasLocalVault(): Promise<boolean> {
  const envelope = await readEncryptedVault()
  return envelope !== null
}

export async function readEncryptedVault(): Promise<EncryptedEnvelope | null> {
  const fromFallback = readFallbackStorage()
  let fromIdb: EncryptedEnvelope | null = null
  try {
    const db = await openDatabase()
    try {
      fromIdb = await withTimeout<EncryptedEnvelope | null>(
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
    } finally {
      db.close()
    }
  } catch {
    // iOS 独立 PWA 首次冷启动偶发 IndexedDB 阻塞时，无缝回退同源密文 localStorage
    return fromFallback
  }

  // 严格按 exportedAt 时间戳取最新一份，彻底杜绝旧 IndexedDB 覆盖较新 localStorage 导致数据回滚！
  const newest = selectNewestEnvelope(fromIdb, fromFallback)
  if (newest && newest === fromFallback && fromFallback !== fromIdb) {
    // 发现 localStorage 比 IndexedDB 更新时，自动静默修复 IndexedDB
    void writeIdbOnly(newest).catch(() => {})
  } else if (newest && newest === fromIdb && !fromFallback) {
    writeFallbackStorage(newest)
  }
  return newest
}

export async function writeEncryptedVault(envelope: EncryptedEnvelope): Promise<void> {
  // 1. 始终先同步写入密文 localStorage（毫秒级落盘，iOS 划掉 App 也不丢）
  writeFallbackStorage(envelope)
  // 2. 再等待 IndexedDB 事务彻底 commit
  try {
    await writeIdbOnly(envelope)
  } catch {
    // IndexedDB 不可用时已由加密 localStorage 持久化，且下次读取会自动对比时间戳并自愈
  }
}

export async function destroyLocalVault(): Promise<void> {
  removeFallbackStorage()
  try {
    const db = await openDatabase()
    try {
      await withTimeout<void>(
        new Promise((resolve, reject) => {
          const tx = db.transaction(STORE_NAME, 'readwrite')
          const store = tx.objectStore(STORE_NAME)
          store.delete(PRIMARY_KEY)
          tx.oncomplete = () => resolve()
          tx.onerror = () => reject(tx.error)
          tx.onabort = () => reject(tx.error)
        })
      )
    } finally {
      db.close()
    }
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
