import type {
  DebtItem,
  FinancialHealthReport,
  RepaymentMethod,
  RiskLevel,
  VaultData
} from '@/types/finance'
import { getCurrentMonthStr, getDaysInMonth, getTodayStr } from '@/utils/format'

/**
 * 计算参考月供（元）
 */
export function calculateMonthlyPayment(
  principal: number,
  apr: number,
  totalPeriods: number,
  method: RepaymentMethod
): number {
  if (principal <= 0) return 0
  const n = Math.max(1, Math.round(totalPeriods))
  const r = Math.max(0, apr) / 100 / 12

  if (method === 'equal_installment') {
    if (r === 0) return round2(principal / n)
    const factor = Math.pow(1 + r, n)
    return round2((principal * r * factor) / (factor - 1))
  }
  if (method === 'equal_principal') {
    // 首月（或当期）月供 = 本金/期数 + 剩余本金*月利率
    return round2(principal / n + principal * r)
  }
  if (method === 'interest_first') {
    // 每月还息，到期还本
    return round2(principal * r)
  }
  // credit_bill / custom
  return round2(principal / n)
}

/**
 * 估算单笔活跃债务的剩余总利息
 */
export function estimateRemainingInterest(debt: DebtItem): number {
  if (debt.status === 'paid_off' || debt.remainingPrincipal <= 0) return 0
  const remainingPeriods = Math.max(1, debt.totalPeriods - debt.paidPeriods)
  const r = Math.max(0, debt.apr) / 100 / 12
  if (r === 0) return 0

  if (debt.repaymentMethod === 'interest_first') {
    return round2(debt.remainingPrincipal * r * remainingPeriods)
  }
  if (debt.repaymentMethod === 'equal_principal') {
    const monthlyPrincipal = debt.remainingPrincipal / remainingPeriods
    let balance = debt.remainingPrincipal
    let interest = 0
    for (let i = 0; i < remainingPeriods; i++) {
      interest += balance * r
      balance = Math.max(0, balance - monthlyPrincipal)
    }
    return round2(interest)
  }

  // 等额本息 / 分期：按当前月供递推模拟，避免异常值无限循环
  let balance = debt.remainingPrincipal
  let interest = 0
  const payment = Math.max(debt.monthlyPayment, balance * r + balance / remainingPeriods)
  for (let i = 0; i < Math.min(360, remainingPeriods + 24) && balance > 0.01; i++) {
    const monthInt = balance * r
    interest += monthInt
    const principalPaid = payment - monthInt
    if (principalPaid <= 0) break
    balance = Math.max(0, balance - principalPaid)
  }
  return round2(interest)
}

/**
 * 核心财务健康诊断与防超支预警引擎
 */
