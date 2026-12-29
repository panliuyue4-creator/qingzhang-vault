<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import {
  Plus,
  Edit3,
  Trash2,
  CheckCircle2,
  Calculator,
  X,
  Flame,
  Calendar,
  CalendarRange,
  ClipboardPaste
} from 'lucide-vue-next'
import { useVaultStore } from '@/stores/vaultStore'
import MonthlyScheduleBoard from '@/components/MonthlyScheduleBoard.vue'
import {
  DEBT_CATEGORY_LABELS,
  PLATFORM_PRESETS,
  REPAYMENT_METHOD_LABELS,
  getPlatformPreset
} from '@/data/platforms'
import { calculateMonthlyPayment, estimateRemainingInterest } from '@/engine/financeCalc'
import { formatCurrency } from '@/utils/format'
import type { DebtCategory, DebtItem, RepaymentMethod } from '@/types/finance'

const store = useVaultStore()
const privacy = computed(() => store.vault.settings.privacyMode)

const statusFilter = ref<'active' | 'paid_off'>('active')
const editorOpen = ref(false)
const batchOpen = ref(false)
const batchJsonText = ref('')
const skipDuplicateNames = ref(true)
const batchError = ref('')
const repayModalDebt = ref<DebtItem | null>(null)
const repayAmount = ref('')
const repayNote = ref('')

type BatchDebtDraft = Omit<DebtItem, 'id' | 'createdAt' | 'updatedAt'> & { isDupName: boolean }

const parsedBatchDebts = computed<BatchDebtDraft[]>(() => {
  batchError.value = ''
  const raw = batchJsonText.value.trim()
  if (!raw) return []
  try {
    // 自动剥离 Markdown 代码块包裹（如果用户顺手把 ```json 也复制进来了）
    const cleaned = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim()
    const parsed = JSON.parse(cleaned)
    const arr = Array.isArray(parsed) ? parsed : [parsed]
    const existingNames = new Set(store.vault.debts.map((d) => d.name.trim()))

    const validCategories: DebtCategory[] = [
      'credit_card',
      'huabei_baitiao',
      'consumer_loan',
      'mortgage',
      'car_loan',
      'personal',
      'other'
    ]
    const validMethods: RepaymentMethod[] = [
      'equal_installment',
      'equal_principal',
      'interest_first',
      'credit_bill',
      'custom'
    ]

    return arr
      .filter((item) => item && typeof item === 'object' && item.name)
      .map((item) => {
        const name = String(item.name).trim()
        const remainingPrincipal = Math.max(0, Number(item.remainingPrincipal ?? item.totalPrincipal ?? 0) || 0)
        const totalPrincipal = Math.max(remainingPrincipal, Number(item.totalPrincipal ?? remainingPrincipal) || 0)
        const category: DebtCategory = validCategories.includes(item.category) ? item.category : 'other'
        const repaymentMethod: RepaymentMethod = validMethods.includes(item.repaymentMethod)
          ? item.repaymentMethod
          : 'custom'
        return {
          name,
          platform: String(item.platform || '其他平台').trim(),
          category,
          repaymentMethod,
          totalPrincipal,
          remainingPrincipal,
          apr: Math.max(0, Number(item.apr ?? 0) || 0),
          monthlyPayment: Math.max(0, Number(item.monthlyPayment ?? 0) || 0),
          dueDay: Math.min(31, Math.max(1, Number(item.dueDay ?? 1) || 1)),
          statementDay: item.statementDay ? Number(item.statementDay) : undefined,
          totalPeriods: Math.max(1, Number(item.totalPeriods ?? 12) || 12),
          paidPeriods: Math.max(0, Number(item.paidPeriods ?? 0) || 0),
          creditLimit: item.creditLimit ? Number(item.creditLimit) : undefined,
          autoDeduct: Boolean(item.autoDeduct),
          status: remainingPrincipal <= 0 ? 'paid_off' : 'active',
          note: item.note ? String(item.note).trim() : undefined,
          isDupName: existingNames.has(name)
        }
      })
  } catch {
    batchError.value = '格式无法识别，请完整粘贴 JSON 数组或单条债务对象'
    return []
  }
})

