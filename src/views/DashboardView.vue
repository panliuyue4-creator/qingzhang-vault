<script setup lang="ts">
import { computed, ref } from 'vue'
import type { EChartsOption } from 'echarts'
import {
  CheckCircle2,
  ArrowRight,
  Plus,
  Clock,
  Shield,
  Briefcase,
  ChevronDown,
  ChevronUp,
  Wallet,
  ClipboardPaste
} from 'lucide-vue-next'
import { useVaultStore } from '@/stores/vaultStore'
import { parseQuickText } from '@/engine/billParser'
import EChartBox from '@/components/EChartBox.vue'
import { formatCompactCurrency, formatCurrency } from '@/utils/format'
import { getPlatformPreset } from '@/data/platforms'

const store = useVaultStore()
const privacy = computed(() => store.vault.settings.privacyMode)
const isDark = computed(() => store.vault.settings.theme === 'dark')
const h = computed(() => store.health)

const scheduleFilter = ref<'unpaid' | 'paid'>('unpaid')
const showAllSchedule = ref(false)
const SCHEDULE_PREVIEW_LIMIT = 4

const unpaidSchedule = computed(() => h.value.upcomingDebts.filter((u) => !u.paidThisMonth))
const paidSchedule = computed(() => h.value.upcomingDebts.filter((u) => u.paidThisMonth))
const filteredSchedule = computed(() =>
  scheduleFilter.value === 'unpaid' ? unpaidSchedule.value : paidSchedule.value
)
const visibleSchedule = computed(() =>
  showAllSchedule.value
    ? filteredSchedule.value
    : filteredSchedule.value.slice(0, SCHEDULE_PREVIEW_LIMIT)
)
const hiddenScheduleCount = computed(() =>
  Math.max(0, filteredSchedule.value.length - visibleSchedule.value.length)
)

const debtPaidProgress = computed(() => {
  if (h.value.totalMonthlyDebtDue <= 0) return 100
  return Math.min(100, Math.round((h.value.paidLinkedDebtThisMonth / h.value.totalMonthlyDebtDue) * 100))
})

const cashflowSegments = computed(() => {
  const base = Math.max(h.value.plannedMonthlyIncome, h.value.totalMonthlyDebtDue + h.value.dailyExpenseThisMonth, 1)
  const debtPct = Math.min(100, Math.round((h.value.totalMonthlyDebtDue / base) * 100))
  const expPct = Math.min(100 - debtPct, Math.round((h.value.dailyExpenseThisMonth / base) * 100))
  const freePct = Math.max(0, 100 - debtPct - expPct)
  return { debtPct, expPct, freePct }
})

const debtPieOption = computed<EChartsOption>(() => {
  const active = store.vault.debts.filter((d) => d.status === 'active' && d.remainingPrincipal > 0)
  const byPlatform = new Map<string, { value: number; color: string }>()
  for (const d of active) {
    const preset = getPlatformPreset(d.platform)
    const cur = byPlatform.get(d.platform) ?? { value: 0, color: preset.color }
    cur.value += d.remainingPrincipal
    byPlatform.set(d.platform, cur)
  }
  const data = [...byPlatform.entries()].map(([name, info]) => ({
    name,
    value: Math.round(info.value),
    itemStyle: { color: info.color }
  }))

  return {
    tooltip: {
      trigger: 'item',
      backgroundColor: isDark.value ? '#161b26' : '#ffffff',
      borderColor: isDark.value ? 'rgba(255,255,255,0.1)' : '#e2e8f0',
      textStyle: { color: isDark.value ? '#f8fafc' : '#0f172a', fontSize: 12 },
      formatter: privacy.value ? '{b}: ¥**** ({d}%)' : '{b}: ¥{c} ({d}%)'
    },
    legend: {
      bottom: 4,
      left: 'center',
      itemWidth: 10,
      itemHeight: 10,
      itemGap: 10,
      textStyle: { color: isDark.value ? '#94a3b8' : '#475569', fontSize: 11 }
    },
    series: [
      {
        name: '平台负债',
        type: 'pie',
        radius: ['40%', '58%'],
        center: ['50%', '34%'],
        avoidLabelOverlap: true,
        itemStyle: {
          borderRadius: 6,
          borderColor: isDark.value ? '#11151e' : '#ffffff',
          borderWidth: 2
        },
        label: { show: false },
        data: data.length > 0 ? data : [{ name: '暂无负债', value: 1, itemStyle: { color: '#10b981' } }]
      }
    ]
  }
})