export function analyzeFinancialHealth(
  vault: VaultData,
  referenceDate = new Date()
): FinancialHealthReport {
  const month = getCurrentMonthStr(referenceDate)
  const todayStr = getTodayStr(referenceDate)
  const year = referenceDate.getFullYear()
  const monthNum = referenceDate.getMonth() + 1
  const currentDay = referenceDate.getDate()
  const daysInMonth = getDaysInMonth(year, monthNum)
  const remainingDaysInMonth = Math.max(1, daysInMonth - currentDay + 1)

  const activeDebts = vault.debts.filter((d) => d.status === 'active' && d.remainingPrincipal > 0)
  const totalDebt = round2(activeDebts.reduce((sum, d) => sum + d.remainingPrincipal, 0))

  const nextMonthDate = new Date(year, monthNum, 1)
  const nextMonthKey = `${nextMonthDate.getFullYear()}-${String(nextMonthDate.getMonth() + 1).padStart(2, '0')}`

  const resolveDebtCurrentDue = (d: DebtItem): number => {
    const plan = d.customMonthlyPlan
    if (plan && Object.keys(plan).length > 0) {
      const clampedDueDay = Math.min(d.dueDay, daysInMonth)
      const createdDate = d.createdAt ? new Date(d.createdAt) : null
      const createdAfterDue =
        createdDate !== null &&
        !Number.isNaN(createdDate.getTime()) &&
        createdDate.getFullYear() === year &&
        createdDate.getMonth() + 1 === monthNum &&
        createdDate.getDate() > clampedDueDay
      const targetKey = currentDay > clampedDueDay && createdAfterDue ? nextMonthKey : month
      if (plan[targetKey] && plan[targetKey] > 0) return round2(plan[targetKey])
      if (plan[nextMonthKey] && plan[nextMonthKey] > 0) return round2(plan[nextMonthKey])
      if (plan[month] && plan[month] > 0) return round2(plan[month])
    }
    return round2(Math.min(d.monthlyPayment, d.remainingPrincipal * (1 + d.apr / 100 / 12)))
  }

  const totalMonthlyDebtDue = round2(
    activeDebts.reduce((sum, d) => sum + resolveDebtCurrentDue(d), 0)
  )

  const openingDate = vault.settings.openingDate?.trim() || ''
  const activeTx = openingDate
    ? vault.transactions.filter((t) => t.date >= openingDate)
    : vault.transactions
  const monthTx = activeTx.filter((t) => t.date.startsWith(month))
  // 统计当月已到账总收入时必须包含期初前的当月流水（例如 25 日已发工资、29 日设期初，避免重复把当月工资再当“未到账预计收入”算一遍）
  const allMonthTx = vault.transactions.filter((t) => t.date.startsWith(month))

  const actualIncomeThisMonth = round2(
    allMonthTx.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount, 0)
  )

  const recurringIncomeSum = round2(
    vault.recurringRules
      .filter((r) => r.enabled && r.type === 'income')
      .reduce((s, r) => s + r.amount, 0)
  )

  const plannedMonthlyIncome = round2(
    Math.max(
      actualIncomeThisMonth,
      recurringIncomeSum,
      vault.settings.monthlyIncomeEstimate || 0
    )
  )

  // 当月台账已还进度需包含期初前的当月还款（如 28 日已还账单、29 日设期初，避免不认已还或重复扣减期初余额）
  const paidLinkedDebtThisMonth = round2(
    allMonthTx
      .filter((t) => t.type === 'debt_payment' && Boolean(t.linkedDebtId))
      .reduce((s, t) => s + t.amount, 0)
  )

  const extraDebtPaidThisMonth = round2(
    monthTx
      .filter((t) => t.type === 'debt_payment' && !t.linkedDebtId)
      .reduce((s, t) => s + t.amount, 0)
  )

  const paidDebtThisMonth = round2(paidLinkedDebtThisMonth + extraDebtPaidThisMonth)

  // 台账待还只扣减「关联到台账债务」的还款，避免还朋友/私借误冲掉平台账单进度
  const remainingDebtDueThisMonth = round2(Math.max(0, totalMonthlyDebtDue - paidLinkedDebtThisMonth))

  const dailyExpenseThisMonth = round2(
    monthTx
      .filter((t) => t.type === 'expense' && !t.excludeFromDailyLimit)
      .reduce((s, t) => s + t.amount, 0)
  )

  const excludedExpenseThisMonth = round2(
    monthTx
      .filter((t) => t.type === 'expense' && Boolean(t.excludeFromDailyLimit))
      .reduce((s, t) => s + t.amount, 0)
  )

  const todayExpense = round2(
    monthTx
      .filter((t) => t.type === 'expense' && !t.excludeFromDailyLimit && t.date === todayStr)
      .reduce((s, t) => s + t.amount, 0)
  )

  // 实时可用现金余额 = 期初余额 + 期初以来累计收入 - 期初以来累计支出与还债（每记一笔自动重算）
  const openingCash = round2(vault.settings.openingCash ?? 0)
  const netCashflowSinceOpening = round2(
    activeTx.reduce((sum, t) => sum + (t.type === 'income' ? t.amount : -t.amount), 0)
  )
  const currentCashBalance = round2(openingCash + netCashflowSinceOpening)

  // 本月尚未入账的预计收入（例如还没到发薪日）
  const remainingExpectedIncome = round2(Math.max(0, plannedMonthlyIncome - actualIncomeThisMonth))
  // 实时现金兜底差额 = 当前手头可用现金 + 本月剩余预计收入 - 本月剩余待还台账
  const cashCoverageGap = round2(
    currentCashBalance + remainingExpectedIncome - remainingDebtDueThisMonth
  )

  // 本月自由可支配预算：
  // - 默认：按本月预计收入 - 本月应还台账
  // - 开启「期初现金纳入本月缓冲」时：基于真实可用资金池（实时现金 + 日常已花 + 本月剩余预计收入 - 本月剩余待还），绝不重复叠加期初前已发工资
  const freeCashflowBudget = vault.settings.includeOpeningCashInBudget && openingCash > 0
    ? round2(cashCoverageGap + dailyExpenseThisMonth)
    : round2(plannedMonthlyIncome - totalMonthlyDebtDue)
  const remainingDiscretionary = round2(freeCashflowBudget - dailyExpenseThisMonth)

  // 计算今日起始可用预算 -> 今日安全消费上限
  const budgetAtStartOfToday = round2(remainingDiscretionary + todayExpense)
  let dailySafeLimit =
    budgetAtStartOfToday <= 0
      ? 0
      : Math.floor(budgetAtStartOfToday / remainingDaysInMonth)

  if (vault.settings.dailyCapOverride && vault.settings.dailyCapOverride > 0) {
    dailySafeLimit = Math.min(dailySafeLimit, vault.settings.dailyCapOverride)
  }

  const todayRemainingBudget = round2(dailySafeLimit - todayExpense)

  // 偿债收入比 DTI
  const dtiRatio =
    plannedMonthlyIncome > 0
      ? round2((totalMonthlyDebtDue / plannedMonthlyIncome) * 100)
      : totalMonthlyDebtDue > 0
        ? 100
        : 0

  // 加权平均年化利率
  const weightedApr =
    totalDebt > 0
      ? round2(
          activeDebts.reduce((sum, d) => sum + d.remainingPrincipal * d.apr, 0) / totalDebt
        )
      : 0

  // 风险等级判定（联动偿债比、月度预算与实时可用现金缺口）
  let riskLevel: RiskLevel = 'healthy'
  let riskLabel = '财务健康 · 现金流充裕'
  if (
    freeCashflowBudget < 0 ||
    cashCoverageGap < 0 ||
    dtiRatio >= 80 ||
    remainingDiscretionary < 0
  ) {
    riskLevel = 'critical'
    if (cashCoverageGap < 0 && freeCashflowBudget >= 0) {
      riskLabel = '可用现金告急 · 资金缺口预警'
    } else if (freeCashflowBudget < 0) {
      riskLabel = '现金流赤字 · 极高风险'
    } else {
      riskLabel = '偿债极限红线 · 严防超支'
    }
  } else if (dtiRatio >= 60) {
    riskLevel = 'warning'
    riskLabel = '高压承压 · 需严格控费'
  } else if (dtiRatio >= 35) {
    riskLevel = 'caution'
    riskLabel = '警戒区间 · 保持自律'
  }

  // 统计每笔债务本月是否已还 & 距离还款日天数（含期初前当月已还记录）
  const paidByDebtId = new Map<string, number>()
  for (const tx of allMonthTx) {
    if (tx.type === 'debt_payment' && tx.linkedDebtId) {
      paidByDebtId.set(tx.linkedDebtId, (paidByDebtId.get(tx.linkedDebtId) ?? 0) + tx.amount)
    }
  }

  const upcomingDebts = activeDebts
    .map((debt) => {
      const paid = paidByDebtId.get(debt.id) ?? 0
      const paidThisMonth = paid >= debt.monthlyPayment * 0.95
      const clampedDueDay = Math.min(debt.dueDay, daysInMonth)
      let daysUntilDue = clampedDueDay - currentDay

      // 若该笔债务是在本月还款日之后才录入的（例如 12月29日录入每月16日还的账单，实际应从下月起算），
      // 或本月已还清，则自动顺延至下月还款日，绝不误报“逾期二十多天”
      const createdDate = debt.createdAt ? new Date(debt.createdAt) : null
      const createdInSameMonthAfterDue =
        createdDate !== null &&
        !Number.isNaN(createdDate.getTime()) &&
        createdDate.getFullYear() === year &&
        createdDate.getMonth() + 1 === monthNum &&
        createdDate.getDate() > clampedDueDay

      let targetMonth = monthNum
      if (daysUntilDue < 0 && (paidThisMonth || createdInSameMonthAfterDue)) {
        daysUntilDue = daysInMonth - currentDay + debt.dueDay
        targetMonth = monthNum === 12 ? 1 : monthNum + 1
      }

      const nextDueDateLabel = `${String(targetMonth).padStart(2, '0')}月${String(debt.dueDay).padStart(2, '0')}日`

      return {
        debt,
        daysUntilDue,
        nextDueDateLabel,
        paidThisMonth
      }
    })
    .sort((a, b) => {
      if (a.paidThisMonth !== b.paidThisMonth) return a.paidThisMonth ? 1 : -1
      return a.daysUntilDue - b.daysUntilDue
    })

  // 生成针对性防超支与债务行动建议
  const advices: FinancialHealthReport['advices'] = []

  // 0. 实时可用现金与剩余待还台账缺口预警（随每一笔入账自动重算）
  if (cashCoverageGap < 0 && remainingDebtDueThisMonth > 0) {
    const gapAmt = Math.abs(cashCoverageGap)
    advices.push({
      id: 'cash_coverage_gap',
      level: 'critical',
      title: `实时可用现金不足以覆盖待还账单（缺口 ¥${gapAmt.toLocaleString('zh-CN')}）`,
      detail: `当前自动推算可用现金 ¥${currentCashBalance.toLocaleString('zh-CN')}（期初 ¥${openingCash.toLocaleString('zh-CN')} + 累计收支净额），但本月台账仍有 ¥${remainingDebtDueThisMonth.toLocaleString('zh-CN')} 待还。如启账前手里原本有现金/存款，请去「收支 → 账户与期初」补填期初余额；若确实缺口，请提前准备资金或评估最低还款。`,
      actionLabel: '校准期初余额',
      actionTarget: 'cashflow'
    })
  }

  // 1. 收入与还款紧绷警告（精准覆盖如月入 10000 需还 9000 的场景）
  if (freeCashflowBudget < 0) {
    advices.push({
      id: 'cashflow_deficit',
      level: 'critical',
      title: `本月硬性资金缺口 ¥${Math.abs(freeCashflowBudget).toLocaleString('zh-CN')}`,
      detail: `本月预计收入 ¥${plannedMonthlyIncome.toLocaleString('zh-CN')}，但各平台应还总额高达 ¥${totalMonthlyDebtDue.toLocaleString('zh-CN')}（偿债比 ${dtiRatio}%）。请立刻冻结所有非必要消费，盘点可用储蓄兜底，或提前联系高息平台协商账单分期/延期，切勿“以贷养贷”。`,
      actionLabel: '查看还债规划',
      actionTarget: 'planner'
    })
  } else if (dtiRatio >= 75) {
    advices.push({
      id: 'dti_critical',
      level: 'critical',
      title: `偿债压力极高（占比 ${dtiRatio}%），本月仅余 ¥${freeCashflowBudget.toLocaleString('zh-CN')} 生活费`,
      detail: `本月预计收入 ¥${plannedMonthlyIncome.toLocaleString('zh-CN')}，固定应还 ¥${totalMonthlyDebtDue.toLocaleString('zh-CN')}。扣除已花日常支出后，剩余 ${remainingDaysInMonth} 天内每天最多只能花 ¥${dailySafeLimit}！建议除基础刚需（伙食/通勤）外，暂停一切非必要购物与外卖升级。`,
      actionLabel: '严控日常收支',
      actionTarget: 'cashflow'
    })
  } else if (dtiRatio >= 50) {
    advices.push({
      id: 'dti_warning',
      level: 'warning',
      title: `偿债占比 ${dtiRatio}% 偏高，建议锁定每日 ¥${dailySafeLimit} 红线`,
      detail: `扣除本月 ¥${totalMonthlyDebtDue.toLocaleString('zh-CN')} 债务还款后，本月自由可支配预算为 ¥${freeCashflowBudget.toLocaleString('zh-CN')}。保持日消费不超 ¥${dailySafeLimit} 可平稳度过本月。`,
      actionLabel: '查看收支明细',
      actionTarget: 'cashflow'
    })
  }

  // 2. 今日超支 / 逼近红线实时提醒
  if (remainingDiscretionary < 0) {
    advices.push({
      id: 'month_overspent',
      level: 'critical',
      title: `本月日常消费已超支 ¥${Math.abs(remainingDiscretionary).toLocaleString('zh-CN')}！`,
      detail: `本月日常支出已达 ¥${dailyExpenseThisMonth.toLocaleString('zh-CN')}，已挤占原定还债资金。请暂停非必要支出并从备用账户补充还款资金，防止逾期影响征信。`,
      actionLabel: '核查支出构成',
      actionTarget: 'cashflow'
    })
  } else if (todayRemainingBudget < 0) {
    advices.push({
      id: 'today_overspent',
      level: 'warning',
      title: `今日已超出安全消费额 ¥${Math.abs(todayRemainingBudget).toFixed(0)}`,
      detail: `今日安全上限 ¥${dailySafeLimit}，已消费 ¥${todayExpense.toFixed(2)}。明天请尽量控制开支以拉平本月预算。`,
      actionLabel: '查看今日流水',
      actionTarget: 'cashflow'
    })
  } else if (dailySafeLimit > 0 && todayExpense >= dailySafeLimit * 0.75) {
    advices.push({
      id: 'today_near_limit',
      level: 'warning',
      title: `今日消费已用 ${Math.round((todayExpense / dailySafeLimit) * 100)}%，仅剩 ¥${todayRemainingBudget.toFixed(0)}`,
      detail: `今日预算剩余不多，晚间建议减少外卖/零食/冲动消费，守住每日防超支红线。`
    })
  }

  // 3. 临近到期未还预警（5 天内或已逾期）
  const urgentUnpaid = upcomingDebts.filter((u) => !u.paidThisMonth && u.daysUntilDue <= 5)
  if (urgentUnpaid.length > 0) {
    const first = urgentUnpaid[0]
    const totalUrgent = round2(urgentUnpaid.reduce((s, u) => s + u.debt.monthlyPayment, 0))
    const dueText =
      first.daysUntilDue < 0
        ? `已过还款日 ${Math.abs(first.daysUntilDue)} 天`
        : first.daysUntilDue === 0
          ? '今天就是还款日'
          : `${first.daysUntilDue} 天后到期`
    advices.push({
      id: 'urgent_due',
      level: first.daysUntilDue <= 1 ? 'critical' : 'warning',
      title: `${urgentUnpaid.length} 笔债务即将到期（合计 ¥${totalUrgent.toLocaleString('zh-CN')}）`,
      detail: `最紧迫：【${first.debt.name}】${dueText}，应还 ¥${first.debt.monthlyPayment.toLocaleString('zh-CN')}。请提前确认绑定的银行卡/平台余额充足，避免高额逾期违约金与征信污点。`,
      actionLabel: '前往还款打卡',
      actionTarget: 'debts'
    })
  }

  // 4. 高息“吸血债务”诊断
  const highAprDebts = activeDebts.filter((d) => d.apr >= 12).sort((a, b) => b.apr - a.apr)
  if (highAprDebts.length > 0) {
    const top = highAprDebts[0]
    const annualCost = round2((top.remainingPrincipal * top.apr) / 100)
    advices.push({
      id: 'high_apr_alert',
      level: 'info',
      title: `发现高息债务：${top.name}（年化 ${top.apr}%）`,
      detail: `该笔负债按当前本金估算每年将吞噬约 ¥${annualCost.toLocaleString('zh-CN')} 利息。一旦有结余资金或奖金，优先采用“雪崩法”提前结清高息本金最省钱。`,
      actionLabel: '模拟提前结清',
      actionTarget: 'planner'
    })
  }

  // 5. 消费结构 Top1 诊断（不含专项豁免支出）
  if (dailyExpenseThisMonth > 0) {
    const byCat = new Map<string, number>()
    for (const tx of monthTx) {
      if (tx.type === 'expense' && !tx.excludeFromDailyLimit) {
        byCat.set(tx.category, (byCat.get(tx.category) ?? 0) + tx.amount)
      }
    }
    const sortedCats = [...byCat.entries()].sort((a, b) => b[1] - a[1])
    if (sortedCats.length > 0) {
      const [topCat, topAmount] = sortedCats[0]
      const pct = Math.round((topAmount / dailyExpenseThisMonth) * 100)
      if (pct >= 40 && topAmount >= 300) {
        advices.push({
          id: 'top_category_alert',
          level: 'info',
          title: `本月「${topCat}」占日常支出 ${pct}%（¥${topAmount.toFixed(0)}）`,
          detail: `该分类是你本月最大的消费流出项。若能将该项压降 20%，本月可多省出约 ¥${Math.round(topAmount * 0.2)} 用于还债或应急储备。`
        })
      }
    }
  }

  // 6. 健康状态正向反馈
  if (advices.length === 0 && activeDebts.length > 0) {
    advices.push({
      id: 'healthy_state',
      level: 'success',
      title: `当前现金流健康（偿债占比 ${dtiRatio}%）`,
      detail: `本月扣除所有应还债务后仍有 ¥${remainingDiscretionary.toLocaleString('zh-CN')} 自由结余，建议将部分结余投入雪崩法提前还清最高息债务，加速上岸。`,
      actionLabel: '制定加速上岸计划',
      actionTarget: 'planner'
    })
  } else if (activeDebts.length === 0) {
    advices.push({
      id: 'debt_free',
      level: 'success',
      title: '当前无活跃负债，财务轻装上阵',
      detail: '你可以继续录入日常收支或导入微信/支付宝账单，持续积累应急备用金与储蓄。',
      actionLabel: '导入账单',
      actionTarget: 'import'
    })
  }

  return {
    month,
    totalDebt,
    totalMonthlyDebtDue,
    paidDebtThisMonth,
    paidLinkedDebtThisMonth,
    extraDebtPaidThisMonth,
    remainingDebtDueThisMonth,
    plannedMonthlyIncome,
    actualIncomeThisMonth,
    dailyExpenseThisMonth,
    excludedExpenseThisMonth,
    todayExpense,
    freeCashflowBudget,
    remainingDiscretionary,
    remainingDaysInMonth,
    dailySafeLimit,
    todayRemainingBudget,
    openingCash,
    currentCashBalance,
    cashCoverageGap,
    dtiRatio,
    weightedApr,
    riskLevel,
    riskLabel,
    upcomingDebts,
    advices
  }
}

