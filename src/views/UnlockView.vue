<script setup lang="ts">
import { ref } from 'vue'
import { ShieldCheck, Lock, Upload, WifiOff, Eye, EyeOff, ArrowRight } from 'lucide-vue-next'
import { useVaultStore } from '@/stores/vaultStore'

const store = useVaultStore()

const password = ref('')
const confirmPassword = ref('')
const showPassword = ref(false)
const withDemo = ref(true)
const errorMsg = ref('')
const loading = ref(false)
const restoreMode = ref(false)
const backupFileText = ref('')
const backupFileName = ref('')

async function handleUnlock() {
  errorMsg.value = ''
  if (!password.value) {
    errorMsg.value = '请输入主密码'
    return
  }
  loading.value = true
  try {
    await store.unlockVault(password.value)
  } catch (err) {
    errorMsg.value = err instanceof Error ? err.message : '解锁失败'
  } finally {
    loading.value = false
  }
}

async function handleCreate() {
  errorMsg.value = ''
  if (password.value.length < 4) {
    errorMsg.value = '主密码至少需要 4 位字符'
    return
  }
  if (password.value !== confirmPassword.value) {
    errorMsg.value = '两次输入的主密码不一致'
    return
  }
  loading.value = true
  try {
    await store.createVault(password.value, withDemo.value)
  } catch (err) {
    errorMsg.value = err instanceof Error ? err.message : '创建金库失败'
  } finally {
    loading.value = false
  }
}

function onSelectBackupFile(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  backupFileName.value = file.name
  const reader = new FileReader()
  reader.onload = () => {
    backupFileText.value = String(reader.result || '')
  }
  reader.readAsText(file)
}

