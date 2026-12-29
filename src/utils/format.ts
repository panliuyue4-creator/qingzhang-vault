export function formatCurrency(amount: number, privacyMode = false, showSign = false): string {
  if (privacyMode) return '¥ ****'
  const safe = Number.isFinite(amount) ? amount : 0
  const abs = Math.abs(safe)
  const formatted = abs.toLocaleString('zh-CN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })
  if (safe < 0) return `-¥${formatted}`
  if (showSign && safe > 0) return `+¥${formatted}`
  return `¥${formatted}`
}

export function formatCompactCurrency(amount: number, privacyMode = false): string {
  if (privacyMode) return '¥ ****'
  const safe = Number.isFinite(amount) ? amount : 0
  if (Math.abs(safe) >= 10000) {
    return `¥${(safe / 10000).toFixed(2)}万`
  }
  return `¥${safe.toLocaleString('zh-CN', { maximumFractionDigits: 0 })}`
}

export function getTodayStr(now = new Date()): string {
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function getCurrentMonthStr(now = new Date()): string {
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  return `${y}-${m}`
}

export function getDaysInMonth(year: number, month1Based: number): number {
  return new Date(year, month1Based, 0).getDate()
}

export function generateId(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 12)}`
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`
}
