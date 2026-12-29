<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import type { EChartsOption } from 'echarts'
import {
  Briefcase,
  Compass,
  Plus,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  CheckSquare,
  Square,
  Flag,
  TrendingUp,
  X
} from 'lucide-vue-next'
import { useVaultStore } from '@/stores/vaultStore'
import EChartBox from '@/components/EChartBox.vue'
import { formatCompactCurrency, formatCurrency } from '@/utils/format'
import type { CareerActionCategory, LifeMilestone } from '@/types/finance'

const store = useVaultStore()
const privacy = computed(() => store.vault.settings.privacyMode)
const isDark = computed(() => store.vault.settings.theme === 'dark')
const plan = computed(() => store.lifePlan)
const profile = computed(() => store.vault.lifeProfile)
const career = computed(() => store.vault.lifeProfile.career)
const cr = computed(() => store.lifePlan.careerReport)

const activeSubTab = ref<'career' | 'life'>('career')

// 职业技能标签添加
const newCoreSkill = ref('')
const newGapSkill = ref('')

// 新增职业行动项
const showActionForm = ref(false)
const actionForm = reactive({
  title: '',
  category: 'promotion' as CareerActionCategory,
  horizon: '90d' as '30d' | '90d' | '180d' | '1y',
  expectedMonthlyGain: 2000,
  note: ''
})

// 新增人生里程碑
const showMilestoneForm = ref(false)
const msForm = reactive({
  title: '',
  targetAge: 35,
  targetAmount: 200000,
  category: 'housing' as LifeMilestone['category'],
  note: ''
})

const actionCategoryLabels: Record<CareerActionCategory, string> = {
  promotion: '主业提薪',
  transition: '跳槽转型',
  side_hustle: '副业变现',
  skill: '核心技能'
}

const horizonLabels: Record<'30d' | '90d' | '180d' | '1y', string> = {
  '30d': '30 天内',
  '90d': '90 天内',
  '180d': '半年内',
  '1y': '1 年内'
}

const stageNames = ['债务止血', '应急安全垫', '资本积累', '复利加速', '财务自主']

const milestoneCatLabels: Record<LifeMilestone['category'], string> = {
  safety: '安全垫',
  family: '家庭与生活',
  housing: '安家置业',
  career: '职业投资',
  freedom: '财务自主'
}

// 薪资进度条比例（相对加速翻盘线）
const salaryBarPercent = computed(() => {
  const maxRef = Math.max(cr.value.acceleratorSalaryLine, career.value.targetMonthlySalary, career.value.currentMonthlySalary, 1)
  return {
    current: Math.min(100, Math.round((career.value.currentMonthlySalary / maxRef) * 100)),
    target: Math.min(100, Math.round((career.value.targetMonthlySalary / maxRef) * 100)),
    survival: Math.min(100, Math.round((cr.value.survivalSalaryLine / maxRef) * 100)),
    comfort: Math.min(100, Math.round((cr.value.comfortSalaryLine / maxRef) * 100))
  }
})

const projectionChartOption = computed<EChartsOption>(() => {
  const pts = plan.value.projections
  const textColor = isDark.value ? '#94a3b8' : '#475569'
  const gridColor = isDark.value ? 'rgba(255,255,255,0.06)' : '#f1f5f9'

  return {
    tooltip: {
      trigger: 'axis',
      backgroundColor: isDark.value ? '#161b26' : '#ffffff',
      borderColor: isDark.value ? 'rgba(255,255,255,0.1)' : '#e2e8f0',
      textStyle: { color: isDark.value ? '#f8fafc' : '#0f172a', fontSize: 12 },
      valueFormatter: (val) => (privacy.value ? '¥****' : formatCompactCurrency(Number(val), false))
    },
    legend: {
      top: 0,
      right: 0,
      textStyle: { color: textColor, fontSize: 12 }
    },
    grid: { top: 36, right: 16, bottom: 26, left: 60 },
    xAxis: {
      type: 'category',
      data: pts.map((p) => `${p.age}岁`),
      axisLabel: { color: textColor, fontSize: 11 },
      axisLine: { lineStyle: { color: gridColor } }
    },
    yAxis: {
      type: 'value',
      axisLabel: {
        color: textColor,
        fontSize: 11,
        formatter: (v: number) =>
          privacy.value ? '***' : Math.abs(v) >= 10000 ? `${(v / 10000).toFixed(0)}万` : `${v}`
      },
      splitLine: { lineStyle: { color: gridColor } }
    },
    series: [
      {
        name: '按当前薪资与现状',
        type: 'line',
        smooth: true,
        showSymbol: false,
        lineStyle: { width: 2, type: 'dashed', color: '#64748b' },
        itemStyle: { color: '#64748b' },
        data: pts.map((p) => Math.round(p.baselineNetWorth))
      },
      {
        name: '职业跃迁 + 自律翻盘',
        type: 'line',
        smooth: true,
        showSymbol: false,
        lineStyle: { width: 2.5, color: '#34d399' },
        itemStyle: { color: '#34d399' },
        areaStyle: {
          color: 'rgba(52, 211, 153, 0.12)'
        },
        data: pts.map((p) => Math.round(p.disciplinedNetWorth))
      }
    ]
  }
})