const importableBatchDebts = computed(() =>
  parsedBatchDebts.value.filter((d) => !(skipDuplicateNames.value && d.isDupName))
)

async function pasteBatchFromClipboard() {
  try {
    const txt = await navigator.clipboard.readText()
    if (txt) batchJsonText.value = txt
  } catch {
    batchError.value = '浏览器未授权读取剪贴板，请直接按 Ctrl+V 粘贴到下方文本框'
  }
}

function confirmBatchImport() {
  const list = importableBatchDebts.value
  if (list.length === 0) return
  for (const item of list) {
    const { isDupName: _ignored, ...payload } = item
    store.upsertDebt(payload)
  }
  store.showToast(`已加密导入 ${list.length} 笔负债记录`, 'success')
  batchJsonText.value = ''
  batchOpen.value = false
}

const filteredDebts = computed(() =>
  store.vault.debts
    .filter((d) => d.status === statusFilter.value)
    .sort((a, b) => b.apr - a.apr || a.dueDay - b.dueDay)
)

const totalRemainingInterest = computed(() =>
  store.vault.debts
    .filter((d) => d.status === 'active')
    .reduce((sum, d) => sum + estimateRemainingInterest(d), 0)
)

const form = reactive({
  id: '' as string | undefined,
  name: '',
  platform: '招商银行',
  category: 'credit_card' as DebtCategory,
  repaymentMethod: 'equal_installment' as RepaymentMethod,
  totalPrincipal: 10000,
  remainingPrincipal: 10000,
  apr: 14.6,
  monthlyPayment: 900,
  dueDay: 15,
  statementDay: 25,
  totalPeriods: 12,
  paidPeriods: 0,
  creditLimit: 0,
  autoDeduct: false,
  status: 'active' as 'active' | 'paid_off',
  note: ''
})

function openCreateModal() {
  form.id = undefined
  form.name = ''
  form.platform = '招商银行'
  form.category = 'credit_card'
  form.repaymentMethod = 'equal_installment'
  form.totalPrincipal = 10000
  form.remainingPrincipal = 10000
  form.apr = 14.6
  form.totalPeriods = 12
  form.paidPeriods = 0
  form.monthlyPayment = calculateMonthlyPayment(10000, 14.6, 12, 'equal_installment')
  form.dueDay = 15
  form.statementDay = 25
  form.creditLimit = 0
  form.autoDeduct = false
  form.status = 'active'
  form.note = ''
  editorOpen.value = true
}

function openEditModal(debt: DebtItem) {
  form.id = debt.id
  form.name = debt.name
  form.platform = debt.platform
  form.category = debt.category
  form.repaymentMethod = debt.repaymentMethod
  form.totalPrincipal = debt.totalPrincipal
  form.remainingPrincipal = debt.remainingPrincipal
  form.apr = debt.apr
  form.monthlyPayment = debt.monthlyPayment
  form.dueDay = debt.dueDay
  form.statementDay = debt.statementDay ?? 1
  form.totalPeriods = debt.totalPeriods
  form.paidPeriods = debt.paidPeriods
  form.creditLimit = debt.creditLimit ?? 0
  form.autoDeduct = debt.autoDeduct
  form.status = debt.status
  form.note = debt.note ?? ''
  editorOpen.value = true
}

function selectPresetPlatform(presetName: string) {
  const p = getPlatformPreset(presetName)
  form.platform = p.name
  form.category = p.defaultCategory
  if (!form.name) {
    form.name = `${p.short}${DEBT_CATEGORY_LABELS[p.defaultCategory].split(' ')[0]}`
  }
}

function autoComputeMonthly() {
  const remPeriods = Math.max(1, form.totalPeriods - form.paidPeriods)
  form.monthlyPayment = calculateMonthlyPayment(
    Number(form.remainingPrincipal) || 0,
    Number(form.apr) || 0,
    remPeriods,
    form.repaymentMethod
  )
}