export interface StrategySimulationResult {
  strategy: 'baseline' | 'avalanche' | 'snowball'
  monthsToPayoff: number
  totalInterestPaid: number
  interestSavedVsBaseline: number
  monthsSavedVsBaseline: number
  payoffOrder: Array<{
    debtId: string
    name: string
    platform: string
    apr: number
    payoffMonth: number
  }>
  balanceCurve: Array<{
    monthIndex: number
    remainingTotal: number
  }>
}

function runSingleStrategy(
  debts: DebtItem[],
  strategy: 'baseline' | 'avalanche' | 'snowball',
  extraMonthlyBudget: number
): Omit<StrategySimulationResult, 'interestSavedVsBaseline' | 'monthsSavedVsBaseline'> {
  const active = debts
    .filter((d) => d.status === 'active' && d.remainingPrincipal > 0)
    .map((d) => ({
      id: d.id,
      name: d.name,
      platform: d.platform,
      apr: Math.max(0, d.apr),
      balance: d.remainingPrincipal,
      minPayment: Math.max(d.monthlyPayment, d.remainingPrincipal * (d.apr / 100 / 12) + 1),
      paidOffMonth: 0
    }))

  if (active.length === 0) {
    return {
      strategy,
      monthsToPayoff: 0,
      totalInterestPaid: 0,
      payoffOrder: [],
      balanceCurve: [{ monthIndex: 0, remainingTotal: 0 }]
    }
  }

  const baseTotalPayment = active.reduce((s, d) => s + d.minPayment, 0)
  const monthlyBudget = strategy === 'baseline' ? baseTotalPayment : baseTotalPayment + Math.max(0, extraMonthlyBudget)

  const balanceCurve: Array<{ monthIndex: number; remainingTotal: number }> = [
    {
      monthIndex: 0,
      remainingTotal: round2(active.reduce((s, d) => s + d.balance, 0))
    }
  ]

  let totalInterest = 0
  let month = 0
  const maxMonths = 360

  while (month < maxMonths && active.some((d) => d.balance > 0.01)) {
    month++

    // 1. 当月计息
    for (const d of active) {
      if (d.balance <= 0.01) continue
      const interest = d.balance * (d.apr / 100 / 12)
      totalInterest += interest
      d.balance += interest
    }

    // 2. 支付每笔最低月供
    let spent = 0
    for (const d of active) {
      if (d.balance <= 0.01) continue
      const pay = Math.min(d.balance, d.minPayment)
      d.balance = Math.max(0, d.balance - pay)
      spent += pay
      if (d.balance <= 0.01 && d.paidOffMonth === 0) {
        d.balance = 0
        d.paidOffMonth = month
      }
    }

    // 3. 剩余结余（滚雪球/雪崩：包含额外还款 + 已还清债务释放出的月供）
    let leftover = Math.max(0, monthlyBudget - spent)
    if (strategy !== 'baseline' && leftover > 0.01) {
      const targets = active
        .filter((d) => d.balance > 0.01)
        .sort((a, b) =>
          strategy === 'avalanche' ? b.apr - a.apr || a.balance - b.balance : a.balance - b.balance || b.apr - a.apr
        )

      for (const target of targets) {
        if (leftover <= 0.01) break
        const extraPay = Math.min(target.balance, leftover)
        target.balance = Math.max(0, target.balance - extraPay)
        leftover -= extraPay
        if (target.balance <= 0.01 && target.paidOffMonth === 0) {
          target.balance = 0
          target.paidOffMonth = month
        }
      }
    }

    const totalRem = round2(active.reduce((s, d) => s + d.balance, 0))
    balanceCurve.push({ monthIndex: month, remainingTotal: totalRem })
  }

  const payoffOrder = active
    .map((d) => ({
      debtId: d.id,
      name: d.name,
      platform: d.platform,
      apr: d.apr,
      payoffMonth: d.paidOffMonth || month
    }))
    .sort((a, b) => a.payoffMonth - b.payoffMonth)

  return {
    strategy,
    monthsToPayoff: month,
    totalInterestPaid: round2(totalInterest),
    payoffOrder,
    balanceCurve
  }
}

