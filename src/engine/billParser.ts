import * as XLSX from 'xlsx'
import type {
  BankImportTemplate,
  DebtItem,
  TransactionItem,
  TransactionSource,
  TransactionType
} from '@/types/finance'
import { generateId, getTodayStr } from '@/utils/format'

export type DetectedBillKind = 'wechat' | 'alipay' | 'bank' | 'generic'

export interface ParsedBillRow {
  tempId: string
  date: string
  time?: string
  type: TransactionType
  amount: number
  category: string
  platform: string
  merchant: string
  note?: string
  source: TransactionSource
  fingerprint: string
  isDuplicate: boolean
  suggestedDebtId?: string
  selected: boolean
}

export interface BillParsePreview {
  detectedKind: DetectedBillKind
  fileName: string
  rawRows: string[][]
  headerRowIndex: number
  parsedItems: ParsedBillRow[]
  skippedCount: number
}

const CATEGORY_RULES: Array<{ category: string; keywords: string[] }> = [
  {
    category: '餐饮美食',
    keywords: [
      '美团', '饿了么', '瑞幸', '星巴克', '肯德基', '麦当劳', '喜茶', '霸王茶姬', '蜜雪',
      '餐厅', '餐饮', '外卖', '食堂', '火锅', '烧烤', '咖啡', '奶茶', '面馆', '小吃', '便利店', '全家', '罗森', '7-eleven'
    ]
  },
  {
    category: '交通出行',
    keywords: [
      '滴滴', '高德打车', '打车', '地铁', '公交', '铁路', '12306', '携程', '航空', '机票',
      '加油', '石化', '中石油', '停车', '高速', 'etc', '哈啰', '青桔', '充电桩'
    ]
  },
  {
    category: '房租水电',
    keywords: ['房租', '租金', '物业', '水费', '电费', '燃气', '国家电网', '自来水', '宽带', '热力']
  },
  {
    category: '日用百货',
    keywords: ['京东', '淘宝', '天猫', '拼多多', '山姆', '盒马', '超市', '沃尔玛', '永辉', '大润发', '超市发', '日用', '百货']
  },
  {
    category: '通讯订阅',
    keywords: ['移动', '联通', '电信', '话费', 'icloud', 'apple', '腾讯视频', '爱奇艺', '网易云', 'qq音乐', '百度网盘', '会员', 'openai']
  },
  {
    category: '医疗健康',
    keywords: ['医院', '药房', '大药房', '诊所', '医保', '体检', '牙科', '健身']
  },
  {
    category: '服饰美容',
    keywords: ['优衣库', 'zara', '耐克', '阿迪', '理发', '美发', '护肤', '化妆品', '服饰', '鞋']
  },
  {
    category: '休闲娱乐',
    keywords: ['电影', '猫眼', '淘票票', '游戏', 'steam', '网吧', 'ktv', '旅游', '酒店', '民宿']
  },
  {
    category: '工资薪金',
    keywords: ['工资', '薪资', '代发', '薪酬', '发薪', '奖金']
  },
  {
    category: '报销退款',
    keywords: ['退款', '退货', '报销', '返现', '红包']
  }
]

const DEBT_KEYWORDS = [
  '还款', '信用卡', '花呗', '借呗', '微粒贷', '分付', '白条', '金条',
  '房贷', '按揭', '车贷', '消费贷', '网商贷', '放心借', '月付', '分期乐', '招联'
]

export function buildFingerprint(date: string, amount: number, type: TransactionType, merchant: string): string {
  const normMerchant = merchant.replace(/\s+/g, '').slice(0, 24).toLowerCase()
  return `${date}|${amount.toFixed(2)}|${type}|${normMerchant}`
}

const DEBT_ENTITY_TOKENS = [
  '花呗', '借呗', '微粒贷', '分付', '白条', '金条', '网商贷', '放心借', '月付', '分期乐', '招联',
  '招行', '招商', '建行', '建设', '工行', '工商', '农行', '农业', '中行', '交行', '交通',
  '平安', '广发', '中信', '浦发', '光大', '兴业', '民生', '房贷', '车贷', '按揭', '信用卡'
]

