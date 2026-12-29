import type { VaultData } from '@/types/finance'
import { createDefaultLifeProfile } from '@/engine/lifePlanner'
import { getCurrentMonthStr, getTodayStr } from '@/utils/format'

export function createEmptyVault(): VaultData {
  return {
    schemaVersion: 1,
    updatedAt: new Date().toISOString(),
    debts: [],
    transactions: [],
    recurringRules: [],
    accounts: [
      {
        id: 'acc_wechat',
        name: '微信零钱',
        type: 'wechat',
        balance: 0,
        color: '#16a34a'
      },
      {
        id: 'acc_alipay',
        name: '支付宝余额',
        type: 'alipay',
        balance: 0,
        color: '#0284c7'
      },
      {
        id: 'acc_bank_main',
        name: '主力工资卡',
        type: 'bank',
        balance: 0,
        color: '#2563eb'
      }
    ],
    settings: {
      theme: 'dark',
      themeVersion: 2,
      privacyMode: false,
      autoLockMinutes: 10,
      monthlyIncomeEstimate: 10000,
      emergencyReserveRatio: 10,
      autoRunRecurring: true,
      customBankTemplates: []
    },
    coolingOffItems: [],
    paydayChecklists: {},
    disciplineCheckins: [],
    lifeProfile: createDefaultLifeProfile()
  }
}

/**
 * 贴合真实个人高偿债压力场景的演示数据（例如月入 10,000，本月应还约 8,850，便于立即体验防超支提醒与还债规划）
 */
