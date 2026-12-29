<script setup lang="ts">
import { ref } from 'vue'
import {
  ShieldCheck,
  Download,
  Upload,
  KeyRound,
  Lock,
  Trash2,
  Smartphone,
  EyeOff,
  WifiOff,
  Clock,
  RefreshCw
} from 'lucide-vue-next'
import { useVaultStore } from '@/stores/vaultStore'
import { createDemoVault } from '@/data/demoVault'

const store = useVaultStore()

const currentPwd = ref('')
const newPwd = ref('')
const confirmPwd = ref('')
const pwdMsg = ref('')

const restoreFileText = ref('')
const restoreFileName = ref('')
const restorePwd = ref('')
const restoreErr = ref('')

const autoLock = ref(store.vault.settings.autoLockMinutes)

async function handleExport() {
  try {
    await store.exportEncryptedBackup()
  } catch (err) {
    store.showToast(err instanceof Error ? err.message : '导出失败', 'error')
  }
}

async function handleCopyBackupText() {
  try {
    await store.copyEncryptedBackupText()
  } catch (err) {
    store.showToast(err instanceof Error ? err.message : '复制失败，请改用下载文件方式', 'error')
  }
}

function onSelectBackup(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  restoreFileName.value = file.name
  const reader = new FileReader()
  reader.onload = () => {
    restoreFileText.value = String(reader.result || '')
  }
  reader.readAsText(file)
}

async function handleRestore() {
  restoreErr.value = ''
  if (!restoreFileText.value || !restorePwd.value) {
    restoreErr.value = '请选择 .vault 备份文件并输入备份主密码'
    return
  }
  try {
    await store.importEncryptedBackup(restoreFileText.value, restorePwd.value)
    restoreFileText.value = ''
    restoreFileName.value = ''
    restorePwd.value = ''
  } catch (err) {
    restoreErr.value = err instanceof Error ? err.message : '恢复失败'
  }
}

async function handleChangePassword() {
  pwdMsg.value = ''
  if (newPwd.value.length < 4) {
    pwdMsg.value = '新密码至少需要 4 位'
    return
  }
  if (newPwd.value !== confirmPwd.value) {
    pwdMsg.value = '两次输入的新密码不一致'
    return
  }
  try {
    await store.changeMasterPassword(currentPwd.value, newPwd.value)
    currentPwd.value = ''
    newPwd.value = ''
    confirmPwd.value = ''
  } catch (err) {
    pwdMsg.value = err instanceof Error ? err.message : '修改密码失败'
  }
}

function saveAutoLock() {
  store.updateSettings({ autoLockMinutes: autoLock.value })
  store.showToast(autoLock.value > 0 ? `已设为闲置 ${autoLock.value} 分钟自动锁屏` : '已关闭自动锁屏', 'success')
}

async function forceRefreshAppVersion() {
  store.showToast('正在先安全保存当前账本，并拉取最新版本...', 'info')
  try {
    await store.persistNow()
    if ('serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations()
      await Promise.all(regs.map((r) => r.unregister()))
    }
    if ('caches' in window) {
      const keys = await caches.keys()
      await Promise.all(keys.map((k) => caches.delete(k)))
    }
  } catch {
    // 忽略局部清理异常，继续强制重载
  }
  const url = new URL(window.location.href)
  url.searchParams.set('_v', String(Date.now()))
  window.location.replace(url.toString())
}

function loadDemoIntoCurrent() {
  if (confirm('载入演示数据将覆盖当前账本中的债务和流水，确定继续吗？（建议先导出备份）')) {
    const demo = createDemoVault()
    store.vault.debts = demo.debts
    store.vault.transactions = demo.transactions
    store.vault.recurringRules = demo.recurringRules
    store.vault.accounts = demo.accounts
    store.vault.coolingOffItems = demo.coolingOffItems
    store.vault.paydayChecklists = demo.paydayChecklists
    store.vault.disciplineCheckins = demo.disciplineCheckins
    store.vault.lifeProfile = demo.lifeProfile
    store.updateSettings({ monthlyIncomeEstimate: 10000 })
    store.showToast('已载入示例账本，可前往驾驶舱体验防超支提醒', 'success')
  }
}

async function handleWipe() {
  if (confirm('危险操作！这将彻底清空本设备上的所有加密负债、流水与设置且无法恢复。请确认已导出 .vault 备份？')) {
    await store.wipeAllData()
  }
}
</script>