export function simulatePayoffStrategies(
  debts: DebtItem[],
  extraMonthlyBudget: number
): {
  baseline: StrategySimulationResult
  avalanche: StrategySimulationResult
  snowball: StrategySimulationResult
} {
  const baseRaw = runSingleStrategy(debts, 'baseline', 0)
  const avaRaw = runSingleStrategy(debts, 'avalanche', extraMonthlyBudget)
  const snowRaw = runSingleStrategy(debts, 'snowball', extraMonthlyBudget)

  return {
    baseline: {
      ...baseRaw,
      interestSavedVsBaseline: 0,
      monthsSavedVsBaseline: 0
    },
    avalanche: {
      ...avaRaw,
      interestSavedVsBaseline: round2(Math.max(0, baseRaw.totalInterestPaid - avaRaw.totalInterestPaid)),
      monthsSavedVsBaseline: Math.max(0, baseRaw.monthsToPayoff - avaRaw.monthsToPayoff)
    },
    snowball: {
      ...snowRaw,
      interestSavedVsBaseline: round2(Math.max(0, baseRaw.totalInterestPaid - snowRaw.totalInterestPaid)),
      monthsSavedVsBaseline: Math.max(0, baseRaw.monthsToPayoff - snowRaw.monthsToPayoff)
    }
  }
}

