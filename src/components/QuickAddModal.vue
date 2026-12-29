<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import {
  X,
  MessageSquareText,
  AlertTriangle,
  CheckCircle2,
  ClipboardPaste,
  ArrowDownLeft,
  ArrowUpRight,
  CreditCard
} from 'lucide-vue-next'
import { useVaultStore } from '@/stores/vaultStore'
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES, PLATFORM_PRESETS } from '@/data/platforms'
import { parseQuickText } from '@/engine/billParser'
import { formatCurrency, getTodayStr } from '@/utils/format'
import type { TransactionType } from '@/types/finance'

const store = useVaultStore()

const smartText = ref('')
const smartHint = ref('')

const isEditing = computed(() => Boolean(store.editingTransaction))

const form = reactive({
  type: 'expense' as TransactionType,
  amount: '',
  date: getTodayStr(),
  category: '餐饮美食',
  platform: '微信支付',
  merchant: '',
  linkedDebtId: '',
  excludeFromDailyLimit: false,
  note: '',
  source: 'manual' as 'manual' | 'auto_shortcut'
})

const activeDebts = computed(() =>
  store.vault.debts.filter((d) => d.status === 'active' && d.remainingPrincipal > 0)
)

const categories = computed(() =>
  form.type === 'income'
    ? INCOME_CATEGORIES
    : form.type === 'debt_payment'
      ? ['债务还款']
      : EXPENSE_CATEGORIES
)

const quickAmounts = computed(() =>
  form.type === 'income' ? [500, 2000, 5000, 10000] : form.type === 'debt_payment' ? [500, 1000, 2000, 3000] : [15, 30, 50, 100, 200]
)

const platformOptions = computed(() => {
  const base = ['微信支付', '支付宝', ...store.vault.accounts.map((a) => a.name), ...PLATFORM_PRESETS.map((p) => p.name)]
  return [...new Set(base)]
})

const parsedAmount = computed(() => {
  const v = Number.parseFloat(form.amount)
  return Number.isFinite(v) && v > 0 ? v : 0
})

// 记完这笔后的实时余额与防超支风险试算（收入/消费/还债全类型自动联动）
const postActionPreview = computed(() => {
  if (parsedAmount.value <= 0) return null
  const amt = parsedAmount.value
  const prevTx = store.editingTransaction

  // 撤销编辑中旧流水对当前余额/支出的影响，得出增量
  const prevCashDelta = prevTx ? (prevTx.type === 'income' ? prevTx.amount : -prevTx.amount) : 0
  const nextCashDelta = form.type === 'income' ? amt : -amt
  const cashDiff = nextCashDelta - prevCashDelta

  const afterCashBalance = Math.round((store.health.currentCashBalance + cashDiff) * 100) / 100
  // 如果关联了债务台账，待还台账也相应减少，因此覆盖缺口不变；若是日常支出/台账外还债，现金直接减少并放大缺口
  const prevLinkedDelta = prevTx && prevTx.type === 'debt_payment' && prevTx.linkedDebtId ? prevTx.amount : 0
  const nextLinkedDelta = form.type === 'debt_payment' && form.linkedDebtId ? amt : 0
  const afterRemainingDebt = Math.max(0, store.health.remainingDebtDueThisMonth + prevLinkedDelta - nextLinkedDelta)
  const remainingExpectedIncome = Math.max(
    0,
    store.health.plannedMonthlyIncome - store.health.actualIncomeThisMonth - (form.type === 'income' ? amt : 0)
  )
  const afterCoverageGap = Math.round((afterCashBalance + remainingExpectedIncome - afterRemainingDebt) * 100) / 100

  const todayStr = getTodayStr()
  const isToday = form.date === todayStr
  const countsDaily = form.type === 'expense' && !form.excludeFromDailyLimit
  const prevCountsToday =
    prevTx && prevTx.type === 'expense' && !prevTx.excludeFromDailyLimit && prevTx.date === todayStr
      ? prevTx.amount
      : 0
  const prevCountsMonth =
    prevTx && prevTx.type === 'expense' && !prevTx.excludeFromDailyLimit ? prevTx.amount : 0

  const afterTodayRemain = store.health.todayRemainingBudget + prevCountsToday - (countsDaily && isToday ? amt : 0)
  const afterMonthRemain = store.health.remainingDiscretionary + prevCountsMonth - (countsDaily ? amt : 0)

  return {
    countsDaily,
    isToday,
    afterTodayRemain,
    afterMonthRemain,
    afterCashBalance,
    afterCoverageGap,
    willOverspendToday: countsDaily && isToday && afterTodayRemain < 0,
    willOverspendMonth: countsDaily && afterMonthRemain < 0,
    willHaveCashGap: afterCoverageGap < 0 && afterRemainingDebt > 0
  }
})

