<script setup lang="ts">
import { computed } from 'vue'
import type { EChartsOption } from 'echarts'
import {
  CheckCircle2,
  ArrowRight,
  Plus,
  Clock,
  Shield,
  Briefcase
} from 'lucide-vue-next'
import { useVaultStore } from '@/stores/vaultStore'
import EChartBox from '@/components/EChartBox.vue'
import { formatCompactCurrency, formatCurrency } from '@/utils/format'
import { getPlatformPreset } from '@/data/platforms'

const store = useVaultStore()
const privacy = computed(() => store.vault.settings.privacyMode)
const isDark = computed(() => store.vault.settings.theme === 'dark')
const h = computed(() => store.health)

const debtPaidProgress = computed(() => {
  if (h.value.totalMonthlyDebtDue <= 0) return 100
  return Math.min(100, Math.round((h.value.paidDebtThisMonth / h.value.totalMonthlyDebtDue) * 100))
})

// 收入构成比例条（应还债 / 日常消费 / 剩余可支配）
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
      formatter: privacy.value ? '{b}: ¥**** ({d}%)' : '{b}: ¥{c} ({d}%)'
    },
    legend: {
      bottom: 0,
      textStyle: { color: isDark.value ? '#a8a29e' : '#57534e', fontSize: 12 }
    },
    series: [
      {
        name: '平台负债',
        type: 'pie',
        radius: ['52%', '74%'],
        center: ['50%', '43%'],
        avoidLabelOverlap: true,
        itemStyle: {
          borderRadius: 6,
          borderColor: isDark.value ? '#191d1b' : '#ffffff',
          borderWidth: 2
        },
        label: { show: false },
        data: data.length > 0 ? data : [{ name: '暂无负债', value: 1, itemStyle: { color: '#1f634a' } }]
      }
    ]
  }
})