const cashflowBarOption = computed<EChartsOption>(() => {
  const textColor = isDark.value ? '#94a3b8' : '#475569'
  const gridColor = isDark.value ? 'rgba(255,255,255,0.06)' : '#f1f5f9'

  return {
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      backgroundColor: isDark.value ? '#161b26' : '#ffffff',
      borderColor: isDark.value ? 'rgba(255,255,255,0.1)' : '#e2e8f0',
      textStyle: { color: isDark.value ? '#f8fafc' : '#0f172a', fontSize: 12 },
      formatter: (params: unknown) => {
        const list = Array.isArray(params) ? params : [params]
        const item = list[0] as { name: string; value: number }
        if (!item) return ''
        return `${item.name}: ${formatCurrency(item.value, privacy.value)}`
      }
    },
    grid: { top: 18, right: 12, bottom: 26, left: 48 },
    xAxis: {
      type: 'category',
      data: ['预计月入', '本月应还', '日常消费', '自由结余'],
      axisLabel: { color: textColor, fontSize: 11 },
      axisLine: { lineStyle: { color: gridColor } }
    },
    yAxis: {
      type: 'value',
      axisLabel: {
        color: textColor,
        fontSize: 11,
        formatter: (v: number) => (privacy.value ? '***' : v >= 1000 ? `${v / 1000}k` : `${v}`)
      },
      splitLine: { lineStyle: { color: gridColor } }
    },
    series: [
      {
        type: 'bar',
        barWidth: 26,
        itemStyle: { borderRadius: [6, 6, 0, 0] },
        data: [
          { value: h.value.plannedMonthlyIncome, itemStyle: { color: '#10b981' } },
          { value: h.value.totalMonthlyDebtDue, itemStyle: { color: '#f43f5e' } },
          { value: h.value.dailyExpenseThisMonth, itemStyle: { color: '#f59e0b' } },
          {
            value: Math.max(0, h.value.remainingDiscretionary),
            itemStyle: { color: h.value.remainingDiscretionary < 0 ? '#f43f5e' : '#3b82f6' }
          }
        ]
      }
    ]
  }
})

function confirmAllPendingRecurring() {
  const list = [...store.pendingRecurringRules]
  for (const r of list) {
    store.executeRecurringRule(r.id)
  }
  store.showToast(`已入账 ${list.length} 笔到期固定账单`, 'success')
}

function quickRepay(debtId: string, amount: number, name: string) {
  if (!confirm(`确认将「${name}」标记为已还 ¥${amount.toFixed(2)} 吗？\n（如误点可在「收支」中删除该条流水自动恢复）`)) {
    return
  }
  store.recordDebtRepayment(debtId, amount, undefined, '总览快速还款打卡')
  store.showToast(`已记录「${name}」还款 ¥${amount.toFixed(2)}`, 'success')
}

async function quickPasteFromClipboard() {
  try {
    const text = await navigator.clipboard.readText()
    if (!text || !text.trim()) {
      store.showToast('剪贴板为空，可先在支付成功页敲背面两下截屏识别', 'info')
      store.openQuickAdd()
      return
    }
    const parsed = parseQuickText(text, store.vault.debts)
    if (!parsed || !parsed.amount) {
      store.showToast('未从剪贴板识别出金额，已为你打开记账页', 'warning')
      store.openQuickAdd()
      return
    }
    store.openQuickAdd({ ...parsed, source: 'auto_shortcut' })
    store.showToast(`已自动识别：${parsed.merchant || parsed.category} ¥${parsed.amount}`, 'success')
  } catch {
    store.showToast('请点击「记一笔」内的读取剪贴板完成粘贴', 'info')
    store.openQuickAdd()
  }
}
</script>