export function inferCategoryAndDebt(
  merchant: string,
  note: string,
  rawType: TransactionType,
  debts: DebtItem[]
): { type: TransactionType; category: string; suggestedDebtId?: string } {
  const text = `${merchant} ${note}`.toLowerCase()

  // 优先判断是否属于债务还款
  if (rawType !== 'income') {
    const isDebtRelated = rawType === 'debt_payment' || DEBT_KEYWORDS.some((k) => text.includes(k))
    if (isDebtRelated) {
      const matchedDebt = debts.find((d) => {
        if (d.status !== 'active') return false
        const debtText = `${d.name} ${d.platform}`.toLowerCase()
        const strippedPlatform = d.platform.replace(/（.*）/, '').toLowerCase()
        if (text.includes(d.name.toLowerCase()) || (strippedPlatform && text.includes(strippedPlatform))) {
          return true
        }
        return DEBT_ENTITY_TOKENS.some((tok) => text.includes(tok) && debtText.includes(tok))
      })
      return {
        type: 'debt_payment',
        category: '债务还款',
        suggestedDebtId: matchedDebt?.id
      }
    }
  }

  for (const rule of CATEGORY_RULES) {
    if (rule.keywords.some((k) => text.includes(k))) {
      return {
        type: rawType,
        category: rule.category
      }
    }
  }

  return {
    type: rawType,
    category: rawType === 'income' ? '其他收入' : '其他支出'
  }
}

/**
 * 智能解码 CSV 字节流（自动处理 UTF-8 / BOM / 支付宝 GBK & GB18030）
 */
export function decodeTextBuffer(buffer: ArrayBuffer): string {
  const uint8 = new Uint8Array(buffer)
  // UTF-8 BOM 检测
  if (uint8.length >= 3 && uint8[0] === 0xef && uint8[1] === 0xbb && uint8[2] === 0xbf) {
    return new TextDecoder('utf-8').decode(uint8.subarray(3))
  }

  const utf8Text = new TextDecoder('utf-8', { fatal: false }).decode(uint8)
  const hasReplacementChar = utf8Text.includes('\uFFFD')
  const hasChineseBillTokens = /交易|金额|收\/支|账单|日期|时间|银行|支付宝|微信/.test(utf8Text)

  if (!hasReplacementChar && hasChineseBillTokens) {
    return utf8Text
  }

  try {
    const gbkText = new TextDecoder('gb18030').decode(uint8)
    if (/交易|金额|收\/支|账单|日期|时间|银行|支付宝|微信/.test(gbkText) || hasReplacementChar) {
      return gbkText
    }
  } catch {
    // 某些极简环境不支持 gb18030，回退 utf8
  }
  return utf8Text
}

/**
 * 轻量 RFC4180 CSV 解析器（支持引号内逗号与换行）
 */
export function parseCsvToRows(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let inQuotes = false

  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    const next = text[i + 1]

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"'
        i++
      } else if (ch === '"') {
        inQuotes = false
      } else {
        cell += ch
      }
    } else if (ch === '"') {
      inQuotes = true
    } else if (ch === ',') {
      row.push(cell.trim())
      cell = ''
    } else if (ch === '\r' && next === '\n') {
      row.push(cell.trim())
      if (row.some((c) => c !== '')) rows.push(row)
      row = []
      cell = ''
      i++
    } else if (ch === '\n' || ch === '\r') {
      row.push(cell.trim())
      if (row.some((c) => c !== '')) rows.push(row)
      row = []
      cell = ''
    } else {
      cell += ch
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell.trim())
    if (row.some((c) => c !== '')) rows.push(row)
  }
  return rows
}

