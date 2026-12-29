import type { DebtItem, FinancialHealthReport, VaultData } from '@/types/finance'
import { getTodayStr } from '@/utils/format'

export interface PurchaseImpactAnalysis {
  amount: number
  daysOfLivingConsumed: number
  willBreachToday: boolean
  willBreachMonth: boolean
  highestAprDebt: DebtItem | null
  estimatedAnnualInterestSaved: number
  verdictLevel: 'critical' | 'warning' | 'caution'
  headline: string
  brutalDetail: string
}

/**
 * 买前残酷账单：量化一笔非刚需消费的真实代价
 */
export function evaluatePurchaseImpact(
  amount: number,
  vault: VaultData,
  health: FinancialHealthReport
): PurchaseImpactAnalysis {
  const safeAmt = Math.max(0, amount)
  const dailyBase = Math.max(1, health.dailySafeLimit)
  const daysOfLivingConsumed =
    health.dailySafeLimit <= 0
      ? safeAmt > 0
        ? 99
        : 0
      : Math.round((safeAmt / dailyBase) * 10) / 10

  const willBreachToday = safeAmt > health.todayRemainingBudget
  const willBreachMonth = safeAmt > health.remainingDiscretionary

  const activeDebts = vault.debts
    .filter((d) => d.status === 'active' && d.remainingPrincipal > 0)
    .sort((a, b) => b.apr - a.apr)
  const highestAprDebt = activeDebts[0] ?? null

  const estimatedAnnualInterestSaved = highestAprDebt
    ? Math.round(((safeAmt * highestAprDebt.apr) / 100) * 100) / 100
    : 0

  let verdictLevel: PurchaseImpactAnalysis['verdictLevel'] = 'caution'
  let headline = `先放进 48 小时冷静箱，两天后再决定`
  let brutalDetail = ''

  if (willBreachMonth || health.freeCashflowBudget <= 0) {
    verdictLevel = 'critical'
    headline = `强烈建议拦截！买下它会直接挤占你的还债救命钱`
    brutalDetail = `你本月剩余可支配仅 ¥${health.remainingDiscretionary.toFixed(0)}。这笔 ¥${safeAmt.toFixed(0)} 会直接打穿本月预算红线${
      highestAprDebt
        ? `；若转去提前归还【${highestAprDebt.name}（年化 ${highestAprDebt.apr}%）】，每年可直接少付约 ¥${estimatedAnnualInterestSaved} 利息。`
        : '。'
    }`
  } else if (willBreachToday || daysOfLivingConsumed >= 2) {
    verdictLevel = 'warning'
    headline = `这笔消费等于一次性吃掉你 ${daysOfLivingConsumed} 天的安全生活费`
    brutalDetail = `你当前每天安全额度仅 ¥${health.dailySafeLimit}，买了它之后接下来几天都要勒紧裤腰带。${
      highestAprDebt
        ? `把它拿去还【${highestAprDebt.name}】可省约 ¥${estimatedAnnualInterestSaved}/年利息，建议强制冷静 48 小时！`
        : '建议强制冷静 48 小时，九成冲动消费后天就不想买了。'
    }`
  } else {
    brutalDetail = `虽然未突破本月红线，但在负债清零前每一笔非刚需都在拉长还债周期。${
      highestAprDebt
        ? `若改为归还【${highestAprDebt.name}（年化 ${highestAprDebt.apr}%）】，每年可省 ¥${estimatedAnnualInterestSaved} 利息。`
        : ''
    }`
  }

  return {
    amount: safeAmt,
    daysOfLivingConsumed,
    willBreachToday,
    willBreachMonth,
    highestAprDebt,
    estimatedAnnualInterestSaved,
    verdictLevel,
    headline,
    brutalDetail
  }
}

export interface DisciplineStats {
  currentStreak: number
  totalPassedDays: number
  totalResistedAmount: number
  resistedCount: number
  activeCoolingCount: number
  readyToDecideCount: number
  todayCheckedIn: boolean
  todayCheckinStatus: 'passed' | 'overspent' | null
  last14Days: Array<{
    date: string
    dayLabel: string
    status: 'passed' | 'overspent' | 'none'
    isToday: boolean
  }>
}

/**
 * 统计连续控费打卡天数、累计忍住没买金额、14天自律热力日历
 */
export function computeDisciplineStats(
  vault: VaultData,
  now = new Date()
): DisciplineStats {
  const todayStr = getTodayStr(now)
  const nowMs = now.getTime()
  const items = vault.coolingOffItems ?? []
  const checkins = vault.disciplineCheckins ?? []

  let totalResistedAmount = 0
  let resistedCount = 0
  let activeCoolingCount = 0
  let readyToDecideCount = 0

  for (const item of items) {
    if (item.status === 'resisted') {
      totalResistedAmount += item.amount
      resistedCount++
    } else if (item.status === 'cooling') {
      activeCoolingCount++
      if (new Date(item.unlockAt).getTime() <= nowMs) {
        readyToDecideCount++
      }
    }
  }

  const checkinMap = new Map(checkins.map((c) => [c.date, c]))
  const todayRec = checkinMap.get(todayStr)
  const totalPassedDays = checkins.filter((c) => c.status === 'passed').length

  // 计算连续达标天数（从今天或昨天往回连续计数）
  let currentStreak = 0
  const cursor = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  if (!todayRec) {
    // 如果今天还没打卡，从昨天开始算当前保持的连胜
    cursor.setDate(cursor.getDate() - 1)
  }
  for (let i = 0; i < 365; i++) {
    const key = getTodayStr(cursor)
    const rec = checkinMap.get(key)
    if (rec && rec.status === 'passed') {
      currentStreak++
      cursor.setDate(cursor.getDate() - 1)
    } else {
      break
    }
  }

  // 生成近 14 天日历
  const last14Days: DisciplineStats['last14Days'] = []
  for (let offset = 13; offset >= 0; offset--) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - offset)
    const dateStr = getTodayStr(d)
    const rec = checkinMap.get(dateStr)
    last14Days.push({
      date: dateStr,
      dayLabel: `${d.getDate()}`,
      status: rec ? rec.status : 'none',
      isToday: dateStr === todayStr
    })
  }

  return {
    currentStreak,
    totalPassedDays,
    totalResistedAmount: Math.round(totalResistedAmount * 100) / 100,
    resistedCount,
    activeCoolingCount,
    readyToDecideCount,
    todayCheckedIn: Boolean(todayRec),
    todayCheckinStatus: todayRec?.status ?? null,
    last14Days
  }
}