export function createDemoVault(now = new Date()): VaultData {
  const month = getCurrentMonthStr(now)
  const today = getTodayStr(now)
  const day = now.getDate()
  const safeDay = (d: number) => `${month}-${String(Math.min(Math.max(1, d), 28)).padStart(2, '0')}`
  const iso = now.toISOString()

  return {
    schemaVersion: 1,
    updatedAt: iso,
    accounts: [
      {
        id: 'acc_cmb',
        name: '招商银行工资卡',
        type: 'bank',
        balance: 5420,
        tailNumber: '8821',
        color: '#e11d48'
      },
      {
        id: 'acc_alipay',
        name: '支付宝余额宝',
        type: 'alipay',
        balance: 1860,
        color: '#0284c7'
      },
      {
        id: 'acc_wechat',
        name: '微信零钱',
        type: 'wechat',
        balance: 645,
        color: '#16a34a'
      }
    ],
    debts: [
      {
        id: 'debt_cmb_cc',
        name: '招商银行信用卡账单',
        platform: '招商银行',
        category: 'credit_card',
        repaymentMethod: 'credit_bill',
        totalPrincipal: 24000,
        remainingPrincipal: 18600,
        apr: 18.25,
        monthlyPayment: 3100,
        dueDay: Math.min(28, day + 3 > 28 ? 5 : day + 3),
        statementDay: 15,
        totalPeriods: 12,
        paidPeriods: 3,
        creditLimit: 30000,
        autoDeduct: false,
        status: 'active',
        note: '优先结清高息分期',
        createdAt: iso,
        updatedAt: iso
      },
      {
        id: 'debt_huabei',
        name: '支付宝花呗分期',
        platform: '支付宝（花呗/借呗）',
        category: 'huabei_baitiao',
        repaymentMethod: 'equal_installment',
        totalPrincipal: 12000,
        remainingPrincipal: 7800,
        apr: 15.6,
        monthlyPayment: 1350,
        dueDay: 9,
        totalPeriods: 12,
        paidPeriods: 4,
        creditLimit: 15000,
        autoDeduct: true,
        status: 'active',
        createdAt: iso,
        updatedAt: iso
      },
      {
        id: 'debt_weilidai',
        name: '微信微粒贷',
        platform: '微信（微粒贷/分付）',
        category: 'consumer_loan',
        repaymentMethod: 'equal_installment',
        totalPrincipal: 30000,
        remainingPrincipal: 21500,
        apr: 14.4,
        monthlyPayment: 2200,
        dueDay: 18,
        totalPeriods: 18,
        paidPeriods: 5,
        autoDeduct: true,
        status: 'active',
        createdAt: iso,
        updatedAt: iso
      },
      {
        id: 'debt_car',
        name: '建设银行车贷',
        platform: '建设银行',
        category: 'car_loan',
        repaymentMethod: 'equal_installment',
        totalPrincipal: 80000,
        remainingPrincipal: 46200,
        apr: 5.2,
        monthlyPayment: 2200,
        dueDay: 22,
        totalPeriods: 36,
        paidPeriods: 15,
        autoDeduct: true,
        status: 'active',
        note: '自动扣款绑定工资卡',
        createdAt: iso,
        updatedAt: iso
      }
    ],
    recurringRules: [
      {
        id: 'rec_salary',
        name: '每月税后工资',
        type: 'income',
        amount: 10000,
        dayOfMonth: 10,
        category: '工资薪金',
        platform: '招商银行工资卡',
        autoApply: true,
        enabled: true,
        lastExecutedMonth: month,
        note: '自动入账工资'
      },
      {
        id: 'rec_huabei',
        name: '花呗自动还款',
        type: 'debt_payment',
        amount: 1350,
        dayOfMonth: 9,
        category: '债务还款',
        platform: '支付宝（花呗/借呗）',
        linkedDebtId: 'debt_huabei',
        autoApply: true,
        enabled: true,
        lastExecutedMonth: month
      },
      {
        id: 'rec_car',
        name: '建行车贷自动扣款',
        type: 'debt_payment',
        amount: 2200,
        dayOfMonth: 22,
        category: '债务还款',
        platform: '建设银行',
        linkedDebtId: 'debt_car',
        autoApply: false,
        enabled: true,
        note: '扣款前提醒核对余额'
      }
    ],
    transactions: [
      {
        id: 'tx_demo_1',
        type: 'income',
        amount: 10000,
        date: safeDay(10),
        time: '09:30',
        category: '工资薪金',
        platform: '招商银行工资卡',
        merchant: '月度工资代发',
        source: 'auto_recurring',
        createdAt: iso
      },
      {
        id: 'tx_demo_2',
        type: 'debt_payment',
        amount: 1350,
        date: safeDay(9),
        time: '10:00',
        category: '债务还款',
        platform: '支付宝（花呗/借呗）',
        merchant: '花呗分期自动扣款',
        linkedDebtId: 'debt_huabei',
        source: 'auto_recurring',
        createdAt: iso
      },
      {
        id: 'tx_demo_3',
        type: 'expense',
        amount: 268,
        date: safeDay(Math.max(1, day - 4)),
        time: '19:15',
        category: '日用百货',
        platform: '微信支付',
        merchant: '盒马鲜生买菜日用',
        source: 'import_wechat',
        createdAt: iso
      },
      {
        id: 'tx_demo_4',
        type: 'expense',
        amount: 145,
        date: safeDay(Math.max(1, day - 2)),
        time: '12:30',
        category: '餐饮美食',
        platform: '支付宝',
        merchant: '美团工作餐与外卖',
        source: 'import_alipay',
        createdAt: iso
      },
      {
        id: 'tx_demo_5',
        type: 'expense',
        amount: 64,
        date: safeDay(Math.max(1, day - 1)),
        time: '08:40',
        category: '交通出行',
        platform: '微信支付',
        merchant: '地铁通勤充值',
        source: 'auto_shortcut',
        createdAt: iso
      },
      {
        id: 'tx_demo_6',
        type: 'expense',
        amount: 32,
        date: today,
        time: '12:08',
        category: '餐饮美食',
        platform: '微信支付',
        merchant: '公司楼下快餐',
        source: 'manual',
        createdAt: iso
      }
    ],
    settings: {
      theme: 'dark',
      themeVersion: 2,
      privacyMode: false,
      autoLockMinutes: 10,
      monthlyIncomeEstimate: 10000,
      emergencyReserveRatio: 10,
      autoRunRecurring: true,
      customBankTemplates: []
    },
    coolingOffItems: [
      {
        id: 'cool_demo_1',
        name: '新款降噪蓝牙耳机',
        amount: 499,
        category: '休闲娱乐',
        reason: '刷短视频被种草，其实旧耳机还能用',
        createdAt: new Date(now.getTime() - 18 * 3600 * 1000).toISOString(),
        unlockAt: new Date(now.getTime() + 30 * 3600 * 1000).toISOString(),
        coolingHours: 48,
        status: 'cooling',
        savedInterestEstimate: 91.07
      },
      {
        id: 'cool_demo_2',
        name: '凑单满减零食与盲盒',
        amount: 218,
        category: '日用百货',
        reason: '半夜刷电商冲动加购',
        createdAt: new Date(now.getTime() - 72 * 3600 * 1000).toISOString(),
        unlockAt: new Date(now.getTime() - 24 * 3600 * 1000).toISOString(),
        coolingHours: 48,
        status: 'resisted',
        resolvedAt: new Date(now.getTime() - 20 * 3600 * 1000).toISOString(),
        savedInterestEstimate: 39.79
      }
    ],
    paydayChecklists: {
      [month]: {
        month,
        steps: {
          isolateDebtFund: true,
          leaveLivingBudget: true,
          disableAutoCredit: false,
          verifyDueDates: false
        }
      }
    },
    disciplineCheckins: [
      {
        date: getTodayStr(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 3)),
        dailyLimit: 55,
        actualExpense: 42,
        status: 'passed'
      },
      {
        date: getTodayStr(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 2)),
        dailyLimit: 55,
        actualExpense: 48,
        status: 'passed'
      },
      {
        date: getTodayStr(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1)),
        dailyLimit: 55,
        actualExpense: 36,
        status: 'passed'
      }
    ],
    lifeProfile: createDefaultLifeProfile()
  }
}