export function extractRowsFromFile(fileName: string, buffer: ArrayBuffer): string[][] {
  const lower = fileName.toLowerCase()
  if (lower.endsWith('.xlsx') || lower.endsWith('.xls')) {
    const wb = XLSX.read(buffer, { type: 'array', raw: false })
    const sheetName = wb.SheetNames[0]
    const sheet = wb.Sheets[sheetName]
    const rawMatrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '' })
    return rawMatrix
      .map((r) => (Array.isArray(r) ? r.map((c) => String(c ?? '').trim()) : []))
      .filter((r) => r.some((c) => c !== ''))
  }

  const text = decodeTextBuffer(buffer)
  return parseCsvToRows(text)
}

function parseAmountNumber(raw: string): number {
  const cleaned = raw.replace(/[¥￥,\s元+]/g, '')
  const val = Number.parseFloat(cleaned)
  return Number.isFinite(val) ? Math.abs(val) : 0
}

function normalizeDateAndTime(raw: string): { date: string; time?: string } | null {
  const trimmed = raw.trim()
  // 匹配 2026-12-29 10:25:30 或 2026/12/29 10:25 或 20261229
  const isoMatch = trimmed.match(/(\d{4})[-/年.](\d{1,2})[-/月.](\d{1,2})(?:日)?(?:\s+(\d{1,2}:\d{2}))?/)
  if (isoMatch) {
    const [, y, m, d, t] = isoMatch
    return {
      date: `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`,
      time: t
    }
  }
  const compactMatch = trimmed.match(/^(\d{4})(\d{2})(\d{2})$/)
  if (compactMatch) {
    const [, y, m, d] = compactMatch
    return { date: `${y}-${m}-${d}` }
  }
  return null
}

/**
 * 自动解析微信 / 支付宝 / 银行卡账单
 */