function updateCareerText(field: 'currentRole' | 'targetRole' | 'strengthsNote' | 'bottleneckNote' | 'boundaryNote', val: string) {
  store.updateCareerProfile({ [field]: val })
}

function updateCareerNum(field: 'yearsExperience' | 'currentMonthlySalary' | 'targetMonthlySalary' | 'targetMonthsToReach', raw: string) {
  const num = Number.parseFloat(raw)
  if (Number.isFinite(num) && num >= 0) {
    store.updateCareerProfile({ [field]: num })
  }
}

function addSkill(kind: 'coreSkills' | 'gapSkills') {
  const inputRef = kind === 'coreSkills' ? newCoreSkill : newGapSkill
  const val = inputRef.value.trim()
  if (!val) return
  const list = [...career.value[kind]]
  if (!list.includes(val)) {
    list.push(val)
    store.updateCareerProfile({ [kind]: list })
  }
  inputRef.value = ''
}

function removeSkill(kind: 'coreSkills' | 'gapSkills', skill: string) {
  store.updateCareerProfile({
    [kind]: career.value[kind].filter((s) => s !== skill)
  })
}

function submitCareerAction() {
  if (!actionForm.title.trim()) return
  store.addCareerAction({
    title: actionForm.title.trim(),
    category: actionForm.category,
    horizon: actionForm.horizon,
    expectedMonthlyGain: Number(actionForm.expectedMonthlyGain) || undefined,
    note: actionForm.note.trim() || undefined
  })
  actionForm.title = ''
  actionForm.note = ''
  showActionForm.value = false
  store.showToast('已加入职业行动清单', 'success')
}

function updateLifeNum(field: keyof typeof profile.value, raw: string) {
  const num = Number.parseFloat(raw)
  if (Number.isFinite(num)) {
    store.updateLifeProfile({ [field]: num })
  }
}

function addMilestone() {
  if (!msForm.title.trim() || msForm.targetAmount <= 0) return
  store.upsertLifeMilestone({
    title: msForm.title.trim(),
    targetAge: Math.max(profile.value.currentAge + 1, Number(msForm.targetAge) || profile.value.currentAge + 2),
    targetAmount: Number(msForm.targetAmount),
    category: msForm.category,
    note: msForm.note.trim() || undefined
  })
  msForm.title = ''
  msForm.note = ''
  showMilestoneForm.value = false
  store.showToast('已添加人生里程碑', 'success')
}
</script>