function onRepaymentMethodChange() {
  if (
    form.repaymentMethod === 'interest_first' ||
    form.repaymentMethod === 'equal_installment' ||
    form.repaymentMethod === 'equal_principal'
  ) {
    autoComputeMonthly()
  }
}

function saveDebt() {
  if (!form.name.trim()) return
  store.upsertDebt({
    id: form.id,
    name: form.name.trim(),
    platform: form.platform.trim() || '其他平台',
    category: form.category,
    repaymentMethod: form.repaymentMethod,
    totalPrincipal: Number(form.totalPrincipal) || 0,
    remainingPrincipal: Number(form.remainingPrincipal) || 0,
    apr: Number(form.apr) || 0,
    monthlyPayment: Number(form.monthlyPayment) || 0,
    dueDay: Math.min(31, Math.max(1, Number(form.dueDay) || 1)),
    statementDay: form.category === 'credit_card' ? Number(form.statementDay) || undefined : undefined,
    totalPeriods: Math.max(1, Number(form.totalPeriods) || 1),
    paidPeriods: Math.max(0, Number(form.paidPeriods) || 0),
    creditLimit: Number(form.creditLimit) > 0 ? Number(form.creditLimit) : undefined,
    autoDeduct: form.autoDeduct,
    status: Number(form.remainingPrincipal) <= 0 ? 'paid_off' : form.status,
    note: form.note.trim() || undefined
  })

  // 如果勾选了自动扣款且是新建，可提示用户或自动补充周期规则
  store.showToast(form.id ? '债务信息已加密更新' : '新债务已加密入库', 'success')
  editorOpen.value = false
}

function openRepayModal(debt: DebtItem) {
  repayModalDebt.value = debt
  repayAmount.value = String(debt.monthlyPayment)
  repayNote.value = ''
}

function confirmRepay() {
  if (!repayModalDebt.value) return
  const amt = Number.parseFloat(repayAmount.value)
  if (!Number.isFinite(amt) || amt <= 0) return
  store.recordDebtRepayment(repayModalDebt.value.id, amt, undefined, repayNote.value || '台账还款打卡')
  store.showToast(`已记录还款 ¥${amt.toFixed(2)}，剩余本金已自动更新`, 'success')
  repayModalDebt.value = null
}

function handleDelete(debt: DebtItem) {
  if (confirm(`确定删除「${debt.name}」吗？历史流水不会被删除。`)) {
    store.deleteDebt(debt.id)
    store.showToast(`已删除「${debt.name}」`, 'info')
  }
}

function progressPercent(debt: DebtItem): number {
  if (debt.totalPrincipal <= 0) return 0
  const paid = Math.max(0, debt.totalPrincipal - debt.remainingPrincipal)
  return Math.min(100, Math.round((paid / debt.totalPrincipal) * 100))
}
</script>

