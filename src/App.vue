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
  <div v-if="!store.initialized" class="min-h-screen flex items-center justify-center bg-[#f7f5f0] dark:bg-[#111312] text-stone-500 text-sm">
    正在载入本地加密存储...
  </div>

  <UnlockView v-else-if="!store.isUnlocked" />

  <div v-else class="min-h-screen flex flex-col lg:flex-row bg-[#f7f5f0] dark:bg-[#111312] text-stone-900 dark:text-stone-100">
    <!-- 桌面端暖纸灰双层侧边栏 -->
    <aside class="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 border-r border-[#e5e0d5] dark:border-[#242a27] bg-[#efeCE4]/85 dark:bg-[#151817] px-4 py-6 justify-between z-30">
      <div class="space-y-6">
        <div class="flex items-center gap-3 px-2">
          <div class="w-9 h-9 rounded-xl bg-[#121f1b] dark:bg-[#f5f3ee] text-white dark:text-[#121f1b] flex items-center justify-center shadow-sm">
            <ShieldCheck class="w-4 h-4" />
          </div>
          <div>
            <div class="font-semibold text-[15px] tracking-tight leading-none">清账 Vault</div>
            <div class="text-[11px] text-stone-500 dark:text-stone-400 mt-1">离线加密 · 个人财富</div>
          </div>
        </div>

        <button
          type="button"
          class="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#121f1b] hover:bg-[#1d2f29] dark:bg-brand-600 dark:hover:bg-brand-500 text-white py-2.5 px-4 text-sm font-medium shadow-sm transition"
          @click="store.openQuickAdd()"
        >
          <Plus class="w-4 h-4" /> 记一笔 <span class="text-[11px] opacity-65 ml-1 font-mono">N</span>
        </button>

        <nav class="space-y-1">
          <button
            v-for="item in navItems"
            :key="item.key"
            type="button"
            :class="[
              'w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm transition',
              store.activeTab === item.key
                ? 'bg-white dark:bg-[#212724] text-stone-900 dark:text-white font-semibold shadow-soft'
                : 'text-stone-600 dark:text-stone-400 hover:bg-white/60 dark:hover:bg-[#1d2220] hover:text-stone-900 dark:hover:text-stone-200'
            ]"
            @click="selectTab(item.key)"
          >
            <component
              :is="item.icon"
              :class="['w-4 h-4 shrink-0', store.activeTab === item.key ? 'text-brand-700 dark:text-brand-400' : 'opacity-75']"
            />
            <span>{{ item.label }}</span>
          </button>
        </nav>
      </div>

      <div class="space-y-2.5 pt-4 border-t border-[#e2ddd1] dark:border-[#242a27]">
        <div class="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            class="flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-medium text-stone-600 dark:text-stone-300 hover:bg-white/70 dark:hover:bg-[#212724] transition"
            @click="store.togglePrivacyMode()"
          >
            <EyeOff v-if="store.vault.settings.privacyMode" class="w-3.5 h-3.5 text-brand-700 dark:text-brand-400" />
            <Eye v-else class="w-3.5 h-3.5" />
            <span>{{ store.vault.settings.privacyMode ? '已脱敏' : '脱敏' }}</span>
          </button>
          <button
            type="button"
            class="flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-medium text-stone-600 dark:text-stone-300 hover:bg-white/70 dark:hover:bg-[#212724] transition"
            @click="store.toggleTheme()"
          >
            <Sun v-if="store.vault.settings.theme === 'dark'" class="w-3.5 h-3.5" />
            <Moon v-else class="w-3.5 h-3.5" />
            <span>{{ store.vault.settings.theme === 'dark' ? '浅色' : '深色' }}</span>
          </button>
        </div>

        <button
          type="button"
          class="w-full flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-medium text-stone-700 dark:text-stone-300 bg-white/75 dark:bg-[#1d2220] border border-[#dfd9cc] dark:border-[#2c332f] hover:bg-white dark:hover:bg-[#242a27] transition"
          @click="store.lockVault('已加密锁定')"
        >
          <Lock class="w-3.5 h-3.5" /> 锁定金库
        </button>

        <div class="text-[11px] text-center text-stone-400">
          {{ store.isSaving ? '正在加密保存...' : 'AES-256 密文已同步' }}
        </div>
      </div>
    </aside>

    <!-- 移动端顶部栏（适配 iPhone 刘海/灵动岛安全区） -->
    <header class="lg:hidden sticky top-0 z-30 bg-[#f7f5f0]/95 dark:bg-[#151817]/95 backdrop-blur-md border-b border-[#e5e0d5] dark:border-[#242a27] px-4 pt-[calc(0.75rem+env(safe-area-inset-top))] pb-3 flex items-center justify-between">
      <div class="flex items-center gap-2.5">
        <div class="w-8 h-8 rounded-xl bg-[#121f1b] dark:bg-[#f5f3ee] text-white dark:text-[#121f1b] flex items-center justify-center">
          <ShieldCheck class="w-4 h-4" />
        </div>
        <span class="font-semibold text-sm">清账 Vault</span>
      </div>
      <div class="flex items-center gap-1">
        <button type="button" class="p-2 rounded-xl text-stone-500 hover:bg-white/70 dark:hover:bg-[#212724]" @click="store.togglePrivacyMode()">
          <EyeOff v-if="store.vault.settings.privacyMode" class="w-4 h-4 text-brand-700" />
          <Eye v-else class="w-4 h-4" />
        </button>
        <button type="button" class="p-2 rounded-xl text-stone-500 hover:bg-white/70 dark:hover:bg-[#212724]" @click="store.toggleTheme()">
          <Sun v-if="store.vault.settings.theme === 'dark'" class="w-4 h-4" />
          <Moon v-else class="w-4 h-4" />
        </button>
        <button type="button" class="p-2 rounded-xl text-stone-500 hover:bg-white/70 dark:hover:bg-[#212724]" @click="store.lockVault('已加密锁定')">
          <Lock class="w-4 h-4" />
        </button>
      </div>
    </header>

    <!-- 主内容区（更舒展的宽度与留白） -->
    <main class="flex-1 lg:pl-64 pb-24 lg:pb-12">
      <div class="max-w-6xl mx-auto px-4 sm:px-8 lg:px-10 py-6 sm:py-8">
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

    <!-- 移动端悬浮记账按钮 -->
    <button
      type="button"
      class="lg:hidden fixed right-4 bottom-20 z-30 w-12 h-12 rounded-full bg-[#121f1b] dark:bg-brand-600 text-white shadow-lg flex items-center justify-center active:scale-95 transition"
      aria-label="记一笔"
      @click="store.openQuickAdd()"
    >
      <Plus class="w-5 h-5" />
    </button>

    <!-- 移动端 5 格底部导航（适配 iPhone 全面屏底部安全区） -->
    <nav class="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-[#faf8f4]/95 dark:bg-[#151817]/95 backdrop-blur-md border-t border-[#e5e0d5] dark:border-[#242a27] px-2 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] grid grid-cols-5">
      <button
        v-for="item in primaryMobileTabs"
        :key="item.key"
        type="button"
        :class="[
          'flex flex-col items-center justify-center gap-0.5 py-1 rounded-xl text-[11px] transition',
          store.activeTab === item.key ? 'text-brand-700 dark:text-brand-400 font-semibold' : 'text-stone-400'
        ]"
        @click="selectTab(item.key)"
      >
        <component :is="item.icon" class="w-4 h-4" />
        <span>{{ item.short }}</span>
      </button>

      <button
        type="button"
        :class="[
          'flex flex-col items-center justify-center gap-0.5 py-1 rounded-xl text-[11px] transition',
          secondaryMobileTabs.some((t) => t.key === store.activeTab) || mobileMoreOpen
            ? 'text-brand-700 dark:text-brand-400 font-semibold'
            : 'text-stone-400'
        ]"
        @click="mobileMoreOpen = !mobileMoreOpen"
      >
        <MoreHorizontal class="w-4 h-4" />
        <span>更多</span>
      </button>
    </nav>

    <!-- 移动端更多面板 -->
    <Teleport to="body">
      <div
        v-if="mobileMoreOpen"
        class="lg:hidden fixed inset-0 z-40 bg-stone-950/50 flex items-end"
        @click.self="mobileMoreOpen = false"
      >
        <div class="w-full bg-[#faf8f4] dark:bg-[#191d1b] rounded-t-2xl border-t border-[#e5e0d5] dark:border-[#2a302d] p-5 pb-7 space-y-4">
          <div class="flex items-center justify-between">
            <span class="text-sm font-semibold text-stone-700 dark:text-stone-200">更多模块</span>
            <button type="button" class="p-1 text-stone-400" @click="mobileMoreOpen = false">
              <X class="w-4 h-4" />
            </button>
          </div>
          <div class="grid grid-cols-2 gap-3">
            <button
              v-for="item in secondaryMobileTabs"
              :key="item.key"
              type="button"
              :class="[
                'flex items-center gap-2.5 px-4 py-3.5 rounded-xl border text-sm font-medium transition',
                store.activeTab === item.key
                  ? 'border-brand-600 bg-white dark:bg-[#212724] text-brand-700 dark:text-brand-400'
                  : 'border-[#e5e0d5] dark:border-[#2a302d] bg-white/80 dark:bg-[#151817] text-stone-700 dark:text-stone-300'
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
          'fixed top-5 right-5 z-[60] max-w-sm rounded-xl px-4 py-3 text-xs font-medium shadow-lg border',
          store.toastMessage.tone === 'success'
            ? 'bg-[#121f1b] text-white border-[#223630]'
            : store.toastMessage.tone === 'warning'
              ? 'bg-amber-700 text-white border-amber-600'
              : store.toastMessage.tone === 'error'
                ? 'bg-rose-700 text-white border-rose-600'
                : 'bg-stone-900 text-white border-stone-800'
        ]"
      >
        {{ store.toastMessage.text }}
      </div>
    </Transition>
  </Teleport>
</template>
