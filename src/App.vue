<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import {
  LayoutDashboard,
  CreditCard,
  ArrowLeftRight,
  Shield,
  Compass,
  Upload,
  CalendarRange,
  Lock,
  Plus,
  Eye,
  EyeOff,
  Sun,
  Moon,
  MoreHorizontal,
  X,
  ShieldCheck
} from 'lucide-vue-next'
import { useVaultStore, type NavTab } from '@/stores/vaultStore'
import UnlockView from '@/views/UnlockView.vue'
import DashboardView from '@/views/DashboardView.vue'
import DebtsView from '@/views/DebtsView.vue'
import CashflowView from '@/views/CashflowView.vue'
import DisciplineView from '@/views/DisciplineView.vue'
import LifePlanView from '@/views/LifePlanView.vue'
import ImportView from '@/views/ImportView.vue'
import PlannerView from '@/views/PlannerView.vue'
import SecurityView from '@/views/SecurityView.vue'
import QuickAddModal from '@/components/QuickAddModal.vue'

const store = useVaultStore()
const mobileMoreOpen = ref(false)

const navItems: Array<{ key: NavTab; label: string; short: string; icon: unknown; group: 'primary' | 'secondary' }> = [
  { key: 'dashboard', label: '财务总览', short: '总览', icon: LayoutDashboard, group: 'primary' },
  { key: 'debts', label: '负债明细', short: '负债', icon: CreditCard, group: 'primary' },
  { key: 'cashflow', label: '收支与自动记账', short: '收支', icon: ArrowLeftRight, group: 'primary' },
  { key: 'life', label: '人生与职业规划', short: '规划', icon: Compass, group: 'primary' },
  { key: 'discipline', label: '消费约束', short: '约束', icon: Shield, group: 'secondary' },
  { key: 'import', label: '账单导入', short: '导入', icon: Upload, group: 'secondary' },
  { key: 'planner', label: '还款测算', short: '测算', icon: CalendarRange, group: 'secondary' },
  { key: 'security', label: '安全与备份', short: '安全', icon: ShieldCheck, group: 'secondary' }
]

const primaryMobileTabs = navItems.filter((i) => i.group === 'primary')
const secondaryMobileTabs = navItems.filter((i) => i.group === 'secondary')

function selectTab(tab: NavTab) {
  store.activeTab = tab
  mobileMoreOpen.value = false
}

function onUserActivity() {
  store.resetAutoLockTimer()
}

function onKeyDown(e: KeyboardEvent) {
  if (!store.isUnlocked) return
  const target = e.target as HTMLElement | null
  const inInput = target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)
  if (!inInput && e.key.toLowerCase() === 'n' && !e.ctrlKey && !e.metaKey && !e.altKey) {
    e.preventDefault()
    store.openQuickAdd()
  }
}

onMounted(() => {
  void store.initApp()
  window.addEventListener('pointerdown', onUserActivity, { passive: true })
  window.addEventListener('keydown', onKeyDown)
})

onBeforeUnmount(() => {
  window.removeEventListener('pointerdown', onUserActivity)
  window.removeEventListener('keydown', onKeyDown)
})
</script>

