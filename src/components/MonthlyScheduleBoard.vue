<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { EChartsOption } from 'echarts'
import {
  CalendarRange,
  ChevronDown,
  ChevronUp,
  CheckCircle2,
  AlertCircle,
  TrendingDown,
  Layers
} from 'lucide-vue-next'
import { useVaultStore } from '@/stores/vaultStore'
import { buildMonthlyRepaymentSchedule } from '@/engine/financeCalc'
import EChartBox from '@/components/EChartBox.vue'
import { formatCompactCurrency, formatCurrency } from '@/utils/format'

const store = useVaultStore()
const privacy = computed(() => store.vault.settings.privacyMode)
const isDark = computed(() => store.vault.settings.theme === 'dark')

const selectedDebtId = ref<string>('all')
const expandedMonths = ref<Set<string>>(new Set())

const schedule = computed(() => buildMonthlyRepaymentSchedule(store.vault))

const activeDebtOptions = computed(() =>
  store.vault.debts
    .filter((d) => d.status === 'active' && d.remainingPrincipal > 0.01)
    .sort((a, b) => a.dueDay - b.dueDay)
)

const filteredMonths = computed(() => {
  if (selectedDebtId.value === 'all') return schedule.value.months
  const result = []
  let prevTotal: number | null = null
  for (const m of schedule.value.months) {
    const items = m.items.filter((i) => i.debtId === selectedDebtId.value)
    if (items.length === 0) continue
    const totalAmount = Math.round(items.reduce((s, i) => s + i.amount, 0) * 100) / 100
    const diffFromPrevMonth = prevTotal === null ? 0 : Math.round((totalAmount - prevTotal) * 100) / 100
    prevTotal = totalAmount
    result.push({
      ...m,
      items,
      debtCount: items.length,
      totalAmount,
      diffFromPrevMonth,
      paidOffNames: items.filter((i) => i.isFinalMonth).map((i) => i.name),
      remainingMonthsToAllClear: items[0]?.remainingMonths ?? 0
    })
  }
  return result
})

// 默认自动展开最近 2 个月，既直观又不显得拉得太长
watch(
  filteredMonths,
  (list) => {
    if (list.length === 0) return
    const next = new Set<string>()
    for (const m of list.slice(0, 2)) {
      next.add(m.monthKey)
    }
    expandedMonths.value = next
  },
  { immediate: true }
)

const allExpanded = computed(
  () => filteredMonths.value.length > 0 && expandedMonths.value.size >= filteredMonths.value.length
)

function toggleMonth(key: string) {
  const next = new Set(expandedMonths.value)
  if (next.has(key)) next.delete(key)
  else next.add(key)
  expandedMonths.value = next
}

function toggleExpandAll() {
  if (allExpanded.value) {
    const next = new Set<string>()
    for (const m of filteredMonths.value.slice(0, 2)) next.add(m.monthKey)
    expandedMonths.value = next
  } else {
    expandedMonths.value = new Set(filteredMonths.value.map((m) => m.monthKey))
  }
}

const firstMonth = computed(() => filteredMonths.value[0] ?? null)

const totalInterestOnlyPrincipal = computed(() =>
  Math.round(schedule.value.interestOnlyDebts.reduce((s, d) => s + d.remainingPrincipal, 0) * 100) / 100
)

const stepChartOption = computed<EChartsOption>(() => {
  const list = filteredMonths.value.slice(0, 24)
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
        const arr = Array.isArray(params) ? params : [params]
        const p = arr[0] as { dataIndex?: number }
        const m = p?.dataIndex !== undefined ? list[p.dataIndex] : undefined
        if (!m) return ''
        const paidNote = m.paidOffNames.length > 0 ? `<br/>结清：${m.paidOffNames.join('、')}` : ''
        return `${m.monthLabel}（${m.debtCount}家）<br/>共还：<strong>${formatCurrency(m.totalAmount, privacy.value)}</strong>${paidNote}`
      }
    },
    grid: { top: 14, right: 10, bottom: 24, left: 46 },
    xAxis: {
      type: 'category',
      data: list.map((m) => m.monthKey.slice(2)),
      axisLabel: { color: textColor, fontSize: 10 },
      axisLine: { lineStyle: { color: gridColor } }
    },
    yAxis: {
      type: 'value',
      axisLabel: {
        color: textColor,
        fontSize: 10,
        formatter: (v: number) => (privacy.value ? '***' : v >= 1000 ? `${(v / 1000).toFixed(1)}k` : `${v}`)
      },
      splitLine: { lineStyle: { color: gridColor } }
    },
    series: [
      {
        type: 'bar',
        barMaxWidth: 22,
        itemStyle: { borderRadius: [5, 5, 0, 0] },
        data: list.map((m) => ({
          value: m.totalAmount,
          itemStyle: {
            color: m.paidOffNames.length > 0 ? '#10b981' : '#3b82f6'
          }
        }))
      }
    ]
  }
})
</script>