export function parseBillFile(
  fileName: string,
  buffer: ArrayBuffer,
  existingFingerprints: Set<string>,
  debts: DebtItem[],
  customTemplate?: BankImportTemplate
): BillParsePreview {
  const rawRows = extractRowsFromFile(fileName, buffer)
  if (rawRows.length === 0) {
    return {
      detectedKind: 'generic',
      fileName,
      rawRows: [],
      headerRowIndex: 0,
      parsedItems: [],
      skippedCount: 0
    }
  }

  // 如果指定了自定义银行列映射模板
  if (customTemplate) {
    return parseWithTemplate(fileName, rawRows, customTemplate, existingFingerprints, debts)
  }

  const topText = rawRows
    .slice(0, 25)
    .map((r) => r.join(' '))
    .join('\n')

  let detectedKind: DetectedBillKind = 'generic'
  let headerRowIndex = 0

  if (/微信支付账单|微信昵称/.test(topText)) {
    detectedKind = 'wechat'
  } else if (/支付宝|Alipay|电子客户回单/.test(topText)) {
    detectedKind = 'alipay'
  } else if (/银行|卡号|借方|贷方|记账日期|交易日期|账户明细/.test(topText)) {
    detectedKind = 'bank'
  }

  // 自动定位表头行
  for (let i = 0; i < Math.min(35, rawRows.length); i++) {
    const joined = rawRows[i].join('|')
    if (
      (joined.includes('交易时间') || joined.includes('交易日期') || joined.includes('记账日期') || joined.includes('日期')) &&
      (joined.includes('金额') || joined.includes('收入') || joined.includes('支出') || joined.includes('发生额'))
    ) {
      headerRowIndex = i
      if (detectedKind === 'generic') {
        if (joined.includes('支付方式') && joined.includes('交易类型')) detectedKind = 'wechat'
        else if (joined.includes('交易分类') && joined.includes('收/付款方式')) detectedKind = 'alipay'
        else detectedKind = 'bank'
      }
      break
    }
  }

  const headers = rawRows[headerRowIndex] ?? []
  const colIndex = (patterns: RegExp[]): number =>
    headers.findIndex((h) => patterns.some((p) => p.test(h)))

  const dateIdx = colIndex([/交易时间/, /交易日期/, /记账日期/, /日期/, /时间/])
  const amountIdx = colIndex([/金额/, /发生额/, /交易额/])
  const incomeColIdx = colIndex([/^收入$/, /收入金额/, /贷方发生额/, /转入/])
  const expenseColIdx = colIndex([/^支出$/, /支出金额/, /借方发生额/, /转出/])
  const directionIdx = colIndex([/收\/支/, /收支/, /借贷标志/, /交易方向/])
  const merchantIdx = colIndex([/交易对方/, /对方户名/, /商户/, /摘要/, /商品说明/, /商品/])
  const productIdx = colIndex([/商品说明/, /商品/, /附言/, /备注/])
  const payMethodIdx = colIndex([/支付方式/, /收\/付款方式/, /交易渠道/])
  const statusIdx = colIndex([/当前状态/, /交易状态/])

  const parsedItems: ParsedBillRow[] = []
  let skippedCount = 0

  const sourceMap: Record<DetectedBillKind, TransactionSource> = {
    wechat: 'import_wechat',
    alipay: 'import_alipay',
    bank: 'import_bank',
    generic: 'import_bank'
  }
  const defaultPlatformMap: Record<DetectedBillKind, string> = {
    wechat: '微信支付',
    alipay: '支付宝',
    bank: '银行卡',
    generic: '银行卡'
  }

  for (let i = headerRowIndex + 1; i < rawRows.length; i++) {
    const row = rawRows[i]
    if (!row || row.length < 2) continue

    const rawDate = dateIdx >= 0 ? row[dateIdx] : row[0]
    const parsedDt = normalizeDateAndTime(rawDate || '')
    if (!parsedDt) {
      skippedCount++
      continue
    }

    // 跳过退款关闭/未成功交易
    const status = statusIdx >= 0 ? row[statusIdx] : ''
    if (/交易关闭|已全额退款|失败/.test(status)) {
      skippedCount++
      continue
    }

    let rawType: TransactionType = 'expense'
    let amount = 0

    if (incomeColIdx >= 0 && expenseColIdx >= 0) {
      const inc = parseAmountNumber(row[incomeColIdx] || '')
      const exp = parseAmountNumber(row[expenseColIdx] || '')
      if (inc > 0) {
        rawType = 'income'
        amount = inc
      } else if (exp > 0) {
        rawType = 'expense'
        amount = exp
      }
    } else if (amountIdx >= 0) {
      const rawAmtStr = row[amountIdx] || ''
      amount = parseAmountNumber(rawAmtStr)
      const dir = directionIdx >= 0 ? row[directionIdx] : ''
      if (/不计收支|中性/.test(dir)) {
        // 检查是否是还信用卡/花呗等内部还债转移
        const combined = `${row[merchantIdx] ?? ''} ${row[productIdx] ?? ''}`
        if (!DEBT_KEYWORDS.some((k) => combined.includes(k))) {
          skippedCount++
          continue
        }
        rawType = 'debt_payment'
      } else if (/收入|贷|转入|\+/.test(dir) || (dir === '' && rawAmtStr.startsWith('+'))) {
        rawType = 'income'
      } else {
        rawType = 'expense'
      }
    }

    if (amount <= 0) {
      skippedCount++
      continue
    }

    const merchant = (merchantIdx >= 0 ? row[merchantIdx] : '') || (productIdx >= 0 ? row[productIdx] : '') || '未知商户'
    const note = productIdx >= 0 && productIdx !== merchantIdx ? row[productIdx] : ''
    const platform = (payMethodIdx >= 0 && row[payMethodIdx] && row[payMethodIdx] !== '/')
      ? row[payMethodIdx]
      : defaultPlatformMap[detectedKind]

    const inferred = inferCategoryAndDebt(merchant, note || '', rawType, debts)
    const fp = buildFingerprint(parsedDt.date, amount, inferred.type, merchant)
    const isDuplicate = existingFingerprints.has(fp)

    parsedItems.push({
      tempId: generateId('imp'),
      date: parsedDt.date,
      time: parsedDt.time,
      type: inferred.type,
      amount,
      category: inferred.category,
      platform,
      merchant,
      note: note && note !== '/' ? note : undefined,
      source: sourceMap[detectedKind],
      fingerprint: fp,
      isDuplicate,
      suggestedDebtId: inferred.suggestedDebtId,
      selected: !isDuplicate
    })
  }

  return {
    detectedKind,
    fileName,
    rawRows: rawRows.slice(0, 60),
    headerRowIndex,
    parsedItems,
    skippedCount
  }
}