const cashflowBarOption = computed<EChartsOption>(() => {
  const textColor = isDark.value ? '#a8a29e' : '#57534e'
  const gridColor = isDark.value ? '#262c29' : '#edeae2'

  return {
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      formatter: (params: unknown) => {
        const list = Array.isArray(params) ? params : [params]
        const item = list[0] as { name: string; value: number }
        if (!item) return ''
        return `${item.name}: ${formatCurrency(item.value, privacy.value)}`
      }
    },
    grid: { top: 20, right: 16, bottom: 28, left: 54 },
    xAxis: {
      type: 'category',
      data: ['预计月收入', '本月应还债', '日常已消费', '自由可支配'],
      axisLabel: { color: textColor, fontSize: 12 },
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
        barWidth: 32,
        itemStyle: { borderRadius: [6, 6, 0, 0] },
        data: [
          { value: h.value.plannedMonthlyIncome, itemStyle: { color: '#1f634a' } },
          { value: h.value.totalMonthlyDebtDue, itemStyle: { color: '#b91c1c' } },
          { value: h.value.dailyExpenseThisMonth, itemStyle: { color: '#b45309' } },
          {
            value: Math.max(0, h.value.remainingDiscretionary),
            itemStyle: { color: h.value.remainingDiscretionary < 0 ? '#b91c1c' : '#44403c' }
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
  store.recordDebtRepayment(debtId, amount, undefined, '总览快速还款打卡')
  store.showToast(`已记录「${name}」还款 ¥${amount.toFixed(2)}`, 'success')
}
</script>

<template>
  <div class="space-y-6">
    <!-- 顶部深松绿质感主资金看板 -->
    <section class="rounded-2xl bg-[#121f1b] text-[#f5f3ee] p-6 sm:p-8 shadow-card relative overflow-hidden">
      <div class="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
        <div class="space-y-3">
          <div class="flex items-center gap-2.5 flex-wrap">
            <span class="text-xs font-medium text-[#9eb0a8]">{{ h.month }} 现金流与防超支红线</span>
            <span
              :class="[
                'px-2.5 py-0.5 rounded-full text-xs font-medium',
                h.riskLevel === 'critical'
                  ? 'bg-rose-500/20 text-rose-200 border border-rose-400/30'
                  : h.riskLevel === 'warning'
                    ? 'bg-amber-500/20 text-amber-200 border border-amber-400/30'
                    : 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/30'
              ]"
            >
              {{ h.riskLabel }}
            </span>
          </div>

          <div class="space-y-1">
            <div class="text-xs text-[#9eb0a8]">
              {{ h.todayRemainingBudget < 0 ? '今日已超出安全消费红线' : '今日剩余安全消费额度' }}
            </div>
            <div
              :class="[
                'text-3xl sm:text-4xl font-semibold tracking-tight num',
                h.todayRemainingBudget < 0 ? 'text-rose-300' : 'text-white'
              ]"
            >
              {{ formatCurrency(h.todayRemainingBudget, privacy) }}
            </div>
          </div>

          <p class="text-sm text-[#c1cdc7]">
            预计月入 <strong class="text-white num">{{ formatCurrency(h.plannedMonthlyIncome, privacy) }}</strong>
            <span class="mx-1.5 opacity-50">·</span>
            本月应还 <strong class="text-white num">{{ formatCurrency(h.totalMonthlyDebtDue, privacy) }}</strong>
            <span class="mx-1.5 opacity-50">·</span>
            自由余额 <strong class="text-white num">{{ formatCurrency(h.freeCashflowBudget, privacy) }}</strong>
            <span class="mx-1.5 opacity-50">·</span>
            偿债比 <strong class="text-white num">{{ h.dtiRatio }}%</strong>
          </p>
        </div>

        <div class="flex items-center gap-3 shrink-0">
          <button
            type="button"
            class="inline-flex items-center gap-2 rounded-xl bg-white text-[#121f1b] hover:bg-[#f0ede5] px-5 py-3 text-sm font-semibold transition shadow-sm"
            @click="store.openQuickAdd()"
          >
            <Plus class="w-4 h-4" /> 记一笔
          </button>
          <button
            type="button"
            class="inline-flex items-center gap-1.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-white px-4 py-3 text-sm font-medium transition"
            @click="store.checkinTodayDiscipline()"
          >
            {{ store.disciplineStats.todayCheckedIn ? '更新今日打卡' : '今日控费打卡' }}
          </button>
        </div>
      </div>

      <!-- 资金分配比例条（一眼看清收入被债务吃掉多少） -->
      <div class="mt-6 pt-5 border-t border-white/10 space-y-2">
        <div class="h-2.5 w-full rounded-full bg-white/10 overflow-hidden flex">
          <div class="h-full bg-rose-400/90 transition-all" :style="{ width: `${cashflowSegments.debtPct}%` }"></div>
          <div class="h-full bg-amber-300/90 transition-all" :style="{ width: `${cashflowSegments.expPct}%` }"></div>
          <div class="h-full bg-emerald-400/90 transition-all" :style="{ width: `${cashflowSegments.freePct}%` }"></div>
        </div>
        <div class="flex flex-wrap items-center justify-between gap-2 text-xs text-[#a8b5af]">
          <div class="flex items-center gap-4 flex-wrap">
            <span class="inline-flex items-center gap-1.5"><i class="w-2 h-2 rounded-full bg-rose-400"></i> 应还债务 {{ cashflowSegments.debtPct }}%</span>
            <span class="inline-flex items-center gap-1.5"><i class="w-2 h-2 rounded-full bg-amber-300"></i> 日常已花 {{ cashflowSegments.expPct }}%</span>
            <span class="inline-flex items-center gap-1.5"><i class="w-2 h-2 rounded-full bg-emerald-400"></i> 自由结余 {{ cashflowSegments.freePct }}%</span>
          </div>
          <span class="num">今日已花 {{ formatCurrency(h.todayExpense, privacy) }} / 日上限 {{ formatCurrency(h.dailySafeLimit, privacy) }}（本月余 {{ h.remainingDaysInMonth }} 天）</span>
        </div>
      </div>
    </section>

    <!-- 待确认自动记账提醒 -->
    <div
      v-if="store.pendingRecurringRules.length > 0"
      class="fin-card px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
    >
      <div class="flex items-center gap-2.5 text-sm">
        <Clock class="w-4 h-4 text-brand-700 dark:text-brand-400 shrink-0" />
        <div>
          <span class="font-semibold text-stone-900 dark:text-white">{{ store.pendingRecurringRules.length }} 笔周期固定账单已到期：</span>
          <span class="text-stone-500">{{ store.pendingRecurringRules.map((r) => `${r.name} (¥${r.amount})`).join('、') }}</span>
        </div>
      </div>
      <button type="button" class="fin-btn-primary text-xs !py-2 shrink-0" @click="confirmAllPendingRecurring">
        一键确认入账
      </button>
    </div>

    <!-- 4 个核心数字卡片 -->
    <div class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
      <div class="fin-card p-5">
        <div class="text-xs font-medium text-stone-500">当前总剩余负债</div>
        <div class="mt-2.5 text-2xl font-semibold num text-stone-900 dark:text-white">
          {{ formatCurrency(h.totalDebt, privacy) }}
        </div>
        <div class="mt-2 flex items-center justify-between text-xs text-stone-500">
          <span>进行中 {{ store.vault.debts.filter((d) => d.status === 'active').length }} 笔</span>
          <span class="num">加权年化 {{ h.weightedApr }}%</span>
        </div>
      </div>

      <div class="fin-card p-5">
        <div class="text-xs font-medium text-stone-500">本月还款进度</div>
        <div class="mt-2.5 text-2xl font-semibold num text-stone-900 dark:text-white">
          {{ formatCurrency(h.paidDebtThisMonth, privacy) }}
        </div>
        <div class="mt-2.5 space-y-1.5">
          <div class="h-1.5 rounded-full bg-[#efeCE4] dark:bg-[#262c29] overflow-hidden">
            <div class="h-full rounded-full bg-brand-600 transition-all" :style="{ width: `${debtPaidProgress}%` }"></div>
          </div>
          <div class="flex justify-between text-xs text-stone-500 num">
            <span>已完成 {{ debtPaidProgress }}%</span>
            <span>待还 {{ formatCurrency(h.remainingDebtDueThisMonth, privacy) }}</span>
          </div>
        </div>
      </div>

      <div class="fin-card p-5">
        <div class="text-xs font-medium text-stone-500">本月剩余生活预算</div>
        <div
          :class="[
            'mt-2.5 text-2xl font-semibold num',
            h.remainingDiscretionary < 0 ? 'text-rose-700 dark:text-rose-400' : 'text-brand-700 dark:text-brand-400'
          ]"
        >
          {{ formatCurrency(h.remainingDiscretionary, privacy) }}
        </div>
        <div class="mt-2 flex items-center justify-between text-xs text-stone-500 num">
          <span>日常已花 {{ formatCurrency(h.dailyExpenseThisMonth, privacy) }}</span>
          <span>日均 ¥{{ privacy ? '***' : h.dailySafeLimit }}</span>
        </div>
      </div>

      <div class="fin-card p-5">
        <div class="text-xs font-medium text-stone-500">职业舒适偿债薪资线</div>
        <div class="mt-2.5 text-2xl font-semibold num text-stone-900 dark:text-white">
          {{ formatCompactCurrency(store.lifePlan.careerReport.comfortSalaryLine, privacy) }}<span class="text-xs font-normal text-stone-400">/月</span>
        </div>
        <button
          type="button"
          class="mt-2 inline-flex items-center gap-1 text-xs font-medium text-brand-700 dark:text-brand-400 hover:underline"
          @click="store.activeTab = 'life'"
        >
          <Briefcase class="w-3.5 h-3.5" />
          {{
            store.lifePlan.careerReport.gapToComfort > 0
              ? `距舒适线还差 ¥${store.lifePlan.careerReport.gapToComfort.toLocaleString('zh-CN')}`
              : '已达舒适偿债薪资线'
          }}
        </button>
      </div>
    </div>

    <!-- 快捷联动条：消费约束 + 人生职业规划 -->
    <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
      <div class="fin-card p-5 flex items-center justify-between gap-4">
        <div class="space-y-1">
          <div class="text-sm font-semibold text-stone-900 dark:text-white">
            消费约束 · 连续达标 {{ store.disciplineStats.currentStreak }} 天
          </div>
          <div class="text-xs text-stone-500">
            冷静箱 {{ store.disciplineStats.activeCoolingCount }} 件 · 累计忍住未买 {{ formatCurrency(store.disciplineStats.totalResistedAmount, privacy) }}
          </div>
        </div>
        <button type="button" class="fin-btn-secondary text-xs !py-2 shrink-0" @click="store.activeTab = 'discipline'">
          <Shield class="w-3.5 h-3.5" /> 冷静箱与隔离
        </button>
      </div>

      <div class="fin-card p-5 flex items-center justify-between gap-4">
        <div class="space-y-1">
          <div class="text-sm font-semibold text-stone-900 dark:text-white">
            {{ store.lifePlan.stage.name }}
          </div>
          <div class="text-xs text-stone-500">
            目标薪资达成后可提前 <strong class="num text-stone-800 dark:text-stone-200">{{ store.lifePlan.careerReport.monthsSavedIfTargetReached }} 个月</strong> 清零负债
          </div>
        </div>
        <button type="button" class="fin-btn-secondary text-xs !py-2 shrink-0" @click="store.activeTab = 'life'">
          职业与人生 <ArrowRight class="w-3.5 h-3.5" />
        </button>
      </div>
    </div>

    <!-- 账本诊断 + 还款日程 -->
    <div class="grid grid-cols-1 xl:grid-cols-12 gap-5">
      <div class="xl:col-span-7 fin-card p-6 space-y-4">
        <div class="flex items-center justify-between">
          <h2 class="text-base font-semibold text-stone-900 dark:text-white">账本诊断与行动建议</h2>
          <span class="text-xs text-stone-400">本地实时核算</span>
        </div>

        <div class="divide-y divide-[#edeae2] dark:divide-[#262c29]">
          <div v-for="adv in h.advices" :key="adv.id" class="py-3.5 first:pt-0 last:pb-0 flex items-start justify-between gap-4">
            <div class="flex items-start gap-3">
              <span
                :class="[
                  'w-2 h-2 rounded-full mt-2 shrink-0',
                  adv.level === 'critical'
                    ? 'bg-rose-600'
                    : adv.level === 'warning'
                      ? 'bg-amber-600'
                      : adv.level === 'success'
                        ? 'bg-brand-600'
                        : 'bg-stone-500'
                ]"
              ></span>
              <div class="space-y-1">
                <div class="text-sm font-semibold text-stone-900 dark:text-white">{{ adv.title }}</div>
                <p class="text-xs text-stone-500 dark:text-stone-400 leading-relaxed">{{ adv.detail }}</p>
              </div>
            </div>
            <button
              v-if="adv.actionTarget"
              type="button"
              class="shrink-0 text-xs font-medium text-brand-700 dark:text-brand-400 hover:underline mt-0.5"
              @click="store.activeTab = adv.actionTarget"
            >
              {{ adv.actionLabel }}
            </button>
          </div>
        </div>
      </div>

      <div class="xl:col-span-5 fin-card p-6 space-y-4">
        <div class="flex items-center justify-between">
          <h2 class="text-base font-semibold text-stone-900 dark:text-white">本月还款日程</h2>
          <button
            type="button"
            class="text-xs font-medium text-brand-700 dark:text-brand-400 hover:underline"
            @click="store.activeTab = 'debts'"
          >
            全部负债
          </button>
        </div>

        <div v-if="h.upcomingDebts.length === 0" class="py-10 text-center text-sm text-stone-400">
          暂无活跃债务记录
        </div>

        <div v-else class="divide-y divide-[#edeae2] dark:divide-[#262c29]">
          <div
            v-for="item in h.upcomingDebts.slice(0, 6)"
            :key="item.debt.id"
            class="py-3.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
          >
            <div class="min-w-0">
              <div class="flex items-center gap-2">
                <span class="text-sm font-medium text-stone-900 dark:text-white truncate">{{ item.debt.name }}</span>
                <span
                  v-if="item.paidThisMonth"
                  class="inline-flex items-center gap-0.5 text-xs text-brand-700 dark:text-brand-400"
                >
                  <CheckCircle2 class="w-3.5 h-3.5" /> 已还
                </span>
                <span
                  v-else-if="item.daysUntilDue <= 3"
                  class="text-xs font-medium text-rose-600 dark:text-rose-400"
                >
                  {{ item.daysUntilDue < 0 ? `逾期 ${Math.abs(item.daysUntilDue)} 天` : item.daysUntilDue === 0 ? '今日到期' : `${item.daysUntilDue} 天后` }}
                </span>
                <span v-else class="text-xs text-stone-400">每月 {{ item.debt.dueDay }} 日</span>
              </div>
              <div class="text-xs text-stone-500 mt-0.5 num">
                {{ item.debt.platform }} · 年化 {{ item.debt.apr }}% · 剩 {{ formatCurrency(item.debt.remainingPrincipal, privacy) }}
              </div>
            </div>

            <div class="text-right shrink-0">
              <div class="text-sm font-semibold num text-stone-900 dark:text-white">
                {{ formatCurrency(item.debt.monthlyPayment, privacy) }}
              </div>
              <button
                v-if="!item.paidThisMonth"
                type="button"
                class="mt-0.5 text-xs font-medium text-brand-700 dark:text-brand-400 hover:underline"
                @click="quickRepay(item.debt.id, item.debt.monthlyPayment, item.debt.name)"
              >
                标记已还
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- 图表 -->
    <div class="grid grid-cols-1 lg:grid-cols-2 gap-5">
      <div class="fin-card p-6">
        <div class="flex items-center justify-between mb-3">
          <h3 class="text-sm font-semibold text-stone-900 dark:text-white">各平台剩余负债占比</h3>
          <span class="text-xs text-stone-400">按剩余本金</span>
        </div>
        <EChartBox :option="debtPieOption" height="250px" />
      </div>

      <div class="fin-card p-6">
        <div class="flex items-center justify-between mb-3">
          <h3 class="text-sm font-semibold text-stone-900 dark:text-white">本月收入与资金流出对比</h3>
          <span class="text-xs text-stone-400">单位：人民币</span>
        </div>
        <EChartBox :option="cashflowBarOption" height="250px" />
      </div>
    </div>
  </div>
</template>
