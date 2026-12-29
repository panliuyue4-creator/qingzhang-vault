<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import {
  UploadCloud,
  FileSpreadsheet,
  CheckCircle2,
  AlertCircle,
  ShieldCheck,
  Sliders,
  Download
} from 'lucide-vue-next'
import { useVaultStore } from '@/stores/vaultStore'
import { parseBillFile, parseWithTemplate, type BillParsePreview } from '@/engine/billParser'
import { formatCurrency } from '@/utils/format'
import type { BankImportTemplate } from '@/types/finance'

const store = useVaultStore()
const privacy = computed(() => store.vault.settings.privacyMode)

const isDragging = ref(false)
const preview = ref<BillParsePreview | null>(null)
const lastBuffer = ref<ArrayBuffer | null>(null)
const lastFileName = ref('')
const applyDebtDeduction = ref(true)
const showMapper = ref(false)
const showGuide = ref(false)

const mapper = reactive({
  name: '自定义银行模板',
  dateCol: 0,
  amountCol: 2,
  directionCol: -1,
  merchantCol: 1,
  skipRows: 1
})

const selectedRows = computed(() =>
  preview.value ? preview.value.parsedItems.filter((r) => r.selected) : []
)

const activeDebts = computed(() => store.vault.debts.filter((d) => d.status === 'active'))

async function handleFile(file: File) {
  const buf = await file.arrayBuffer()
  lastBuffer.value = buf
  lastFileName.value = file.name
  preview.value = parseBillFile(file.name, buf, store.existingFingerprints, store.vault.debts)
  if (preview.value.parsedItems.length === 0 && preview.value.rawRows.length > 0) {
    showMapper.value = true
    store.showToast('未自动匹配标准表头，请在下方「自定义银行列映射」中指定对应列', 'info')
  }
}

function onFileChange(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  if (file) void handleFile(file)
  input.value = ''
}

function onDrop(e: DragEvent) {
  isDragging.value = false
  const file = e.dataTransfer?.files?.[0]
  if (file) void handleFile(file)
}

function applyCustomMapper(saveTemplate = false) {
  if (!preview.value || !lastBuffer.value) return
  const tpl: BankImportTemplate = {
    id: 'tmp',
    name: mapper.name || '银行卡',
    dateCol: mapper.dateCol,
    amountCol: mapper.amountCol,
    directionCol: mapper.directionCol >= 0 ? mapper.directionCol : undefined,
    merchantCol: mapper.merchantCol,
    skipRows: mapper.skipRows
  }
  preview.value = parseWithTemplate(
    lastFileName.value,
    preview.value.rawRows,
    tpl,
    store.existingFingerprints,
    store.vault.debts
  )
  if (saveTemplate) {
    store.saveBankTemplate({
      name: tpl.name,
      dateCol: tpl.dateCol,
      amountCol: tpl.amountCol,
      directionCol: tpl.directionCol,
      merchantCol: tpl.merchantCol,
      skipRows: tpl.skipRows
    })
    store.showToast(`已保存银行模板「${tpl.name}」`, 'success')
  }
}

function applySavedTemplate(tpl: BankImportTemplate) {
  if (!preview.value) return
  preview.value = parseWithTemplate(
    lastFileName.value,
    preview.value.rawRows,
    tpl,
    store.existingFingerprints,
    store.vault.debts
  )
  store.showToast(`已应用模板「${tpl.name}」重新解析`, 'success')
}

function confirmImport() {
  if (!preview.value || selectedRows.value.length === 0) return
  const count = store.batchImportTransactions(
    selectedRows.value.map((r) => ({
      type: r.type,
      amount: r.amount,
      date: r.date,
      time: r.time,
      category: r.category,
      platform: r.platform,
      merchant: r.merchant,
      note: r.note,
      linkedDebtId: r.suggestedDebtId,
      source: r.source,
      fingerprint: r.fingerprint
    })),
    applyDebtDeduction.value
  )
  store.showToast(`已离线加密导入 ${count} 条账单记录（重复项已自动过滤）`, 'success')
  preview.value = null
  store.activeTab = 'cashflow'
}

