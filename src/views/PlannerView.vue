<script setup lang="ts">
import { computed, ref } from 'vue'
import type { EChartsOption } from 'echarts'
import { Flame, Snowflake, CalendarDays, Trophy, Calculator } from 'lucide-vue-next'
import { useVaultStore } from '@/stores/vaultStore'
import { simulatePayoffStrategies } from '@/engine/financeCalc'
import EChartBox from '@/components/EChartBox.vue'
import { formatCurrency } from '@/utils/format'

const store = useVaultStore()
const privacy = computed(() => store.vault.settings.privacyMode)
const isDark = computed(() => store.vault.settings.theme === 'dark')

const extraMonthlyBudget = ref(500)
const selectedStrategy = ref<'avalanche' | 'snowball'>('avalanche')

const simulation = computed(() =>
  simulatePayoffStrategies(store.vault.debts, extraMonthlyBudget.value)
)

const activeResult = computed(() =>
  selectedStrategy.value === 'avalanche' ? simulation.value.avalanche : simulation.value.snowball
)

// 按每月 1-31 日分组的还款日历
const calendarGroups = computed(() => {
  const active = store.vault.debts.filter((d) => d.status === 'active' && d.remainingPrincipal > 0)
  const map = new Map<number, typeof active>()
  for (const d of active) {
    const arr = map.get(d.dueDay) ?? []
    arr.push(d)
    map.set(d.dueDay, arr)
  }
  return [...map.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([day, list]) => ({
      day,
      list,
      total: list.reduce((s, d) => s + d.monthlyPayment, 0)
    }))
})

const payoffChartOption = computed<EChartsOption>(() => {
  const base = simulation.value.baseline.balanceCurve
  const ava = simulation.value.avalanche.balanceCurve
  const snow = simulation.value.snowball.balanceCurve
  const maxLen = Math.max(base.length, ava.length, snow.length)
  const xLabels = Array.from({ length: maxLen }, (_, i) => (i === 0 ? '现在' : `${i}月`))

  const pad = (curve: Array<{ remainingTotal: number }>) =>
    Array.from({ length: maxLen }, (_, i) => curve[i]?.remainingTotal ?? 0)

  const textColor = isDark.value ? '#94a3b8' : '#475569'
  const gridColor = isDark.value ? '#1e293b' : '#f1f5f9'

  return {
    tooltip: {
      trigger: 'axis',
      valueFormatter: (val) => (privacy.value ? '¥****' : `¥${Number(val).toLocaleString('zh-CN')}`)
    },
    legend: {
      top: 0,
      textStyle: { color: textColor, fontSize: 11 }
    },
    grid: { top: 36, right: 16, bottom: 26, left: 56 },
    xAxis: {
      type: 'category',
      data: xLabels,
      axisLabel: { color: textColor, fontSize: 11 }
    },
    yAxis: {
      type: 'value',
      axisLabel: {
        color: textColor,
        fontSize: 11,
        formatter: (v: number) => (privacy.value ? '***' : v >= 10000 ? `${(v / 10000).toFixed(1)}w` : `${v}`)
      },
      splitLine: { lineStyle: { color: gridColor } }
    },
    series: [
      {
        name: '按原计划还款',
        type: 'line',
        smooth: true,
        showSymbol: false,
        lineStyle: { width: 2, type: 'dashed', color: '#94a3b8' },
        itemStyle: { color: '#94a3b8' },
        data: pad(base)
      },
      {
        name: '雪崩法（先还高息）',
        type: 'line',
        smooth: true,
        showSymbol: false,
        lineStyle: { width: 3, color: '#2e6bf6' },
        itemStyle: { color: '#2e6bf6' },
        areaStyle: { color: 'rgba(46, 107, 246, 0.08)' },
        data: pad(ava)
      },
      {
        name: '雪球法（先还小额）',
        type: 'line',
        smooth: true,
        showSymbol: false,
        lineStyle: { width: 2.5, color: '#10b981' },
        itemStyle: { color: '#10b981' },
        data: pad(snow)
      }
    ]
  }
})
</script>