async function handleRestore() {
  errorMsg.value = ''
  if (!backupFileText.value) {
    errorMsg.value = '请先选择 .vault 加密备份文件'
    return
  }
  if (!password.value) {
    errorMsg.value = '请输入该备份文件的主密码'
    return
  }
  loading.value = true
  try {
    await store.importEncryptedBackup(backupFileText.value, password.value)
  } catch (err) {
    errorMsg.value = err instanceof Error ? err.message : '恢复备份失败'
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <div class="min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-[#faf8f4] dark:bg-[#111312] text-stone-900 dark:text-stone-100">
    <!-- 左侧全高建筑编辑展板（告别孤零零的小盒子） -->
    <section
      class="lg:col-span-6 xl:col-span-7 relative bg-[#121f1b] text-[#f5f3ee] p-8 sm:p-12 xl:p-16 flex flex-col justify-between"
    >
      <!-- 顶部品牌 -->
      <div class="relative z-10 flex items-center justify-between">
        <div class="flex items-center gap-3">
          <div class="w-10 h-10 rounded-xl bg-[#f5f3ee] text-[#121f1b] flex items-center justify-center shadow-sm">
            <ShieldCheck class="w-5 h-5" />
          </div>
          <div>
            <div class="text-base font-semibold tracking-tight text-white">清账 Vault</div>
            <div class="text-xs text-[#a8b5af]">个人债务 · 现金流 · 职业与人生规划</div>
          </div>
        </div>

        <span class="hidden sm:inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/[0.07] border border-white/10 text-xs text-[#c7d3cd]">
          <WifiOff class="w-3.5 h-3.5 text-emerald-400" /> 纯离线本地运行
        </span>
      </div>

      <!-- 中部主叙事与三栏清晰度卡片 -->
      <div class="relative z-10 my-12 lg:my-0 space-y-8 max-w-xl">
        <div class="space-y-4">
          <h1 class="text-3xl sm:text-4xl font-semibold tracking-tight leading-[1.3] text-white">
            先稳住眼前的现金流，<br />再走出自己的人生和职业路。
          </h1>
          <p class="text-sm sm:text-base text-[#b8c4be] leading-relaxed">
            没有云端服务器，没有数据采集。在一处安静的本地加密空间里，理清多平台负债、守住每日消费红线，并把每一次职业跃迁转化为看得见的财务底气。
          </p>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <div class="rounded-2xl bg-white/[0.05] border border-white/10 p-4 space-y-1.5">
            <div class="text-xs text-[#8ea098]">01 / 债务与红线</div>
            <div class="text-sm font-medium text-white">每日安全消费限额</div>
            <div class="text-xs text-[#a8b5af] leading-relaxed">扣除本月应还后，精确算出今天最多能花多少。</div>
          </div>
          <div class="rounded-2xl bg-white/[0.05] border border-white/10 p-4 space-y-1.5">
            <div class="text-xs text-[#8ea098]">02 / 自动与离线导入</div>
            <div class="text-sm font-medium text-white">微信支付宝银行账单</div>
            <div class="text-xs text-[#a8b5af] leading-relaxed">本地解析 GBK 防乱码，周期账单自动入账。</div>
          </div>
          <div class="rounded-2xl bg-white/[0.05] border border-white/10 p-4 space-y-1.5">
            <div class="text-xs text-[#8ea098]">03 / 职业与人生</div>
            <div class="text-sm font-medium text-white">收入线与 30 年推演</div>
            <div class="text-xs text-[#a8b5af] leading-relaxed">用真实债务倒推目标薪资，规划清债后的人生。</div>
          </div>
        </div>
      </div>

      <!-- 底部加密规格说明 -->
      <div class="relative z-10 pt-6 border-t border-white/10 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-[#9aa8a2]">
        <span class="inline-flex items-center gap-1.5"><Lock class="w-3.5 h-3.5 text-emerald-400" /> AES-256-GCM 整库加密</span>
        <span>PBKDF2-SHA256 · 310,000 次密钥派生</span>
        <span>支持 .vault 跨端加密迁移</span>
      </div>
    </section>

    <!-- 右侧宽敞柔和的认证区 -->
    <section class="lg:col-span-6 xl:col-span-5 flex items-center justify-center p-6 sm:p-12 xl:p-16">
      <div class="w-full max-w-md space-y-7">
        <div class="space-y-2">
          <div class="text-xs font-medium tracking-wide uppercase text-brand-700 dark:text-brand-400">
            {{ restoreMode ? 'Backup Recovery' : store.vaultExists ? 'Local Vault Access' : 'Initialize Vault' }}
          </div>
          <h2 class="text-2xl font-semibold tracking-tight text-stone-900 dark:text-stone-50">
            <template v-if="restoreMode">从加密备份恢复账本</template>
            <template v-else-if="store.vaultExists">欢迎回来，解锁加密金库</template>
            <template v-else>创建你的本地加密账本</template>
          </h2>
          <p class="text-sm text-stone-500 dark:text-stone-400 leading-relaxed">
            <template v-if="restoreMode">选择其他设备导出的 .vault 文件，并输入原主密码解密。</template>
            <template v-else-if="store.vaultExists">主密码仅在当前设备内存中完成解密，不会经过任何网络。</template>
            <template v-else>请设定易于记住的主密码。纯本地架构下无服务器找回机制。</template>
          </p>
        </div>

        <div v-if="restoreMode" class="space-y-3">
          <label class="flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-[#d8d2c5] dark:border-[#323a36] bg-white dark:bg-[#191d1b] p-5 cursor-pointer hover:border-brand-600 transition">
            <Upload class="w-5 h-5 text-brand-700 dark:text-brand-400" />
            <span class="text-sm font-medium text-stone-700 dark:text-stone-200">
              {{ backupFileName || '方式一：选择 .vault.json / .vault 备份文件' }}
            </span>
            <input type="file" class="hidden" @change="onSelectBackupFile" />
          </label>
          <div class="space-y-1">
            <label class="block text-xs font-medium text-stone-500">方式二：直接粘贴从电脑复制过来的加密备份密文（iPhone 最方便）</label>
            <textarea
              v-model="backupFileText"
              rows="3"
              placeholder='粘贴以 {"format":"QINGZHANG_VAULT_V1"... 开头的密文'
              class="fin-input font-mono text-xs"
            ></textarea>
          </div>
        </div>

        <form
          class="space-y-5"
          @submit.prevent="restoreMode ? handleRestore() : store.vaultExists ? handleUnlock() : handleCreate()"
        >
          <div class="space-y-1.5">
            <label class="block text-sm font-medium text-stone-700 dark:text-stone-300">
              {{ restoreMode ? '备份文件主密码' : '主密码' }}
            </label>
            <div class="relative">
              <input
                v-model="password"
                :type="showPassword ? 'text' : 'password'"
                autocomplete="current-password"
                placeholder="请输入主密码（至少 4 位）"
                class="fin-input !py-3 !pr-11 text-base"
              />
              <button
                type="button"
                class="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 text-stone-400 hover:text-stone-600 dark:hover:text-stone-200"
                @click="showPassword = !showPassword"
              >
                <EyeOff v-if="showPassword" class="w-4 h-4" />
                <Eye v-else class="w-4 h-4" />
              </button>
            </div>
          </div>

          <div v-if="!store.vaultExists && !restoreMode" class="space-y-1.5">
            <label class="block text-sm font-medium text-stone-700 dark:text-stone-300">确认主密码</label>
            <input
              v-model="confirmPassword"
              :type="showPassword ? 'text' : 'password'"
              autocomplete="new-password"
              placeholder="请再次输入主密码"
              class="fin-input !py-3 text-base"
            />
          </div>

          <label
            v-if="!store.vaultExists && !restoreMode"
            class="flex items-start gap-3 rounded-xl bg-[#f3f0e8] dark:bg-[#191d1b] border border-[#e5e0d5] dark:border-[#2a302d] p-4 cursor-pointer"
          >
            <input v-model="withDemo" type="checkbox" class="mt-0.5 rounded text-brand-700 focus:ring-brand-600" />
            <div class="text-xs leading-relaxed">
              <div class="font-semibold text-stone-800 dark:text-stone-200 text-sm">载入演示账本（月入 1 万 · 偿债与职业规划）</div>
              <div class="text-stone-500 dark:text-stone-400 mt-0.5">方便先体验完整功能，随时可在「安全与备份」一键清空换成真实数据。</div>
            </div>
          </label>

          <div
            v-if="errorMsg"
            class="rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 px-4 py-3 text-sm text-rose-700 dark:text-rose-300"
          >
            {{ errorMsg }}
          </div>

          <button
            type="submit"
            class="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#121f1b] hover:bg-[#1b2e28] dark:bg-brand-600 dark:hover:bg-brand-500 text-white py-3.5 px-5 text-sm font-semibold shadow-sm transition disabled:opacity-45"
            :disabled="loading"
          >
            <template v-if="loading">正在本地执行 AES-256 解密...</template>
            <template v-else-if="restoreMode">解密并恢复账本</template>
            <template v-else-if="store.vaultExists">解锁进入 <ArrowRight class="w-4 h-4" /></template>
            <template v-else>创建本地加密账本 <ArrowRight class="w-4 h-4" /></template>
          </button>
        </form>

        <div class="pt-5 border-t border-[#e7e3da] dark:border-[#262c29] flex items-center justify-between text-xs text-stone-500">
          <button
            type="button"
            class="text-brand-700 dark:text-brand-400 hover:underline font-medium"
            @click="restoreMode = !restoreMode; errorMsg = ''"
          >
            {{ restoreMode ? '← 返回主密码解锁' : '从 .vault 备份文件恢复' }}
          </button>
          <span>零云端 · 数据仅归你所有</span>
        </div>
      </div>
    </section>
  </div>
</template>