export function parseWithTemplate(
  fileName: string,
  rawRows: string[][],
  template: BankImportTemplate,
  existingFingerprints: Set<string>,
  debts: DebtItem[]
): BillParsePreview {
  const parsedItems: ParsedBillRow[] = []
  let skippedCount = 0

  for (let i = Math.max(0, template.skipRows); i < rawRows.length; i++) {
    const row = rawRows[i]
    const parsedDt = normalizeDateAndTime(row[template.dateCol] || '')
    if (!parsedDt) {
      skippedCount++
      continue
    }

    const rawAmt = row[template.amountCol] || ''
    const amount = parseAmountNumber(rawAmt)
    if (amount <= 0) {
      skippedCount++
      continue
    }

    const dir = template.directionCol !== undefined ? row[template.directionCol] || '' : ''
    let rawType: TransactionType = 'expense'
    if (/收入|转入|贷|\+/.test(dir) || (dir === '' && rawAmt.trim().startsWith('+'))) {
      rawType = 'income'
    }

    const merchant = row[template.merchantCol] || '银行交易'
    const inferred = inferCategoryAndDebt(merchant, '', rawType, debts)
    const category =
      template.categoryCol !== undefined && row[template.categoryCol]
        ? row[template.categoryCol]
        : inferred.category

    const fp = buildFingerprint(parsedDt.date, amount, inferred.type, merchant)
    const isDuplicate = existingFingerprints.has(fp)

    parsedItems.push({
      tempId: generateId('imp'),
      date: parsedDt.date,
      time: parsedDt.time,
      type: inferred.type,
      amount,
      category,
      platform: template.name || '银行卡',
      merchant,
      source: 'import_bank',
      fingerprint: fp,
      isDuplicate,
      suggestedDebtId: inferred.suggestedDebtId,
      selected: !isDuplicate
    })
  }

  return {
    detectedKind: 'bank',
    fileName,
    rawRows: rawRows.slice(0, 60),
    headerRowIndex: Math.max(0, template.skipRows - 1),
    parsedItems,
    skippedCount
  }
}

/**
 * 快捷文本 / 银行短信 / iPhone 微信支付宝支付成功页 OCR 全文智能解析
 */