<template>
  <div class="space-y-5">
    <!-- 顶部汇总条 -->
    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div>
        <h2 class="text-xl font-bold text-slate-900 dark:text-white">全平台负债台账</h2>
        <p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          统一追踪信用卡、花呗/借呗、微粒贷、白条、房车贷与亲友借款，按年化利率优先级清晰排序
        </p>
      </div>
      <div class="flex items-center gap-2 shrink-0">
        <button type="button" class="fin-btn-secondary" @click="batchOpen = true; batchError = ''">
          <ClipboardPaste class="w-4 h-4" /> 批量粘贴导入
        </button>
        <button type="button" class="fin-btn-primary" @click="openCreateModal">
          <Plus class="w-4 h-4" /> 添加负债平台
        </button>
      </div>
    </div>

    <!-- 子页签切换：负债台账 / 按月还款总表 -->
    <div class="grid grid-cols-2 sm:inline-flex p-1 rounded-2xl bg-slate-200/70 dark:bg-slate-800/90 gap-1 w-full sm:w-auto">
      <button
        type="button"
        :class="[
          'px-4 py-2 rounded-xl text-xs font-semibold transition text-center whitespace-nowrap',
          store.debtsSubTab === 'list'
            ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
            : 'text-slate-600 dark:text-slate-400'
        ]"
        @click="store.debtsSubTab = 'list'"
      >
        负债台账
      </button>
      <button
        type="button"
        :class="[
          'px-4 py-2 rounded-xl text-xs font-semibold transition inline-flex items-center justify-center gap-1.5 whitespace-nowrap',
          store.debtsSubTab === 'monthly'
            ? 'bg-white dark:bg-slate-900 text-brand-600 dark:text-brand-400 shadow-sm'
            : 'text-slate-600 dark:text-slate-400'
        ]"
        @click="store.debtsSubTab = 'monthly'"
      >
        <CalendarRange class="w-3.5 h-3.5 shrink-0" /> 按月还款总表
      </button>
    </div>

    <!-- 按月汇总还款总表 -->
    <MonthlyScheduleBoard v-if="store.debtsSubTab === 'monthly'" />

    <!-- 负债台账列表 -->
    <template v-else>
    <!-- 指标概览 -->
    <div class="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
      <div class="fin-card p-4">
        <div class="text-xs text-slate-500">剩余本金合计</div>
        <div class="mt-1 text-xl font-bold num text-slate-900 dark:text-white">
          {{ formatCurrency(store.health.totalDebt, privacy) }}
        </div>
      </div>
      <div class="fin-card p-4">
        <div class="text-xs text-slate-500">每月固定应还</div>
        <div class="mt-1 text-xl font-bold num text-rose-600 dark:text-rose-400">
          {{ formatCurrency(store.health.totalMonthlyDebtDue, privacy) }}
        </div>
      </div>
      <div class="fin-card p-4">
        <div class="text-xs text-slate-500">加权平均年化</div>
        <div class="mt-1 text-xl font-bold num text-amber-600 dark:text-amber-400">
          {{ store.health.weightedApr }}%
        </div>
      </div>
      <div class="fin-card p-4">
        <div class="text-xs text-slate-500">预计剩余总利息</div>
        <div class="mt-1 text-xl font-bold num text-slate-700 dark:text-slate-200">
          {{ formatCurrency(totalRemainingInterest, privacy) }}
        </div>
      </div>
    </div>

    <!-- 状态切换 -->
    <div class="flex items-center gap-2">
      <button
        type="button"
        :class="[
          'px-3.5 py-1.5 rounded-xl text-xs font-semibold transition',
          statusFilter === 'active'
            ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
            : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-800'
        ]"
        @click="statusFilter = 'active'"
      >
        还款中 ({{ store.vault.debts.filter((d) => d.status === 'active').length }})
      </button>
      <button
        type="button"
        :class="[
          'px-3.5 py-1.5 rounded-xl text-xs font-semibold transition',
          statusFilter === 'paid_off'
            ? 'bg-emerald-600 text-white'
            : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-800'
        ]"
        @click="statusFilter = 'paid_off'"
      >
        已结清上岸 ({{ store.vault.debts.filter((d) => d.status === 'paid_off').length }})
      </button>
    </div>

    <!-- 负债卡片网格 -->
    <div v-if="filteredDebts.length === 0" class="fin-card p-12 text-center space-y-3">
      <div class="text-sm font-medium text-slate-500">
        {{ statusFilter === 'active' ? '当前没有进行中的负债记录' : '还没有已结清的历史负债，加油早日上岸！' }}
      </div>
      <button v-if="statusFilter === 'active'" type="button" class="fin-btn-primary" @click="openCreateModal">
        <Plus class="w-4 h-4" /> 录入第一笔负债
      </button>
    </div>

    <div v-else class="grid grid-cols-1 md:grid-cols-2 gap-4">
      <div
        v-for="debt in filteredDebts"
        :key="debt.id"
        class="fin-card p-5 flex flex-col justify-between gap-4 hover:border-brand-300 dark:hover:border-brand-700 transition"
      >
        <div class="space-y-3">
          <div class="flex items-start justify-between gap-3">
            <div class="flex items-center gap-3 min-w-0">
              <div
                class="w-10 h-10 rounded-xl flex items-center justify-center text-xs font-bold shrink-0"
                :class="getPlatformPreset(debt.platform).bgClass"
              >
                {{ getPlatformPreset(debt.platform).short }}
              </div>
              <div class="min-w-0">
                <div class="flex items-center gap-2">
                  <h3 class="text-sm font-bold text-slate-900 dark:text-white truncate">{{ debt.name }}</h3>
                  <span
                    v-if="debt.apr >= 14 && debt.status === 'active'"
                    class="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-rose-500/10 text-rose-600 dark:text-rose-400 text-[10px] font-semibold shrink-0"
                  >
                    <Flame class="w-3 h-3" /> 高息
                  </span>
                </div>
                <div class="text-xs text-slate-500 flex items-center gap-2 mt-0.5">
                  <span>{{ debt.platform }}</span>
                  <span>·</span>
                  <span>{{ REPAYMENT_METHOD_LABELS[debt.repaymentMethod] }}</span>
                </div>
              </div>
            </div>

            <div class="flex items-center gap-1 shrink-0">
              <button
                type="button"
                class="p-1.5 rounded-lg text-slate-400 hover:text-brand-600 hover:bg-slate-100 dark:hover:bg-slate-800"
                title="编辑"
                @click="openEditModal(debt)"
              >
                <Edit3 class="w-4 h-4" />
              </button>
              <button
                type="button"
                class="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-slate-100 dark:hover:bg-slate-800"
                title="删除"
                @click="handleDelete(debt)"
              >
                <Trash2 class="w-4 h-4" />
              </button>
            </div>
          </div>

          <!-- 核心金额行 -->
          <div class="grid grid-cols-3 gap-2 rounded-xl bg-slate-50/90 dark:bg-slate-800/60 p-3">
            <div>
              <div class="text-[11px] text-slate-400">剩余本金</div>
              <div class="text-sm font-bold num text-slate-900 dark:text-white mt-0.5">
                {{ formatCurrency(debt.remainingPrincipal, privacy) }}
              </div>
            </div>
            <div>
              <div class="text-[11px] text-slate-400">每月应还</div>
              <div class="text-sm font-bold num text-rose-600 dark:text-rose-400 mt-0.5">
                {{ formatCurrency(debt.monthlyPayment, privacy) }}
              </div>
            </div>
            <div>
              <div class="text-[11px] text-slate-400">年化利率</div>
              <div class="text-sm font-bold num text-slate-800 dark:text-slate-200 mt-0.5">
                {{ debt.apr }}%
              </div>
            </div>
          </div>

          <!-- 还款进度条 -->
          <div class="space-y-1.5">
            <div class="flex items-center justify-between text-xs text-slate-500">
              <span>本金偿还进度 {{ progressPercent(debt) }}%（已还 {{ debt.paidPeriods }}/{{ debt.totalPeriods }} 期）</span>
              <span class="inline-flex items-center gap-1 num">
                <Calendar class="w-3.5 h-3.5" /> 每月 {{ debt.dueDay }} 日
              </span>
            </div>
            <div class="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div
                class="h-full rounded-full transition-all"
                :class="debt.status === 'paid_off' ? 'bg-emerald-500' : 'bg-brand-500'"
                :style="{ width: `${progressPercent(debt)}%` }"
              ></div>
            </div>
            <div class="flex items-center justify-between text-[11px] text-slate-400">
              <span>估算剩余利息 {{ formatCurrency(estimateRemainingInterest(debt), privacy) }}</span>
              <span v-if="debt.creditLimit">额度使用率 {{ Math.round((debt.remainingPrincipal / debt.creditLimit) * 100) }}%</span>
            </div>
          </div>
        </div>

        <!-- 底部操作 -->
        <div class="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-slate-800">
          <span class="text-xs text-slate-400 truncate max-w-[55%]">{{ debt.note || '按期还款守护良好征信' }}</span>
          <button
            v-if="debt.status === 'active'"
            type="button"
            class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-brand-50 dark:bg-brand-950/60 text-brand-700 dark:text-brand-300 hover:bg-brand-100 dark:hover:bg-brand-900/60 text-xs font-semibold transition"
            @click="openRepayModal(debt)"
          >
            <CheckCircle2 class="w-3.5 h-3.5" /> 还款 / 提前还
          </button>
          <div v-else class="flex items-center gap-2">
            <span class="text-xs font-medium text-emerald-600 dark:text-emerald-400">已结清</span>
            <button
              type="button"
              class="text-xs font-medium text-brand-500 dark:text-brand-400 hover:underline"
              @click="store.reopenDebt(debt.id); store.showToast(`已将「${debt.name}」恢复回还款中`, 'info')"
            >
              撤销结清
            </button>
          </div>
        </div>
      </div>
    </div>
    </template>

    <!-- 新增/编辑债务弹窗 -->
    <Teleport to="body">
      <div
        v-if="editorOpen"
        class="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm p-0 sm:p-6"
        @click.self="editorOpen = false"
      >
        <div class="w-full sm:max-w-2xl bg-white dark:bg-[#11151e] rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-white/[0.1] shadow-2xl max-h-[88vh] flex flex-col overflow-hidden">
          <div class="flex items-center justify-between px-5 py-4 border-b border-slate-100 dark:border-slate-800">
            <h3 class="text-base font-bold">{{ form.id ? '编辑债务信息' : '录入新的负债平台' }}</h3>
            <button type="button" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800" @click="editorOpen = false">
              <X class="w-5 h-5" />
            </button>
          </div>

          <div class="p-5 overflow-y-auto space-y-4">
            <!-- 快捷平台选择 -->
            <div>
              <label class="block text-xs font-medium text-slate-500 mb-2">常见平台快捷选择</label>
              <div class="flex flex-wrap gap-1.5">
                <button
                  v-for="p in PLATFORM_PRESETS"
                  :key="p.name"
                  type="button"
                  :class="[
                    'px-2.5 py-1 rounded-lg text-xs font-medium border transition',
                    form.platform === p.name
                      ? 'border-brand-500 bg-brand-50 text-brand-700 dark:bg-brand-950/60 dark:text-brand-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-brand-300'
                  ]"
                  @click="selectPresetPlatform(p.name)"
                >
                  {{ p.name }}
                </button>
              </div>
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label class="block text-xs font-medium text-slate-500 mb-1">债务名称 *</label>
                <input v-model="form.name" type="text" placeholder="如：招行信用卡 / 支付宝借呗" class="fin-input" />
              </div>
              <div>
                <label class="block text-xs font-medium text-slate-500 mb-1">所属平台 *</label>
                <input v-model="form.platform" type="text" placeholder="如：招商银行、微信、亲友" class="fin-input" />
              </div>
              <div>
                <label class="block text-xs font-medium text-slate-500 mb-1">负债分类</label>
                <select v-model="form.category" class="fin-input">
                  <option v-for="(label, key) in DEBT_CATEGORY_LABELS" :key="key" :value="key">{{ label }}</option>
                </select>
              </div>
              <div>
                <label class="block text-xs font-medium text-slate-500 mb-1">还款方式</label>
                <select v-model="form.repaymentMethod" class="fin-input" @change="onRepaymentMethodChange">
                  <option v-for="(label, key) in REPAYMENT_METHOD_LABELS" :key="key" :value="key">{{ label }}</option>
                </select>
              </div>
              <div>
                <label class="block text-xs font-medium text-slate-500 mb-1">初始总本金 (元)</label>
                <input v-model.number="form.totalPrincipal" type="number" step="0.01" class="fin-input num" />
              </div>
              <div>
                <label class="block text-xs font-medium text-slate-500 mb-1">当前剩余本金 (元)</label>
                <input v-model.number="form.remainingPrincipal" type="number" step="0.01" class="fin-input num" />
              </div>
              <div>
                <label class="block text-xs font-medium text-slate-500 mb-1">年化利率 APR (%)</label>
                <input v-model.number="form.apr" type="number" step="0.01" placeholder="如 14.6" class="fin-input num" />
              </div>
              <div>
                <label class="block text-xs font-medium text-slate-500 mb-1 flex items-center justify-between">
                  <span>本月 / 每期应还 (元)</span>
                  <button type="button" class="inline-flex items-center gap-1 text-brand-600 hover:underline" @click="autoComputeMonthly">
                    <Calculator class="w-3 h-3" /> 自动试算
                  </button>
                </label>
                <input v-model.number="form.monthlyPayment" type="number" step="0.01" class="fin-input num" />
              </div>
              <div>
                <label class="block text-xs font-medium text-slate-500 mb-1">每月还款日 (1-31)</label>
                <input v-model.number="form.dueDay" type="number" min="1" max="31" class="fin-input num" />
              </div>
              <div class="grid grid-cols-2 gap-2">
                <div>
                  <label class="block text-xs font-medium text-slate-500 mb-1">总期数</label>
                  <input v-model.number="form.totalPeriods" type="number" min="1" class="fin-input num" />
                </div>
                <div>
                  <label class="block text-xs font-medium text-slate-500 mb-1">已还期数</label>
                  <input v-model.number="form.paidPeriods" type="number" min="0" class="fin-input num" />
                </div>
              </div>
            </div>

            <div>
              <label class="block text-xs font-medium text-slate-500 mb-1">备注</label>
              <input v-model="form.note" type="text" placeholder="例如：绑定招行8821自动扣款 / 可提前结清无违约金" class="fin-input" />
            </div>
          </div>

          <div class="px-5 py-4 border-t border-slate-100 dark:border-slate-800 flex justify-end gap-2.5 bg-slate-50/70 dark:bg-slate-900">
            <button type="button" class="fin-btn-secondary" @click="editorOpen = false">取消</button>
            <button type="button" class="fin-btn-primary" :disabled="!form.name.trim()" @click="saveDebt">保存至加密金库</button>
          </div>
        </div>
      </div>
    </Teleport>

    <!-- 还款打卡弹窗 -->
    <Teleport to="body">
      <div
        v-if="repayModalDebt"
        class="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4"
        @click.self="repayModalDebt = null"
      >
        <div class="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl p-5 space-y-4">
          <div class="flex items-center justify-between">
            <h3 class="text-base font-bold">还款打卡 · {{ repayModalDebt.name }}</h3>
            <button type="button" class="text-slate-400 hover:text-slate-600" @click="repayModalDebt = null">
              <X class="w-5 h-5" />
            </button>
          </div>
          <p class="text-xs text-slate-500">
            当前剩余本金 <strong class="num text-slate-800 dark:text-slate-200">{{ formatCurrency(repayModalDebt.remainingPrincipal, privacy) }}</strong>，系统将自动扣减本金并同步写入还债流水。
          </p>
          <div>
            <label class="block text-xs font-medium text-slate-500 mb-1">本次还款金额 (元)</label>
            <input v-model="repayAmount" type="number" step="0.01" class="fin-input text-lg font-bold num" />
          </div>
          <div>
            <label class="block text-xs font-medium text-slate-500 mb-1">备注（可选）</label>
            <input v-model="repayNote" type="text" placeholder="如：正常按期还款 / 提前部分还款" class="fin-input" />
          </div>
          <div class="flex justify-end gap-2 pt-2">
            <button type="button" class="fin-btn-secondary" @click="repayModalDebt = null">取消</button>
            <button type="button" class="fin-btn-primary" @click="confirmRepay">确认已还</button>
          </div>
        </div>
      </div>
    </Teleport>

    <!-- 批量粘贴导入债务弹窗 -->
    <Teleport to="body">
      <div
        v-if="batchOpen"
        class="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm p-0 sm:p-6"
        @click.self="batchOpen = false"
      >
        <div class="w-full sm:max-w-2xl bg-white dark:bg-[#11151e] rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-white/[0.1] shadow-2xl max-h-[88vh] flex flex-col overflow-hidden">
          <div class="flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-white/[0.08]">
            <div>
              <h3 class="text-base font-semibold text-slate-900 dark:text-white">批量粘贴导入债务</h3>
              <p class="text-xs text-slate-400 mt-0.5">直接粘贴整理好的 JSON 债务数据，实时核对后一键加密入库</p>
            </div>
            <button type="button" class="p-1.5 rounded-lg text-slate-400 hover:bg-white/[0.06]" @click="batchOpen = false">
              <X class="w-5 h-5" />
            </button>
          </div>

          <div class="p-6 overflow-y-auto space-y-4">
            <div class="flex items-center justify-between">
              <label class="text-xs font-medium text-slate-600 dark:text-slate-300">粘贴债务数据（支持直接复制代码块）</label>
              <button type="button" class="inline-flex items-center gap-1 text-xs font-medium text-brand-500 dark:text-brand-400 hover:underline" @click="pasteBatchFromClipboard">
                <ClipboardPaste class="w-3.5 h-3.5" /> 从剪贴板粘贴
              </button>
            </div>

            <textarea
              v-model="batchJsonText"
              rows="6"
              placeholder='粘贴形如 [{"name":"支付宝借呗","platform":"支付宝（花呗/借呗）","remainingPrincipal":2999.95,...}] 的数据'
              class="fin-input font-mono text-xs leading-relaxed"
            ></textarea>

            <div v-if="batchError" class="rounded-xl bg-rose-500/10 border border-rose-500/30 px-3.5 py-2.5 text-xs text-rose-300">
              {{ batchError }}
            </div>

            <label class="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
              <input v-model="skipDuplicateNames" type="checkbox" class="rounded text-brand-500" />
              <span>自动跳过与当前台账同名的债务（防止重复导入）</span>
            </label>

            <!-- 实时解析预览 -->
            <div v-if="parsedBatchDebts.length > 0" class="space-y-2">
              <div class="text-xs font-semibold text-slate-400">
                识别到 {{ parsedBatchDebts.length }} 笔，本次将导入 {{ importableBatchDebts.length }} 笔：
              </div>
              <div class="divide-y divide-slate-100 dark:divide-white/[0.07] rounded-xl border border-slate-200 dark:border-white/[0.08] overflow-hidden">
                <div
                  v-for="(d, idx) in parsedBatchDebts"
                  :key="idx"
                  :class="['px-4 py-3 flex items-center justify-between gap-3 text-xs', skipDuplicateNames && d.isDupName ? 'opacity-45 bg-slate-50 dark:bg-[#0d1017]' : '']"
                >
                  <div class="min-w-0">
                    <div class="font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                      <span>{{ d.name }}</span>
                      <span v-if="d.isDupName" class="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-400 text-[10px]">
                        台账已有同名
                      </span>
                    </div>
                    <div class="text-slate-400 mt-0.5 num">
                      {{ d.platform }} · 年化 {{ d.apr }}% · 每月 {{ d.dueDay }} 日 · {{ d.totalPeriods }} 期
                    </div>
                  </div>
                  <div class="text-right shrink-0 num">
                    <div class="font-semibold text-slate-900 dark:text-white">剩 ¥{{ d.remainingPrincipal.toLocaleString('zh-CN') }}</div>
                    <div class="text-slate-400">月供 ¥{{ d.monthlyPayment.toLocaleString('zh-CN') }}</div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div class="px-6 py-4 border-t border-slate-100 dark:border-white/[0.08] flex justify-end gap-2.5 bg-slate-50 dark:bg-[#0d1017]">
            <button type="button" class="fin-btn-secondary" @click="batchOpen = false">取消</button>
            <button
              type="button"
              class="fin-btn-primary"
              :disabled="importableBatchDebts.length === 0"
              @click="confirmBatchImport"
            >
              确认加密导入 ({{ importableBatchDebts.length }} 笔)
            </button>
          </div>
        </div>
      </div>
    </Teleport>
  </div>
</template>
