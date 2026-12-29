import type { EncryptedEnvelope } from '@/types/finance'

const DB_NAME = 'qingzhang_encrypted_vault_db'
const DB_VERSION = 1
const STORE_NAME = 'vault_blobs'
const PRIMARY_KEY = 'primary_vault'

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME)
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('无法打开本地 IndexedDB 数据库'))
  })
}

export async function hasLocalVault(): Promise<boolean> {
  const envelope = await readEncryptedVault()
  return envelope !== null
}

export async function readEncryptedVault(): Promise<EncryptedEnvelope | null> {
  const db = await openDatabase()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly')
    const store = tx.objectStore(STORE_NAME)
    const req = store.get(PRIMARY_KEY)
    req.onsuccess = () => {
      resolve((req.result as EncryptedEnvelope | undefined) ?? null)
    }
    req.onerror = () => reject(req.error)
  })
}

export async function writeEncryptedVault(envelope: EncryptedEnvelope): Promise<void> {
  const db = await openDatabase()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite')
    const store = tx.objectStore(STORE_NAME)
    const req = store.put(envelope, PRIMARY_KEY)
    req.onsuccess = () => resolve()
    req.onerror = () => reject(req.error)
  })
}

export async function destroyLocalVault(): Promise<void> {
  const db = await openDatabase()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite')
    const store = tx.objectStore(STORE_NAME)
    const req = store.delete(PRIMARY_KEY)
    req.onsuccess = () => resolve()
    req.onerror = () => reject(req.error)
  })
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