/**
 * 本地生成一份标准模拟账单 CSV 供用户零门槛体验导入流程
 */
function loadSampleBill(kind: 'wechat' | 'alipay') {
  const now = new Date()
  const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
  const csvContent =
    kind === 'wechat'
      ? [
          '微信支付账单明细,,,,,,,,',
          '微信昵称：演示用户,,,,,,,,',
          '----------------------微信支付账单明细列表--------------------,,,,,,,,',
          '交易时间,交易类型,交易对方,商品,收/支,金额(元),支付方式,当前状态,备注',
          `${ym}-12 12:15:00,商户消费,瑞幸咖啡,生椰拿铁,支出,¥18.90,零钱,支付成功,/`,
          `${ym}-13 18:40:00,商户消费,美团外卖,晚间工作餐,支出,¥32.50,招商银行储蓄卡,支付成功,/`,
          `${ym}-15 09:05:00,商户消费,滴滴出行,上班打车,支出,¥24.00,零钱,支付成功,/`,
          `${ym}-18 10:00:00,还款,微信微粒贷,微粒贷按期还款,支出,¥2200.00,招商银行储蓄卡,支付成功,自动扣款`
        ].join('\n')
      : [
          '支付宝交易记录明细查询',
          '---------------------------------',
          '交易时间,交易分类,交易对方,对方账号,商品说明,收/支,金额,收/付款方式,交易状态,备注',
          `${ym}-11 19:20:00,日用百货,盒马鲜生,/,生鲜蔬果采购,支出,86.40,余额宝,交易成功,`,
          `${ym}-14 08:30:00,交通出行,地铁乘车码,/,早高峰地铁,支出,5.00,支付宝余额,交易成功,`,
          `${ym}-16 14:12:00,收入,公司报销打款,/,差旅费报销,收入,380.00,支付宝余额,交易成功,`
        ].join('\n')

  const buf = new TextEncoder().encode(csvContent).buffer
  lastBuffer.value = buf
  lastFileName.value = kind === 'wechat' ? '微信支付账单-示例.csv' : '支付宝账单-示例.csv'
  preview.value = parseBillFile(lastFileName.value, buf, store.existingFingerprints, store.vault.debts)
}
</script>

