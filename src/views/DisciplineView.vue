<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import {
  Flame,
  ShieldAlert,
  Clock,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  CheckSquare,
  Square,
  Trash2,
  Award,
  ArrowRight,
  Lock
} from 'lucide-vue-next'
import { useVaultStore } from '@/stores/vaultStore'
import { evaluatePurchaseImpact } from '@/engine/discipline'
import { EXPENSE_CATEGORIES } from '@/data/platforms'
import { formatCurrency } from '@/utils/format'
import type { CoolingOffItem, PaydayChecklistMonth } from '@/types/finance'

const store = useVaultStore()
const privacy = computed(() => store.vault.settings.privacyMode)
const h = computed(() => store.health)
const stats = computed(() => store.disciplineStats)
const payday = computed(() => store.currentPaydayChecklist)

const nowTs = ref(Date.now())

// 买前冷静期表单
const wishForm = reactive({
  name: '',
  amount: '',
  category: '日用百货',
  reason: '',
  coolingHours: 48
})

const parsedWishAmount = computed(() => {
  const n = Number.parseFloat(wishForm.amount)
  return Number.isFinite(n) && n > 0 ? n : 0
})

// 实时计算这笔想买的东西有多伤现金流
const impact = computed(() =>
  parsedWishAmount.value > 0 ? evaluatePurchaseImpact(parsedWishAmount.value, store.vault, h.value) : null
)

const coolingItems = computed(() =>
  store.vault.coolingOffItems.filter((i) => i.status === 'cooling')
)

const resolvedItems = computed(() =>
  store.vault.coolingOffItems.filter((i) => i.status !== 'cooling')
)

const paydaySteps = computed<
  Array<{ key: keyof PaydayChecklistMonth['steps']; title: string; detail: string }>
>(() => {
  const activeCount = store.vault.debts.filter((d) => d.status === 'active').length
  const living = Math.max(0, h.value.freeCashflowBudget)
  return [
    {
      key: 'isolateDebtFund',
      title: `立刻转出 ${formatCurrency(h.value.totalMonthlyDebtDue, privacy.value)} 到「还债专卡」`,
      detail: '发薪 10 分钟内完成物理隔离！这张还债专卡绝不绑定微信、支付宝，只用来自动扣款或手动还债。'
    },
    {
      key: 'leaveLivingBudget',
      title: `日常卡/微信/支付宝里严格只留 ${formatCurrency(living, privacy.value)} 生活费`,
      detail: `让平时花钱时看到的余额就是真实可花预算，而不是工资全额（当前日安全线 ¥${privacy.value ? '***' : h.value.dailySafeLimit}/天）。`
    },
    {
      key: 'disableAutoCredit',
      title: '关闭花呗 / 白条 / 信用卡免密支付与默认付款顺序',
      detail: '还债期坚持“只还不出”，把所有快捷支付默认卡切回仅存生活费的储蓄卡，恢复掏钱痛感。'
    },
    {
      key: 'verifyDueDates',
      title: `核对本月 ${activeCount} 笔债务到期日与还债专卡余额`,
      detail: '确认每笔即将到期账单不会逾期，杜绝违约金与征信污点。'
    }
  ]
})

const paydayDoneCount = computed(
  () => Object.values(payday.value.steps).filter(Boolean).length
)

function submitCoolingItem() {
  if (!wishForm.name.trim() || parsedWishAmount.value <= 0) return
  store.addCoolingOffItem({
    name: wishForm.name.trim(),
    amount: parsedWishAmount.value,
    category: wishForm.category,
    reason: wishForm.reason,
    coolingHours: wishForm.coolingHours
  })
  wishForm.name = ''
  wishForm.amount = ''
  wishForm.reason = ''
  nowTs.value = Date.now()
  store.showToast(`已放入 ${wishForm.coolingHours} 小时冷静箱，到期后再决定是否购买`, 'success')
}