watch(
  () => store.quickAddModalOpen,
  (open) => {
    if (!open) return
    smartText.value = ''
    smartHint.value = ''
    const editing = store.editingTransaction
    if (editing) {
      form.type = editing.type
      form.amount = String(editing.amount)
      form.date = editing.date
      form.category = editing.category
      form.platform = editing.platform
      form.merchant = editing.merchant
      form.linkedDebtId = editing.linkedDebtId ?? ''
      form.excludeFromDailyLimit = Boolean(editing.excludeFromDailyLimit)
      form.note = editing.note ?? ''
      form.source = editing.source === 'auto_shortcut' ? 'auto_shortcut' : 'manual'
      return
    }
    const pre = store.quickAddPrefill
    if (pre) {
      form.type = pre.type ?? 'expense'
      form.amount = pre.amount ? String(pre.amount) : ''
      form.date = pre.date ?? getTodayStr()
      form.category = pre.category ?? (form.type === 'income' ? '工资薪金' : form.type === 'debt_payment' ? '债务还款' : '餐饮美食')
      form.platform = pre.platform ?? '微信支付'
      form.merchant = pre.merchant ?? ''
      form.linkedDebtId = pre.linkedDebtId ?? ''
      form.excludeFromDailyLimit = Boolean(pre.excludeFromDailyLimit)
      form.note = pre.note ?? ''
      form.source = pre.source === 'auto_shortcut' ? 'auto_shortcut' : 'manual'
    } else {
      form.type = 'expense'
      form.amount = ''
      form.date = getTodayStr()
      form.category = '餐饮美食'
      form.platform = '微信支付'
      form.merchant = ''
      form.linkedDebtId = ''
      form.excludeFromDailyLimit = false
      form.note = ''
      form.source = 'manual'
    }
  }
)

function setType(t: TransactionType) {
  form.type = t
  if (t === 'income') form.category = '工资薪金'
  else if (t === 'debt_payment') {
    form.category = '债务还款'
    if (!form.linkedDebtId && activeDebts.value.length > 0) {
      form.linkedDebtId = activeDebts.value[0].id
      form.platform = activeDebts.value[0].platform
    }
  } else {
    form.category = '餐饮美食'
  }
}

function applySmartParse() {
  const res = parseQuickText(smartText.value, store.vault.debts)
  if (!res || !res.amount) {
    smartHint.value = '未识别到有效金额，请粘贴含金额的短信或输入如“微信 38.5 瑞幸咖啡”'
    return
  }
  form.type = res.type ?? 'expense'
  form.amount = String(res.amount)
  form.date = res.date ?? getTodayStr()
  form.category = res.category ?? '餐饮美食'
  form.platform = res.platform ?? '微信支付'
  form.merchant = res.merchant ?? ''
  form.linkedDebtId = res.linkedDebtId ?? ''
  form.note = res.note ?? ''
  form.source = 'auto_shortcut'
  smartHint.value = `已自动识别：${form.merchant} · ¥${form.amount}（${form.platform}）`
}

async function pasteFromClipboard() {
  try {
    const text = await navigator.clipboard.readText()
    if (!text) {
      smartHint.value = '剪贴板为空'
      return
    }
    smartText.value = text
    applySmartParse()
  } catch {
    smartHint.value = '浏览器未授权读取剪贴板，请直接 Ctrl+V 粘贴到输入框'
  }
}