<template>
  <div class="space-y-5">
    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div>
        <h2 class="text-xl font-bold text-slate-900 dark:text-white">微信 / 支付宝 / 银行卡账单离线导入</h2>
        <p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          100% 浏览器本地内存解析，自动兼容支付宝 GBK 中文编码与微信 Excel，文件永不上传任何服务器
        </p>
      </div>
      <div class="flex items-center gap-2">
        <button type="button" class="fin-btn-secondary text-xs !py-2" @click="loadSampleBill('wechat')">
          <Download class="w-3.5 h-3.5" /> 体验微信示例
        </button>
        <button type="button" class="fin-btn-secondary text-xs !py-2" @click="loadSampleBill('alipay')">
          <Download class="w-3.5 h-3.5" /> 体验支付宝示例
        </button>
      </div>
    </div>

    <!-- 安全承诺横条 -->
    <div class="rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-800/70 px-4 py-3 flex items-center justify-between gap-3 flex-wrap">
      <div class="flex items-center gap-2.5 text-xs text-emerald-800 dark:text-emerald-300">
        <ShieldCheck class="w-4 h-4 shrink-0" />
        <span><strong>离线零上传保障：</strong>支持微信 `.csv/.xlsx`、支付宝 `.csv`（自动防乱码）、各大银行网银 `.csv/.xlsx` 账单，导入自动去重并智能关联债务还款。</span>
      </div>
      <button type="button" class="text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:underline" @click="showGuide = !showGuide">
        {{ showGuide ? '收起导出教程 ▲' : '如何从微信/支付宝/银行导出账单？ ▼' }}
      </button>
    </div>

    <!-- 导出账单图文步骤指南 -->
    <div v-if="showGuide" class="grid grid-cols-1 md:grid-cols-3 gap-3.5 text-xs">
      <div class="fin-card p-4 space-y-1.5">
        <div class="font-bold text-emerald-600 dark:text-emerald-400">1. 微信支付账单</div>
        <p class="text-slate-600 dark:text-slate-300 leading-relaxed">
          微信 → 我 → 服务 → 钱包 → 右上角「账单」→ 右上角「常见问题」→「下载账单」→ 用于个人对账 → 发送到邮箱解压得到 `.csv` 或 `.xlsx`。
        </p>
      </div>
      <div class="fin-card p-4 space-y-1.5">
        <div class="font-bold text-sky-600 dark:text-sky-400">2. 支付宝账单</div>
        <p class="text-slate-600 dark:text-slate-300 leading-relaxed">
          支付宝 → 我的 → 账单 → 右上角「···」→「开具交易流水证明」→ 用于个人对账 → 输入邮箱接收并解压 `.csv` 文件（本工具自动处理 GBK 编码不乱码）。
        </p>
      </div>
      <div class="fin-card p-4 space-y-1.5">
        <div class="font-bold text-amber-600 dark:text-amber-400">3. 银行卡账单</div>
        <p class="text-slate-600 dark:text-slate-300 leading-relaxed">
          打开手机银行 App（招行/建行/工行等）→ 收支明细 → 流水打印/导出明细（选 Excel 或 CSV 格式）。若表头特殊，下方支持可视化指定列并保存复用。
        </p>
      </div>
    </div>

    <!-- 拖拽上传区 -->
    <label
      :class="[
        'fin-card p-8 sm:p-10 flex flex-col items-center justify-center text-center cursor-pointer border-2 border-dashed transition',
        isDragging ? 'border-brand-500 bg-brand-50/50 dark:bg-brand-950/30' : 'border-slate-300 dark:border-slate-700 hover:border-brand-400'
      ]"
      @dragover.prevent="isDragging = true"
      @dragleave.prevent="isDragging = false"
      @drop.prevent="onDrop"
    >
      <div class="w-12 h-12 rounded-2xl bg-brand-50 dark:bg-brand-950/60 text-brand-600 dark:text-brand-400 flex items-center justify-center mb-3">
        <UploadCloud class="w-6 h-6" />
      </div>
      <div class="text-sm font-bold text-slate-900 dark:text-white">拖拽账单文件到此处，或点击选择文件</div>
      <div class="text-xs text-slate-500 mt-1">支持 `.csv`、`.xlsx`、`.xls`（微信 / 支付宝 / 招行·工行·建行等任意银行）</div>
      <input type="file" accept=".csv,.xlsx,.xls" class="hidden" @change="onFileChange" />
    </label>

    <!-- 解析预览与操作 -->
    <div v-if="preview" class="space-y-4">
      <div class="fin-card p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div class="flex items-center gap-3">
          <FileSpreadsheet class="w-5 h-5 text-brand-500 shrink-0" />
          <div class="text-xs">
            <div class="font-bold text-slate-900 dark:text-white text-sm">
              {{ preview.fileName }}
              <span class="ml-2 px-2 py-0.5 rounded-md bg-brand-500/10 text-brand-600 dark:text-brand-400 text-[11px]">
                识别类型：{{ preview.detectedKind === 'wechat' ? '微信支付' : preview.detectedKind === 'alipay' ? '支付宝' : '银行/通用表格' }}
              </span>
            </div>
            <div class="text-slate-500 mt-0.5">
              解析出 <strong>{{ preview.parsedItems.length }}</strong> 条有效流水，已勾选 <strong>{{ selectedRows.length }}</strong> 条
              （重复流水自动取消勾选）
            </div>
          </div>
        </div>

        <div class="flex items-center gap-2 flex-wrap">
          <button type="button" class="fin-btn-secondary text-xs !py-2" @click="showMapper = !showMapper">
            <Sliders class="w-3.5 h-3.5" /> {{ showMapper ? '收起列映射' : '自定义银行列映射' }}
          </button>
          <button type="button" class="fin-btn-primary text-xs !py-2" :disabled="selectedRows.length === 0" @click="confirmImport">
            确认加密导入 ({{ selectedRows.length }} 条)
          </button>
        </div>
      </div>

      <!-- 自定义银行列映射器 -->
      <div v-if="showMapper" class="fin-card p-5 space-y-4 border-brand-200 dark:border-brand-800">
        <div class="flex items-center justify-between flex-wrap gap-2">
          <h3 class="text-sm font-bold text-slate-900 dark:text-white">通用银行账单列映射器（遇到冷门银行只需配一次）</h3>
          <div v-if="store.vault.settings.customBankTemplates.length > 0" class="flex items-center gap-1.5 flex-wrap">
            <span class="text-xs text-slate-400">已存模板：</span>
            <button
              v-for="tpl in store.vault.settings.customBankTemplates"
              :key="tpl.id"
              type="button"
              class="px-2 py-1 rounded-lg text-xs bg-slate-100 dark:bg-slate-800 hover:bg-brand-50 text-brand-600"
              @click="applySavedTemplate(tpl)"
            >
              {{ tpl.name }}
            </button>
          </div>
        </div>

        <div class="grid grid-cols-2 sm:grid-cols-6 gap-2.5 text-xs">
          <div>
            <label class="block text-slate-500 mb-1">模板名称</label>
            <input v-model="mapper.name" type="text" class="fin-input !py-1.5 text-xs" />
          </div>
          <div>
            <label class="block text-slate-500 mb-1">跳过顶部行数</label>
            <input v-model.number="mapper.skipRows" type="number" min="0" class="fin-input !py-1.5 text-xs num" />
          </div>
          <div>
            <label class="block text-slate-500 mb-1">日期列序号 (0起)</label>
            <input v-model.number="mapper.dateCol" type="number" min="0" class="fin-input !py-1.5 text-xs num" />
          </div>
          <div>
            <label class="block text-slate-500 mb-1">金额列序号</label>
            <input v-model.number="mapper.amountCol" type="number" min="0" class="fin-input !py-1.5 text-xs num" />
          </div>
          <div>
            <label class="block text-slate-500 mb-1">商户/摘要列</label>
            <input v-model.number="mapper.merchantCol" type="number" min="0" class="fin-input !py-1.5 text-xs num" />
          </div>
          <div>
            <label class="block text-slate-500 mb-1">收支方向列 (-1无)</label>
            <input v-model.number="mapper.directionCol" type="number" min="-1" class="fin-input !py-1.5 text-xs num" />
          </div>
        </div>

        <!-- 原始前 5 行预览帮助用户数清列号 -->
        <div class="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
          <table class="w-full text-[11px] text-left">
            <thead class="bg-slate-50 dark:bg-slate-800/80 text-slate-500">
              <tr>
                <th class="px-2 py-1.5">行号</th>
                <th v-for="(_, ci) in (preview.rawRows[preview.headerRowIndex] || preview.rawRows[0] || [])" :key="ci" class="px-2 py-1.5">
                  列 {{ ci }}
                </th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100 dark:divide-slate-800">
              <tr v-for="(r, ri) in preview.rawRows.slice(0, 6)" :key="ri">
                <td class="px-2 py-1 text-slate-400 num">{{ ri }}</td>
                <td v-for="(cell, ci) in r" :key="ci" class="px-2 py-1 max-w-[140px] truncate">{{ cell }}</td>
              </tr>
            </tbody>
          </table>
        </div>

        <div class="flex justify-end gap-2">
          <button type="button" class="fin-btn-secondary text-xs !py-1.5" @click="applyCustomMapper(false)">立即按此列预览</button>
          <button type="button" class="fin-btn-primary text-xs !py-1.5" @click="applyCustomMapper(true)">应用并保存银行模板</button>
        </div>
      </div>

      <!-- 导入选项 -->
      <div class="flex items-center justify-between px-1 text-xs">
        <label class="flex items-center gap-2 text-slate-600 dark:text-slate-300 cursor-pointer">
          <input v-model="applyDebtDeduction" type="checkbox" class="rounded text-brand-600" />
          <span>导入「债务还款」记录时，自动扣减对应债务的剩余本金</span>
        </label>
        <button type="button" class="text-slate-400 hover:text-slate-600" @click="preview = null">清空本次预览</button>
      </div>

      <!-- 预览明细表 -->
      <div class="fin-card overflow-x-auto">
        <table class="w-full text-xs text-left">
          <thead class="bg-slate-50 dark:bg-slate-800/70 text-slate-500 border-b border-slate-100 dark:border-slate-800">
            <tr>
              <th class="px-3 py-2.5 w-10">选</th>
              <th class="px-3 py-2.5">日期</th>
              <th class="px-3 py-2.5">商户 / 摘要</th>
              <th class="px-3 py-2.5">类型与分类</th>
              <th class="px-3 py-2.5">关联债务（可选）</th>
              <th class="px-3 py-2.5 text-right">金额</th>
              <th class="px-3 py-2.5">状态</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100 dark:divide-slate-800">
            <tr
              v-for="row in preview.parsedItems"
              :key="row.tempId"
              :class="row.isDuplicate ? 'opacity-50 bg-slate-50/50 dark:bg-slate-900/40' : ''"
            >
              <td class="px-3 py-2.5">
                <input v-model="row.selected" type="checkbox" class="rounded text-brand-600" />
              </td>
              <td class="px-3 py-2.5 num whitespace-nowrap">{{ row.date }}</td>
              <td class="px-3 py-2.5 max-w-[200px]">
                <div class="font-medium text-slate-900 dark:text-white truncate">{{ row.merchant }}</div>
                <div class="text-[11px] text-slate-400 truncate">{{ row.platform }}</div>
              </td>
              <td class="px-3 py-2.5 whitespace-nowrap">
                <select v-model="row.type" class="rounded-lg border border-slate-200 dark:border-slate-700 bg-transparent px-2 py-1 text-[11px]">
                  <option value="expense">日常支出</option>
                  <option value="income">收入</option>
                  <option value="debt_payment">债务还款</option>
                </select>
                <span class="ml-1.5 text-slate-500">{{ row.category }}</span>
              </td>
              <td class="px-3 py-2.5">
                <select
                  v-if="row.type === 'debt_payment'"
                  v-model="row.suggestedDebtId"
                  class="rounded-lg border border-brand-200 dark:border-brand-800 bg-brand-50/40 dark:bg-brand-950/40 px-2 py-1 text-[11px] max-w-[160px]"
                >
                  <option :value="undefined">不关联台账</option>
                  <option v-for="d in activeDebts" :key="d.id" :value="d.id">{{ d.name }}</option>
                </select>
                <span v-else class="text-slate-300 dark:text-slate-600">—</span>
              </td>
              <td
                :class="[
                  'px-3 py-2.5 text-right font-bold num whitespace-nowrap',
                  row.type === 'income' ? 'text-emerald-600' : row.type === 'debt_payment' ? 'text-brand-600' : 'text-slate-900 dark:text-white'
                ]"
              >
                {{ row.type === 'income' ? '+' : '-' }}{{ formatCurrency(row.amount, privacy) }}
              </td>
              <td class="px-3 py-2.5 whitespace-nowrap">
                <span v-if="row.isDuplicate" class="inline-flex items-center gap-1 text-amber-600">
                  <AlertCircle class="w-3.5 h-3.5" /> 疑似重复
                </span>
                <span v-else class="inline-flex items-center gap-1 text-emerald-600">
                  <CheckCircle2 class="w-3.5 h-3.5" /> 可导入
                </span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  </div>
</template>
