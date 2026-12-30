<script setup lang="ts">
import { ref } from 'vue'
import { ShieldCheck, Lock, Upload, WifiOff, Eye, EyeOff, ArrowRight, KeyRound } from 'lucide-vue-next'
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
    errorMsg.value = '请选择备份文件或粘贴加密备份密文'
    return
  }
  if (!password.value) {
    errorMsg.value = '请输入该备份的主密码'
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
  <div class="min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-[#090b10] text-slate-100">
    <!-- 桌面端左侧：黑曜石专业金融终端展板（手机端完全隐藏，让手机首屏 0 滚动直达解锁框！） -->
    <section
      class="hidden lg:flex lg:col-span-6 xl:col-span-7 relative bg-[#0c0f17] border-r border-white/[0.07] p-12 xl:p-16 flex-col justify-between overflow-hidden"
    >
      <!-- 顶部标识 -->
      <div class="flex items-center justify-between">
        <div class="flex items-center gap-3">
          <div class="w-10 h-10 rounded-xl bg-white text-[#090b10] flex items-center justify-center shadow-sm">
            <ShieldCheck class="w-5 h-5" />
          </div>
          <div>
            <div class="text-base font-semibold tracking-tight text-white">清账 Vault</div>
            <div class="text-xs text-slate-400">Personal Debt &amp; Wealth Terminal</div>
          </div>
        </div>

        <span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-xs font-medium text-emerald-400">
          <WifiOff class="w-3.5 h-3.5" /> 零服务器 · 离线加密
        </span>
      </div>

      <!-- 中部主张与数据卡片 -->
      <div class="space-y-8 max-w-xl">
        <div class="space-y-4">
          <h1 class="text-4xl font-semibold tracking-tight leading-[1.25] text-white">
            掌控每一笔负债，<br />走出自己的上升曲线。
          </h1>
          <p class="text-base text-slate-400 leading-relaxed">
            没有云端服务器，没有任何数据上传。用机构级本地加密金库，实时监控每日安全消费红线、多平台偿债节奏与职业跃迁路径。
          </p>
        </div>

        <div class="grid grid-cols-3 gap-3.5">
          <div class="rounded-2xl bg-[#11151e] border border-white/[0.08] p-4 space-y-1.5 shadow-card-dark">
            <div class="text-[11px] font-mono text-brand-400">01 / REDLINE</div>
            <div class="text-sm font-semibold text-white">每日安全额度</div>
            <div class="text-xs text-slate-400 leading-relaxed">扣除应还后精确到元，严防花超。</div>
          </div>
          <div class="rounded-2xl bg-[#11151e] border border-white/[0.08] p-4 space-y-1.5 shadow-card-dark">
            <div class="text-[11px] font-mono text-emerald-400">02 / OFFLINE</div>
            <div class="text-sm font-semibold text-white">多端本地解析</div>
            <div class="text-xs text-slate-400 leading-relaxed">微信/支付宝/银行账单离线导入。</div>
          </div>
          <div class="rounded-2xl bg-[#11151e] border border-white/[0.08] p-4 space-y-1.5 shadow-card-dark">
            <div class="text-[11px] font-mono text-amber-400">03 / TRAJECTORY</div>
            <div class="text-sm font-semibold text-white">职业与人生推演</div>
            <div class="text-xs text-slate-400 leading-relaxed">收入线倒推与 30 年净资产沙盘。</div>
          </div>
        </div>
      </div>

      <!-- 底部加密参数 -->
      <div class="pt-6 border-t border-white/[0.07] flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-slate-500 font-mono">
        <span class="inline-flex items-center gap-1.5 text-slate-300"><Lock class="w-3.5 h-3.5 text-emerald-400" /> AES-256-GCM</span>
        <span>PBKDF2-SHA256 · 310,000 ITER</span>
        <span>ZERO-CLOUD STORAGE</span>
      </div>
    </section>

    <!-- 右侧（手机端为全屏居中原生解锁体验，0 滚动直接解锁！） -->
    <section class="lg:col-span-6 xl:col-span-5 flex flex-col justify-center items-center px-5 py-10 sm:p-12 min-h-screen">
      <div class="w-full max-w-sm sm:max-w-md space-y-7">
        <!-- 手机端原生 App 顶部徽章 -->
        <div class="lg:hidden flex flex-col items-center text-center space-y-3">
          <div class="w-14 h-14 rounded-2xl bg-gradient-to-b from-white to-slate-200 text-[#090b10] flex items-center justify-center shadow-glow">
            <ShieldCheck class="w-7 h-7" />
          </div>
          <div>
            <div class="text-xl font-semibold tracking-tight text-white">清账 Vault</div>
            <div class="inline-flex items-center gap-1.5 text-xs text-emerald-400 mt-1">
              <Lock class="w-3 h-3" /> AES-256 纯本地加密 · 零联网
            </div>
          </div>
        </div>

        <!-- 认证主卡片 -->
        <div class="rounded-2xl bg-[#11151e] border border-white/[0.09] p-6 sm:p-7 shadow-glow space-y-5">
          <div class="flex items-start justify-between gap-3">
            <div>
              <h2 class="text-lg font-semibold text-white">
                <template v-if="restoreMode">从加密备份恢复</template>
                <template v-else-if="store.vaultExists">输入主密码解锁</template>
                <template v-else>初始化本地加密金库</template>
              </h2>
              <p class="text-xs text-slate-400 mt-1">
                <template v-if="restoreMode">支持选择备份文件或直接粘贴密文</template>
                <template v-else-if="store.vaultExists">密码仅在本机内存解密，绝不上传网络</template>
                <template v-else>无服务器架构，请牢记你设定的主密码</template>
              </p>
            </div>
            <KeyRound class="w-5 h-5 text-slate-500 shrink-0 mt-0.5" />
          </div>

          <div v-if="restoreMode" class="space-y-3">
            <label class="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-white/[0.16] bg-[#0b0e14] p-4 cursor-pointer hover:border-brand-400 transition text-center">
              <Upload class="w-4 h-4 text-brand-400" />
              <span class="text-xs font-medium text-slate-300">
                {{ backupFileName || '方式一：选择 .vault.json / .vault 文件' }}
              </span>
              <input type="file" class="hidden" @change="onSelectBackupFile" />
            </label>
            <div class="space-y-1">
              <label class="block text-[11px] font-medium text-slate-400">方式二：直接粘贴从电脑复制的密文（iPhone 推荐）</label>
              <textarea
                v-model="backupFileText"
                rows="3"
                placeholder='粘贴以 {"format":"QINGZHANG_VAULT_V1"... 开头的密文'
                class="fin-input font-mono text-xs"
              ></textarea>
            </div>
          </div>

          <form
            class="space-y-4"
            autocomplete="on"
            @submit.prevent="restoreMode ? handleRestore() : store.vaultExists ? handleUnlock() : handleCreate()"
          >
            <!-- 隐藏账号字段，让 iPhone 原生钥匙串与面容 ID 能自动识别并保存/填充主密码 -->
            <input
              type="text"
              name="username"
              autocomplete="username"
              value="qingzhang-vault"
              readonly
              tabindex="-1"
              aria-hidden="true"
              class="sr-only"
            />
            <div class="space-y-1.5">
              <label class="block text-xs font-medium text-slate-300">
                {{ restoreMode ? '备份主密码' : '主密码' }}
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
                  class="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-white"
                  @click="showPassword = !showPassword"
                >
                  <EyeOff v-if="showPassword" class="w-4 h-4" />
                  <Eye v-else class="w-4 h-4" />
                </button>
              </div>
            </div>

            <div v-if="!store.vaultExists && !restoreMode" class="space-y-1.5">
              <label class="block text-xs font-medium text-slate-300">确认主密码</label>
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
              class="flex items-start gap-2.5 rounded-xl bg-white/[0.03] border border-white/[0.07] p-3.5 cursor-pointer"
            >
              <input v-model="withDemo" type="checkbox" class="mt-0.5 rounded text-brand-500" />
              <div class="text-xs leading-relaxed">
                <div class="font-medium text-slate-200">载入演示账本（体验后可一键清空）</div>
                <div class="text-slate-400 mt-0.5">取消勾选即创建 100% 空白账本。</div>
              </div>
            </label>

            <div
              v-if="errorMsg"
              class="rounded-xl bg-rose-500/10 border border-rose-500/30 px-3.5 py-2.5 text-xs text-rose-300"
            >
              {{ errorMsg }}
            </div>

            <button
              type="submit"
              class="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-white hover:bg-slate-200 active:scale-[0.98] text-[#090b10] py-3 px-5 text-sm font-semibold transition disabled:opacity-45"
              :disabled="loading"
            >
              <template v-if="loading">正在本地执行 AES-256 解密...</template>
              <template v-else-if="restoreMode">解密并恢复账本</template>
              <template v-else-if="store.vaultExists">解锁进入 <ArrowRight class="w-4 h-4" /></template>
              <template v-else>创建加密金库 <ArrowRight class="w-4 h-4" /></template>
            </button>
          </form>

          <div class="pt-3 border-t border-white/[0.07] flex items-center justify-between text-xs text-slate-400">
            <button
              type="button"
              class="text-brand-400 hover:text-brand-300 font-medium"
              @click="restoreMode = !restoreMode; errorMsg = ''"
            >
              {{ restoreMode ? '← 返回常规解锁' : '从备份文件 / 密文恢复' }}
            </button>
            <span class="font-mono text-[11px] text-slate-500">LOCAL ONLY</span>
          </div>
        </div>
      </div>
    </section>
  </div>
</template>