export function parseQuickText(
  text: string,
  debts: DebtItem[]
): Partial<Omit<TransactionItem, 'id' | 'createdAt'>> | null {
  const clean = text.trim()
  if (!clean) return null

  const lines = clean
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)

  // 1. 优先识别微信/支付宝账单详情页或支付成功页的独立大号金额行（如 "-50.00"、"+128.50"、"￥18.90"）
  let amount = 0
  let amountLineIndex = -1
  let signedDirection: 'income' | 'expense' | null = null

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const standalone = line.match(/^([+-])?\s*(?:¥|￥)?\s*([0-9,]+\.[0-9]{2})\s*元?$/i)
    if (standalone?.[2]) {
      const val = Number.parseFloat(standalone[2].replace(/,/g, ''))
      if (val > 0) {
        amount = val
        amountLineIndex = i
        if (standalone[1] === '+') signedDirection = 'income'
        else if (standalone[1] === '-') signedDirection = 'expense'
        break
      }
    }
  }

  // 清洗手机状态栏、日期时间、尾号括号与长订单号，彻底避免把 "支付时间 2026年12月30日" 里的 2026 误识为金额
  const filteredForAmount = lines
    .filter((l) => !/^(?:\d{1,2}:\d{2}|5G|4G|Wi-?Fi|\d{1,3}%?)$/i.test(l))
    .join(' ')
    .replace(/20\d{2}\s*[-/年.]\s*\d{1,2}\s*[-/月.]\s*\d{1,2}日?(?:\s+\d{1,2}:\d{2}(?::\d{2})?)?/g, ' ')
    .replace(/\d{1,2}月\d{1,2}日(?:\s*\d{1,2}:\d{2}(?::\d{2})?)?/g, ' ')
    .replace(/\b\d{1,2}:\d{2}(?::\d{2})?\b/g, ' ')
    .replace(/(?:尾号\s*\d{4}|[（(]\d{4}[)）])/g, ' ')
    .replace(/\b\d{10,}\b/g, ' ')

  // 2. 若无独立金额行，按优先级匹配：货币符号 > 动账关键词（排除“支付时间/方式/成功/宝/科技”） > 带元 > 小数金额 > 兜底数字
  if (amount <= 0) {
    const amountPatterns = [
      /(?:人民币|RMB|¥|￥)\s*([0-9,]+(?:\.[0-9]{1,2})?)/i,
      /(?:消费|支出|扣款|付款(?!方式|成功|时间)|支付(?!时间|方式|成功|宝|状态|科技|机构)|转出|还款|入账|收入|到账|收到|已收钱|花了|还了|实付)\D{0,6}([0-9,]+(?:\.[0-9]{1,2})?)\s*元?/,
      /([0-9,]+(?:\.[0-9]{1,2})?)\s*元/,
      /\b([0-9,]+\.[0-9]{2})\b/,
      /\b([0-9]+(?:\.[0-9]{1,2})?)\b/
    ]

    for (const p of amountPatterns) {
      const m = filteredForAmount.match(p)
      if (m?.[1]) {
        const val = Number.parseFloat(m[1].replace(/,/g, ''))
        if (val > 0) {
          amount = val
          break
        }
      }
    }
  }
  if (amount <= 0) return null

  // 识别收支类型
  let rawType: TransactionType = signedDirection ?? 'expense'
  if (signedDirection === null) {
    if (/工资|入账|到账|收入|转入|发薪|收到|已收钱|收款成功|存入零钱|退款|奖金/.test(clean)) {
      rawType = 'income'
    } else if (/还款|还信用卡|还花呗|还借呗|还白条|还金条|还房贷|还车贷|还微粒贷|还分付/.test(clean)) {
      rawType = 'debt_payment'
    }
  } else if (
    signedDirection === 'expense' &&
    /还款|还信用卡|还花呗|还借呗|还白条|还金条|还房贷|还车贷|还微粒贷|还分付/.test(clean)
  ) {
    rawType = 'debt_payment'
  }

  // 识别平台
  let platform = '微信支付'
  const platformMatches: Array<[RegExp, string]> = [
    [/招商|招行/, '招商银行'],
    [/建设|建行/, '建设银行'],
    [/工商|工行/, '工商银行'],
    [/农业|农行/, '农业银行'],
    [/中国银行|中行/, '中国银行'],
    [/交通|交行/, '交通银行'],
    [/平安/, '平安银行'],
    [/广发/, '广发银行'],
    [/中信/, '中信银行'],
    [/花呗/, '支付宝（花呗/借呗）'],
    [/借呗/, '支付宝（花呗/借呗）'],
    [/支付宝|余额宝|付款成功/, '支付宝'],
    [/微粒贷|分付/, '微信（微粒贷/分付）'],
    [/微信|零钱|支付成功/, '微信支付'],
    [/京东|白条|金条/, '京东金融（白条/金条）']
  ]
  for (const [regex, name] of platformMatches) {
    if (regex.test(clean)) {
      platform = name
      break
    }
  }

  // 提取商户/摘要：优先取账单详情/支付成功页大号金额正上方的一行，其次“收款方/商户/商品”，最后清洗回退
  let merchant = ''
  const isUiNoiseLine = (s: string) =>
    s.length < 2 ||
    s.length > 26 ||
    /^(?:\d{1,2}:\d{2}|5G|4G|Wi-?Fi|\d{1,3}%?)$/i.test(s) ||
    /^[¥￥\d.,+\-\s元×xX]+$/.test(s) ||
    /^(全部账单|账单详情|支付成功|付款成功|已收钱|转账成功|当前状态|完成|支付方式|付款方式|优惠|返回|更多|存入零钱|微信支付|支付宝)$/.test(
      s
    )

  if (amountLineIndex > 0) {
    for (let i = amountLineIndex - 1; i >= Math.max(0, amountLineIndex - 3); i--) {
      if (!isUiNoiseLine(lines[i])) {
        merchant = lines[i]
        break
      }
    }
  }

  if (!merchant) {
    const labeledMerchant = clean.match(/(?:收款方|交易对方|商户名称|商品)[:：\s]+([^\r\n]{2,24})/)
    if (labeledMerchant?.[1]) {
      merchant = labeledMerchant[1].trim()
    }
  }

  if (!merchant && lines.length >= 2) {
    const statusIdx = lines.findIndex((l) => /支付成功|付款成功|已收钱|转账成功/.test(l))
    if (statusIdx >= 0) {
      for (let i = statusIdx + 1; i < Math.min(lines.length, statusIdx + 4); i++) {
        const cand = lines[i]
        if (!isUiNoiseLine(cand) && !/^(支付时间|交易时间|当前状态|商户全称|收单机构)/.test(cand)) {
          merchant = cand
          break
        }
      }
    }
  }

  if (!merchant) {
    const bracketMatch = clean.match(/[（(]([^（）()]{2,24})[)）]/)
    if (bracketMatch?.[1] && !/尾号|余额|\d{4}/.test(bracketMatch[1])) {
      merchant = bracketMatch[1].trim()
    } else {
      merchant = filteredForAmount
        .replace(/您?尾号\d+的?/g, '')
        .replace(/\d{1,2}月\d{1,2}日\d{0,2}:?\d{0,2}/g, '')
        .replace(/(?:人民币|RMB|¥|￥)?\s*[0-9,]+(?:\.[0-9]{1,2})?\s*元?/gi, '')
        .replace(/消费|支出|扣款成功|扣款|支付成功|付款成功|支付|入账|到账|银行卡|储蓄卡|信用卡|完成|余额.*/g, '')
        .trim()
        .slice(0, 24)
    }
  }

  if (!merchant) {
    merchant = rawType === 'income' ? '快速入账' : rawType === 'debt_payment' ? '债务还款' : '快速消费'
  }

  // 识别日期（支持完整年月日与月日，默认今天）
  let date = getTodayStr()
  const ymdMatch = clean.match(/(20\d{2})\s*[-/年.]\s*(\d{1,2})\s*[-/月.]\s*(\d{1,2})日?/)
  if (ymdMatch) {
    date = `${ymdMatch[1]}-${ymdMatch[2].padStart(2, '0')}-${ymdMatch[3].padStart(2, '0')}`
  } else {
    const mdMatch = clean.match(/(\d{1,2})月(\d{1,2})日/)
    if (mdMatch) {
      const year = new Date().getFullYear()
      date = `${year}-${mdMatch[1].padStart(2, '0')}-${mdMatch[2].padStart(2, '0')}`
    }
  }

  const inferred = inferCategoryAndDebt(merchant, clean, rawType, debts)

  // 为 OCR 截图生成干净备注（提取商品说明或支付方式，过滤状态栏乱码）
  let note: string | undefined
  const goodsMatch = clean.match(/(?:商品说明|商品)[:：\s]+([^\r\n]{2,40})/)
  const payWayMatch = clean.match(/(?:支付方式|付款方式)[:：\s]+([^\r\n]{2,28})/)
  if (goodsMatch?.[1] || payWayMatch?.[1]) {
    note = [goodsMatch?.[1]?.trim(), payWayMatch?.[1]?.trim()].filter(Boolean).join(' · ')
  } else if (lines.length === 1 && clean.length > 20) {
    // 银行短信等单行文本保留精简摘要
    note = clean.replace(/\s+/g, ' ').slice(0, 60)
  }

  return {
    type: inferred.type,
    amount,
    date,
    category: inferred.category,
    platform,
    merchant,
    linkedDebtId: inferred.suggestedDebtId,
    source: 'auto_shortcut',
    note
  }
}
