import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import type {
  AccountPlatform,
  BankImportTemplate,
  CareerActionItem,
  CareerProfile,
  CoolingOffItem,
  DebtItem,
  EncryptedEnvelope,
  LifeMilestone,
  LifeProfile,
  PaydayChecklistMonth,
  RecurringRule,
  TransactionItem,
  VaultData,
  VaultSettings
} from '@/types/finance'
import {
  decryptVaultData,
  deriveSessionKey,
  encryptVaultData,
  encryptVaultWithSessionKey,
  validateEnvelopeShape,
  type VaultSessionKey
} from '@/security/crypto'
import {
  destroyLocalVault,
  hasLocalVault,
  readEncryptedVault,
  triggerVaultFileDownload,
  writeEncryptedVault
} from '@/storage/vaultDb'
import { createDemoVault, createEmptyVault } from '@/data/demoVault'
import { analyzeFinancialHealth } from '@/engine/financeCalc'
import { computeDisciplineStats, evaluatePurchaseImpact } from '@/engine/discipline'
import { buildLifePlanReport, createDefaultCareerProfile, createDefaultLifeProfile } from '@/engine/lifePlanner'
import { buildFingerprint, parseQuickText } from '@/engine/billParser'
import { generateId, getCurrentMonthStr, getTodayStr } from '@/utils/format'

export type NavTab = 'dashboard' | 'debts' | 'cashflow' | 'discipline' | 'life' | 'import' | 'planner' | 'security'

function normalizeVaultData(raw: VaultData): VaultData {
  const empty = createEmptyVault()
  const defaultLife = createDefaultLifeProfile()
  const defaultCareer = createDefaultCareerProfile()
  const mergedSettings = {
    ...empty.settings,
    ...(raw.settings ?? {})
  }
  // 首次升级到黑曜石 Pro 暗黑风时，自动切换至深黑主题（之后尊重用户手动切换）
  if (!mergedSettings.themeVersion || mergedSettings.themeVersion < 2) {
    mergedSettings.theme = 'dark'
    mergedSettings.themeVersion = 2
  }
  return {
    ...empty,
    ...raw,
    settings: mergedSettings,
    coolingOffItems: Array.isArray(raw.coolingOffItems) ? raw.coolingOffItems : [],
    paydayChecklists: raw.paydayChecklists && typeof raw.paydayChecklists === 'object' ? raw.paydayChecklists : {},
    disciplineCheckins: Array.isArray(raw.disciplineCheckins) ? raw.disciplineCheckins : [],
    lifeProfile: {
      ...defaultLife,
      ...(raw.lifeProfile ?? {}),
      milestones: Array.isArray(raw.lifeProfile?.milestones)
        ? raw.lifeProfile.milestones
        : defaultLife.milestones,
      career: {
        ...defaultCareer,
        ...(raw.lifeProfile?.career ?? {}),
        coreSkills: Array.isArray(raw.lifeProfile?.career?.coreSkills)
          ? raw.lifeProfile.career.coreSkills
          : defaultCareer.coreSkills,
        gapSkills: Array.isArray(raw.lifeProfile?.career?.gapSkills)
          ? raw.lifeProfile.career.gapSkills
          : defaultCareer.gapSkills,
        actions: Array.isArray(raw.lifeProfile?.career?.actions)
          ? raw.lifeProfile.career.actions
          : defaultCareer.actions
      }
    }
  }
}