function closeModal() {
  store.quickAddModalOpen = false
  store.quickAddPrefill = null
  store.editingTransaction = null
}

function handleSubmit() {
  if (parsedAmount.value <= 0) return

  if (store.editingTransaction) {
    store.updateTransaction(store.editingTransaction.id, {
      type: form.type,
      amount: parsedAmount.value,
      date: form.date,
      category: form.category,
      platform: form.platform,
      merchant: form.merchant.trim() || form.category,
      linkedDebtId: form.type === 'debt_payment' && form.linkedDebtId ? form.linkedDebtId : undefined,
      excludeFromDailyLimit: form.type === 'expense' ? form.excludeFromDailyLimit : undefined,
      note: form.note.trim() || undefined
    })
    store.showToast('流水已修改，实时余额与风险预警已自动更新', 'success')
    closeModal()
    return
  }

  if (form.type === 'debt_payment' && form.linkedDebtId) {
    store.recordDebtRepayment(
      form.linkedDebtId,
      parsedAmount.value,
      form.date,
      form.note || form.merchant || undefined,
      form.source,
      form.platform
    )
    store.showToast(`已记录还款 ¥${parsedAmount.value.toFixed(2)}，本金与余额已同步更新`, 'success')
  } else {
    store.addTransaction({
      type: form.type,
      amount: parsedAmount.value,
      date: form.date,
      category: form.category,
      platform: form.platform,
      merchant: form.merchant.trim() || form.category,
      excludeFromDailyLimit: form.type === 'expense' ? form.excludeFromDailyLimit : undefined,
      note: form.note.trim() || undefined,
      source: form.source
    })
    if (postActionPreview.value?.willOverspendToday) {
      store.showToast(
        `已入账 ¥${parsedAmount.value.toFixed(2)} · 提醒：今日消费已超出安全红线！`,
        'warning'
      )
    } else if (postActionPreview.value?.willHaveCashGap) {
      store.showToast(
        `已入账 ¥${parsedAmount.value.toFixed(2)} · 预警：实时可用余额出现待还缺口！`,
        'warning'
      )
    } else {
      store.showToast(`已加密入账 ¥${parsedAmount.value.toFixed(2)}，余额与风险已自动重算`, 'success')
    }
  }

  closeModal()
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="store.quickAddModalOpen"
      class="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-sm p-0 sm:p-4"
      @click.self="closeModal"
    >
      <div
        class="w-full sm:max-w-lg bg-white dark:bg-[#11151e] rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-white/[0.1] shadow-2xl overflow-hidden max-h-[92vh] flex flex-col"
      >
        <!-- Header -->
        <div class="flex items-center justify-between px-5 py-4 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h3 class="text-base font-bold text-slate-900 dark:text-white">
              {{ isEditing ? '编辑收支流水' : '记一笔 · 智能识别 / 手动录入' }}
            </h3>
            <p class="text-xs text-slate-500 dark:text-slate-400">
              {{ isEditing ? '修改后自动回滚并重算可用余额、本金与风险预警' : '支持直接粘贴银行短信、微信/支付宝扣款通知一键填充' }}
            </p>
          </div>
          <button
            type="button"
            class="p-2 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800"
            @click="closeModal"
          >
            <X class="w-5 h-5" />
          </button>
        </div>

        <div class="p-5 overflow-y-auto space-y-4">
          <!-- 智能短信/通知解析条（新增模式展示） -->
          <div v-if="!isEditing" class="rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700 p-3">
            <div class="flex items-center justify-between mb-2">
              <span class="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                <MessageSquareText class="w-3.5 h-3.5 text-slate-500" /> 粘贴银行短信或一句话解析
              </span>
              <button
                type="button"
                class="inline-flex items-center gap-1 text-xs font-medium text-brand-600 dark:text-brand-400 hover:underline"
                @click="pasteFromClipboard"
              >
                <ClipboardPaste class="w-3.5 h-3.5" /> 读取剪贴板
              </button>
            </div>
            <div class="flex gap-2">
              <input
                v-model="smartText"
                type="text"
                placeholder="例：招行尾号8821消费68.5元 星巴克 / 还花呗 1500"
                class="fin-input !py-2 text-xs"
                @keydown.enter.prevent="applySmartParse"
              />
              <button type="button" class="fin-btn-primary !py-2 !px-3 shrink-0 text-xs" @click="applySmartParse">
                识别
              </button>
            </div>
            <p v-if="smartHint" class="mt-1.5 text-xs text-brand-700 dark:text-brand-300">{{ smartHint }}</p>
          </div>

          <!-- 类型切换 -->
          <div class="grid grid-cols-3 gap-2 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/90">
            <button
              type="button"
              :class="[
                'flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-semibold transition',
                form.type === 'expense'
                  ? 'bg-white dark:bg-slate-900 text-rose-600 dark:text-rose-400 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              ]"
              @click="setType('expense')"
            >
              <ArrowUpRight class="w-4 h-4" /> 日常支出
            </button>
            <button
              type="button"
              :class="[
                'flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-semibold transition',
                form.type === 'income'
                  ? 'bg-white dark:bg-slate-900 text-emerald-600 dark:text-emerald-400 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              ]"
              @click="setType('income')"
            >
              <ArrowDownLeft class="w-4 h-4" /> 收入入账
            </button>
            <button
              type="button"
              :class="[
                'flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-semibold transition',
                form.type === 'debt_payment'
                  ? 'bg-white dark:bg-slate-900 text-brand-600 dark:text-brand-400 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              ]"
              @click="setType('debt_payment')"
            >
              <CreditCard class="w-4 h-4" /> 偿还债务
            </button>
          </div>

          <!-- 金额输入 + 快捷金额 -->
          <div>
            <label class="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">金额（人民币 元）</label>
            <div class="relative">
              <span class="absolute left-4 top-1/2 -translate-y-1/2 text-xl font-bold text-slate-400">¥</span>
              <input
                v-model="form.amount"
                type="number"
                step="0.01"
                min="0"
                inputmode="decimal"
                placeholder="0.00"
                class="fin-input !pl-9 !py-3 text-2xl font-bold num"
                autofocus
              />
            </div>
            <div class="flex flex-wrap gap-1.5 mt-2">
              <button
                v-for="amt in quickAmounts"
                :key="amt"
                type="button"
                class="px-2.5 py-1 rounded-lg text-xs font-medium bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-brand-50 hover:text-brand-600 dark:hover:bg-brand-950/60 transition num"
                @click="form.amount = String(amt)"
              >
                ¥{{ amt }}
              </button>
            </div>
          </div>

          <!-- 实时余额与防超支风险预演 -->
          <div
            v-if="postActionPreview"
            :class="[
              'rounded-xl px-3.5 py-2.5 text-xs flex items-start gap-2.5 border',
              postActionPreview.willOverspendMonth || postActionPreview.willOverspendToday || postActionPreview.willHaveCashGap
                ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300'
                : 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
            ]"
          >
            <AlertTriangle
              v-if="postActionPreview.willOverspendMonth || postActionPreview.willOverspendToday || postActionPreview.willHaveCashGap"
              class="w-4 h-4 shrink-0 mt-0.5"
            />
            <CheckCircle2 v-else class="w-4 h-4 shrink-0 mt-0.5" />
            <div class="leading-relaxed space-y-0.5">
              <div v-if="postActionPreview.willOverspendMonth" class="font-semibold">
                高危预警：记完后本月日常预算将超支
                {{ formatCurrency(Math.abs(postActionPreview.afterMonthRemain), store.vault.settings.privacyMode) }}！
              </div>
              <div v-else-if="postActionPreview.willOverspendToday" class="font-semibold">
                今日超支提醒：记完后超出今日安全额度
                {{ formatCurrency(Math.abs(postActionPreview.afterTodayRemain), store.vault.settings.privacyMode) }}。
              </div>
              <div v-else-if="postActionPreview.willHaveCashGap" class="font-semibold">
                现金缺口预警：入账后可用余额 {{ formatCurrency(postActionPreview.afterCashBalance, store.vault.settings.privacyMode) }}，距本月剩余待还差
                {{ formatCurrency(Math.abs(postActionPreview.afterCoverageGap), store.vault.settings.privacyMode) }}！
              </div>
              <div v-else>
                入账后实时可用余额将变为
                <span class="font-bold num">{{ formatCurrency(postActionPreview.afterCashBalance, store.vault.settings.privacyMode) }}</span>
                <template v-if="postActionPreview.countsDaily">
                  · 今日还剩 <span class="font-bold num">{{ formatCurrency(postActionPreview.afterTodayRemain, store.vault.settings.privacyMode) }}</span>
                </template>
              </div>
              <div
                v-if="(postActionPreview.willOverspendMonth || postActionPreview.willOverspendToday) && postActionPreview.willHaveCashGap"
                class="text-[11px] opacity-90 num"
              >
                同时实时可用余额将降至 {{ formatCurrency(postActionPreview.afterCashBalance, store.vault.settings.privacyMode) }}（待还缺口 {{ formatCurrency(Math.abs(postActionPreview.afterCoverageGap), store.vault.settings.privacyMode) }}）
              </div>
            </div>
          </div>

          <!-- 一次性/专项大额支出豁免开关（仅日常支出模式显示） -->
          <label
            v-if="form.type === 'expense'"
            class="flex items-start gap-2 rounded-xl bg-slate-50 dark:bg-white/[0.04] border border-slate-200/80 dark:border-white/[0.08] px-3 py-2.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer"
          >
            <input v-model="form.excludeFromDailyLimit" type="checkbox" class="mt-0.5 rounded text-brand-600" />
            <span>
              <strong class="text-slate-800 dark:text-slate-100">不计入每日消费红线</strong>（适合垫付、人情礼金或一次性大额支出；仍会自动扣减可用余额与重算风险。还朋友借款建议选上方「偿还债务」）
            </span>
          </label>

          <!-- 关联债务（仅偿还债务模式显示） -->
          <div v-if="form.type === 'debt_payment'" class="space-y-1.5">
            <label class="block text-xs font-medium text-slate-500 dark:text-slate-400">归还哪笔债务？（自动扣减剩余本金）</label>
            <select v-model="form.linkedDebtId" class="fin-input">
              <option value="">仅记作普通还债支出（不关联台账，如还朋友/亲友借款）</option>
              <option v-for="d in activeDebts" :key="d.id" :value="d.id">
                {{ d.name }}（剩 ¥{{ d.remainingPrincipal.toLocaleString('zh-CN') }} · 月供 ¥{{ d.monthlyPayment }}）
              </option>
            </select>
            <p v-if="!form.linkedDebtId" class="text-[11px] text-slate-500">
              不关联台账的还债不会触发今日消费超支，但会自动扣减实时可用余额并重算资金缺口风险。
            </p>
          </div>

          <!-- 分类 / 平台 / 日期 -->
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">分类</label>
              <select v-model="form.category" class="fin-input">
                <option v-for="c in categories" :key="c" :value="c">{{ c }}</option>
              </select>
            </div>
            <div>
              <label class="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">支付/收款平台</label>
              <select v-model="form.platform" class="fin-input">
                <option v-for="p in platformOptions" :key="p" :value="p">{{ p }}</option>
              </select>
            </div>
            <div>
              <label class="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">日期</label>
              <input v-model="form.date" type="date" class="fin-input num" />
            </div>
            <div>
              <label class="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">商户 / 摘要</label>
              <input v-model="form.merchant" type="text" placeholder="如：盒马鲜生、工资、还花呗" class="fin-input" />
            </div>
          </div>

          <div>
            <label class="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">备注（可选）</label>
            <input v-model="form.note" type="text" placeholder="补充说明..." class="fin-input" />
          </div>
        </div>

        <div class="px-5 py-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end gap-2.5 bg-slate-50/70 dark:bg-slate-900/80">
          <button type="button" class="fin-btn-secondary" @click="closeModal">取消</button>
          <button type="button" class="fin-btn-primary" :disabled="parsedAmount <= 0" @click="handleSubmit">
            {{ isEditing ? '保存修改' : '确认加密入账' }}
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>