<template>
  <div v-if="!store.initialized" class="min-h-screen flex items-center justify-center bg-[#090b10] text-slate-400 text-sm">
    正在载入加密金库...
  </div>

  <UnlockView v-else-if="!store.isUnlocked" />

  <div v-else class="min-h-screen flex flex-col lg:flex-row bg-[#f4f6fa] dark:bg-[#090b10] text-slate-900 dark:text-slate-100">
    <!-- 桌面端黑曜石专业侧边栏 -->
    <aside class="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 border-r border-slate-200/80 dark:border-white/[0.07] bg-white dark:bg-[#0d1017] px-4 py-6 justify-between z-30">
      <div class="space-y-6">
        <div class="flex items-center gap-3 px-2">
          <div class="w-9 h-9 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-[#090b10] flex items-center justify-center shadow-sm">
            <ShieldCheck class="w-4 h-4" />
          </div>
          <div>
            <div class="font-semibold text-[15px] tracking-tight leading-none text-slate-900 dark:text-white">清账 Vault</div>
            <div class="text-[11px] text-emerald-600 dark:text-emerald-400 mt-1 font-mono">AES-256 · OFFLINE</div>
          </div>
        </div>

        <button type="button" class="fin-btn-primary w-full justify-center" @click="store.openQuickAdd()">
          <Plus class="w-4 h-4" /> 记一笔 <span class="text-[11px] opacity-60 ml-1 font-mono">N</span>
        </button>

        <nav class="space-y-1">
          <button
            v-for="item in navItems"
            :key="item.key"
            type="button"
            :class="[
              'w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm transition',
              store.activeTab === item.key
                ? 'bg-slate-100 dark:bg-white/[0.09] text-slate-900 dark:text-white font-semibold'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-white/[0.04] hover:text-slate-900 dark:hover:text-slate-200'
            ]"
            @click="selectTab(item.key)"
          >
            <component
              :is="item.icon"
              :class="['w-4 h-4 shrink-0', store.activeTab === item.key ? 'text-brand-600 dark:text-brand-400' : 'opacity-70']"
            />
            <span>{{ item.label }}</span>
          </button>
        </nav>
      </div>

      <div class="space-y-2.5 pt-4 border-t border-slate-100 dark:border-white/[0.07]">
        <div class="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            class="flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06] transition"
            @click="store.togglePrivacyMode()"
          >
            <EyeOff v-if="store.vault.settings.privacyMode" class="w-3.5 h-3.5 text-brand-400" />
            <Eye v-else class="w-3.5 h-3.5" />
            <span>{{ store.vault.settings.privacyMode ? '已脱敏' : '脱敏' }}</span>
          </button>
          <button
            type="button"
            class="flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06] transition"
            @click="store.toggleTheme()"
          >
            <Sun v-if="store.vault.settings.theme === 'dark'" class="w-3.5 h-3.5 text-amber-400" />
            <Moon v-else class="w-3.5 h-3.5" />
            <span>{{ store.vault.settings.theme === 'dark' ? '浅色' : '深黑' }}</span>
          </button>
        </div>

        <button
          type="button"
          class="w-full flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-medium text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-white/[0.04] border border-slate-200 dark:border-white/[0.08] hover:bg-slate-200 dark:hover:bg-white/[0.08] transition"
          @click="store.lockVault('已加密锁定')"
        >
          <Lock class="w-3.5 h-3.5" /> 锁定金库
        </button>

        <div class="text-[11px] text-center text-slate-500 font-mono">
          {{ store.isSaving ? 'ENCRYPTING...' : 'LOCAL VAULT SYNCED' }}
        </div>
      </div>
    </aside>

    <!-- 移动端原生暗黑毛玻璃顶栏（适配 iPhone 灵动岛安全区） -->
    <header class="lg:hidden sticky top-0 z-30 bg-white/85 dark:bg-[#090b10]/85 backdrop-blur-xl border-b border-slate-200/80 dark:border-white/[0.07] px-4 pt-[calc(0.65rem+env(safe-area-inset-top))] pb-2.5 flex items-center justify-between">
      <div class="flex items-center gap-2.5">
        <div class="w-7 h-7 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-[#090b10] flex items-center justify-center">
          <ShieldCheck class="w-4 h-4" />
        </div>
        <span class="font-semibold text-[15px] tracking-tight text-slate-900 dark:text-white">清账 Vault</span>
      </div>
      <div class="flex items-center gap-0.5">
        <button type="button" class="p-2 rounded-xl text-slate-500 dark:text-slate-400 hover:bg-white/[0.06]" @click="store.togglePrivacyMode()">
          <EyeOff v-if="store.vault.settings.privacyMode" class="w-4 h-4 text-brand-400" />
          <Eye v-else class="w-4 h-4" />
        </button>
        <button type="button" class="p-2 rounded-xl text-slate-500 dark:text-slate-400 hover:bg-white/[0.06]" @click="store.toggleTheme()">
          <Sun v-if="store.vault.settings.theme === 'dark'" class="w-4 h-4 text-amber-400" />
          <Moon v-else class="w-4 h-4" />
        </button>
        <button type="button" class="p-2 rounded-xl text-slate-500 dark:text-slate-400 hover:bg-white/[0.06]" @click="store.lockVault('已加密锁定')">
          <Lock class="w-4 h-4" />
        </button>
      </div>
    </header>

    <!-- 主内容区 -->
    <main class="flex-1 lg:pl-64 pb-28 lg:pb-12">
      <div class="max-w-6xl mx-auto px-3.5 sm:px-7 lg:px-10 py-4 sm:py-7">
        <DashboardView v-if="store.activeTab === 'dashboard'" />
        <DebtsView v-else-if="store.activeTab === 'debts'" />
        <CashflowView v-else-if="store.activeTab === 'cashflow'" />
        <DisciplineView v-else-if="store.activeTab === 'discipline'" />
        <LifePlanView v-else-if="store.activeTab === 'life'" />
        <ImportView v-else-if="store.activeTab === 'import'" />
        <PlannerView v-else-if="store.activeTab === 'planner'" />
        <SecurityView v-else-if="store.activeTab === 'security'" />
      </div>
    </main>

    <!-- 移动端悬浮极速记账按钮 -->
    <button
      type="button"
      class="lg:hidden fixed right-4 bottom-[calc(4.6rem+env(safe-area-inset-bottom))] z-30 w-12 h-12 rounded-full bg-slate-900 dark:bg-white text-white dark:text-[#090b10] shadow-glow flex items-center justify-center active:scale-95 transition"
      aria-label="记一笔"
      @click="store.openQuickAdd()"
    >
      <Plus class="w-5 h-5 stroke-[2.5]" />
    </button>

    <!-- 移动端 5 格毛玻璃原生底栏（适配 iPhone 底部安全区） -->
    <nav class="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white/90 dark:bg-[#0d1017]/90 backdrop-blur-xl border-t border-slate-200/80 dark:border-white/[0.08] px-2 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] grid grid-cols-5">
      <button
        v-for="item in primaryMobileTabs"
        :key="item.key"
        type="button"
        :class="[
          'flex flex-col items-center justify-center gap-1 py-0.5 rounded-xl text-[10px] transition',
          store.activeTab === item.key ? 'text-slate-900 dark:text-white font-semibold' : 'text-slate-400 dark:text-slate-500'
        ]"
        @click="selectTab(item.key)"
      >
        <component
          :is="item.icon"
          :class="['w-[18px] h-[18px]', store.activeTab === item.key ? 'text-brand-600 dark:text-brand-400' : '']"
        />
        <span>{{ item.short }}</span>
      </button>

      <button
        type="button"
        :class="[
          'flex flex-col items-center justify-center gap-1 py-0.5 rounded-xl text-[10px] transition',
          secondaryMobileTabs.some((t) => t.key === store.activeTab) || mobileMoreOpen
            ? 'text-slate-900 dark:text-white font-semibold'
            : 'text-slate-400 dark:text-slate-500'
        ]"
        @click="mobileMoreOpen = !mobileMoreOpen"
      >
        <MoreHorizontal
          :class="['w-[18px] h-[18px]', secondaryMobileTabs.some((t) => t.key === store.activeTab) || mobileMoreOpen ? 'text-brand-600 dark:text-brand-400' : '']"
        />
        <span>更多</span>
      </button>
    </nav>

    <!-- 移动端更多面板 -->
    <Teleport to="body">
      <div
        v-if="mobileMoreOpen"
        class="lg:hidden fixed inset-0 z-40 bg-black/70 backdrop-blur-sm flex items-end"
        @click.self="mobileMoreOpen = false"
      >
        <div class="w-full bg-white dark:bg-[#11151e] rounded-t-3xl border-t border-slate-200 dark:border-white/[0.1] p-5 pb-[calc(1.75rem+env(safe-area-inset-bottom))] space-y-4">
          <div class="w-10 h-1 rounded-full bg-slate-300 dark:bg-white/20 mx-auto"></div>
          <div class="flex items-center justify-between">
            <span class="text-sm font-semibold text-slate-900 dark:text-white">更多功能</span>
            <button type="button" class="p-1 text-slate-400" @click="mobileMoreOpen = false">
              <X class="w-4 h-4" />
            </button>
          </div>
          <div class="grid grid-cols-2 gap-3">
            <button
              v-for="item in secondaryMobileTabs"
              :key="item.key"
              type="button"
              :class="[
                'flex items-center gap-2.5 px-4 py-3.5 rounded-2xl border text-sm font-medium transition',
                store.activeTab === item.key
                  ? 'border-brand-500 bg-brand-500/10 text-brand-600 dark:text-brand-400'
                  : 'border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-white/[0.03] text-slate-700 dark:text-slate-200'
              ]"
              @click="selectTab(item.key)"
            >
              <component :is="item.icon" class="w-4 h-4 shrink-0" />
              <span>{{ item.label }}</span>
            </button>
          </div>
        </div>
      </div>
    </Teleport>

    <QuickAddModal />
  </div>

  <!-- 全局轻提示 -->
  <Teleport to="body">
    <Transition
      enter-active-class="transition duration-200 ease-out"
      enter-from-class="opacity-0 -translate-y-2"
      enter-to-class="opacity-100 translate-y-0"
      leave-active-class="transition duration-150 ease-in"
      leave-from-class="opacity-100 translate-y-0"
      leave-to-class="opacity-0 -translate-y-2"
    >
      <div
        v-if="store.toastMessage"
        :class="[
          'fixed top-4 left-4 right-4 sm:left-auto sm:right-5 sm:max-w-sm z-[60] rounded-xl px-4 py-3 text-xs font-semibold shadow-2xl border backdrop-blur-xl',
          store.toastMessage.tone === 'success'
            ? 'bg-emerald-950/95 text-emerald-200 border-emerald-500/35'
            : store.toastMessage.tone === 'warning'
              ? 'bg-amber-950/95 text-amber-200 border-amber-500/35'
              : store.toastMessage.tone === 'error'
                ? 'bg-rose-950/95 text-rose-200 border-rose-500/35'
                : 'bg-[#161b26]/95 text-white border-white/15'
        ]"
      >
        {{ store.toastMessage.text }}
      </div>
    </Transition>
  </Teleport>
</template>