export const useVaultStore = defineStore('vault', () => {
  const initialized = ref(false)
  const vaultExists = ref(false)
  const isUnlocked = ref(false)
  const isSaving = ref(false)
  const lastSavedAt = ref<string | null>(null)
  const activeTab = ref<NavTab>('dashboard')
  const debtsSubTab = ref<'list' | 'monthly'>('list')
  const quickAddModalOpen = ref(false)
  const quickAddPrefill = ref<Partial<Omit<TransactionItem, 'id' | 'createdAt'>> | null>(null)
  const editingTransaction = ref<TransactionItem | null>(null)
  const pendingRawQuickText = ref<string | null>(null)
  const toastMessage = ref<{ text: string; tone: 'success' | 'warning' | 'error' | 'info' } | null>(null)

  const vault = ref<VaultData>(createEmptyVault())
  // 仅保存在运行内存中，锁屏时立即清空
  let activePassword: string | null = null
  let activeSessionKey: VaultSessionKey | null = null
  let persistChain: Promise<void> = Promise.resolve()
  let persistQueued = false
  let lockTimer: ReturnType<typeof setTimeout> | null = null
  let toastTimer: ReturnType<typeof setTimeout> | null = null

  const health = computed(() => analyzeFinancialHealth(vault.value))
  const disciplineStats = computed(() => computeDisciplineStats(vault.value))
  const lifePlan = computed(() => buildLifePlanReport(vault.value, health.value))

  const currentPaydayChecklist = computed<PaydayChecklistMonth>(() => {
    const month = getCurrentMonthStr()
    return (
      vault.value.paydayChecklists?.[month] ?? {
        month,
        steps: {
          isolateDebtFund: false,
          leaveLivingBudget: false,
          disableAutoCredit: false,
          verifyDueDates: false
        }
      }
    )
  })

  const existingFingerprints = computed(() => {
    const set = new Set<string>()
    for (const tx of vault.value.transactions) {
      if (tx.fingerprint) set.add(tx.fingerprint)
      set.add(buildFingerprint(tx.date, tx.amount, tx.type, tx.merchant))
    }
    return set
  })

  // 待用户一键确认入账的周期规则（autoApply = false 且本月到期未执行）
  const pendingRecurringRules = computed(() => {
    const month = getCurrentMonthStr()
    const todayDay = new Date().getDate()
    return vault.value.recurringRules.filter(
      (r) =>
        r.enabled &&
        !r.autoApply &&
        r.dayOfMonth <= todayDay &&
        r.lastExecutedMonth !== month
    )
  })

  function showToast(text: string, tone: 'success' | 'warning' | 'error' | 'info' = 'info') {
    toastMessage.value = { text, tone }
    if (toastTimer) clearTimeout(toastTimer)
    toastTimer = setTimeout(() => {
      toastMessage.value = null
    }, 3600)
  }

  function applyTheme(theme: 'light' | 'dark') {
    if (typeof document === 'undefined') return
    document.documentElement.classList.toggle('dark', theme === 'dark')
  }

  function resetAutoLockTimer() {
    if (lockTimer) clearTimeout(lockTimer)
    if (!isUnlocked.value) return
    const mins = vault.value.settings.autoLockMinutes
    if (mins > 0) {
      lockTimer = setTimeout(() => {
        lockVault('长时间无操作，已自动加密锁定金库')
      }, mins * 60 * 1000)
    }
  }

  /**
   * 串行加密落盘队列：
   * 1) 使用解锁时已派生的内存 AES-256-GCM 密钥 + 全新随机 IV，单次加密 <5ms（不再阻塞 iPhone 主线程）
   * 2) 严格串行排队，杜绝并发写入时旧快照覆盖新快照
   */
  function persistNow(): Promise<void> {
    if (!isUnlocked.value || !activePassword) return Promise.resolve()
    persistQueued = true

    persistChain = persistChain
      .catch(() => {})
      .then(async () => {
        if (!persistQueued || !isUnlocked.value || !activePassword) return
        persistQueued = false
        isSaving.value = true
        try {
          const password = activePassword
          if (!activeSessionKey) {
            activeSessionKey = await deriveSessionKey(password)
          }
          vault.value.updatedAt = new Date().toISOString()
          const envelope = await encryptVaultWithSessionKey(vault.value, activeSessionKey)
          await writeEncryptedVault(envelope)
          vaultExists.value = true
          lastSavedAt.value = vault.value.updatedAt
        } finally {
          isSaving.value = false
        }
      })

    return persistChain
  }

  function schedulePersist() {
    if (!isUnlocked.value || !activePassword) return
    // 因为使用会话密钥单次加密仅需 <5ms，直接立即入队落盘，不再延迟 220ms，避免划掉 App/刷新丢最后一条记录
    void persistNow()
  }

  if (typeof window !== 'undefined') {
    const win = window as unknown as { __flushVaultBeforeReload?: () => Promise<void> }
    win.__flushVaultBeforeReload = () => persistNow()
    window.addEventListener('pagehide', () => {
      if (isUnlocked.value && activePassword) {
        void persistNow()
      }
    })
  }

  async function initApp() {
    try {
      vaultExists.value = await hasLocalVault()
    } catch {
      vaultExists.value = false
    } finally {
      initialized.value = true
      captureUrlQuickAdd()
    }
  }

  /**
   * 捕获 iOS 快捷指令 / URL 参数自动记账
   * 1) 全文 OCR/短信直传：?rawText=微信支付成功...
   * 2) 结构化参数：?quickAdd=1&amount=38.5&merchant=瑞幸咖啡&platform=微信支付&type=expense
   */
  function captureUrlQuickAdd() {
    if (typeof window === 'undefined') return
    const params = new URLSearchParams(window.location.search)
    const rawText = params.get('rawText')
    if (rawText && rawText.trim()) {
      window.history.replaceState({}, '', window.location.pathname)
      if (isUnlocked.value) {
        const parsed = parseQuickText(rawText, vault.value.debts)
        if (parsed) {
          quickAddPrefill.value = parsed
          quickAddModalOpen.value = true
        }
      } else {
        pendingRawQuickText.value = rawText
      }
      return
    }

    if (params.get('quickAdd') === '1' || params.has('amount')) {
      const amt = Number.parseFloat(params.get('amount') || '0')
      if (amt > 0) {
        const typeParam = params.get('type')
        const txType: TransactionItem['type'] =
          typeParam === 'income' || typeParam === 'debt_payment' ? typeParam : 'expense'
        quickAddPrefill.value = {
          amount: amt,
          type: txType,
          merchant: params.get('merchant') || '快捷指令自动捕获',
          platform: params.get('platform') || '微信支付',
          category: params.get('category') || (txType === 'income' ? '其他收入' : '餐饮美食'),
          date: params.get('date') || getTodayStr(),
          source: 'auto_shortcut',
          note: params.get('note') || '来自 iOS 快捷指令 / 自动记账链接'
        }
        window.history.replaceState({}, '', window.location.pathname)
        if (isUnlocked.value) {
          quickAddModalOpen.value = true
        }
      }
    }
  }

  function flushPendingQuickCapture() {
    if (pendingRawQuickText.value) {
      const parsed = parseQuickText(pendingRawQuickText.value, vault.value.debts)
      pendingRawQuickText.value = null
      if (parsed) {
        quickAddPrefill.value = parsed
        quickAddModalOpen.value = true
        return
      }
    }
    if (quickAddPrefill.value) {
      quickAddModalOpen.value = true
    }
  }

  async function createVault(password: string, withDemoData: boolean) {
    const initialData = withDemoData ? createDemoVault() : createEmptyVault()
    const session = await deriveSessionKey(password)
    const envelope = await encryptVaultWithSessionKey(initialData, session)
    await writeEncryptedVault(envelope)
    activePassword = password
    activeSessionKey = session
    vault.value = initialData
    vaultExists.value = true
    isUnlocked.value = true
    lastSavedAt.value = initialData.updatedAt
    applyTheme(initialData.settings.theme)
    resetAutoLockTimer()
    showToast(withDemoData ? '已创建加密金库并载入示例账本' : '本地 AES-256 加密金库创建成功', 'success')
    flushPendingQuickCapture()
  }

  async function unlockVault(password: string) {
    const envelope = await readEncryptedVault()
    if (!envelope) throw new Error('本地尚未初始化金库。')
    const decrypted = normalizeVaultData(await decryptVaultData(envelope, password))
    activePassword = password
    activeSessionKey = await deriveSessionKey(password, envelope.salt, envelope.iterations)
    vault.value = decrypted
    isUnlocked.value = true
    lastSavedAt.value = decrypted.updatedAt
    applyTheme(decrypted.settings.theme)
    resetAutoLockTimer()

    // 自动执行已开启的周期记账规则
    const autoCount = runAutoRecurringRules()
    if (autoCount > 0) {
      showToast(`已自动为你入账 ${autoCount} 笔到期固定账单`, 'success')
    }
    flushPendingQuickCapture()
  }

  function lockVault(reason?: string) {
    if (lockTimer) {
      clearTimeout(lockTimer)
      lockTimer = null
    }
    const pendingFlush = persistQueued ? persistNow() : persistChain
    void pendingFlush.finally(() => {
      activePassword = null
      activeSessionKey = null
    })
    persistQueued = false
    vault.value = createEmptyVault()
    isUnlocked.value = false
    quickAddModalOpen.value = false
    if (reason) showToast(reason, 'info')
  }

  async function changeMasterPassword(currentPassword: string, newPassword: string) {
    if (!activePassword || currentPassword !== activePassword) {
      throw new Error('当前主密码不正确。')
    }
    if (newPassword.length < 4) {
      throw new Error('新主密码长度至少需要 4 位。')
    }
    activePassword = newPassword
    activeSessionKey = await deriveSessionKey(newPassword)
    await persistNow()
    showToast('主密码已更新，本地密文已重新加密保存', 'success')
  }

  async function exportEncryptedBackup() {
    if (!activePassword) throw new Error('请先解锁金库。')
    await persistNow()
    const envelope = await encryptVaultData(vault.value, activePassword)
    triggerVaultFileDownload(envelope)
    showToast('加密备份文件（.vault.json）已下载到电脑“下载”文件夹', 'success')
  }

  async function copyEncryptedBackupText(): Promise<string> {
    if (!activePassword) throw new Error('请先解锁金库。')
    await persistNow()
    const envelope = await encryptVaultData(vault.value, activePassword)
    const text = JSON.stringify(envelope)
    await navigator.clipboard.writeText(text)
    showToast('加密备份密文已复制！直接发到微信「文件传输助手」即可传给手机', 'success')
    return text
  }

  async function importEncryptedBackup(fileText: string, backupPassword: string) {
    let parsed: unknown
    try {
      parsed = JSON.parse(fileText)
    } catch {
      throw new Error('备份文件格式损坏，无法读取 JSON 结构。')
    }
    if (!validateEnvelopeShape(parsed)) {
      throw new Error('这不是有效的清账加密备份文件（.vault）。')
    }
    const envelope = parsed as EncryptedEnvelope
    const decrypted = normalizeVaultData(await decryptVaultData(envelope, backupPassword))
    const session = await deriveSessionKey(backupPassword)
    const reEncrypted = await encryptVaultWithSessionKey(decrypted, session)
    await writeEncryptedVault(reEncrypted)
    activePassword = backupPassword
    activeSessionKey = session
    vault.value = decrypted
    vaultExists.value = true
    isUnlocked.value = true
    applyTheme(decrypted.settings.theme)
    resetAutoLockTimer()
    showToast('加密备份恢复成功，已用原主密码解锁', 'success')
  }

  async function wipeAllData() {
    await destroyLocalVault()
    lockVault()
    vaultExists.value = false
    showToast('本地所有加密数据已彻底销毁', 'warning')
  }

  // ==================== 债务管理 ====================
  function upsertDebt(payload: Omit<DebtItem, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }) {
    const now = new Date().toISOString()
    if (payload.id) {
      const idx = vault.value.debts.findIndex((d) => d.id === payload.id)
      if (idx >= 0) {
        vault.value.debts[idx] = {
          ...vault.value.debts[idx],
          ...payload,
          id: payload.id,
          updatedAt: now
        }
      }
    } else {
      vault.value.debts.unshift({
        ...payload,
        id: generateId('debt'),
        createdAt: now,
        updatedAt: now
      })
    }
    schedulePersist()
  }

  function deleteDebt(debtId: string) {
    vault.value.debts = vault.value.debts.filter((d) => d.id !== debtId)
    vault.value.recurringRules = vault.value.recurringRules.filter((r) => r.linkedDebtId !== debtId)
    schedulePersist()
  }

  function findMatchingAccount(platform: string): AccountPlatform | undefined {
    const raw = (platform || '').trim().toLowerCase()
    if (!raw) return undefined
    // 1. 精确名称匹配
    const exact = vault.value.accounts.find((a) => a.name.trim().toLowerCase() === raw)
    if (exact) return exact
    // 2. 包含关系匹配（如“招商银行”匹配“招商银行工资卡”）
    const partial = vault.value.accounts.find((a) => {
      const n = a.name.trim().toLowerCase()
      return n.length >= 2 && (raw.includes(n) || n.includes(raw))
    })
    if (partial) return partial
    // 3. 微信 / 支付宝常用支付渠道自动对应
    if (raw.includes('微信')) return vault.value.accounts.find((a) => a.type === 'wechat')
    if (raw.includes('支付宝') || raw.includes('余额宝')) return vault.value.accounts.find((a) => a.type === 'alipay')
    return undefined
  }

  function applyAccountBalanceDelta(
    platform: string,
    type: TransactionItem['type'],
    amount: number,
    date: string,
    direction: 1 | -1
  ) {
    const openingDate = vault.value.settings.openingDate?.trim()
    if (openingDate && date < openingDate) return
    const acc = findMatchingAccount(platform)
    if (!acc || !Number.isFinite(amount) || amount <= 0) return
    const sign = type === 'income' ? 1 : -1
    acc.balance = Math.round((acc.balance + sign * amount * direction) * 100) / 100
  }

  function applyDebtPrincipalChange(debtId: string, amount: number): number {
    const debt = vault.value.debts.find((d) => d.id === debtId)
    if (!debt || amount <= 0) return 0
    const monthInterest = (debt.remainingPrincipal * (debt.apr / 100)) / 12
    const principalDeduction = Math.min(
      debt.remainingPrincipal,
      Math.round((amount > monthInterest ? amount - monthInterest : amount) * 100) / 100
    )
    debt.remainingPrincipal = Math.max(
      0,
      Math.round((debt.remainingPrincipal - principalDeduction) * 100) / 100
    )
    debt.paidPeriods = Math.min(debt.totalPeriods, debt.paidPeriods + 1)
    if (debt.remainingPrincipal <= 0.01) {
      debt.remainingPrincipal = 0
      debt.status = 'paid_off'
    }
    debt.updatedAt = new Date().toISOString()
    return principalDeduction
  }

  function revertDebtPrincipalChange(debtId: string, restoreAmount: number): DebtItem | undefined {
    const debt = vault.value.debts.find((d) => d.id === debtId)
    if (!debt) return undefined
    debt.remainingPrincipal = Math.min(
      debt.totalPrincipal > 0 ? debt.totalPrincipal : debt.remainingPrincipal + restoreAmount,
      Math.round((debt.remainingPrincipal + restoreAmount) * 100) / 100
    )
    debt.paidPeriods = Math.max(0, debt.paidPeriods - 1)
    if (debt.remainingPrincipal > 0) {
      debt.status = 'active'
    }
    debt.updatedAt = new Date().toISOString()
    return debt
  }

  function recordDebtRepayment(
    debtId: string,
    amount: number,
    date = getTodayStr(),
    note?: string,
    source: TransactionItem['source'] = 'manual',
    payPlatform?: string
  ) {
    const debt = vault.value.debts.find((d) => d.id === debtId)
    if (!debt || amount <= 0) return

    const principalDeduction = applyDebtPrincipalChange(debtId, amount)

    addTransaction({
      type: 'debt_payment',
      amount,
      date,
      category: '债务还款',
      platform: payPlatform?.trim() || debt.platform,
      merchant: `还款 · ${debt.name}`,
      linkedDebtId: debt.id,
      principalDeducted: principalDeduction,
      note,
      source
    })
  }

  function reopenDebt(debtId: string) {
    const debt = vault.value.debts.find((d) => d.id === debtId)
    if (!debt) return
    if (debt.remainingPrincipal <= 0) {
      debt.remainingPrincipal = debt.monthlyPayment > 0 ? Math.min(debt.totalPrincipal, debt.monthlyPayment) : debt.totalPrincipal
    }
    debt.paidPeriods = Math.max(0, debt.paidPeriods - 1)
    debt.status = 'active'
    debt.updatedAt = new Date().toISOString()
    schedulePersist()
  }

  // ==================== 交易流水（手动 & 自动 & 导入） ====================
  function addTransaction(
    payload: Omit<TransactionItem, 'id' | 'createdAt' | 'fingerprint'> & { fingerprint?: string },
    syncAccount = true
  ) {
    const now = new Date()
    const tx: TransactionItem = {
      ...payload,
      id: generateId('tx'),
      time:
        payload.time ??
        `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`,
      fingerprint:
        payload.fingerprint ??
        buildFingerprint(payload.date, payload.amount, payload.type, payload.merchant),
      createdAt: now.toISOString()
    }
    vault.value.transactions.unshift(tx)
    vault.value.transactions.sort((a, b) => (b.date + (b.time || '')).localeCompare(a.date + (a.time || '')))
    if (syncAccount) {
      applyAccountBalanceDelta(tx.platform, tx.type, tx.amount, tx.date, 1)
    }
    schedulePersist()
    return tx
  }

  function updateTransaction(
    txId: string,
    patch: Partial<Omit<TransactionItem, 'id' | 'createdAt'>>
  ) {
    const idx = vault.value.transactions.findIndex((t) => t.id === txId)
    if (idx < 0) return
    const prev = vault.value.transactions[idx]

    // 1. 回滚旧流水对应的账户余额与债务本金
    applyAccountBalanceDelta(prev.platform, prev.type, prev.amount, prev.date, -1)
    if (prev.type === 'debt_payment' && prev.linkedDebtId) {
      revertDebtPrincipalChange(prev.linkedDebtId, prev.principalDeducted ?? prev.amount)
    }

    // 2. 合并更新并重新计算本金冲减与账户余额
    const nextType = patch.type ?? prev.type
    const nextAmount = patch.amount ?? prev.amount
    const nextLinkedDebtId =
      nextType === 'debt_payment'
        ? patch.linkedDebtId !== undefined
          ? patch.linkedDebtId || undefined
          : prev.linkedDebtId
        : undefined
    const nextPrincipalDeducted =
      nextType === 'debt_payment' && nextLinkedDebtId
        ? applyDebtPrincipalChange(nextLinkedDebtId, nextAmount)
        : undefined

    const nextTx: TransactionItem = {
      ...prev,
      ...patch,
      type: nextType,
      amount: nextAmount,
      linkedDebtId: nextLinkedDebtId,
      principalDeducted: nextPrincipalDeducted,
      excludeFromDailyLimit:
        nextType === 'expense' ? Boolean(patch.excludeFromDailyLimit ?? prev.excludeFromDailyLimit) : undefined,
      fingerprint: buildFingerprint(
        patch.date ?? prev.date,
        nextAmount,
        nextType,
        patch.merchant ?? prev.merchant
      )
    }

    vault.value.transactions[idx] = nextTx
    vault.value.transactions.sort((a, b) => (b.date + (b.time || '')).localeCompare(a.date + (a.time || '')))
    applyAccountBalanceDelta(nextTx.platform, nextTx.type, nextTx.amount, nextTx.date, 1)
    schedulePersist()
  }

  function batchImportTransactions(
    items: Array<Omit<TransactionItem, 'id' | 'createdAt'>>,
    applyDebtDeduction = true
  ): number {
    let added = 0
    for (const item of items) {
      let deducted: number | undefined
      if (applyDebtDeduction && item.type === 'debt_payment' && item.linkedDebtId) {
        deducted = applyDebtPrincipalChange(item.linkedDebtId, item.amount)
      }
      addTransaction({ ...item, principalDeducted: deducted }, true)
      added++
    }
    schedulePersist()
    return added
  }

  function deleteTransaction(txId: string) {
    const target = vault.value.transactions.find((t) => t.id === txId)
    if (target) {
      applyAccountBalanceDelta(target.platform, target.type, target.amount, target.date, -1)
    }
    if (target && target.type === 'debt_payment' && target.linkedDebtId) {
      const debt = revertDebtPrincipalChange(target.linkedDebtId, target.principalDeducted ?? target.amount)
      if (debt) {
        showToast(`已删除还款流水，并自动恢复「${debt.name}」剩余本金与余额`, 'info')
      }
    }
    vault.value.transactions = vault.value.transactions.filter((t) => t.id !== txId)
    schedulePersist()
  }

  // ==================== 自动记账周期规则 ====================
  function upsertRecurringRule(payload: Omit<RecurringRule, 'id'> & { id?: string }) {
    if (payload.id) {
      const idx = vault.value.recurringRules.findIndex((r) => r.id === payload.id)
      if (idx >= 0) {
        vault.value.recurringRules[idx] = { ...payload, id: payload.id }
      }
    } else {
      vault.value.recurringRules.unshift({
        ...payload,
        id: generateId('rec')
      })
    }
    schedulePersist()
  }

  function deleteRecurringRule(ruleId: string) {
    vault.value.recurringRules = vault.value.recurringRules.filter((r) => r.id !== ruleId)
    schedulePersist()
  }

  function executeRecurringRule(ruleId: string) {
    const rule = vault.value.recurringRules.find((r) => r.id === ruleId)
    if (!rule) return
    const month = getCurrentMonthStr()
    const dateStr = `${month}-${String(Math.min(rule.dayOfMonth, 28)).padStart(2, '0')}`
    rule.lastExecutedMonth = month

    if (rule.type === 'debt_payment' && rule.linkedDebtId) {
      recordDebtRepayment(rule.linkedDebtId, rule.amount, dateStr, `自动周期规则：${rule.name}`, 'auto_recurring')
    } else {
      addTransaction({
        type: rule.type,
        amount: rule.amount,
        date: dateStr,
        category: rule.category,
        platform: rule.platform,
        merchant: rule.name,
        note: rule.note || '周期规则自动入账',
        source: 'auto_recurring'
      })
    }
    schedulePersist()
  }

  function runAutoRecurringRules(): number {
    if (!vault.value.settings.autoRunRecurring) return 0
    const month = getCurrentMonthStr()
    const todayDay = new Date().getDate()
    let count = 0
    for (const rule of vault.value.recurringRules) {
      if (
        rule.enabled &&
        rule.autoApply &&
        rule.dayOfMonth <= todayDay &&
        rule.lastExecutedMonth !== month
      ) {
        executeRecurringRule(rule.id)
        count++
      }
    }
    return count
  }

  // ==================== 账户与设置 ====================
  function upsertAccount(payload: Omit<AccountPlatform, 'id'> & { id?: string }) {
    if (payload.id) {
      const idx = vault.value.accounts.findIndex((a) => a.id === payload.id)
      if (idx >= 0) vault.value.accounts[idx] = { ...payload, id: payload.id }
    } else {
      vault.value.accounts.unshift({ ...payload, id: generateId('acc') })
    }
    schedulePersist()
  }

  function deleteAccount(accountId: string) {
    vault.value.accounts = vault.value.accounts.filter((a) => a.id !== accountId)
    schedulePersist()
  }

  function saveBankTemplate(tpl: Omit<BankImportTemplate, 'id'>) {
    vault.value.settings.customBankTemplates.push({
      ...tpl,
      id: generateId('tpl')
    })
    schedulePersist()
  }

  function updateSettings(patch: Partial<VaultSettings>) {
    vault.value.settings = { ...vault.value.settings, ...patch }
    if (patch.theme) applyTheme(patch.theme)
    if (patch.autoLockMinutes !== undefined) resetAutoLockTimer()
    schedulePersist()
  }

  function togglePrivacyMode() {
    updateSettings({ privacyMode: !vault.value.settings.privacyMode })
  }

  function toggleTheme() {
    updateSettings({ theme: vault.value.settings.theme === 'dark' ? 'light' : 'dark' })
  }

  // ==================== 防剁手自律引擎（冷静期 / 发薪隔离 / 控费打卡） ====================
  function addCoolingOffItem(payload: {
    name: string
    amount: number
    category: string
    reason?: string
    coolingHours?: number
  }): CoolingOffItem {
    const now = new Date()
    const hours = Math.max(1, payload.coolingHours ?? 48)
    const impact = evaluatePurchaseImpact(payload.amount, vault.value, health.value)
    const item: CoolingOffItem = {
      id: generateId('cool'),
      name: payload.name.trim(),
      amount: Math.round(payload.amount * 100) / 100,
      category: payload.category || '日用百货',
      reason: payload.reason?.trim() || undefined,
      createdAt: now.toISOString(),
      unlockAt: new Date(now.getTime() + hours * 3600 * 1000).toISOString(),
      coolingHours: hours,
      status: 'cooling',
      savedInterestEstimate: impact.estimatedAnnualInterestSaved
    }
    vault.value.coolingOffItems.unshift(item)
    schedulePersist()
    return item
  }

  function resolveCoolingOffItem(
    id: string,
    decision: 'resisted' | 'bought',
    recordExpenseIfBought = true
  ) {
    const item = vault.value.coolingOffItems.find((i) => i.id === id)
    if (!item) return
    item.status = decision
    item.resolvedAt = new Date().toISOString()

    if (decision === 'bought' && recordExpenseIfBought) {
      addTransaction({
        type: 'expense',
        amount: item.amount,
        date: getTodayStr(),
        category: item.category,
        platform: '微信支付',
        merchant: item.name,
        note: '冷静期后决定购买',
        source: 'manual'
      })
    }
    schedulePersist()
  }

  function deleteCoolingOffItem(id: string) {
    vault.value.coolingOffItems = vault.value.coolingOffItems.filter((i) => i.id !== id)
    schedulePersist()
  }

  function togglePaydayStep(stepKey: keyof PaydayChecklistMonth['steps']) {
    const month = getCurrentMonthStr()
    const current = vault.value.paydayChecklists[month] ?? {
      month,
      steps: {
        isolateDebtFund: false,
        leaveLivingBudget: false,
        disableAutoCredit: false,
        verifyDueDates: false
      }
    }
    const nextSteps = {
      ...current.steps,
      [stepKey]: !current.steps[stepKey]
    }
    const allDone = Object.values(nextSteps).every(Boolean)
    vault.value.paydayChecklists[month] = {
      month,
      steps: nextSteps,
      completedAt: allDone ? new Date().toISOString() : undefined
    }
    schedulePersist()
    if (allDone) {
      showToast('本月发薪日资金防线已全部建立！还债钱安全隔离', 'success')
    }
  }

  function checkinTodayDiscipline(note?: string) {
    const todayStr = getTodayStr()
    const limit = health.value.dailySafeLimit
    const spent = health.value.todayExpense
    const status: 'passed' | 'overspent' = spent <= limit ? 'passed' : 'overspent'

    const existingIdx = vault.value.disciplineCheckins.findIndex((c) => c.date === todayStr)
    const record = {
      date: todayStr,
      dailyLimit: limit,
      actualExpense: spent,
      status,
      note: note?.trim() || undefined
    }
    if (existingIdx >= 0) {
      vault.value.disciplineCheckins[existingIdx] = record
    } else {
      vault.value.disciplineCheckins.push(record)
    }
    schedulePersist()
    if (status === 'passed') {
      showToast(`打卡成功！今日消费 ¥${spent.toFixed(2)} 未超红线 ¥${limit}，自律 +1`, 'success')
    } else {
      showToast(`已如实记录：今日超支 ¥${(spent - limit).toFixed(2)}，明天稳住拉回来！`, 'warning')
    }
  }

  // ==================== 个人人生财务规划 ====================
  function updateLifeProfile(patch: Partial<LifeProfile>) {
    vault.value.lifeProfile = {
      ...vault.value.lifeProfile,
      ...patch
    }
    schedulePersist()
  }

  function upsertLifeMilestone(payload: Omit<LifeMilestone, 'id'> & { id?: string }) {
    if (payload.id) {
      const idx = vault.value.lifeProfile.milestones.findIndex((m) => m.id === payload.id)
      if (idx >= 0) {
        vault.value.lifeProfile.milestones[idx] = { ...payload, id: payload.id }
      }
    } else {
      vault.value.lifeProfile.milestones.push({
        ...payload,
        id: generateId('ms')
      })
    }
    vault.value.lifeProfile.milestones.sort((a, b) => a.targetAge - b.targetAge)
    schedulePersist()
  }

  function deleteLifeMilestone(id: string) {
    vault.value.lifeProfile.milestones = vault.value.lifeProfile.milestones.filter((m) => m.id !== id)
    schedulePersist()
  }

  function updateCareerProfile(patch: Partial<CareerProfile>) {
    vault.value.lifeProfile.career = {
      ...vault.value.lifeProfile.career,
      ...patch
    }
    schedulePersist()
  }

  function addCareerAction(payload: Omit<CareerActionItem, 'id' | 'done'>) {
    vault.value.lifeProfile.career.actions.unshift({
      ...payload,
      id: generateId('ca'),
      done: false
    })
    schedulePersist()
  }

  function toggleCareerAction(id: string) {
    const item = vault.value.lifeProfile.career.actions.find((a) => a.id === id)
    if (!item) return
    item.done = !item.done
    schedulePersist()
  }

  function deleteCareerAction(id: string) {
    vault.value.lifeProfile.career.actions = vault.value.lifeProfile.career.actions.filter((a) => a.id !== id)
    schedulePersist()
  }

  function openQuickAdd(prefill?: Partial<Omit<TransactionItem, 'id' | 'createdAt'>>) {
    editingTransaction.value = null
    quickAddPrefill.value = prefill ?? null
    quickAddModalOpen.value = true
  }

  function openEditTransaction(tx: TransactionItem) {
    editingTransaction.value = tx
    quickAddPrefill.value = null
    quickAddModalOpen.value = true
  }

  return {
    initialized,
    vaultExists,
    isUnlocked,
    isSaving,
    lastSavedAt,
    activeTab,
    debtsSubTab,
    quickAddModalOpen,
    quickAddPrefill,
    editingTransaction,
    toastMessage,
    vault,
    health,
    disciplineStats,
    lifePlan,
    currentPaydayChecklist,
    existingFingerprints,
    pendingRecurringRules,
    initApp,
    createVault,
    unlockVault,
    lockVault,
    changeMasterPassword,
    exportEncryptedBackup,
    copyEncryptedBackupText,
    importEncryptedBackup,
    wipeAllData,
    upsertDebt,
    deleteDebt,
    recordDebtRepayment,
    reopenDebt,
    addTransaction,
    updateTransaction,
    batchImportTransactions,
    deleteTransaction,
    upsertRecurringRule,
    deleteRecurringRule,
    executeRecurringRule,
    runAutoRecurringRules,
    upsertAccount,
    deleteAccount,
    saveBankTemplate,
    updateSettings,
    togglePrivacyMode,
    toggleTheme,
    addCoolingOffItem,
    resolveCoolingOffItem,
    deleteCoolingOffItem,
    togglePaydayStep,
    checkinTodayDiscipline,
    updateLifeProfile,
    upsertLifeMilestone,
    deleteLifeMilestone,
    updateCareerProfile,
    addCareerAction,
    toggleCareerAction,
    deleteCareerAction,
    openQuickAdd,
    openEditTransaction,
    persistNow,
    resetAutoLockTimer,
    showToast
  }
})