<template>
  <div class="space-y-6">
    <!-- 页头 + 双视角切换 -->
    <div class="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
      <div>
        <h1 class="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">人生与职业规划</h1>
        <p class="text-sm text-slate-500 dark:text-slate-400 mt-1">
          节流有天花板，开源靠职业跃迁——用真实债务倒推目标薪资，再用职业成长带动 30 年人生翻盘
        </p>
      </div>

      <div class="inline-flex p-1 rounded-xl bg-slate-200/70 dark:bg-white/[0.06] gap-1 self-start sm:self-auto">
        <button
          type="button"
          :class="[
            'inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium transition',
            activeSubTab === 'career'
              ? 'bg-white dark:bg-[#1b2230] text-slate-900 dark:text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-400'
          ]"
          @click="activeSubTab = 'career'"
        >
          <Briefcase class="w-4 h-4" /> 职业规划与涨薪
        </button>
        <button
          type="button"
          :class="[
            'inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium transition',
            activeSubTab === 'life'
              ? 'bg-white dark:bg-[#1b2230] text-slate-900 dark:text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-400'
          ]"
          @click="activeSubTab = 'life'"
        >
          <Compass class="w-4 h-4" /> 人生阶段与 30 年推演
        </button>
      </div>
    </div>

    <!-- ==================== 视图 1：职业规划与收入跃迁 ==================== -->
    <template v-if="activeSubTab === 'career'">
      <!-- 顶部：债务倒推三道真实职业收入线 -->
      <section class="fin-card p-6 space-y-5">
        <div class="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div class="text-xs font-medium text-slate-500">以终为始 · 由当前负债与刚需反推</div>
            <h2 class="text-lg font-semibold text-slate-900 dark:text-white mt-0.5">你的三道职业收入安全线</h2>
          </div>
          <div class="text-sm text-slate-600 dark:text-slate-300">
            达成目标月薪后，预计可提前
            <strong class="text-brand-700 dark:text-brand-400 num text-base">{{ cr.monthsSavedIfTargetReached }} 个月</strong>
            彻底清零债务
          </div>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div class="fin-card-muted p-4 space-y-1">
            <div class="text-xs text-slate-500">① 止血底线薪资（刚需 + 全部月供）</div>
            <div class="text-xl font-semibold num text-slate-900 dark:text-white">
              {{ formatCurrency(cr.survivalSalaryLine, privacy) }}<span class="text-xs font-normal text-slate-400">/月</span>
            </div>
            <div class="text-xs text-slate-500">低于此线极易陷入以贷养贷</div>
          </div>

          <div class="fin-card-muted p-4 space-y-1 border-brand-600/30">
            <div class="text-xs text-brand-700 dark:text-brand-400 font-medium">② 舒适偿债薪资（偿债比压至 40%）</div>
            <div class="text-xl font-semibold num text-brand-700 dark:text-brand-400">
              {{ formatCurrency(cr.comfortSalaryLine, privacy) }}<span class="text-xs font-normal text-slate-400">/月</span>
            </div>
            <div class="text-xs text-slate-500">
              {{ cr.gapToComfort > 0 ? `当前月薪还差 ¥${cr.gapToComfort.toLocaleString('zh-CN')}` : '当前月薪已达标' }}
            </div>
          </div>

          <div class="fin-card-muted p-4 space-y-1">
            <div class="text-xs text-slate-500">③ 加速翻盘薪资（偿债 + 月存 3000）</div>
            <div class="text-xl font-semibold num text-slate-900 dark:text-white">
              {{ formatCurrency(cr.acceleratorSalaryLine, privacy) }}<span class="text-xs font-normal text-slate-400">/月</span>
            </div>
            <div class="text-xs text-slate-500">同步清债并建立择业底气</div>
          </div>
        </div>

        <!-- 薪资现状 vs 目标进度对比条 -->
        <div class="space-y-2.5 pt-2">
          <div class="flex items-center justify-between text-xs text-slate-500">
            <span>当前月薪 <strong class="text-slate-900 dark:text-white num">{{ formatCurrency(career.currentMonthlySalary, privacy) }}</strong></span>
            <span>目标月薪 <strong class="text-brand-700 dark:text-brand-400 num">{{ formatCurrency(career.targetMonthlySalary, privacy) }}</strong>（计划 {{ career.targetMonthsToReach }} 个月内）</span>
          </div>
          <div class="relative h-3 rounded-full bg-slate-200 dark:bg-white/[0.08] overflow-hidden">
            <div
              class="absolute inset-y-0 left-0 bg-brand-600/25 rounded-full transition-all"
              :style="{ width: `${salaryBarPercent.target}%` }"
            ></div>
            <div
              class="absolute inset-y-0 left-0 bg-slate-900 dark:bg-brand-500 rounded-full transition-all"
              :style="{ width: `${salaryBarPercent.current}%` }"
            ></div>
          </div>
          <!-- 诊断提示 -->
          <div class="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2">
            <div
              v-for="(diag, idx) in cr.careerDiagnoses"
              :key="idx"
              :class="[
                'rounded-xl px-4 py-3 text-xs border leading-relaxed',
                diag.tone === 'critical'
                  ? 'bg-rose-50/70 dark:bg-rose-950/30 border-rose-200 dark:border-rose-900 text-rose-800 dark:text-rose-200'
                  : diag.tone === 'warning'
                    ? 'bg-amber-50/70 dark:bg-amber-950/30 border-amber-200 dark:border-amber-900 text-amber-900 dark:text-amber-200'
                    : 'bg-brand-50/70 dark:bg-brand-950/30 border-brand-200 dark:border-brand-900 text-brand-900 dark:text-brand-200'
              ]"
            >
              <div class="font-semibold mb-0.5">{{ diag.title }}</div>
              <div class="opacity-90">{{ diag.detail }}</div>
            </div>
          </div>
        </div>
      </section>

      <!-- 中部两栏：左侧职业档案与技能盘点，右侧 30/90/180 天行动清单 -->
      <div class="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <!-- 职业定位与能力盘点 -->
        <div class="xl:col-span-5 fin-card p-6 space-y-5">
          <h3 class="text-base font-semibold text-slate-900 dark:text-white">职业档案与能力盘点</h3>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-sm">
            <div class="sm:col-span-2">
              <label class="block text-xs font-medium text-slate-500 mb-1">当前岗位 / 行业</label>
              <input
                :value="career.currentRole"
                type="text"
                class="fin-input"
                @change="updateCareerText('currentRole', ($event.target as HTMLInputElement).value)"
              />
            </div>
            <div>
              <label class="block text-xs font-medium text-slate-500 mb-1">当前税后月薪（元）</label>
              <input
                :value="career.currentMonthlySalary"
                type="number"
                step="500"
                class="fin-input num"
                @change="updateCareerNum('currentMonthlySalary', ($event.target as HTMLInputElement).value)"
              />
            </div>
            <div>
              <label class="block text-xs font-medium text-slate-500 mb-1">工作年限（年）</label>
              <input
                :value="career.yearsExperience"
                type="number"
                min="0"
                max="45"
                class="fin-input num"
                @change="updateCareerNum('yearsExperience', ($event.target as HTMLInputElement).value)"
              />
            </div>
            <div class="sm:col-span-2">
              <label class="block text-xs font-medium text-slate-500 mb-1">下一阶段目标岗位 / 转型方向</label>
              <input
                :value="career.targetRole"
                type="text"
                class="fin-input"
                @change="updateCareerText('targetRole', ($event.target as HTMLInputElement).value)"
              />
            </div>
            <div>
              <label class="block text-xs font-medium text-slate-500 mb-1">目标税后月薪（元）</label>
              <input
                :value="career.targetMonthlySalary"
                type="number"
                step="500"
                class="fin-input num"
                @change="updateCareerNum('targetMonthlySalary', ($event.target as HTMLInputElement).value)"
              />
            </div>
            <div>
              <label class="block text-xs font-medium text-slate-500 mb-1">计划达成周期（月）</label>
              <input
                :value="career.targetMonthsToReach"
                type="number"
                min="1"
                max="60"
                class="fin-input num"
                @change="updateCareerNum('targetMonthsToReach', ($event.target as HTMLInputElement).value)"
              />
            </div>
          </div>

          <!-- 已有核心技能 -->
          <div class="space-y-2 pt-2 border-t border-slate-100 dark:border-white/[0.06]">
            <label class="block text-xs font-medium text-slate-500">已具备的核心技能（能赚钱的筹码）</label>
            <div class="flex flex-wrap gap-1.5">
              <span
                v-for="sk in career.coreSkills"
                :key="sk"
                class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-brand-50 dark:bg-brand-950/50 text-brand-800 dark:text-brand-300 border border-brand-200/70 dark:border-brand-800 text-xs font-medium"
              >
                {{ sk }}
                <button type="button" class="opacity-60 hover:opacity-100" @click="removeSkill('coreSkills', sk)">
                  <X class="w-3 h-3" />
                </button>
              </span>
            </div>
            <div class="flex gap-2">
              <input
                v-model="newCoreSkill"
                type="text"
                placeholder="新增优势技能，回车添加"
                class="fin-input !py-2 text-xs"
                @keydown.enter.prevent="addSkill('coreSkills')"
              />
              <button type="button" class="fin-btn-secondary !py-2 text-xs shrink-0" @click="addSkill('coreSkills')">添加</button>
            </div>
          </div>

          <!-- 待补齐关键短板 -->
          <div class="space-y-2">
            <label class="block text-xs font-medium text-slate-500">待补齐的高薪短板（目标岗位刚需）</label>
            <div class="flex flex-wrap gap-1.5">
              <span
                v-for="sk in career.gapSkills"
                :key="sk"
                class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200/70 dark:border-amber-800 text-xs font-medium"
              >
                {{ sk }}
                <button type="button" class="opacity-60 hover:opacity-100" @click="removeSkill('gapSkills', sk)">
                  <X class="w-3 h-3" />
                </button>
              </span>
            </div>
            <div class="flex gap-2">
              <input
                v-model="newGapSkill"
                type="text"
                placeholder="新增待补短板或证书，回车添加"
                class="fin-input !py-2 text-xs"
                @keydown.enter.prevent="addSkill('gapSkills')"
              />
              <button type="button" class="fin-btn-secondary !py-2 text-xs shrink-0" @click="addSkill('gapSkills')">添加</button>
            </div>
          </div>
        </div>

        <!-- 右侧：职业跃迁行动清单 + 私密复盘笔记 -->
        <div class="xl:col-span-7 space-y-5">
          <div class="fin-card p-6 space-y-4">
            <div class="flex items-center justify-between gap-3">
              <div>
                <h3 class="text-base font-semibold text-slate-900 dark:text-white">职业跃迁行动清单</h3>
                <p class="text-xs text-slate-500 mt-0.5">
                  已完成 {{ cr.completedActions }} / {{ cr.totalActions }} 项（完成度 {{ cr.actionCompletionRate }}%）
                </p>
              </div>
              <button type="button" class="fin-btn-primary text-xs !py-2" @click="showActionForm = !showActionForm">
                <Plus class="w-3.5 h-3.5" /> 新增行动项
              </button>
            </div>

            <div class="h-1.5 rounded-full bg-slate-200 dark:bg-white/[0.08] overflow-hidden">
              <div class="h-full rounded-full bg-brand-600 transition-all" :style="{ width: `${cr.actionCompletionRate}%` }"></div>
            </div>

            <div v-if="showActionForm" class="fin-card-muted p-4 space-y-3">
              <input v-model="actionForm.title" type="text" placeholder="具体可执行的职业动作，如：完成 3 份项目案例集 / 考过某证书" class="fin-input text-sm" />
              <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <select v-model="actionForm.category" class="fin-input text-xs">
                  <option v-for="(label, key) in actionCategoryLabels" :key="key" :value="key">{{ label }}</option>
                </select>
                <select v-model="actionForm.horizon" class="fin-input text-xs">
                  <option v-for="(label, key) in horizonLabels" :key="key" :value="key">{{ label }}</option>
                </select>
                <input v-model.number="actionForm.expectedMonthlyGain" type="number" step="500" placeholder="预期月增收(元)" class="fin-input text-xs num" />
              </div>
              <input v-model="actionForm.note" type="text" placeholder="衡量完成的标准或补充备注（可选）" class="fin-input text-xs" />
              <div class="flex justify-end gap-2">
                <button type="button" class="fin-btn-secondary text-xs !py-1.5" @click="showActionForm = false">取消</button>
                <button type="button" class="fin-btn-primary text-xs !py-1.5" @click="submitCareerAction">保存行动</button>
              </div>
            </div>

            <div class="divide-y divide-slate-100 dark:divide-white/[0.06]">
              <div
                v-for="act in career.actions"
                :key="act.id"
                class="py-3.5 first:pt-1 last:pb-0 flex items-start justify-between gap-3"
              >
                <button
                  type="button"
                  class="flex items-start gap-3 text-left flex-1 min-w-0"
                  @click="store.toggleCareerAction(act.id)"
                >
                  <CheckSquare v-if="act.done" class="w-5 h-5 text-brand-700 dark:text-brand-400 shrink-0 mt-0.5" />
                  <Square v-else class="w-5 h-5 text-slate-400 shrink-0 mt-0.5" />
                  <div class="space-y-1 min-w-0">
                    <div :class="['text-sm font-medium', act.done ? 'line-through text-slate-400' : 'text-slate-900 dark:text-white']">
                      {{ act.title }}
                    </div>
                    <div class="flex items-center gap-2 flex-wrap text-xs text-slate-500">
                      <span class="px-2 py-0.5 rounded bg-slate-100 dark:bg-white/[0.06] text-slate-600 dark:text-slate-300">{{ actionCategoryLabels[act.category] }}</span>
                      <span>{{ horizonLabels[act.horizon] }}</span>
                      <span v-if="act.expectedMonthlyGain" class="text-brand-700 dark:text-brand-400 font-medium num">
                        预期 +¥{{ act.expectedMonthlyGain.toLocaleString('zh-CN') }}/月
                      </span>
                    </div>
                    <p v-if="act.note" class="text-xs text-slate-400">{{ act.note }}</p>
                  </div>
                </button>
                <button type="button" class="p-1.5 text-slate-400 hover:text-rose-600 shrink-0" @click="store.deleteCareerAction(act.id)">
                  <Trash2 class="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

          <!-- 私密职业复盘本 -->
          <div class="fin-card p-6 space-y-4">
            <div class="flex items-center justify-between">
              <h3 class="text-base font-semibold text-slate-900 dark:text-white">个人职业复盘本</h3>
              <span class="text-xs text-slate-400">仅本机 AES-256 加密保存</span>
            </div>
            <div class="grid grid-cols-1 gap-3.5 text-sm">
              <div>
                <label class="block text-xs font-medium text-slate-500 mb-1">我的真实优势（别人替代不了我的地方）</label>
                <textarea
                  :value="career.strengthsNote"
                  rows="2"
                  class="fin-input text-xs leading-relaxed"
                  @change="updateCareerText('strengthsNote', ($event.target as HTMLTextAreaElement).value)"
                ></textarea>
              </div>
              <div>
                <label class="block text-xs font-medium text-slate-500 mb-1">当前最大的职业卡点（诚实面对）</label>
                <textarea
                  :value="career.bottleneckNote"
                  rows="2"
                  class="fin-input text-xs leading-relaxed"
                  @change="updateCareerText('bottleneckNote', ($event.target as HTMLTextAreaElement).value)"
                ></textarea>
              </div>
              <div>
                <label class="block text-xs font-medium text-slate-500 mb-1">未来 1 年的职业底线（绝不碰的坑）</label>
                <textarea
                  :value="career.boundaryNote"
                  rows="2"
                  class="fin-input text-xs leading-relaxed"
                  @change="updateCareerText('boundaryNote', ($event.target as HTMLTextAreaElement).value)"
                ></textarea>
              </div>
            </div>
          </div>
        </div>
      </div>
    </template>

    <!-- ==================== 视图 2：人生财务阶段、30 年双轨推演与里程碑 ==================== -->
    <template v-else>
      <div class="fin-card p-6 space-y-5">
        <div class="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div class="text-xs font-medium text-slate-500">当前所处财务周期</div>
            <div class="text-xl font-semibold text-slate-900 dark:text-white mt-0.5">{{ plan.stage.name }}</div>
            <p class="text-sm text-slate-600 dark:text-slate-400 mt-1 max-w-2xl leading-relaxed">{{ plan.stage.summary }}</p>
          </div>
          <div class="fin-card-muted px-5 py-3.5 text-right shrink-0">
            <div class="text-xs text-slate-500">距「{{ plan.stage.nextStageName }}」</div>
            <div class="text-xl font-semibold num text-slate-900 dark:text-white mt-0.5">
              {{ plan.stage.gapToNextStage > 0 ? formatCurrency(plan.stage.gapToNextStage, privacy) : '已达成' }}
            </div>
          </div>
        </div>

        <div class="grid grid-cols-5 gap-2.5">
          <div v-for="(label, idx) in stageNames" :key="label" class="space-y-1.5">
            <div
              :class="[
                'h-2 rounded-full transition-all',
                idx + 1 < plan.stage.index ? 'bg-brand-600' : idx + 1 === plan.stage.index ? 'bg-slate-900 dark:bg-brand-400' : 'bg-slate-200 dark:bg-white/[0.08]'
              ]"
            ></div>
            <div :class="['text-xs truncate', idx + 1 === plan.stage.index ? 'font-semibold text-slate-900 dark:text-white' : 'text-slate-400']">
              {{ idx + 1 }}. {{ label }}
            </div>
          </div>
        </div>

        <div class="grid grid-cols-2 lg:grid-cols-4 gap-4 pt-3 border-t border-slate-100 dark:border-white/[0.06]">
          <div>
            <div class="text-xs text-slate-500">当前净资产</div>
            <div :class="['text-lg font-semibold num mt-0.5', plan.currentNetWorth < 0 ? 'text-rose-700 dark:text-rose-400' : 'text-brand-700 dark:text-brand-400']">
              {{ formatCurrency(plan.currentNetWorth, privacy) }}
            </div>
          </div>
          <div>
            <div class="text-xs text-slate-500">6 个月应急金标准</div>
            <div class="text-lg font-semibold num text-slate-900 dark:text-white mt-0.5">{{ formatCurrency(plan.emergencyFundTarget, privacy) }}</div>
          </div>
          <div>
            <div class="text-xs text-slate-500">预计清零负债年龄</div>
            <div class="text-lg font-semibold num text-slate-900 dark:text-white mt-0.5">
              {{ plan.totalDebt > 0 ? `${plan.debtFreeAgeDisciplined} 岁` : '已无负债' }}
            </div>
          </div>
          <div>
            <div class="text-xs text-slate-500">10 年后职业跃迁+自律净差额</div>
            <div class="text-lg font-semibold num text-brand-700 dark:text-brand-400 mt-0.5">
              +{{ formatCompactCurrency(Math.max(0, plan.tenYearDiff), privacy) }}
            </div>
          </div>
        </div>
      </div>

      <!-- 30 年推演图 + 基础参数 -->
      <div class="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div class="xl:col-span-8 fin-card p-6 space-y-4">
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-2">
              <TrendingUp class="w-4 h-4 text-brand-700 dark:text-brand-400" />
              <h2 class="text-base font-semibold text-slate-900 dark:text-white">未来 30 年净资产推演（已联动职业目标薪资）</h2>
            </div>
          </div>
          <EChartBox :option="projectionChartOption" height="300px" />
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-5 pt-3 border-t border-slate-100 dark:border-white/[0.06]">
            <div class="space-y-1.5">
              <div class="flex items-center justify-between text-xs">
                <span class="text-slate-600 dark:text-slate-400">副业 / 额外月增收</span>
                <span class="font-semibold num text-slate-900 dark:text-white">+¥{{ profile.sideIncomeMonthly }}/月</span>
              </div>
              <input
                :value="profile.sideIncomeMonthly"
                type="range"
                min="0"
                max="8000"
                step="200"
                class="w-full accent-brand-600"
                @input="updateLifeNum('sideIncomeMonthly', ($event.target as HTMLInputElement).value)"
              />
            </div>
            <div class="space-y-1.5">
              <div class="flex items-center justify-between text-xs">
                <span class="text-slate-600 dark:text-slate-400">每月压缩非必要消费</span>
                <span class="font-semibold num text-slate-900 dark:text-white">-¥{{ profile.monthlySpendCut }}/月</span>
              </div>
              <input
                :value="profile.monthlySpendCut"
                type="range"
                min="0"
                max="3000"
                step="100"
                class="w-full accent-brand-600"
                @input="updateLifeNum('monthlySpendCut', ($event.target as HTMLInputElement).value)"
              />
            </div>
          </div>
        </div>

        <div class="xl:col-span-4 fin-card p-6 space-y-4">
          <h2 class="text-base font-semibold text-slate-900 dark:text-white">人生推演参数</h2>
          <div class="grid grid-cols-2 gap-3.5 text-sm">
            <div>
              <label class="block text-xs text-slate-500 mb-1">当前年龄</label>
              <input :value="profile.currentAge" type="number" min="18" max="65" class="fin-input num" @change="updateLifeNum('currentAge', ($event.target as HTMLInputElement).value)" />
            </div>
            <div>
              <label class="block text-xs text-slate-500 mb-1">期望自由年龄</label>
              <input :value="profile.targetFreedomAge" type="number" min="30" max="75" class="fin-input num" @change="updateLifeNum('targetFreedomAge', ($event.target as HTMLInputElement).value)" />
            </div>
            <div class="col-span-2">
              <label class="block text-xs text-slate-500 mb-1">每月刚需生活底线（元）</label>
              <input :value="profile.monthlyEssentialCost" type="number" step="200" class="fin-input num" @change="updateLifeNum('monthlyEssentialCost', ($event.target as HTMLInputElement).value)" />
            </div>
            <div>
              <label class="block text-xs text-slate-500 mb-1">预期年涨薪 (%)</label>
              <input :value="profile.expectedSalaryGrowth" type="number" step="0.5" class="fin-input num" @change="updateLifeNum('expectedSalaryGrowth', ($event.target as HTMLInputElement).value)" />
            </div>
            <div>
              <label class="block text-xs text-slate-500 mb-1">保守理财年化 (%)</label>
              <input :value="profile.expectedInvestReturn" type="number" step="0.5" class="fin-input num" @change="updateLifeNum('expectedInvestReturn', ($event.target as HTMLInputElement).value)" />
            </div>
          </div>
          <div class="fin-card-muted p-3.5 text-xs text-slate-500 leading-relaxed">
            基础财务自主参考线（25 倍年刚需）：<strong class="text-slate-900 dark:text-white num">{{ formatCompactCurrency(plan.freedomNumber, privacy) }}</strong>
          </div>
        </div>
      </div>

      <!-- 人生里程碑 -->
      <div class="fin-card p-6 space-y-4">
        <div class="flex items-center justify-between">
          <div class="flex items-center gap-2">
            <Flag class="w-4 h-4 text-brand-700 dark:text-brand-400" />
            <h2 class="text-base font-semibold text-slate-900 dark:text-white">人生重大目标与可行性体检</h2>
          </div>
          <button type="button" class="fin-btn-secondary text-xs !py-2" @click="showMilestoneForm = !showMilestoneForm">
            <Plus class="w-3.5 h-3.5" /> 添加目标
          </button>
        </div>

        <div v-if="showMilestoneForm" class="fin-card-muted p-4 space-y-3">
          <div class="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <input v-model="msForm.title" type="text" placeholder="目标名称，如：买房首付 / 创业启动金" class="fin-input text-sm sm:col-span-2" />
            <input v-model.number="msForm.targetAge" type="number" min="20" max="80" placeholder="目标年龄" class="fin-input text-sm num" />
            <input v-model.number="msForm.targetAmount" type="number" step="10000" placeholder="所需金额(元)" class="fin-input text-sm num" />
          </div>
          <div class="flex flex-col sm:flex-row gap-3 justify-between">
            <div class="flex gap-2 flex-1">
              <select v-model="msForm.category" class="fin-input !w-auto text-xs">
                <option v-for="(label, key) in milestoneCatLabels" :key="key" :value="key">{{ label }}</option>
              </select>
              <input v-model="msForm.note" type="text" placeholder="备注（可选）" class="fin-input text-xs" />
            </div>
            <div class="flex gap-2 justify-end">
              <button type="button" class="fin-btn-secondary text-xs !py-1.5" @click="showMilestoneForm = false">取消</button>
              <button type="button" class="fin-btn-primary text-xs !py-1.5" @click="addMilestone">保存</button>
            </div>
          </div>
        </div>

        <div class="divide-y divide-slate-100 dark:divide-white/[0.06]">
          <div
            v-for="ev in plan.milestoneEvaluations"
            :key="ev.milestone.id"
            class="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div class="flex items-start gap-3.5">
              <div class="w-12 h-11 rounded-xl bg-slate-100 dark:bg-white/[0.06] text-slate-800 dark:text-slate-200 flex flex-col items-center justify-center shrink-0">
                <span class="text-[10px] text-slate-400">{{ ev.yearsAway }}年后</span>
                <span class="text-xs font-semibold num">{{ ev.milestone.targetAge }}岁</span>
              </div>
              <div>
                <div class="text-sm font-semibold text-slate-900 dark:text-white">{{ ev.milestone.title }}</div>
                <div class="text-xs text-slate-500 mt-0.5 num">
                  目标 {{ formatCompactCurrency(ev.milestone.targetAmount, privacy) }} · 届时预计净资产
                  <strong class="text-slate-800 dark:text-slate-200">{{ formatCompactCurrency(ev.projectedDisciplinedNetWorth, privacy) }}</strong>
                </div>
                <div v-if="ev.shortfallAmount > 0" class="text-xs text-rose-600 dark:text-rose-400 mt-0.5 num">
                  存在缺口 {{ formatCompactCurrency(ev.shortfallAmount, privacy) }}，需额外开源/节流约 ¥{{ ev.extraMonthlyNeeded }}/月
                </div>
              </div>
            </div>
            <div class="flex items-center gap-3 shrink-0">
              <span v-if="ev.status === 'achievable'" class="inline-flex items-center gap-1 text-xs font-medium text-brand-700 dark:text-brand-400">
                <CheckCircle2 class="w-4 h-4" /> 稳妥可达
              </span>
              <span v-else-if="ev.status === 'tight'" class="inline-flex items-center gap-1 text-xs font-medium text-amber-700 dark:text-amber-400">
                <CheckCircle2 class="w-4 h-4" /> 达成职业目标可达
              </span>
              <span v-else class="inline-flex items-center gap-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                <AlertTriangle class="w-4 h-4" /> 存在资金缺口
              </span>
              <button type="button" class="p-1.5 text-slate-400 hover:text-rose-600" @click="store.deleteLifeMilestone(ev.milestone.id)">
                <Trash2 class="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- 三阶段路线图 -->
      <div class="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div v-for="phase in plan.roadmap" :key="phase.horizon" class="fin-card p-6 space-y-3">
          <div>
            <div class="text-xs font-medium text-slate-400">{{ phase.horizon }}</div>
            <h3 class="text-sm font-semibold text-slate-900 dark:text-white mt-1">{{ phase.title }}</h3>
          </div>
          <ul class="space-y-2 text-xs text-slate-600 dark:text-slate-300 leading-relaxed list-disc pl-4">
            <li v-for="(pt, i) in phase.points" :key="i">{{ pt }}</li>
          </ul>
        </div>
      </div>
    </template>
  </div>
</template>
