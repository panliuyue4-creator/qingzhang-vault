<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import {
  Plus,
  Trash2,
  Zap,
  MessageSquareText,
  Search,
  Play,
  Copy,
  Smartphone,
  Wallet,
  SlidersHorizontal,
  Check
} from 'lucide-vue-next'
import { useVaultStore } from '@/stores/vaultStore'
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES } from '@/data/platforms'
import { parseQuickText } from '@/engine/billParser'
import { formatCurrency, getCurrentMonthStr } from '@/utils/format'
import type { RecurringRule, TransactionSource, TransactionType } from '@/types/finance'

const store = useVaultStore()
const privacy = computed(() => store.vault.settings.privacyMode)

const subTab = ref<'ledger' | 'automation' | 'accounts'>('ledger')
const selectedMonth = ref(getCurrentMonthStr())
const typeFilter = ref<'all' | TransactionType>('all')
const searchKeyword = ref('')

// 快速自然语言/短信测试区
const autoTextSample = ref('')
const copiedShortcut = ref(false)

// 新建周期自动记账表单
const showRuleForm = ref(false)
const ruleForm = reactive({
  name: '',
  type: 'income' as TransactionType,
  amount: 10000,
  dayOfMonth: 10,
  category: '工资薪金',
  platform: '招商银行工资卡',
  linkedDebtId: '',
  autoApply: true,
  note: ''
})

// 新建平台账户表单
const showAccForm = ref(false)
const accForm = reactive({
  name: '',
  type: 'bank' as 'bank' | 'alipay' | 'wechat' | 'cash' | 'other',
  balance: 0,
  tailNumber: '',
  color: '#2563eb'
})

// 预算与收入兜底设置
const incomeEstimateInput = ref(store.vault.settings.monthlyIncomeEstimate)
const dailyCapInput = ref(store.vault.settings.dailyCapOverride ?? 0)