<template>
  <div class="space-y-5">
    <div>
      <h2 class="text-xl font-bold text-slate-900 dark:text-white">安全金库与跨端加密备份</h2>
      <p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
        零服务器、零上传，全部数据以 AES-256-GCM 密文存储在本机；跨 iPhone / Android / Windows 凭加密文件安全迁移
      </p>
    </div>

    <!-- 安全自检状态条 -->
    <div class="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
      <div class="fin-card p-4 flex items-center gap-3">
        <div class="w-10 h-10 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
          <WifiOff class="w-5 h-5" />
        </div>
        <div class="text-xs">
          <div class="font-bold text-slate-900 dark:text-white">零外联 CSP 防护</div>
          <div class="text-slate-500">已锁定禁止任何外部请求</div>
        </div>
      </div>

      <div class="fin-card p-4 flex items-center gap-3">
        <div class="w-10 h-10 rounded-xl bg-brand-500/15 text-brand-600 dark:text-brand-400 flex items-center justify-center shrink-0">
          <ShieldCheck class="w-5 h-5" />
        </div>
        <div class="text-xs">
          <div class="font-bold text-slate-900 dark:text-white">AES-256-GCM 密文库</div>
          <div class="text-slate-500">PBKDF2-SHA256 · 310,000 次迭代</div>
        </div>
      </div>

      <div class="fin-card p-4 flex items-center gap-3">
        <div class="w-10 h-10 rounded-xl bg-violet-500/15 text-violet-600 dark:text-violet-400 flex items-center justify-center shrink-0">
          <Lock class="w-5 h-5" />
        </div>
        <div class="text-xs">
          <div class="font-bold text-slate-900 dark:text-white">锁屏即清空内存密钥</div>
          <div class="text-slate-500">防偷窥脱敏模式随时切换</div>
        </div>
      </div>
    </div>

    <div class="grid grid-cols-1 lg:grid-cols-2 gap-5">
      <!-- 加密备份导出与跨端恢复 -->
      <div class="fin-card p-5 space-y-4">
        <div class="flex items-center gap-2">
          <Download class="w-5 h-5 text-brand-500" />
          <h3 class="text-base font-bold text-slate-900 dark:text-white">加密备份与跨设备同步（.vault）</h3>
        </div>
        <p class="text-xs text-slate-500 leading-relaxed">
          无云服务器时，定期导出加密 `.vault` 文件是你保护数据不丢失的唯一安全方式。该文件经过 AES-256 强加密，即使通过微信文件传输助手发给自己的手机/电脑，没有你的主密码也绝对无法解密。
        </p>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button type="button" class="fin-btn-primary w-full text-xs" @click="handleExport">
            <Download class="w-4 h-4" /> 下载加密备份文件 (.vault.json)
          </button>
          <button type="button" class="fin-btn-secondary w-full text-xs" @click="handleCopyBackupText">
            复制密文（发微信传给 iPhone）
          </button>
        </div>

        <div class="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
          <div class="text-xs font-semibold text-slate-700 dark:text-slate-200">从其他设备导入加密备份（覆盖当前金库）</div>
          <label class="flex items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 py-3 px-4 text-xs cursor-pointer hover:border-brand-500 transition">
            <Upload class="w-4 h-4 text-brand-500" />
            <span>{{ restoreFileName || '选择备份文件（.vault.json / .vault）' }}</span>
            <input type="file" class="hidden" @change="onSelectBackup" />
          </label>
          <textarea
            v-model="restoreFileText"
            rows="2"
            placeholder='或直接在此粘贴从另一端复制过来的密文 {"format":"QINGZHANG_VAULT_V1"...'
            class="fin-input font-mono text-xs"
          ></textarea>
          <input v-model="restorePwd" type="password" placeholder="输入该备份文件的主密码" class="fin-input text-xs" />
          <p v-if="restoreErr" class="text-xs text-rose-500">{{ restoreErr }}</p>
          <button type="button" class="fin-btn-secondary w-full text-xs" @click="handleRestore">解密并恢复此备份</button>
        </div>
      </div>

      <!-- 主密码与自动锁屏 -->
      <div class="fin-card p-5 space-y-4">
        <div class="flex items-center gap-2">
          <KeyRound class="w-5 h-5 text-amber-500" />
          <h3 class="text-base font-bold text-slate-900 dark:text-white">访问控制与隐私保护</h3>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div class="rounded-xl bg-slate-50 dark:bg-slate-800/70 p-3.5 flex items-center justify-between">
            <div class="flex items-center gap-2 text-xs font-medium">
              <EyeOff class="w-4 h-4 text-slate-500" /> 隐藏金额脱敏
            </div>
            <button
              type="button"
              :class="[
                'px-3 py-1 rounded-lg text-xs font-semibold transition',
                store.vault.settings.privacyMode ? 'bg-brand-600 text-white' : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
              ]"
              @click="store.togglePrivacyMode()"
            >
              {{ store.vault.settings.privacyMode ? '已隐藏' : '明文' }}
            </button>
          </div>

          <div class="rounded-xl bg-slate-50 dark:bg-slate-800/70 p-3.5 flex items-center justify-between gap-2">
            <div class="flex items-center gap-1.5 text-xs font-medium shrink-0">
              <Clock class="w-4 h-4 text-slate-500" /> 自动锁屏
            </div>
            <select v-model.number="autoLock" class="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-xs" @change="saveAutoLock">
              <option :value="5">5 分钟</option>
              <option :value="10">10 分钟</option>
              <option :value="30">30 分钟</option>
              <option :value="0">关闭</option>
            </select>
          </div>
        </div>

        <div class="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
          <div class="text-xs font-semibold text-slate-700 dark:text-slate-200">修改金库主密码（会立即用新密钥重加密整库）</div>
          <input v-model="currentPwd" type="password" placeholder="当前主密码" class="fin-input text-xs" />
          <input v-model="newPwd" type="password" placeholder="新主密码（至少 4 位）" class="fin-input text-xs" />
          <input v-model="confirmPwd" type="password" placeholder="确认新主密码" class="fin-input text-xs" />
          <p v-if="pwdMsg" class="text-xs text-rose-500">{{ pwdMsg }}</p>
          <button type="button" class="fin-btn-secondary w-full text-xs" @click="handleChangePassword">更新主密码</button>
        </div>
      </div>
    </div>

    <!-- iOS / Android / Windows 安装指南 + 危险区 -->
    <div class="grid grid-cols-1 lg:grid-cols-12 gap-5">
      <div class="lg:col-span-8 fin-card p-5 space-y-2.5">
        <div class="flex items-center gap-2">
          <Smartphone class="w-5 h-5 text-emerald-500" />
          <h3 class="text-sm font-bold text-slate-900 dark:text-white">全平台安装指南（iOS / Android / Windows）</h3>
        </div>
        <ul class="text-xs text-slate-600 dark:text-slate-300 space-y-1.5 list-disc pl-4 leading-relaxed">
          <li><strong>Windows 电脑：</strong>在 Edge / Chrome 打开本应用后，点击地址栏右侧「安装应用」图标，即可生成独立桌面客户端离线使用。</li>
          <li><strong>iPhone (iOS)：</strong>用 Safari 打开后点击底部「分享 → 添加到主屏幕」，即可以全屏原生 App 形态离线运行。</li>
          <li><strong>Android 手机：</strong>用 Chrome / Edge 打开后点击菜单「添加到主屏幕 / 安装应用」，或使用本项目已预配的 `capacitor.config.ts` 直接打包离线 APK。</li>
        </ul>
        <div class="pt-2 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 dark:border-slate-800">
          <span class="text-[11px] text-slate-500">若手机端停留在旧页面，点右侧一键清静态缓存拉取最新版（绝不删账本数据）</span>
          <button type="button" class="fin-btn-secondary text-xs !py-1.5" @click="forceRefreshAppVersion">
            <RefreshCw class="w-3.5 h-3.5" /> 检查并强制更新版本
          </button>
        </div>
      </div>

      <div class="lg:col-span-4 fin-card p-5 border-rose-200/80 dark:border-rose-900/70 space-y-3">
        <h3 class="text-sm font-bold text-rose-600 dark:text-rose-400">账本重置与销毁</h3>
        <button type="button" class="fin-btn-secondary w-full text-xs" @click="loadDemoIntoCurrent">
          重新载入高压还债演示账本
        </button>
        <button
          type="button"
          class="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold py-2.5 px-4 transition"
          @click="handleWipe"
        >
          <Trash2 class="w-4 h-4" /> 彻底销毁本地全部数据
        </button>
      </div>
    </div>
  </div>
</template>
