import type { DebtCategory, RepaymentMethod } from '@/types/finance'

export interface PlatformPreset {
  name: string
  short: string
  color: string
  bgClass: string
  defaultCategory: DebtCategory
  keywords: string[]
}

export const PLATFORM_PRESETS: PlatformPreset[] = [
  {
    name: '招商银行',
    short: '招行',
    color: '#e11d48',
    bgClass: 'bg-rose-500/10 text-rose-600 dark:text-rose-400',
    defaultCategory: 'credit_card',
    keywords: ['招商', '招行', 'cmb', '掌上生活']
  },
  {
    name: '建设银行',
    short: '建行',
    color: '#1d4ed8',
    bgClass: 'bg-blue-500/10 text-blue-600 dark:text-blue-400',
    defaultCategory: 'mortgage',
    keywords: ['建设', '建行', 'ccb']
  },
  {
    name: '工商银行',
    short: '工行',
    color: '#dc2626',
    bgClass: 'bg-red-500/10 text-red-600 dark:text-red-400',
    defaultCategory: 'credit_card',
    keywords: ['工商', '工行', 'icbc']
  },
  {
    name: '农业银行',
    short: '农行',
    color: '#059669',
    bgClass: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
    defaultCategory: 'credit_card',
    keywords: ['农业', '农行', 'abc']
  },
  {
    name: '中国银行',
    short: '中行',
    color: '#b91c1c',
    bgClass: 'bg-red-500/10 text-red-700 dark:text-red-400',
    defaultCategory: 'credit_card',
    keywords: ['中国银行', '中行', 'boc']
  },
  {
    name: '交通银行',
    short: '交行',
    color: '#1e40af',
    bgClass: 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-400',
    defaultCategory: 'credit_card',
    keywords: ['交通', '交行', '买单吧']
  },
  {
    name: '平安/广发/中信银行',
    short: '股份行',
    color: '#ea580c',
    bgClass: 'bg-orange-500/10 text-orange-600 dark:text-orange-400',
    defaultCategory: 'credit_card',
    keywords: ['平安', '广发', '中信', '浦发', '光大', '兴业', '民生']
  },
  {
    name: '支付宝（花呗/借呗）',
    short: '支付宝',
    color: '#0284c7',
    bgClass: 'bg-sky-500/10 text-sky-600 dark:text-sky-400',
    defaultCategory: 'huabei_baitiao',
    keywords: ['支付宝', '花呗', '借呗', '网商贷', 'alipay', '蚂蚁']
  },
  {
    name: '微信（微粒贷/分付）',
    short: '微信',
    color: '#16a34a',
    bgClass: 'bg-green-500/10 text-green-600 dark:text-green-400',
    defaultCategory: 'consumer_loan',
    keywords: ['微信', '微粒贷', '分付', '微众', '财付通', 'wechat']
  },
  {
    name: '京东金融（白条/金条）',
    short: '京东',
    color: '#e11d48',
    bgClass: 'bg-rose-500/10 text-rose-600 dark:text-rose-400',
    defaultCategory: 'huabei_baitiao',
    keywords: ['京东', '白条', '金条', 'jd']
  },
  {
    name: '美团/抖音月付',
    short: '月付',
    color: '#d97706',
    bgClass: 'bg-amber-500/10 text-amber-600 dark:text-amber-400',
    defaultCategory: 'huabei_baitiao',
    keywords: ['美团', '抖音', '月付', '放心借']
  },
  {
    name: '亲友借款',
    short: '亲友',
    color: '#7c3aed',
    bgClass: 'bg-violet-500/10 text-violet-600 dark:text-violet-400',
    defaultCategory: 'personal',
    keywords: ['亲友', '朋友', '家人', '个人借款']
  }
]

export const DEBT_CATEGORY_LABELS: Record<DebtCategory, string> = {
  credit_card: '信用卡',
  huabei_baitiao: '花呗 / 白条 / 月付',
  consumer_loan: '信用贷 / 消费贷',
  mortgage: '房贷 / 公积金贷',
  car_loan: '车贷',
  personal: '亲友借款',
  other: '其他负债'
}

export const REPAYMENT_METHOD_LABELS: Record<RepaymentMethod, string> = {
  equal_installment: '等额本息',
  equal_principal: '等额本金',
  interest_first: '先息后本',
  credit_bill: '账单分期/灵活还',
  custom: '固定月供/自定义'
}

export const EXPENSE_CATEGORIES = [
  '餐饮美食',
  '交通出行',
  '房租水电',
  '日用百货',
  '通讯订阅',
  '医疗健康',
  '服饰美容',
  '休闲娱乐',
  '人情往来',
  '学习提升',
  '其他支出'
]

export const INCOME_CATEGORIES = [
  '工资薪金',
  '副业兼职',
  '奖金补贴',
  '理财收益',
  '报销退款',
  '其他收入'
]

export function getPlatformPreset(name: string): PlatformPreset {
  const lower = name.toLowerCase()
  const found = PLATFORM_PRESETS.find(
    (p) =>
      p.name.toLowerCase().includes(lower) ||
      p.keywords.some((k) => lower.includes(k.toLowerCase()))
  )
  return (
    found ?? {
      name: name || '其他平台',
      short: (name || '其他').slice(0, 2),
      color: '#475569',
      bgClass: 'bg-slate-500/10 text-slate-600 dark:text-slate-400',
      defaultCategory: 'other',
      keywords: []
    }
  )
}