const sourceBadgeMap: Record<TransactionSource, { label: string; cls: string }> = {
  manual: { label: '手动记账', cls: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300' },
  auto_recurring: { label: '周期自动', cls: 'bg-brand-500/15 text-brand-600 dark:text-brand-400' },
  auto_shortcut: { label: '快捷捕获', cls: 'bg-violet-500/15 text-violet-600 dark:text-violet-400' },
  import_wechat: { label: '微信账单', cls: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400' },
  import_alipay: { label: '支付宝账单', cls: 'bg-sky-500/15 text-sky-600 dark:text-sky-400' },
  import_bank: { label: '银行账单', cls: 'bg-amber-500/15 text-amber-700 dark:text-amber-400' }
}

const filteredTransactions = computed(() =>
  store.vault.transactions.filter((tx) => {
    if (selectedMonth.value && !tx.date.startsWith(selectedMonth.value)) return false
    if (typeFilter.value !== 'all' && tx.type !== typeFilter.value) return false
    if (searchKeyword.value.trim()) {
      const kw = searchKeyword.value.trim().toLowerCase()
      const hit =
        tx.merchant.toLowerCase().includes(kw) ||
        tx.category.toLowerCase().includes(kw) ||
        tx.platform.toLowerCase().includes(kw) ||
        (tx.note || '').toLowerCase().includes(kw)
      if (!hit) return false
    }
    return true
  })
)

const monthStats = computed(() => {
  let income = 0
  let expense = 0
  let debtPay = 0
  for (const tx of filteredTransactions.value) {
    if (tx.type === 'income') income += tx.amount
    else if (tx.type === 'expense') expense += tx.amount
    else debtPay += tx.amount
  }
  return { income, expense, debtPay }
})

const shortcutTemplateUrl = computed(() => {
  const origin = typeof window !== 'undefined' ? `${window.location.origin}${window.location.pathname}` : 'https://你的地址/'
  return `${origin}?rawText=识别的文本`
})

function addRecurringRule() {
  if (!ruleForm.name.trim() || ruleForm.amount <= 0) return
  store.upsertRecurringRule({
    name: ruleForm.name.trim(),
    type: ruleForm.type,
    amount: Number(ruleForm.amount),
    dayOfMonth: Math.min(31, Math.max(1, Number(ruleForm.dayOfMonth) || 1)),
    category: ruleForm.category,
    platform: ruleForm.platform,
    linkedDebtId: ruleForm.type === 'debt_payment' && ruleForm.linkedDebtId ? ruleForm.linkedDebtId : undefined,
    autoApply: ruleForm.autoApply,
    enabled: true,
    note: ruleForm.note.trim() || undefined
  })
  showRuleForm.value = false
  ruleForm.name = ''
  store.showToast('周期自动记账规则已保存', 'success')
}

function toggleRuleEnabled(rule: RecurringRule) {
  store.upsertRecurringRule({ ...rule, enabled: !rule.enabled })
}

function runRuleNow(rule: RecurringRule) {
  store.executeRecurringRule(rule.id)
  store.showToast(`已立即执行「${rule.name}」并加密入账`, 'success')
}

function parseAndOpenQuickAdd() {
  const res = parseQuickText(autoTextSample.value, store.vault.debts)
  if (!res || !res.amount) {
    store.showToast('未识别出有效金额，请检查短信或文本内容', 'warning')
    return
  }
  store.openQuickAdd(res)
  autoTextSample.value = ''
}

async function copyShortcutUrl() {
  try {
    await navigator.clipboard.writeText(shortcutTemplateUrl.value)
    copiedShortcut.value = true
    setTimeout(() => (copiedShortcut.value = false), 2000)
    store.showToast('已复制快捷指令自动记账链接模板', 'success')
  } catch {
    store.showToast('请手动选中上方链接复制', 'info')
  }
}

function addAccount() {
  if (!accForm.name.trim()) return
  store.upsertAccount({
    name: accForm.name.trim(),
    type: accForm.type,
    balance: Number(accForm.balance) || 0,
    tailNumber: accForm.tailNumber.trim() || undefined,
    color: accForm.color
  })
  showAccForm.value = false
  accForm.name = ''
  accForm.balance = 0
  accForm.tailNumber = ''
  store.showToast('平台账户已添加', 'success')
}

function updateAccountBalance(id: string, rawVal: string) {
  const acc = store.vault.accounts.find((a) => a.id === id)
  if (!acc) return
  const num = Number.parseFloat(rawVal)
  if (Number.isFinite(num)) {
    store.upsertAccount({ ...acc, balance: num })
  }
}

function saveBudgetSettings() {
  store.updateSettings({
    monthlyIncomeEstimate: Math.max(0, Number(incomeEstimateInput.value) || 0),
    dailyCapOverride: Number(dailyCapInput.value) > 0 ? Number(dailyCapInput.value) : undefined
  })
  store.showToast('预计月收入与每日消费红线已更新', 'success')
}
</script>

<template>
  <div class="space-y-5">
    <!-- 标题与子导航 -->
    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div>
        <h2 class="text-xl font-bold text-slate-900 dark:text-white">收支流水与自动记账</h2>
        <p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          平时依赖周期规则、快捷指令与账单导入自动入账，零散开支随时手动 3 秒补记
        </p>
      </div>
      <button type="button" class="fin-btn-primary shrink-0" @click="store.openQuickAdd()">
        <Plus class="w-4 h-4" /> 手动记一笔
      </button>
    </div>

    <!-- 子页签 -->
    <div class="inline-flex p-1 rounded-2xl bg-slate-200/70 dark:bg-slate-800/90 gap-1">
      <button
        type="button"
        :class="[
          'px-4 py-2 rounded-xl text-xs font-semibold transition',
          subTab === 'ledger' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm' : 'text-slate-600 dark:text-slate-400'
        ]"
        @click="subTab = 'ledger'"
      >
        收支明细流水
      </button>
      <button
        type="button"
        :class="[
          'px-4 py-2 rounded-xl text-xs font-semibold transition flex items-center gap-1.5',
          subTab === 'automation' ? 'bg-white dark:bg-slate-900 text-brand-600 dark:text-brand-400 shadow-sm' : 'text-slate-600 dark:text-slate-400'
        ]"
        @click="subTab = 'automation'"
      >
        <Zap class="w-3.5 h-3.5" /> 自动记账中心
      </button>
      <button
        type="button"
        :class="[
          'px-4 py-2 rounded-xl text-xs font-semibold transition flex items-center gap-1.5',
          subTab === 'accounts' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm' : 'text-slate-600 dark:text-slate-400'
        ]"
        @click="subTab = 'accounts'"
      >
        <Wallet class="w-3.5 h-3.5" /> 平台账户与红线
      </button>
    </div>

    <!-- ==================== 子页签 1：收支明细流水 ==================== -->
    <template v-if="subTab === 'ledger'">
      <div class="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <div class="fin-card p-4">
          <div class="text-xs text-slate-500">筛选月收入</div>
          <div class="mt-1 text-xl font-bold num text-emerald-600 dark:text-emerald-400">
            {{ formatCurrency(monthStats.income, privacy, true) }}
          </div>
        </div>
        <div class="fin-card p-4">
          <div class="text-xs text-slate-500">筛选月日常消费</div>
          <div class="mt-1 text-xl font-bold num text-amber-600 dark:text-amber-400">
            {{ formatCurrency(monthStats.expense, privacy) }}
          </div>
        </div>
        <div class="fin-card p-4">
          <div class="text-xs text-slate-500">筛选月债务还款</div>
          <div class="mt-1 text-xl font-bold num text-brand-600 dark:text-brand-400">
            {{ formatCurrency(monthStats.debtPay, privacy) }}
          </div>
        </div>
      </div>

      <!-- 筛选栏 -->
      <div class="fin-card p-4 flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
        <div class="flex flex-wrap items-center gap-2">
          <input v-model="selectedMonth" type="month" class="fin-input !w-auto !py-2 text-xs num" />
          <select v-model="typeFilter" class="fin-input !w-auto !py-2 text-xs">
            <option value="all">全部类型</option>
            <option value="expense">日常支出</option>
            <option value="income">收入入账</option>
            <option value="debt_payment">债务还款</option>
          </select>
        </div>
        <div class="relative sm:w-64">
          <Search class="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input v-model="searchKeyword" type="text" placeholder="搜索商户 / 平台 / 分类..." class="fin-input !pl-9 !py-2 text-xs" />
        </div>
      </div>

      <!-- 流水列表 -->
      <div class="fin-card overflow-hidden">
        <div v-if="filteredTransactions.length === 0" class="p-10 text-center text-xs text-slate-400">
          该月份暂无符合条件的流水记录，可点击右上角「手动记一笔」或前往「账单导入」
        </div>
        <div v-else class="divide-y divide-slate-100 dark:divide-slate-800">
          <div
            v-for="tx in filteredTransactions"
            :key="tx.id"
            class="px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition"
          >
            <div class="min-w-0 space-y-0.5">
              <div class="flex items-center gap-2 flex-wrap">
                <span class="text-sm font-semibold text-slate-900 dark:text-white truncate">{{ tx.merchant }}</span>
                <span :class="['px-1.5 py-0.5 rounded-md text-[10px] font-medium', sourceBadgeMap[tx.source].cls]">
                  {{ sourceBadgeMap[tx.source].label }}
                </span>
              </div>
              <div class="text-xs text-slate-500 flex items-center gap-2 flex-wrap">
                <span class="num">{{ tx.date }} {{ tx.time || '' }}</span>
                <span>·</span>
                <span>{{ tx.category }}</span>
                <span>·</span>
                <span>{{ tx.platform }}</span>
              </div>
            </div>

            <div class="flex items-center gap-3 shrink-0">
              <span
                :class="[
                  'text-sm sm:text-base font-bold num',
                  tx.type === 'income'
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : tx.type === 'debt_payment'
                      ? 'text-brand-600 dark:text-brand-400'
                      : 'text-slate-900 dark:text-slate-100'
                ]"
              >
                {{ tx.type === 'income' ? '+' : '-' }}{{ formatCurrency(tx.amount, privacy) }}
              </span>
              <button
                type="button"
                class="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                title="删除流水"
                @click="store.deleteTransaction(tx.id)"
              >
                <Trash2 class="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </template>

    <!-- ==================== 子页签 2：自动记账中心 ==================== -->
    <template v-else-if="subTab === 'automation'">
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <!-- 左侧：周期固定账单自动入账 -->
        <div class="lg:col-span-7 fin-card p-5 space-y-4">
          <div class="flex items-center justify-between gap-2">
            <div>
              <h3 class="text-base font-bold text-slate-900 dark:text-white">周期规则自动记账</h3>
              <p class="text-xs text-slate-500 mt-0.5">发薪日工资、每月房贷/车贷/花呗/房租到期自动入账，告别重复手动记录</p>
            </div>
            <button type="button" class="fin-btn-primary text-xs !py-2" @click="showRuleForm = !showRuleForm">
              <Plus class="w-3.5 h-3.5" /> 新增规则
            </button>
          </div>

          <!-- 新增周期规则表单 -->
          <div v-if="showRuleForm" class="rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 p-4 space-y-3">
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input v-model="ruleForm.name" type="text" placeholder="规则名，如：每月工资 / 房租" class="fin-input text-xs" />
              <select v-model="ruleForm.type" class="fin-input text-xs">
                <option value="income">固定收入</option>
                <option value="debt_payment">固定还债</option>
                <option value="expense">固定日常开支</option>
              </select>
              <input v-model.number="ruleForm.amount" type="number" step="0.01" placeholder="金额 (元)" class="fin-input text-xs num" />
              <input v-model.number="ruleForm.dayOfMonth" type="number" min="1" max="31" placeholder="每月几号触发" class="fin-input text-xs num" />
              <select v-model="ruleForm.category" class="fin-input text-xs">
                <option v-for="c in (ruleForm.type === 'income' ? INCOME_CATEGORIES : ruleForm.type === 'debt_payment' ? ['债务还款'] : EXPENSE_CATEGORIES)" :key="c" :value="c">{{ c }}</option>
              </select>
              <input v-model="ruleForm.platform" type="text" placeholder="平台/银行卡" class="fin-input text-xs" />
            </div>
            <div v-if="ruleForm.type === 'debt_payment'">
              <select v-model="ruleForm.linkedDebtId" class="fin-input text-xs">
                <option value="">关联具体债务（入账时自动扣减剩余本金）</option>
                <option v-for="d in store.vault.debts.filter((x) => x.status === 'active')" :key="d.id" :value="d.id">
                  {{ d.name }}（月供 ¥{{ d.monthlyPayment }}）
                </option>
              </select>
            </div>
            <label class="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
              <input v-model="ruleForm.autoApply" type="checkbox" class="rounded text-brand-600" />
              <span>到期后打开 App 自动静默入账（取消勾选则进入驾驶舱「待确认队列」）</span>
            </label>
            <div class="flex justify-end gap-2">
              <button type="button" class="fin-btn-secondary text-xs !py-1.5" @click="showRuleForm = false">取消</button>
              <button type="button" class="fin-btn-primary text-xs !py-1.5" @click="addRecurringRule">保存规则</button>
            </div>
          </div>

          <!-- 规则列表 -->
          <div class="space-y-2.5">
            <div
              v-for="rule in store.vault.recurringRules"
              :key="rule.id"
              class="p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-3"
            >
              <div class="min-w-0">
                <div class="flex items-center gap-2">
                  <span class="text-sm font-semibold text-slate-900 dark:text-white">{{ rule.name }}</span>
                  <span
                    :class="[
                      'px-1.5 py-0.5 rounded text-[10px] font-semibold',
                      rule.autoApply ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400' : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                    ]"
                  >
                    {{ rule.autoApply ? '全自动入账' : '待确认提醒' }}
                  </span>
                </div>
                <div class="text-xs text-slate-500 mt-0.5 num">
                  每月 {{ rule.dayOfMonth }} 日 · {{ rule.platform }} · {{ formatCurrency(rule.amount, privacy) }}
                  <span v-if="rule.lastExecutedMonth" class="ml-1 text-emerald-600">（{{ rule.lastExecutedMonth }} 已入账）</span>
                </div>
              </div>
              <div class="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  class="p-1.5 rounded-lg text-brand-600 hover:bg-brand-50 dark:hover:bg-brand-950/50"
                  title="立即执行一次"
                  @click="runRuleNow(rule)"
                >
                  <Play class="w-4 h-4" />
                </button>
                <button
                  type="button"
                  :class="[
                    'px-2 py-1 rounded-lg text-[11px] font-medium border',
                    rule.enabled ? 'border-emerald-300 text-emerald-600' : 'border-slate-300 text-slate-400'
                  ]"
                  @click="toggleRuleEnabled(rule)"
                >
                  {{ rule.enabled ? '已启用' : '已暂停' }}
                </button>
                <button
                  type="button"
                  class="p-1.5 rounded-lg text-slate-400 hover:text-rose-500"
                  @click="store.deleteRecurringRule(rule.id)"
                >
                  <Trash2 class="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </div>

        <!-- 右侧：iOS 快捷指令 + 银行短信智能捕获 -->
        <div class="lg:col-span-5 space-y-4">
          <div class="fin-card p-5 space-y-3">
            <div class="flex items-center gap-2">
              <MessageSquareText class="w-4 h-4 text-brand-600 dark:text-brand-400" />
              <h3 class="text-sm font-semibold text-slate-900 dark:text-white">短信 / 通知文本解析</h3>
            </div>
            <p class="text-xs text-slate-500 leading-relaxed">
              平时收到银行动账短信或消费通知，复制后粘贴到这里（或直接在「记一笔」中点读取剪贴板），本地离线瞬间提取金额、平台、商户与债务关联。
            </p>
            <textarea
              v-model="autoTextSample"
              rows="3"
              placeholder="示例：您尾号8821的招商银行卡于12月29日消费人民币68.50元（星巴克咖啡）"
              class="fin-input text-xs"
            ></textarea>
            <button type="button" class="fin-btn-primary w-full text-xs" :disabled="!autoTextSample.trim()" @click="parseAndOpenQuickAdd">
              智能解析并入账
            </button>
          </div>

          <div class="fin-card p-5 space-y-3">
            <div class="flex items-center gap-2">
              <Smartphone class="w-5 h-5 text-emerald-500" />
              <h3 class="text-sm font-bold text-slate-900 dark:text-white">手机付款自动记账（iOS 快捷指令 / Android）</h3>
            </div>
            <p class="text-xs text-slate-500 leading-relaxed">
              iPhone 只需 3 个积木即可实现敲背面自动记账：① 截屏 → ② 从图像提取文本 → ③ URL 编码后打开下方链接（自动离线提取微信/支付宝金额、商户与银行短信）：
            </p>
            <div class="rounded-xl bg-slate-100 dark:bg-slate-800 p-2.5 text-[11px] font-mono text-slate-700 dark:text-slate-300 break-all">
              {{ shortcutTemplateUrl }}
            </div>
            <button type="button" class="fin-btn-secondary w-full text-xs" @click="copyShortcutUrl">
              <Check v-if="copiedShortcut" class="w-3.5 h-3.5 text-emerald-500" />
              <Copy v-else class="w-3.5 h-3.5" />
              {{ copiedShortcut ? '已复制链接模板' : '复制快捷指令 URL 模板' }}
            </button>
          </div>
        </div>
      </div>
    </template>

    <!-- ==================== 子页签 3：平台账户与月度红线 ==================== -->
    <template v-else>
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div class="lg:col-span-7 fin-card p-5 space-y-4">
          <div class="flex items-center justify-between">
            <div>
              <h3 class="text-base font-bold text-slate-900 dark:text-white">个人资金平台账户</h3>
              <p class="text-xs text-slate-500 mt-0.5">记录各银行卡、支付宝、微信可用余额，清楚自己手里有多少还债弹药</p>
            </div>
            <button type="button" class="fin-btn-primary text-xs !py-2" @click="showAccForm = !showAccForm">
              <Plus class="w-3.5 h-3.5" /> 新增账户
            </button>
          </div>

          <div v-if="showAccForm" class="rounded-xl bg-slate-50 dark:bg-slate-800/70 p-4 border border-slate-200 dark:border-slate-700 space-y-3">
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input v-model="accForm.name" type="text" placeholder="账户名，如：建设银行储蓄卡" class="fin-input text-xs" />
              <select v-model="accForm.type" class="fin-input text-xs">
                <option value="bank">银行储蓄卡</option>
                <option value="alipay">支付宝/余额宝</option>
                <option value="wechat">微信零钱</option>
                <option value="cash">现金/其他</option>
              </select>
              <input v-model.number="accForm.balance" type="number" step="0.01" placeholder="当前可用余额 (元)" class="fin-input text-xs num" />
              <input v-model="accForm.tailNumber" type="text" placeholder="卡号尾号（可选，如 8821）" class="fin-input text-xs num" />
            </div>
            <div class="flex justify-end gap-2">
              <button type="button" class="fin-btn-secondary text-xs !py-1.5" @click="showAccForm = false">取消</button>
              <button type="button" class="fin-btn-primary text-xs !py-1.5" @click="addAccount">保存账户</button>
            </div>
          </div>

          <div class="space-y-2.5">
            <div
              v-for="acc in store.vault.accounts"
              :key="acc.id"
              class="p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-3"
            >
              <div class="flex items-center gap-3">
                <div class="w-3 h-9 rounded-full" :style="{ backgroundColor: acc.color }"></div>
                <div>
                  <div class="text-sm font-semibold text-slate-900 dark:text-white">
                    {{ acc.name }}
                    <span v-if="acc.tailNumber" class="text-xs text-slate-400 font-mono ml-1">**** {{ acc.tailNumber }}</span>
                  </div>
                  <div class="text-xs text-slate-500">点击右侧金额可直接校准余额</div>
                </div>
              </div>
              <div class="flex items-center gap-2">
                <input
                  :value="acc.balance"
                  type="number"
                  step="0.01"
                  class="fin-input !w-28 !py-1.5 text-right text-sm font-bold num"
                  @change="updateAccountBalance(acc.id, ($event.target as HTMLInputElement).value)"
                />
                <button type="button" class="p-1.5 text-slate-400 hover:text-rose-500" @click="store.deleteAccount(acc.id)">
                  <Trash2 class="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </div>

        <div class="lg:col-span-5 fin-card p-5 space-y-4">
          <div class="flex items-center gap-2">
            <SlidersHorizontal class="w-5 h-5 text-brand-500" />
            <h3 class="text-base font-bold text-slate-900 dark:text-white">收入预期与防超支红线</h3>
          </div>
          <p class="text-xs text-slate-500 leading-relaxed">
            系统会优先取「当月实际入账收入 / 固定工资规则 / 预计月收入」中的最大值，扣除全部应还债务后自动算出你每天能花多少钱。
          </p>
          <div class="space-y-3">
            <div>
              <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">每月预计基础收入 (元)</label>
              <input v-model.number="incomeEstimateInput" type="number" step="100" class="fin-input num" />
            </div>
            <div>
              <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                自定义每日硬消费上限 (元，填 0 表示由系统动态计算)
              </label>
              <input v-model.number="dailyCapInput" type="number" step="10" class="fin-input num" />
            </div>
            <button type="button" class="fin-btn-primary w-full" @click="saveBudgetSettings">保存红线配置</button>
          </div>
        </div>
      </div>
    </template>
  </div>
</template>