<template>
  <div class="space-y-4">
    <div v-if="schedule.months.length === 0" class="fin-card p-10 text-center text-xs text-slate-400">
      当前没有活跃负债，暂无月度还款计划。
    </div>

    <template v-else>
      <!-- 顶部 3 格核心汇总 -->
      <div class="grid grid-cols-2 lg:grid-cols-3 gap-3">
        <div class="fin-card p-4">
          <div class="text-[11px] sm:text-xs text-slate-500">
            {{ selectedDebtId === 'all' ? '分期全部清零还需' : '该笔债务还需' }}
          </div>
          <div class="mt-1 text-lg sm:text-2xl font-bold num text-slate-900 dark:text-white">
            <template v-if="selectedDebtId === 'all'">
              {{ schedule.totalMonthsToClear > 0 ? `${schedule.totalMonthsToClear} 个月` : '仅付息' }}
            </template>
            <template v-else>
              {{ firstMonth && firstMonth.remainingMonthsToAllClear > 0 ? `${firstMonth.remainingMonthsToAllClear} 个月` : '先息后本' }}
            </template>
          </div>
          <div class="mt-1 text-[11px] text-slate-500 truncate">
            {{ selectedDebtId === 'all' ? `预计 ${schedule.clearMonthLabel} 结清` : `共 ${filteredMonths.length} 期展示` }}
          </div>
        </div>

        <div class="fin-card p-4">
          <div class="text-[11px] sm:text-xs text-slate-500">
            {{ firstMonth ? `${firstMonth.monthLabel} 合计应还` : '最近一月合计' }}
          </div>
          <div class="mt-1 text-lg sm:text-2xl font-bold num text-rose-600 dark:text-rose-400 truncate">
            {{ firstMonth ? formatCurrency(firstMonth.totalAmount, privacy) : '¥0.00' }}
          </div>
          <div class="mt-1 text-[11px] text-slate-500">
            {{ firstMonth ? `涉及 ${firstMonth.debtCount} 家平台` : '-' }}
          </div>
        </div>

        <div class="col-span-2 lg:col-span-1 fin-card p-4">
          <div class="text-[11px] sm:text-xs text-slate-500">
            {{ schedule.interestOnlyDebts.length > 0 ? '先息后本 / 仅付息本金' : '未来总计展示月份' }}
          </div>
          <div class="mt-1 text-lg sm:text-2xl font-bold num text-amber-600 dark:text-amber-400 truncate">
            <template v-if="schedule.interestOnlyDebts.length > 0">
              {{ formatCurrency(totalInterestOnlyPrincipal, privacy) }}
            </template>
            <template v-else>
              {{ filteredMonths.length }} 个月
            </template>
          </div>
          <div class="mt-1 text-[11px] text-slate-500 truncate">
            <template v-if="schedule.interestOnlyDebts.length > 0">
              {{ schedule.interestOnlyDebts.map((d) => d.name).join('、') }}（需另筹本金）
            </template>
            <template v-else>
              按还款日 1~31 日逐笔汇总
            </template>
          </div>
        </div>
      </div>

      <!-- 逐月月供下降阶梯图 -->
      <div class="fin-card p-4 sm:p-5">
        <div class="flex items-center justify-between gap-2 mb-1">
          <div class="flex items-center gap-1.5">
            <CalendarRange class="w-4 h-4 text-brand-500" />
            <h3 class="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white">逐月还款总额走势</h3>
          </div>
          <span class="text-[10px] sm:text-[11px] text-slate-400">绿色柱 = 当月有平台结清</span>
        </div>
        <EChartBox :option="stepChartOption" height="190px" />
      </div>

      <!-- 筛选与展开控制栏 -->
      <div class="flex flex-wrap items-center justify-between gap-2.5">
        <div class="flex items-center gap-2 min-w-0 flex-1 sm:flex-initial">
          <Layers class="w-4 h-4 text-slate-400 shrink-0" />
          <select v-model="selectedDebtId" class="fin-input !py-2 !w-full sm:!w-56 text-xs">
            <option value="all">全部负债汇总（按月看所有平台）</option>
            <option v-for="d in activeDebtOptions" :key="d.id" :value="d.id">
              仅看：{{ d.name }}（每月 {{ d.dueDay }} 日）
            </option>
          </select>
        </div>

        <button
          type="button"
          class="fin-btn-secondary text-xs !py-2 !px-3 shrink-0 whitespace-nowrap"
          @click="toggleExpandAll"
        >
          {{ allExpanded ? '仅展开近 2 个月' : `展开全部 ${filteredMonths.length} 个月` }}
        </button>
      </div>

      <!-- 按月汇总手风琴列表 -->
      <div class="space-y-3">
        <div
          v-for="m in filteredMonths"
          :key="m.monthKey"
          class="fin-card overflow-hidden"
        >
          <!-- 月度汇总头 -->
          <button
            type="button"
            class="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50/70 dark:hover:bg-white/[0.03] transition"
            @click="toggleMonth(m.monthKey)"
          >
            <div class="min-w-0 space-y-1">
              <div class="flex items-center gap-2 flex-wrap">
                <span class="text-sm sm:text-base font-bold text-slate-900 dark:text-white num">
                  {{ m.monthLabel }}
                </span>
                <span class="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-white/[0.08] text-[11px] font-medium text-slate-600 dark:text-slate-300 num">
                  {{ m.debtCount }} 家
                </span>
                <span
                  v-if="m.remainingMonthsToAllClear > 0"
                  class="text-[11px] text-slate-500 dark:text-slate-400 num"
                >
                  {{ m.remainingMonthsToAllClear === 1 ? '最后一个月' : `还剩 ${m.remainingMonthsToAllClear} 个月` }}
                </span>
              </div>

              <div v-if="m.paidOffNames.length > 0 || m.diffFromPrevMonth < -0.5" class="flex items-center gap-1.5 flex-wrap">
                <span
                  v-if="m.paidOffNames.length > 0"
                  class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 text-[10px] font-semibold"
                >
                  <CheckCircle2 class="w-3 h-3" /> 本月结清：{{ m.paidOffNames.join('、') }}
                </span>
                <span
                  v-if="m.diffFromPrevMonth < -0.5"
                  class="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-brand-500/15 text-brand-600 dark:text-brand-400 text-[10px] font-semibold num"
                >
                  <TrendingDown class="w-3 h-3" /> 比上月少还 {{ formatCompactCurrency(Math.abs(m.diffFromPrevMonth), privacy) }}
                </span>
              </div>
            </div>

            <div class="flex items-center gap-2 shrink-0">
              <div class="text-right">
                <div class="text-sm sm:text-base font-bold num text-slate-900 dark:text-white">
                  {{ formatCurrency(m.totalAmount, privacy) }}
                </div>
                <div class="text-[10px] text-slate-400">月总计</div>
              </div>
              <ChevronUp v-if="expandedMonths.has(m.monthKey)" class="w-4 h-4 text-slate-400" />
              <ChevronDown v-else class="w-4 h-4 text-slate-400" />
            </div>
          </button>

          <!-- 月内逐家逐日明细 -->
          <div
            v-if="expandedMonths.has(m.monthKey)"
            class="border-t border-slate-100 dark:border-white/[0.06] divide-y divide-slate-100 dark:divide-white/[0.05] bg-slate-50/40 dark:bg-white/[0.015]"
          >
            <div
              v-for="item in m.items"
              :key="`${m.monthKey}_${item.debtId}`"
              class="px-4 py-2.5 flex items-center justify-between gap-3"
            >
              <div class="flex items-center gap-3 min-w-0">
                <div class="w-11 py-1 rounded-lg bg-white dark:bg-white/[0.07] border border-slate-200/80 dark:border-white/[0.08] text-center shrink-0">
                  <div class="text-xs font-bold num text-slate-800 dark:text-slate-100">
                    {{ String(item.dueDay).padStart(2, '0') }}日
                  </div>
                </div>
                <div class="min-w-0">
                  <div class="flex items-center gap-1.5">
                    <span class="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white truncate">
                      {{ item.name }}
                    </span>
                    <span
                      v-if="item.isCustomPlan"
                      class="px-1.5 py-0.5 rounded bg-brand-500/10 text-brand-600 dark:text-brand-400 text-[9px] font-medium shrink-0"
                    >
                      精确账单
                    </span>
                  </div>
                  <div class="text-[11px] text-slate-500 num truncate">
                    {{ item.platform }} · 还后剩本 {{ formatCompactCurrency(item.remainingPrincipalAfter, privacy) }}
                  </div>
                </div>
              </div>

              <div class="text-right shrink-0">
                <div class="text-xs sm:text-sm font-bold num text-slate-900 dark:text-white">
                  {{ formatCurrency(item.amount, privacy) }}
                </div>
                <div class="mt-0.5">
                  <span
                    v-if="item.isFinalMonth"
                    class="inline-flex items-center gap-0.5 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400"
                  >
                    <CheckCircle2 class="w-3 h-3" /> 最后 1 期·结清
                  </span>
                  <span
                    v-else-if="item.isInterestOnly"
                    class="inline-flex items-center gap-0.5 text-[10px] font-medium text-amber-600 dark:text-amber-400"
                  >
                    <AlertCircle class="w-3 h-3" /> 先息后本·剩本金
                  </span>
                  <span
                    v-else
                    class="text-[10px] font-medium text-slate-500 dark:text-slate-400 num"
                  >
                    还剩 {{ item.remainingMonths }} 个月
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </template>
  </div>
</template>