<template>
  <div class="space-y-4 sm:space-y-5">
    <!-- 黑曜石主资金红线面板 -->
    <section class="rounded-2xl bg-gradient-to-b from-[#161c2a] to-[#0f131c] border border-white/[0.1] text-white p-5 sm:p-7 shadow-glow">
      <div class="flex flex-col lg:flex-row lg:items-end justify-between gap-5">
        <div class="space-y-2.5">
          <div class="flex items-center gap-2 flex-wrap">
            <span class="text-xs font-mono text-slate-400">{{ h.month }} · CASHFLOW</span>
            <span
              :class="[
                'px-2.5 py-0.5 rounded-full text-[11px] font-semibold border',
                h.riskLevel === 'critical'
                  ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                  : h.riskLevel === 'warning'
                    ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                    : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
              ]"
            >
              {{ h.riskLabel }}
            </span>
          </div>

          <div>
            <div class="text-xs text-slate-400">
              {{ h.todayRemainingBudget < 0 ? '今日已超出安全消费红线' : '今日剩余安全消费额度' }}
            </div>
            <div
              :class="[
                'text-3xl sm:text-4xl font-bold tracking-tight num mt-0.5',
                h.todayRemainingBudget < 0 ? 'text-rose-400' : 'text-white'
              ]"
            >
              {{ formatCurrency(h.todayRemainingBudget, privacy) }}
            </div>
          </div>

          <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400">
            <span>月入 <strong class="text-slate-100 num">{{ formatCurrency(h.plannedMonthlyIncome, privacy) }}</strong></span>
            <span>应还 <strong class="text-rose-300 num">{{ formatCurrency(h.totalMonthlyDebtDue, privacy) }}</strong></span>
            <span>自由 <strong class="text-emerald-300 num">{{ formatCurrency(h.freeCashflowBudget, privacy) }}</strong></span>
            <span>偿债比 <strong class="text-white num">{{ h.dtiRatio }}%</strong></span>
          </div>

          <button
            type="button"
            class="inline-flex flex-wrap items-center gap-x-2.5 gap-y-1 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.09] px-3 py-1.5 text-[11px] text-slate-300 transition text-left"
            @click="store.activeTab = 'cashflow'"
          >
            <span class="inline-flex items-center gap-1 text-slate-400">
              <Wallet class="w-3.5 h-3.5 text-brand-400" />
              实时可用余额
            </span>
            <strong :class="['num font-semibold', h.currentCashBalance < 0 ? 'text-rose-300' : 'text-white']">
              {{ formatCurrency(h.currentCashBalance, privacy) }}
            </strong>
            <span class="text-slate-500">·</span>
            <span :class="['num font-medium', h.cashCoverageGap < 0 ? 'text-rose-300' : 'text-emerald-300']">
              {{
                h.cashCoverageGap < 0
                  ? `待还资金缺口 ${formatCurrency(Math.abs(h.cashCoverageGap), privacy)}`
                  : `覆盖待还后余 ${formatCurrency(h.cashCoverageGap, privacy)}`
              }}
            </span>
          </button>
        </div>

        <div class="grid grid-cols-2 sm:flex items-center gap-2 shrink-0">
          <button
            type="button"
            class="inline-flex items-center justify-center gap-1.5 rounded-xl bg-white hover:bg-slate-200 text-[#090b10] px-3.5 py-2.5 text-sm font-semibold transition whitespace-nowrap"
            @click="store.openQuickAdd()"
          >
            <Plus class="w-4 h-4 shrink-0" /> 记一笔
          </button>
          <button
            type="button"
            class="inline-flex items-center justify-center gap-1.5 rounded-xl bg-brand-500/20 hover:bg-brand-500/30 border border-brand-400/35 text-brand-200 px-3.5 py-2.5 text-sm font-semibold transition whitespace-nowrap"
            @click="quickPasteFromClipboard"
          >
            <ClipboardPaste class="w-4 h-4 shrink-0" /> 剪贴板速记
          </button>
          <button
            type="button"
            class="col-span-2 sm:col-span-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] border border-white/[0.12] text-white px-3.5 py-2.5 text-sm font-medium transition whitespace-nowrap"
            @click="store.checkinTodayDiscipline()"
          >
            {{ store.disciplineStats.todayCheckedIn ? '更新控费打卡' : '今日控费打卡' }}
          </button>
        </div>
      </div>

      <!-- 资金构成比例条 -->
      <div class="mt-5 pt-4 border-t border-white/[0.08] space-y-2">
        <div class="h-2 w-full rounded-full bg-white/[0.08] overflow-hidden flex">
          <div class="h-full bg-rose-500 transition-all" :style="{ width: `${cashflowSegments.debtPct}%` }"></div>
          <div class="h-full bg-amber-400 transition-all" :style="{ width: `${cashflowSegments.expPct}%` }"></div>
          <div class="h-full bg-emerald-400 transition-all" :style="{ width: `${cashflowSegments.freePct}%` }"></div>
        </div>
        <div class="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
          <div class="flex items-center gap-3.5">
            <span class="inline-flex items-center gap-1"><i class="w-2 h-2 rounded-full bg-rose-500"></i> 债务 {{ cashflowSegments.debtPct }}%</span>
            <span class="inline-flex items-center gap-1"><i class="w-2 h-2 rounded-full bg-amber-400"></i> 消费 {{ cashflowSegments.expPct }}%</span>
            <span class="inline-flex items-center gap-1"><i class="w-2 h-2 rounded-full bg-emerald-400"></i> 结余 {{ cashflowSegments.freePct }}%</span>
          </div>
          <span class="num">今日 {{ formatCurrency(h.todayExpense, privacy) }} / 限额 {{ formatCurrency(h.dailySafeLimit, privacy) }}</span>
        </div>
      </div>
    </section>

    <!-- 待确认周期账单 -->
    <div
      v-if="store.pendingRecurringRules.length > 0"
      class="fin-card px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-brand-500/30"
    >
      <div class="flex items-center gap-2.5 text-xs sm:text-sm">
        <Clock class="w-4 h-4 text-brand-400 shrink-0" />
        <div>
          <span class="font-semibold text-slate-900 dark:text-white">{{ store.pendingRecurringRules.length }} 笔到期账单待入账：</span>
          <span class="text-slate-400">{{ store.pendingRecurringRules.map((r) => `${r.name} (¥${r.amount})`).join('、') }}</span>
        </div>
      </div>
      <button type="button" class="fin-btn-primary text-xs !py-2 shrink-0" @click="confirmAllPendingRecurring">
        一键确认入账
      </button>
    </div>

    <!-- 手机端 2x2 精致宫格 / 桌面端 4 列指标卡 -->
    <div class="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
      <div class="fin-card p-4 sm:p-5">
        <div class="text-[11px] sm:text-xs text-slate-400">总剩余负债</div>
        <div class="mt-1.5 text-lg sm:text-2xl font-bold num text-slate-900 dark:text-white truncate">
          {{ formatCurrency(h.totalDebt, privacy) }}
        </div>
        <div class="mt-1.5 text-[11px] text-slate-500 flex items-center justify-between">
          <span>{{ store.vault.debts.filter((d) => d.status === 'active').length }} 笔</span>
          <span class="num">年化 {{ h.weightedApr }}%</span>
        </div>
      </div>

      <div class="fin-card p-4 sm:p-5">
        <div class="text-[11px] sm:text-xs text-slate-400">本月台账已还</div>
        <div class="mt-1.5 text-lg sm:text-2xl font-bold num text-slate-900 dark:text-white truncate">
          {{ formatCurrency(h.paidLinkedDebtThisMonth, privacy) }}
        </div>
        <div class="mt-2 space-y-1">
          <div class="h-1.5 rounded-full bg-slate-200 dark:bg-white/[0.08] overflow-hidden">
            <div class="h-full rounded-full bg-brand-500 transition-all" :style="{ width: `${debtPaidProgress}%` }"></div>
          </div>
          <div class="flex justify-between text-[10px] sm:text-[11px] text-slate-500 num">
            <span>{{ debtPaidProgress }}%</span>
            <span>待 {{ formatCompactCurrency(h.remainingDebtDueThisMonth, privacy) }}</span>
          </div>
          <div v-if="h.extraDebtPaidThisMonth > 0" class="text-[10px] text-slate-400 num truncate">
            另有台账外还债 {{ formatCompactCurrency(h.extraDebtPaidThisMonth, privacy) }}
          </div>
        </div>
      </div>

      <div class="fin-card p-4 sm:p-5">
        <div class="text-[11px] sm:text-xs text-slate-400">本月剩余预算</div>
        <div
          :class="[
            'mt-1.5 text-lg sm:text-2xl font-bold num truncate',
            h.remainingDiscretionary < 0 ? 'text-rose-500 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'
          ]"
        >
          {{ formatCurrency(h.remainingDiscretionary, privacy) }}
        </div>
        <div class="mt-1.5 text-[11px] text-slate-500 num truncate">
          已花 {{ formatCompactCurrency(h.dailyExpenseThisMonth, privacy) }} · 日¥{{ privacy ? '***' : h.dailySafeLimit }}
        </div>
      </div>

      <div class="fin-card p-4 sm:p-5">
        <div class="text-[11px] sm:text-xs text-slate-400">职业舒适薪资线</div>
        <div class="mt-1.5 text-lg sm:text-2xl font-bold num text-slate-900 dark:text-white truncate">
          {{ formatCompactCurrency(store.lifePlan.careerReport.comfortSalaryLine, privacy) }}<span class="text-[11px] font-normal text-slate-500">/月</span>
        </div>
        <button
          type="button"
          class="mt-1.5 inline-flex items-center gap-1 text-[11px] font-medium text-brand-500 dark:text-brand-400 hover:underline truncate max-w-full"
          @click="store.activeTab = 'life'"
        >
          <Briefcase class="w-3 h-3 shrink-0" />
          <span class="truncate">
            {{
              store.lifePlan.careerReport.gapToComfort > 0
                ? `差 ¥${store.lifePlan.careerReport.gapToComfort.toLocaleString('zh-CN')}`
                : '已达舒适线'
            }}
          </span>
        </button>
      </div>
    </div>

    <!-- 快捷联动条 -->
    <div class="grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-4">
      <div class="fin-card p-4 flex items-center justify-between gap-3">
        <div class="space-y-0.5 min-w-0">
          <div class="text-sm font-semibold text-slate-900 dark:text-white">
            消费约束 · 连续 {{ store.disciplineStats.currentStreak }} 天
          </div>
          <div class="text-xs text-slate-400 truncate">
            冷静箱 {{ store.disciplineStats.activeCoolingCount }} 件 · 忍住未买 {{ formatCurrency(store.disciplineStats.totalResistedAmount, privacy) }}
          </div>
        </div>
        <button type="button" class="fin-btn-secondary text-xs !py-2 !px-3 shrink-0" @click="store.activeTab = 'discipline'">
          <Shield class="w-3.5 h-3.5 text-brand-400" /> 冷静箱
        </button>
      </div>

      <div class="fin-card p-4 flex items-center justify-between gap-3">
        <div class="space-y-0.5 min-w-0">
          <div class="text-sm font-semibold text-slate-900 dark:text-white truncate">
            {{ store.lifePlan.stage.name }}
          </div>
          <div class="text-xs text-slate-400 truncate">
            目标薪资达成后可提前 <strong class="text-emerald-400 num">{{ store.lifePlan.careerReport.monthsSavedIfTargetReached }} 月</strong> 上岸
          </div>
        </div>
        <button type="button" class="fin-btn-secondary text-xs !py-2 !px-3 shrink-0" @click="store.activeTab = 'life'">
          职业规划 <ArrowRight class="w-3.5 h-3.5" />
        </button>
      </div>
    </div>

    <!-- 账本诊断 + 还款日程 -->
    <div class="grid grid-cols-1 xl:grid-cols-12 gap-4 sm:gap-5">
      <div class="xl:col-span-7 fin-card p-5 space-y-3.5">
        <div class="flex items-center justify-between">
          <h2 class="text-sm sm:text-base font-semibold text-slate-900 dark:text-white">账本诊断与行动提示</h2>
          <span class="text-[11px] font-mono text-slate-500">LIVE AUDIT</span>
        </div>

        <div class="divide-y divide-slate-100 dark:divide-white/[0.06]">
          <div v-for="adv in h.advices" :key="adv.id" class="py-3 first:pt-0 last:pb-0 flex items-start justify-between gap-3">
            <div class="flex items-start gap-2.5">
              <span
                :class="[
                  'w-2 h-2 rounded-full mt-1.5 shrink-0',
                  adv.level === 'critical'
                    ? 'bg-rose-500'
                    : adv.level === 'warning'
                      ? 'bg-amber-400'
                      : adv.level === 'success'
                        ? 'bg-emerald-400'
                        : 'bg-brand-400'
                ]"
              ></span>
              <div class="space-y-0.5">
                <div class="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white">{{ adv.title }}</div>
                <p class="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">{{ adv.detail }}</p>
              </div>
            </div>
            <button
              v-if="adv.actionTarget"
              type="button"
              class="shrink-0 text-xs font-medium text-brand-500 dark:text-brand-400 hover:underline mt-0.5"
              @click="store.activeTab = adv.actionTarget"
            >
              {{ adv.actionLabel }}
            </button>
          </div>
        </div>
      </div>

      <div class="xl:col-span-5 fin-card p-5 space-y-3.5">
        <div class="flex items-center justify-between gap-2">
          <h2 class="text-sm sm:text-base font-semibold text-slate-900 dark:text-white">本月还款日程</h2>
          <div class="flex items-center gap-2">
            <div class="inline-flex p-0.5 rounded-lg bg-slate-100 dark:bg-white/[0.06] text-[11px]">
              <button
                type="button"
                :class="[
                  'px-2 py-0.5 rounded-md font-medium transition whitespace-nowrap',
                  scheduleFilter === 'unpaid'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-500 dark:text-slate-400'
                ]"
                @click="scheduleFilter = 'unpaid'; showAllSchedule = false"
              >
                待还 {{ unpaidSchedule.length }}
              </button>
              <button
                type="button"
                :class="[
                  'px-2 py-0.5 rounded-md font-medium transition whitespace-nowrap',
                  scheduleFilter === 'paid'
                    ? 'bg-white dark:bg-slate-800 text-emerald-600 dark:text-emerald-400 shadow-sm'
                    : 'text-slate-500 dark:text-slate-400'
                ]"
                @click="scheduleFilter = 'paid'; showAllSchedule = false"
              >
                已还 {{ paidSchedule.length }}
              </button>
            </div>
            <button
              type="button"
              class="text-xs font-medium text-brand-500 dark:text-brand-400 hover:underline whitespace-nowrap"
              @click="store.debtsSubTab = 'monthly'; store.activeTab = 'debts'"
            >
              按月总表
            </button>
          </div>
        </div>

        <div v-if="h.upcomingDebts.length === 0" class="py-8 text-center text-xs text-slate-500">
          暂无活跃债务记录
        </div>

        <div v-else-if="filteredSchedule.length === 0" class="py-7 text-center text-xs text-slate-500">
          {{ scheduleFilter === 'unpaid' ? '太棒了，本月台账账单已全部还清！' : '本月暂未标记已还账单' }}
        </div>

        <div v-else class="space-y-2.5">
          <div class="divide-y divide-slate-100 dark:divide-white/[0.06]">
            <div
              v-for="item in visibleSchedule"
              :key="item.debt.id"
              class="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
            >
              <div class="min-w-0">
                <div class="flex items-center gap-1.5 flex-wrap">
                  <span class="text-xs sm:text-sm font-medium text-slate-900 dark:text-white truncate">{{ item.debt.name }}</span>
                  <span class="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-white/[0.07] text-[10px] font-medium text-slate-600 dark:text-slate-300 num shrink-0">
                    {{ item.nextDueDateLabel }}
                  </span>
                  <span v-if="item.paidThisMonth" class="inline-flex items-center gap-0.5 text-[11px] text-emerald-500 dark:text-emerald-400 shrink-0">
                    <CheckCircle2 class="w-3 h-3" /> 已还
                  </span>
                  <span v-else-if="item.daysUntilDue < 0" class="text-[11px] font-medium text-rose-500 dark:text-rose-400 shrink-0">
                    逾期 {{ Math.abs(item.daysUntilDue) }} 天
                  </span>
                  <span v-else-if="item.daysUntilDue <= 3" class="text-[11px] font-medium text-amber-500 dark:text-amber-400 shrink-0">
                    {{ item.daysUntilDue === 0 ? '今日到期' : `${item.daysUntilDue} 天后` }}
                  </span>
                  <span v-else class="text-[11px] text-slate-500 shrink-0 num">
                    {{ item.daysUntilDue }} 天后
                  </span>
                </div>
                <div class="text-[11px] text-slate-500 mt-0.5 num truncate">
                  {{ item.debt.platform }} · 年化 {{ item.debt.apr }}% · 剩 {{ formatCurrency(item.debt.remainingPrincipal, privacy) }}
                </div>
              </div>

              <div class="text-right shrink-0">
                <div class="text-xs sm:text-sm font-semibold num text-slate-900 dark:text-white">
                  {{ formatCurrency(item.debt.monthlyPayment, privacy) }}
                </div>
                <button
                  v-if="!item.paidThisMonth"
                  type="button"
                  class="mt-0.5 text-[11px] font-medium text-brand-500 dark:text-brand-400 hover:underline"
                  @click="quickRepay(item.debt.id, item.debt.monthlyPayment, item.debt.name)"
                >
                  标记已还
                </button>
              </div>
            </div>
          </div>

          <button
            v-if="filteredSchedule.length > SCHEDULE_PREVIEW_LIMIT"
            type="button"
            class="w-full py-2 rounded-xl bg-slate-100/80 dark:bg-white/[0.04] hover:bg-slate-200/70 dark:hover:bg-white/[0.08] text-xs font-medium text-slate-600 dark:text-slate-300 inline-flex items-center justify-center gap-1 transition"
            @click="showAllSchedule = !showAllSchedule"
          >
            <template v-if="!showAllSchedule">
              展开剩余 {{ hiddenScheduleCount }} 笔账单 <ChevronDown class="w-3.5 h-3.5" />
            </template>
            <template v-else>
              收起部分账单 <ChevronUp class="w-3.5 h-3.5" />
            </template>
          </button>
        </div>
      </div>
    </div>

    <!-- 双图表 -->
    <div class="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5">
      <div class="fin-card p-5">
        <div class="flex items-center justify-between mb-2">
          <h3 class="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white">各平台剩余负债占比</h3>
          <span class="text-[11px] text-slate-500">按剩余本金</span>
        </div>
        <EChartBox :option="debtPieOption" height="300px" />
      </div>

      <div class="fin-card p-5">
        <div class="flex items-center justify-between mb-2">
          <h3 class="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white">本月收入与资金流出对比</h3>
          <span class="text-[11px] text-slate-500">单位：人民币</span>
        </div>
        <EChartBox :option="cashflowBarOption" height="240px" />
      </div>
    </div>
  </div>
</template>