function remainingHoursText(item: CoolingOffItem): { unlocked: boolean; text: string } {
  const diffMs = new Date(item.unlockAt).getTime() - nowTs.value
  if (diffMs <= 0) return { unlocked: true, text: '冷静期已满，可以做最终决定' }
  const hrs = Math.floor(diffMs / 3600000)
  const mins = Math.floor((diffMs % 3600000) / 60000)
  return { unlocked: false, text: `还需冷静 ${hrs} 小时 ${mins} 分` }
}

function handleResist(item: CoolingOffItem) {
  store.resolveCoolingOffItem(item.id, 'resisted', false)
  store.showToast(`已取消购买「${item.name}」，省下 ¥${item.amount.toFixed(2)}`, 'success')
}

function handleBuyAnyway(item: CoolingOffItem) {
  if (confirm(`确认购买「${item.name}（¥${item.amount}）」？将同步记入今日日常支出。`)) {
    store.resolveCoolingOffItem(item.id, 'bought', true)
    store.showToast(`已记录消费 ¥${item.amount.toFixed(2)}，请留意本月预算`, 'warning')
  }
}

function redirectSavedToHighestDebt(item: CoolingOffItem) {
  const highest = store.vault.debts
    .filter((d) => d.status === 'active' && d.remainingPrincipal > 0)
    .sort((a, b) => b.apr - a.apr)[0]
  if (!highest) {
    store.showToast('当前没有活跃负债', 'info')
    return
  }
  store.recordDebtRepayment(
    highest.id,
    item.amount,
    undefined,
    `取消购买「${item.name}」资金转入还债`
  )
  store.showToast(`已将 ¥${item.amount.toFixed(2)} 冲抵「${highest.name}」本金`, 'success')
}
</script>