export interface MonthlyScheduleItem {
  debtId: string
  name: string
  platform: string
  dueDay: number
  dueDateLabel: string
  amount: number
  remainingPrincipalAfter: number
  remainingMonths: number
  isFinalMonth: boolean
  isInterestOnly: boolean
  isCustomPlan?: boolean
  apr: number
}

export interface MonthlyScheduleBucket {
  monthKey: string
  monthLabel: string
  totalAmount: number
  debtCount: number
  paidOffNames: string[]
  diffFromPrevMonth: number
  remainingMonthsToAllClear: number
  items: MonthlyScheduleItem[]
}

export interface MonthlyRepaymentScheduleReport {
  totalMonthsToClear: number
  clearMonthLabel: string
  interestOnlyDebts: Array<{
    debtId: string
    name: string
    platform: string
    remainingPrincipal: number
    monthlyInterest: number
  }>
  months: MonthlyScheduleBucket[]
}

/**
 * 按月生成未来逐月还款总表：
 * 清晰展示每个月涉及哪几家、每家哪一天还、还多少钱、每月总计还多少、单笔与全局各剩多少个月
 */
export function buildMonthlyRepaymentSchedule(
  vault: VaultData,
  referenceDate = new Date(),
  maxDisplayMonths = 36
): MonthlyRepaymentScheduleReport {
  const activeDebts = vault.debts.filter((d) => d.status === 'active' && d.remainingPrincipal > 0.01)
  if (activeDebts.length === 0) {
    return {
      totalMonthsToClear: 0,
      clearMonthLabel: '已无活跃负债',
      interestOnlyDebts: [],
      months: []
    }
  }

  const baseYear = referenceDate.getFullYear()
  const baseMonthIdx = referenceDate.getMonth() // 0-based
  const currentMonthStr = getCurrentMonthStr(referenceDate)
  const currentDay = referenceDate.getDate()
  const currentMonthDays = getDaysInMonth(baseYear, baseMonthIdx + 1)

  const paidByDebtId = new Map<string, number>()
  for (const tx of vault.transactions) {
    if (tx.date.startsWith(currentMonthStr) && tx.type === 'debt_payment' && tx.linkedDebtId) {
      paidByDebtId.set(tx.linkedDebtId, (paidByDebtId.get(tx.linkedDebtId) ?? 0) + tx.amount)
    }
  }

  const interestOnlyDebts: MonthlyRepaymentScheduleReport['interestOnlyDebts'] = []

  interface DebtSeries {
    debt: DebtItem
    startOffset: number
    isInterestOnly: boolean
    isCustomPlan: boolean
    monthlyInterestOnlyPay: number
    payments: Array<{ amount: number; remainingPrincipalAfter: number }>
    customByMonth?: Map<
      string,
      { amount: number; remainingPrincipalAfter: number; remainingMonths: number; isFinal: boolean }
    >
  }

  const monthKeyToOffset = (key: string): number => {
    const m = /^(\d{4})-(\d{2})$/.exec(key)
    if (!m) return -999
    const y = Number(m[1])
    const mo = Number(m[2]) - 1
    return (y - baseYear) * 12 + (mo - baseMonthIdx)
  }

  const seriesList: DebtSeries[] = []
  let maxAmortizingEndOffset = -1

  for (const debt of activeDebts) {
    const clampedDueDay = Math.min(debt.dueDay, currentMonthDays)
    const paid = paidByDebtId.get(debt.id) ?? 0
    const paidThisMonth = paid >= debt.monthlyPayment * 0.95

    const createdDate = debt.createdAt ? new Date(debt.createdAt) : null
    const createdInSameMonthAfterDue =
      createdDate !== null &&
      !Number.isNaN(createdDate.getTime()) &&
      createdDate.getFullYear() === baseYear &&
      createdDate.getMonth() === baseMonthIdx &&
      createdDate.getDate() > clampedDueDay

    const startOffset =
      paidThisMonth || (currentDay > clampedDueDay && createdInSameMonthAfterDue) ? 1 : 0

    // 优先使用用户维护的「按月精确账单计划」（花呗/白条/金条等多笔小分期叠加场景）
    const customEntries = debt.customMonthlyPlan
      ? Object.entries(debt.customMonthlyPlan)
          .filter(([k, v]) => /^\d{4}-\d{2}$/.test(k) && Number.isFinite(v) && v > 0)
          .map(([k, v]) => ({ key: k, offset: monthKeyToOffset(k), amount: round2(v) }))
          .filter((e) => e.offset >= startOffset)
          .sort((a, b) => a.offset - b.offset)
      : []

    if (customEntries.length > 0) {
      const customByMonth = new Map<
        string,
        { amount: number; remainingPrincipalAfter: number; remainingMonths: number; isFinal: boolean }
      >()
      const monthlyRate = Math.max(0, debt.apr) / 100 / 12
      let bal = debt.remainingPrincipal
      customEntries.forEach((entry, idx) => {
        const isFinal = idx === customEntries.length - 1
        const monthInt = bal * monthlyRate
        const prinPaid = Math.max(0, entry.amount - monthInt)
        bal = isFinal ? 0 : Math.max(0, round2(bal - prinPaid))
        customByMonth.set(entry.key, {
          amount: entry.amount,
          remainingPrincipalAfter: bal,
          remainingMonths: customEntries.length - idx,
          isFinal
        })
      })
      const lastOffset = customEntries[customEntries.length - 1].offset
      if (lastOffset > maxAmortizingEndOffset) {
        maxAmortizingEndOffset = lastOffset
      }
      seriesList.push({
        debt,
        startOffset: customEntries[0].offset,
        isInterestOnly: false,
        isCustomPlan: true,
        monthlyInterestOnlyPay: 0,
        payments: [],
        customByMonth
      })
      continue
    }

    const monthlyRate = Math.max(0, debt.apr) / 100 / 12
    const firstMonthInterest = round2(debt.remainingPrincipal * monthlyRate)
    const scheduledPay =
      debt.monthlyPayment > 0
        ? debt.monthlyPayment
        : round2(debt.remainingPrincipal / Math.max(1, debt.totalPeriods - debt.paidPeriods))

    // 先息后本，或月供不足以覆盖当月利息（本金无法自动递减）
    if (debt.repaymentMethod === 'interest_first' || scheduledPay <= firstMonthInterest + 0.01) {
      const interestPay = round2(scheduledPay > 0 ? scheduledPay : firstMonthInterest)
      interestOnlyDebts.push({
        debtId: debt.id,
        name: debt.name,
        platform: debt.platform,
        remainingPrincipal: round2(debt.remainingPrincipal),
        monthlyInterest: interestPay
      })
      seriesList.push({
        debt,
        startOffset,
        isInterestOnly: true,
        isCustomPlan: false,
        monthlyInterestOnlyPay: interestPay,
        payments: []
      })
      continue
    }

    // 逐月摊还模拟，精准得出剩余月数与最后一期尾款
    let balance = debt.remainingPrincipal
    const payments: Array<{ amount: number; remainingPrincipalAfter: number }> = []
    for (let step = 0; step < 120 && balance > 0.01; step++) {
      const interest = balance * monthlyRate
      const totalNeeded = balance + interest
      const pay = Math.min(totalNeeded, scheduledPay)
      const nextBal = Math.max(0, totalNeeded - pay)
      payments.push({
        amount: round2(pay),
        remainingPrincipalAfter: nextBal <= 0.01 ? 0 : round2(nextBal)
      })
      balance = nextBal <= 0.01 ? 0 : nextBal
    }

    const endOffset = startOffset + payments.length - 1
    if (endOffset > maxAmortizingEndOffset) {
      maxAmortizingEndOffset = endOffset
    }

    seriesList.push({
      debt,
      startOffset,
      isInterestOnly: false,
      isCustomPlan: false,
      monthlyInterestOnlyPay: 0,
      payments
    })
  }

  const minStartOffset = Math.min(...seriesList.map((s) => s.startOffset))
  const totalAmortizingEnd =
    maxAmortizingEndOffset >= minStartOffset ? maxAmortizingEndOffset : minStartOffset + 11
  const totalMonthsToClear =
    maxAmortizingEndOffset >= minStartOffset ? maxAmortizingEndOffset - minStartOffset + 1 : 0

  const displayEndOffset = Math.min(totalAmortizingEnd, minStartOffset + maxDisplayMonths - 1)

  const formatOffsetMonth = (offset: number) => {
    const d = new Date(baseYear, baseMonthIdx + offset, 1)
    const y = d.getFullYear()
    const m = d.getMonth() + 1
    return {
      year: y,
      month: m,
      monthKey: `${y}-${String(m).padStart(2, '0')}`,
      monthLabel: `${y}年${String(m).padStart(2, '0')}月`
    }
  }

  const clearMonthLabel =
    totalMonthsToClear > 0
      ? formatOffsetMonth(maxAmortizingEndOffset).monthLabel
      : '仅含先息后本债务（需另筹本金）'

  const months: MonthlyScheduleBucket[] = []
  let prevTotal: number | null = null

  for (let offset = minStartOffset; offset <= displayEndOffset; offset++) {
    const { year, month, monthKey, monthLabel } = formatOffsetMonth(offset)
    const daysInThisMonth = getDaysInMonth(year, month)
    const items: MonthlyScheduleItem[] = []
    const paidOffNames: string[] = []

    for (const s of seriesList) {
      if (offset < s.startOffset) continue
      const idx = offset - s.startOffset
      const clampedDay = Math.min(s.debt.dueDay, daysInThisMonth)
      const dueDateLabel = `${String(month).padStart(2, '0')}月${String(clampedDay).padStart(2, '0')}日`

      if (s.isCustomPlan && s.customByMonth) {
        const c = s.customByMonth.get(monthKey)
        if (c) {
          if (c.isFinal) paidOffNames.push(s.debt.name)
          items.push({
            debtId: s.debt.id,
            name: s.debt.name,
            platform: s.debt.platform,
            dueDay: clampedDay,
            dueDateLabel,
            amount: c.amount,
            remainingPrincipalAfter: c.remainingPrincipalAfter,
            remainingMonths: c.remainingMonths,
            isFinalMonth: c.isFinal,
            isInterestOnly: false,
            isCustomPlan: true,
            apr: s.debt.apr
          })
        }
      } else if (s.isInterestOnly) {
        items.push({
          debtId: s.debt.id,
          name: s.debt.name,
          platform: s.debt.platform,
          dueDay: clampedDay,
          dueDateLabel,
          amount: s.monthlyInterestOnlyPay,
          remainingPrincipalAfter: round2(s.debt.remainingPrincipal),
          remainingMonths: 0,
          isFinalMonth: false,
          isInterestOnly: true,
          apr: s.debt.apr
        })
      } else if (idx < s.payments.length) {
        const p = s.payments[idx]
        const remMonths = s.payments.length - idx
        const isFinal = remMonths === 1
        if (isFinal) paidOffNames.push(s.debt.name)
        items.push({
          debtId: s.debt.id,
          name: s.debt.name,
          platform: s.debt.platform,
          dueDay: clampedDay,
          dueDateLabel,
          amount: p.amount,
          remainingPrincipalAfter: p.remainingPrincipalAfter,
          remainingMonths: remMonths,
          isFinalMonth: isFinal,
          isInterestOnly: false,
          apr: s.debt.apr
        })
      }
    }

    if (items.length === 0) continue

    items.sort((a, b) => a.dueDay - b.dueDay || b.amount - a.amount)
    const totalAmount = round2(items.reduce((sum, i) => sum + i.amount, 0))
    const diffFromPrevMonth = prevTotal === null ? 0 : round2(totalAmount - prevTotal)
    prevTotal = totalAmount

    const remainingMonthsToAllClear =
      maxAmortizingEndOffset >= offset ? maxAmortizingEndOffset - offset + 1 : 0

    months.push({
      monthKey,
      monthLabel,
      totalAmount,
      debtCount: items.length,
      paidOffNames,
      diffFromPrevMonth,
      remainingMonthsToAllClear,
      items
    })
  }

  return {
    totalMonthsToClear,
    clearMonthLabel,
    interestOnlyDebts,
    months
  }
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100
}