<template>
  <div class="space-y-5">
    <div>
      <h1 class="text-xl font-semibold tracking-tight text-slate-900 dark:text-white">还款测算与日历</h1>
      <p class="text-xs text-slate-500 dark:text-slate-400 mt-1">
        对比雪崩法（优先还高息）与雪球法（优先还小额），查看预计清零周期与利息差额
      </p>
    </div>

    <!-- 策略模拟器 -->
    <div class="fin-card p-5 space-y-5">
      <div class="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div class="space-y-1">
          <div class="flex items-center gap-2">
            <Calculator class="w-4 h-4 text-brand-600 dark:text-brand-400" />
            <h2 class="text-sm font-semibold text-slate-900 dark:text-white">额外还款测算</h2>
          </div>
          <p class="text-xs text-slate-500">调整每月可追加的还款金额（已自动叠加已结清账单释放出的月供）</p>
        </div>

        <div class="min-w-[240px] space-y-1.5">
          <div class="flex items-center justify-between text-xs">
            <span class="text-slate-500">每月额外多还金额</span>
            <span class="font-bold text-brand-600 dark:text-brand-400 num text-sm">
              +{{ formatCurrency(extraMonthlyBudget, privacy) }} / 月
            </span>
          </div>
          <input
            v-model.number="extraMonthlyBudget"
            type="range"
            min="0"
            max="5000"
            step="100"
            class="w-full accent-brand-600"
          />
          <div class="flex justify-between text-[10px] text-slate-400 num">
            <span>¥0</span>
            <span>¥1,000</span>
            <span>¥2,500</span>
            <span>¥5,000</span>
          </div>
        </div>
      </div>

      <!-- 双策略对比卡片 -->
      <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
        <button
          type="button"
          :class="[
            'text-left rounded-2xl p-4 border-2 transition space-y-2',
            selectedStrategy === 'avalanche'
              ? 'border-brand-500 bg-brand-50/40 dark:bg-brand-950/30'
              : 'border-slate-200 dark:border-slate-800 hover:border-brand-300'
          ]"
          @click="selectedStrategy = 'avalanche'"
        >
          <div class="flex items-center justify-between">
            <span class="inline-flex items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-white">
              <Flame class="w-4 h-4 text-rose-500" /> 雪崩法（优先还最高息 · 推荐）
            </span>
            <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-brand-600 text-white">数学最省钱</span>
          </div>
          <div class="grid grid-cols-3 gap-2 pt-1">
            <div>
              <div class="text-[11px] text-slate-400">预计清零</div>
              <div class="text-base font-bold num text-slate-900 dark:text-white">{{ simulation.avalanche.monthsToPayoff }} 个月</div>
            </div>
            <div>
              <div class="text-[11px] text-slate-400">总计省息</div>
              <div class="text-base font-bold num text-emerald-600 dark:text-emerald-400">
                {{ formatCurrency(simulation.avalanche.interestSavedVsBaseline, privacy) }}
              </div>
            </div>
            <div>
              <div class="text-[11px] text-slate-400">提前上岸</div>
              <div class="text-base font-bold num text-brand-600 dark:text-brand-400">{{ simulation.avalanche.monthsSavedVsBaseline }} 个月</div>
            </div>
          </div>
        </button>

        <button
          type="button"
          :class="[
            'text-left rounded-2xl p-4 border-2 transition space-y-2',
            selectedStrategy === 'snowball'
              ? 'border-emerald-500 bg-emerald-50/40 dark:bg-emerald-950/30'
              : 'border-slate-200 dark:border-slate-800 hover:border-emerald-300'
          ]"
          @click="selectedStrategy = 'snowball'"
        >
          <div class="flex items-center justify-between">
            <span class="inline-flex items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-white">
              <Snowflake class="w-4 h-4 text-emerald-500" /> 雪球法（优先还最小额）
            </span>
            <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-600 text-white">心理最减压</span>
          </div>
          <div class="grid grid-cols-3 gap-2 pt-1">
            <div>
              <div class="text-[11px] text-slate-400">预计清零</div>
              <div class="text-base font-bold num text-slate-900 dark:text-white">{{ simulation.snowball.monthsToPayoff }} 个月</div>
            </div>
            <div>
              <div class="text-[11px] text-slate-400">总计省息</div>
              <div class="text-base font-bold num text-emerald-600 dark:text-emerald-400">
                {{ formatCurrency(simulation.snowball.interestSavedVsBaseline, privacy) }}
              </div>
            </div>
            <div>
              <div class="text-[11px] text-slate-400">提前上岸</div>
              <div class="text-base font-bold num text-emerald-600 dark:text-emerald-400">{{ simulation.snowball.monthsSavedVsBaseline }} 个月</div>
            </div>
          </div>
        </button>
      </div>

      <!-- 下降趋势图 -->
      <EChartBox :option="payoffChartOption" height="270px" />
    </div>

    <!-- 推荐结清顺序 + 每月还款日历 -->
    <div class="grid grid-cols-1 lg:grid-cols-12 gap-5">
      <div class="lg:col-span-6 fin-card p-5 space-y-3.5">
        <div class="flex items-center gap-2">
          <Trophy class="w-5 h-5 text-amber-500" />
          <h3 class="text-base font-bold text-slate-900 dark:text-white">
            推荐结清顺序（{{ selectedStrategy === 'avalanche' ? '雪崩法' : '雪球法' }}）
          </h3>
        </div>
        <div v-if="activeResult.payoffOrder.length === 0" class="py-8 text-center text-xs text-slate-400">
          暂无活跃债务需要规划
        </div>
        <div v-else class="space-y-2.5">
          <div
            v-for="(item, idx) in activeResult.payoffOrder"
            :key="item.debtId"
            class="flex items-center justify-between p-3 rounded-xl bg-slate-50/80 dark:bg-slate-800/60"
          >
            <div class="flex items-center gap-3">
              <span class="w-6 h-6 rounded-full bg-brand-600 text-white text-xs font-bold flex items-center justify-center num">
                {{ idx + 1 }}
              </span>
              <div>
                <div class="text-sm font-semibold text-slate-900 dark:text-white">{{ item.name }}</div>
                <div class="text-xs text-slate-500">{{ item.platform }} · 年化 {{ item.apr }}%</div>
              </div>
            </div>
            <span class="text-xs font-bold text-emerald-600 dark:text-emerald-400 num">
              预计第 {{ item.payoffMonth }} 个月结清
            </span>
          </div>
        </div>
      </div>

      <div class="lg:col-span-6 fin-card p-5 space-y-3.5">
        <div class="flex items-center gap-2">
          <CalendarDays class="w-5 h-5 text-brand-500" />
          <h3 class="text-base font-bold text-slate-900 dark:text-white">每月固定还款日历</h3>
        </div>
        <div v-if="calendarGroups.length === 0" class="py-8 text-center text-xs text-slate-400">
          暂无活跃还款日安排
        </div>
        <div v-else class="space-y-2.5">
          <div
            v-for="group in calendarGroups"
            :key="group.day"
            class="p-3 rounded-xl border border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3"
          >
            <div class="flex items-center gap-3 min-w-0">
              <div class="w-11 h-11 rounded-xl bg-brand-50 dark:bg-brand-950/60 text-brand-700 dark:text-brand-300 flex flex-col items-center justify-center shrink-0">
                <span class="text-[10px] leading-none">每月</span>
                <span class="text-base font-bold num leading-tight">{{ group.day }}</span>
              </div>
              <div class="min-w-0">
                <div class="text-sm font-semibold text-slate-900 dark:text-white truncate">
                  {{ group.list.map((d) => d.name).join('、') }}
                </div>
                <div class="text-xs text-slate-500">共 {{ group.list.length }} 笔到期</div>
              </div>
            </div>
            <div class="text-sm font-bold num text-rose-600 dark:text-rose-400 shrink-0">
              {{ formatCurrency(group.total, privacy) }}
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