<template>
  <div class="space-y-5">
    <div>
      <h1 class="text-xl font-semibold tracking-tight text-slate-900 dark:text-white">消费约束与冷静期</h1>
      <p class="text-xs text-slate-500 dark:text-slate-400 mt-1">
        通过发薪日资金物理隔离、48 小时买前冷静箱与每日控费打卡，把消费决策从冲动拉回理性
      </p>
    </div>

    <!-- 顶部 3 大自律成就卡片 -->
    <div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
      <div class="fin-card p-5 flex items-center justify-between">
        <div>
          <div class="text-xs text-slate-500">连续控费未超支</div>
          <div class="mt-1.5 flex items-baseline gap-1.5">
            <span class="text-2xl font-bold num text-emerald-600 dark:text-emerald-400">{{ stats.currentStreak }}</span>
            <span class="text-xs text-slate-500">天连胜（累计 {{ stats.totalPassedDays }} 天）</span>
          </div>
        </div>
        <div class="w-11 h-11 rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
          <Flame class="w-6 h-6" />
        </div>
      </div>

      <div class="fin-card p-5 flex items-center justify-between">
        <div>
          <div class="text-xs text-slate-500">累计忍住没买省下</div>
          <div class="mt-1.5 text-2xl font-bold num text-brand-600 dark:text-brand-400">
            {{ formatCurrency(stats.totalResistedAmount, privacy) }}
          </div>
          <div class="text-[11px] text-slate-400 mt-0.5">成功拦截 {{ stats.resistedCount }} 次冲动消费</div>
        </div>
        <div class="w-11 h-11 rounded-2xl bg-brand-500/15 text-brand-600 dark:text-brand-400 flex items-center justify-center">
          <Award class="w-6 h-6" />
        </div>
      </div>

      <div class="fin-card p-5 flex items-center justify-between">
        <div>
          <div class="text-xs text-slate-500">{{ payday.month }} 发薪隔离防线</div>
          <div class="mt-1.5 flex items-baseline gap-1.5">
            <span
              :class="[
                'text-2xl font-bold num',
                paydayDoneCount === 4 ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'
              ]"
            >
              {{ paydayDoneCount }} / 4
            </span>
            <span class="text-xs text-slate-500">{{ paydayDoneCount === 4 ? '物理防线已锁牢' : '项待落实' }}</span>
          </div>
        </div>
        <div class="w-11 h-11 rounded-2xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center">
          <Lock class="w-6 h-6" />
        </div>
      </div>
    </div>

    <!-- 主内容双栏：左=48小时买前冷静箱，右=发薪隔离+每日打卡 -->
    <div class="grid grid-cols-1 xl:grid-cols-12 gap-5">
      <!-- 模块 1：48 小时买前冷静期拦截器 -->
      <div class="xl:col-span-7 fin-card p-5 space-y-5">
        <div class="flex items-center justify-between">
          <div>
            <h3 class="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <ShieldAlert class="w-5 h-5 text-rose-500" /> 买前冷静期拦截器（先别下单！）
            </h3>
            <p class="text-xs text-slate-500 mt-0.5">想买非刚需商品前先输入价格，看看它的真实代价，再锁进 48 小时冷静箱</p>
          </div>
        </div>

        <!-- 录入表单 -->
        <div class="rounded-2xl bg-slate-50/90 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700 p-4 space-y-3">
          <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input v-model="wishForm.name" type="text" placeholder="想买什么？（如：新球鞋/耳机）" class="fin-input text-xs sm:col-span-2" />
            <div class="relative">
              <span class="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">¥</span>
              <input v-model="wishForm.amount" type="number" step="0.01" placeholder="价格" class="fin-input !pl-7 text-xs font-bold num" />
            </div>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <select v-model="wishForm.category" class="fin-input text-xs">
              <option v-for="c in EXPENSE_CATEGORIES" :key="c" :value="c">{{ c }}</option>
            </select>
            <select v-model.number="wishForm.coolingHours" class="fin-input text-xs">
              <option :value="24">强制冷静 24 小时</option>
              <option :value="48">强制冷静 48 小时（推荐）</option>
              <option :value="72">大额冷静 72 小时</option>
            </select>
            <input v-model="wishForm.reason" type="text" placeholder="当时为什么想买？（可选）" class="fin-input text-xs" />
          </div>

          <!-- 实时残酷代价计算面板 -->
          <div
            v-if="impact"
            :class="[
              'rounded-xl p-3.5 border text-xs space-y-1.5',
              impact.verdictLevel === 'critical'
                ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-300 dark:border-rose-800 text-rose-800 dark:text-rose-200'
                : impact.verdictLevel === 'warning'
                  ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-200'
                  : 'bg-brand-50 dark:bg-brand-950/40 border-brand-200 dark:border-brand-800 text-brand-800 dark:text-brand-200'
            ]"
          >
            <div class="font-semibold flex items-center gap-1.5">
              <AlertTriangle class="w-4 h-4 shrink-0" /> {{ impact.headline }}
            </div>
            <p class="leading-relaxed opacity-90">{{ impact.brutalDetail }}</p>
            <div class="flex flex-wrap gap-3 pt-1 font-semibold num">
              <span>≈ 透支 {{ impact.daysOfLivingConsumed }} 天生活费</span>
              <span v-if="impact.highestAprDebt">
                ≈ 还 {{ impact.highestAprDebt.name }} 可省 ¥{{ impact.estimatedAnnualInterestSaved }}/年息
              </span>
            </div>
          </div>

          <button
            type="button"
            class="fin-btn-primary w-full text-xs"
            :disabled="!wishForm.name.trim() || parsedWishAmount <= 0"
            @click="submitCoolingItem"
          >
            <Clock class="w-4 h-4" /> 先不下单，锁入 {{ wishForm.coolingHours }} 小时冷静箱
          </button>
        </div>

        <!-- 冷静中列表 -->
        <div class="space-y-2.5">
          <div class="text-xs font-bold text-slate-500 uppercase tracking-wider">
            正在冷静中 ({{ coolingItems.length }})
          </div>
          <div v-if="coolingItems.length === 0" class="py-6 text-center text-xs text-slate-400 rounded-xl border border-dashed border-slate-200 dark:border-slate-800">
            冷静箱空空如也——说明最近没有乱花钱冲动，继续保持！
          </div>
          <div
            v-for="item in coolingItems"
            :key="item.id"
            class="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3"
          >
            <div class="flex items-start justify-between gap-3">
              <div>
                <div class="flex items-center gap-2 flex-wrap">
                  <span class="text-sm font-bold text-slate-900 dark:text-white">{{ item.name }}</span>
                  <span
                    :class="[
                      'px-2 py-0.5 rounded-full text-[10px] font-semibold',
                      remainingHoursText(item).unlocked
                        ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                        : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                    ]"
                  >
                    {{ remainingHoursText(item).text }}
                  </span>
                </div>
                <div class="text-xs text-slate-500 mt-1">
                  {{ item.reason || item.category }}
                  <span v-if="item.savedInterestEstimate > 0" class="ml-2 text-brand-600 dark:text-brand-400 num">
                    （省下还债≈省息 ¥{{ item.savedInterestEstimate }}/年）
                  </span>
                </div>
              </div>
              <div class="text-base font-bold num text-rose-600 dark:text-rose-400 shrink-0">
                {{ formatCurrency(item.amount, privacy) }}
              </div>
            </div>

            <div class="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                class="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition"
                @click="handleResist(item)"
              >
                <CheckCircle2 class="w-3.5 h-3.5" /> 冷静了，决定不买！
              </button>
              <div class="flex items-center gap-2">
                <button
                  type="button"
                  class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                  @click="handleBuyAnyway(item)"
                >
                  <XCircle class="w-3.5 h-3.5" /> 还是买了
                </button>
                <button
                  type="button"
                  class="p-1.5 text-slate-400 hover:text-rose-500"
                  @click="store.deleteCoolingOffItem(item.id)"
                >
                  <Trash2 class="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>

        <!-- 忍住没买的战利品墙 -->
        <div v-if="resolvedItems.length > 0" class="space-y-2 pt-2">
          <div class="text-xs font-bold text-slate-500 uppercase tracking-wider">历史拦截记录</div>
          <div class="space-y-2">
            <div
              v-for="item in resolvedItems.slice(0, 6)"
              :key="item.id"
              class="px-3.5 py-2.5 rounded-xl bg-slate-50/80 dark:bg-slate-800/50 flex items-center justify-between gap-3 text-xs"
            >
              <div class="min-w-0">
                <span
                  :class="[
                    'px-1.5 py-0.5 rounded text-[10px] font-bold mr-2',
                    item.status === 'resisted'
                      ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                      : 'bg-slate-200 dark:bg-slate-700 text-slate-500'
                  ]"
                >
                  {{ item.status === 'resisted' ? '成功忍住' : '最终购买' }}
                </span>
                <span class="font-medium text-slate-800 dark:text-slate-200">{{ item.name }}</span>
              </div>
              <div class="flex items-center gap-2 shrink-0">
                <span class="font-bold num">{{ formatCurrency(item.amount, privacy) }}</span>
                <button
                  v-if="item.status === 'resisted'"
                  type="button"
                  class="inline-flex items-center gap-0.5 text-[11px] font-semibold text-brand-600 dark:text-brand-400 hover:underline"
                  @click="redirectSavedToHighestDebt(item)"
                >
                  转去还高息债 <ArrowRight class="w-3 h-3" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- 右侧：模块 2（发薪日资金隔离）+ 模块 3（每日控费连胜打卡） -->
      <div class="xl:col-span-5 space-y-5">
        <!-- 发薪日 10 分钟资金隔离执行单 -->
        <div class="fin-card p-5 space-y-4">
          <div class="flex items-center justify-between">
            <div>
              <h3 class="text-base font-bold text-slate-900 dark:text-white">发薪日 10 分钟资金隔离单</h3>
              <p class="text-xs text-slate-500 mt-0.5">发工资当天先把还债钱物理锁走，比拼意志力管用 10 倍</p>
            </div>
            <span
              :class="[
                'px-2.5 py-1 rounded-full text-xs font-bold num',
                paydayDoneCount === 4
                  ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                  : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
              ]"
            >
              {{ paydayDoneCount }}/4
            </span>
          </div>

          <div class="space-y-2.5">
            <button
              v-for="step in paydaySteps"
              :key="step.key"
              type="button"
              :class="[
                'w-full text-left p-3.5 rounded-xl border transition flex items-start gap-3',
                payday.steps[step.key]
                  ? 'bg-emerald-50/60 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/70'
                  : 'bg-slate-50/70 dark:bg-slate-800/50 border-slate-200/80 dark:border-slate-700 hover:border-brand-400'
              ]"
              @click="store.togglePaydayStep(step.key)"
            >
              <CheckSquare v-if="payday.steps[step.key]" class="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
              <Square v-else class="w-5 h-5 text-slate-400 shrink-0 mt-0.5" />
              <div class="space-y-1">
                <div
                  :class="[
                    'text-xs font-bold',
                    payday.steps[step.key]
                      ? 'text-emerald-800 dark:text-emerald-300 line-through opacity-80'
                      : 'text-slate-900 dark:text-white'
                  ]"
                >
                  {{ step.title }}
                </div>
                <p class="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">{{ step.detail }}</p>
              </div>
            </button>
          </div>
        </div>

        <!-- 每日控费打卡 & 14 天自律热力日历 -->
        <div class="fin-card p-5 space-y-4">
          <div class="flex items-center justify-between">
            <div>
              <h3 class="text-base font-bold text-slate-900 dark:text-white">每日控费打卡 · 近 14 天自律墙</h3>
              <p class="text-xs text-slate-500 mt-0.5">
                今日消费 <strong class="num text-slate-800 dark:text-slate-200">{{ formatCurrency(h.todayExpense, privacy) }}</strong>
                / 安全红线 <strong class="num text-slate-800 dark:text-slate-200">{{ formatCurrency(h.dailySafeLimit, privacy) }}</strong>
              </p>
            </div>
          </div>

          <button
            type="button"
            :class="[
              'w-full py-3 px-4 rounded-xl text-sm font-bold flex items-center justify-center gap-2 transition',
              h.todayExpense <= h.dailySafeLimit
                ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm shadow-emerald-600/25'
                : 'bg-amber-500 hover:bg-amber-600 text-white'
            ]"
            @click="store.checkinTodayDiscipline()"
          >
            <CheckCircle2 class="w-4 h-4" />
            <template v-if="stats.todayCheckedIn">
              {{ stats.todayCheckinStatus === 'passed' ? '今日已达标打卡（点击刷新状态）' : '今日已记录超支（点击更新状态）' }}
            </template>
            <template v-else>
              {{ h.todayExpense <= h.dailySafeLimit ? '今日未超支，立刻点亮连胜打卡！' : '今日已超支，如实打卡复盘' }}
            </template>
          </button>

          <!-- 14 天热力方格 -->
          <div class="grid grid-cols-7 gap-2 pt-1">
            <div
              v-for="cell in stats.last14Days"
              :key="cell.date"
              :title="`${cell.date}: ${cell.status === 'passed' ? '控费达标' : cell.status === 'overspent' ? '当日超支' : '未打卡'}`"
              :class="[
                'aspect-square rounded-xl flex flex-col items-center justify-center text-xs font-bold num border transition',
                cell.status === 'passed'
                  ? 'bg-emerald-500 text-white border-emerald-400 shadow-sm'
                  : cell.status === 'overspent'
                    ? 'bg-rose-500/90 text-white border-rose-400'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-400 border-slate-200 dark:border-slate-700',
                cell.isToday ? 'ring-2 ring-brand-500 ring-offset-2 dark:ring-offset-slate-900' : ''
              ]"
            >
              <span>{{ cell.dayLabel }}</span>
              <span class="text-[9px] font-normal opacity-90">
                {{ cell.status === 'passed' ? '达标' : cell.status === 'overspent' ? '超支' : cell.isToday ? '今天' : '' }}
              </span>
            </div>
          </div>

          <div class="flex items-center justify-between text-[11px] text-slate-400 pt-1">
            <span class="inline-flex items-center gap-1"><i class="w-2.5 h-2.5 rounded bg-emerald-500 inline-block"></i> 控费达标</span>
            <span class="inline-flex items-center gap-1"><i class="w-2.5 h-2.5 rounded bg-rose-500 inline-block"></i> 当日超支</span>
            <span class="inline-flex items-center gap-1"><i class="w-2.5 h-2.5 rounded bg-slate-200 dark:bg-slate-700 inline-block"></i> 未打卡</span>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
