import { describe, expect, it } from 'vitest'
import {
  decryptVaultData,
  deriveSessionKey,
  encryptVaultData,
  encryptVaultWithSessionKey
} from '@/security/crypto'
import { selectNewestEnvelope } from '@/storage/vaultDb'
import { createDemoVault, createEmptyVault } from '@/data/demoVault'
import {
  analyzeFinancialHealth,
  buildMonthlyRepaymentSchedule,
  calculateMonthlyPayment,
  simulatePayoffStrategies
} from '@/engine/financeCalc'
import { computeDisciplineStats, evaluatePurchaseImpact } from '@/engine/discipline'
import { buildLifePlanReport } from '@/engine/lifePlanner'
import { parseBillFile, parseQuickText } from '@/engine/billParser'

describe('AES-256-GCM 本地金库加密与完整性保护', () => {
  it('能使用主密码加密并完整解密还原，错误密码或密文篡改必须失败', async () => {
    const sample = createDemoVault(new Date('2026-12-20T10:00:00'))
    const envelope = await encryptVaultData(sample, 'MySecret#2026')

    expect(envelope.format).toBe('QINGZHANG_VAULT_V1')
    expect(envelope.cipher).toBe('AES-256-GCM')
    expect(envelope.ciphertext).not.toContain('招商银行')

    const decrypted = await decryptVaultData(envelope, 'MySecret#2026')
    expect(decrypted.debts.length).toBe(sample.debts.length)
    expect(decrypted.debts[0].name).toBe(sample.debts[0].name)

    await expect(decryptVaultData(envelope, 'WrongPassword')).rejects.toThrow()

    // 篡改密文应触发 GCM 完整性校验失败
    const tampered = {
      ...envelope,
      ciphertext: envelope.ciphertext.slice(0, -4) + 'AAAA'
    }
    await expect(decryptVaultData(tampered, 'MySecret#2026')).rejects.toThrow()
  })

  it('会话密钥快速加密每次生成独立随机 IV 且可正常用主密码解密，读取时严格按时间戳取最新快照防回滚', async () => {
    const sample = createDemoVault(new Date('2026-12-29T10:00:00'))
    const session = await deriveSessionKey('FastKey#2026')
    const env1 = await encryptVaultWithSessionKey(sample, session)
    sample.transactions.unshift({
      id: 'tx_new_repay',
      type: 'debt_payment',
      amount: 3000,
      date: '2026-12-29',
      category: '债务还款',
      platform: '亲友借款',
      merchant: '还徐泰亲属卡3000',
      source: 'manual',
      createdAt: '2026-12-29T17:46:00Z'
    })
    const env2 = await encryptVaultWithSessionKey(sample, session)
    env1.exportedAt = '2026-12-29T09:40:00.000Z'
    env2.exportedAt = '2026-12-29T09:46:00.000Z'

    expect(env1.iv).not.toBe(env2.iv)
    expect(selectNewestEnvelope(env1, env2)).toBe(env2)
    expect(selectNewestEnvelope(env2, env1)).toBe(env2)

    const restored = await decryptVaultData(env2, 'FastKey#2026')
    expect(restored.transactions[0].merchant).toBe('还徐泰亲属卡3000')
  })
})

describe('防超支红线与还债计算引擎', () => {
  it('精准响应“月入 10000、本月应还 9000”场景并触发红色预警与日安全限额', () => {
    const vault = createEmptyVault()
    vault.settings.monthlyIncomeEstimate = 10000
    vault.debts.push({
      id: 'd1',
      name: '招商银行信用卡',
      platform: '招商银行',
      category: 'credit_card',
      repaymentMethod: 'credit_bill',
      totalPrincipal: 30000,
      remainingPrincipal: 25000,
      apr: 18,
      monthlyPayment: 9000,
      dueDay: 25,
      totalPeriods: 12,
      paidPeriods: 2,
      autoDeduct: false,
      status: 'active',
      createdAt: '2026-12-01T00:00:00Z',
      updatedAt: '2026-12-01T00:00:00Z'
    })

    // 设定参考日期为 2026-12-22（含今天还剩 10 天）
    const report = analyzeFinancialHealth(vault, new Date('2026-12-22T10:00:00'))
    expect(report.plannedMonthlyIncome).toBe(10000)
    expect(report.totalMonthlyDebtDue).toBe(9000)
    expect(report.freeCashflowBudget).toBe(1000)
    expect(report.dtiRatio).toBe(90)
    expect(report.riskLevel).toBe('critical')
    expect(report.remainingDaysInMonth).toBe(10)
    expect(report.dailySafeLimit).toBe(100)
    expect(report.advices.some((a) => a.level === 'critical')).toBe(true)
  })

  it('雪崩法额外还款相比按原计划能显著缩短还清周期并节省利息', () => {
    const vault = createDemoVault(new Date('2026-12-20T10:00:00'))
    const sim = simulatePayoffStrategies(vault.debts, 1000)
    expect(sim.avalanche.monthsToPayoff).toBeLessThan(sim.baseline.monthsToPayoff)
    expect(sim.avalanche.interestSavedVsBaseline).toBeGreaterThan(0)
    expect(sim.avalanche.totalInterestPaid).toBeLessThanOrEqual(sim.snowball.totalInterestPaid + 0.01)
  })

  it('等额本息月供计算准确', () => {
    const monthly = calculateMonthlyPayment(12000, 12, 12, 'equal_installment')
    expect(monthly).toBeCloseTo(1066.19, 1)
  })

  it('当月还款日之后新录入的账单自动顺延至下月还款日，不误报逾期', () => {
    const vault = createEmptyVault()
    vault.debts.push({
      id: 'd_late_add',
      name: '美团借钱',
      platform: '美团/抖音月付',
      category: 'consumer_loan',
      repaymentMethod: 'equal_installment',
      totalPrincipal: 3408.98,
      remainingPrincipal: 3408.98,
      apr: 23.9,
      monthlyPayment: 432.42,
      dueDay: 16,
      totalPeriods: 10,
      paidPeriods: 0,
      autoDeduct: false,
      status: 'active',
      createdAt: '2026-12-29T05:00:00.000Z',
      updatedAt: '2026-12-29T05:00:00.000Z'
    })
    const report = analyzeFinancialHealth(vault, new Date('2026-12-29T15:00:00'))
    expect(report.upcomingDebts[0].nextDueDateLabel).toBe('01月16日')
    expect(report.upcomingDebts[0].daysUntilDue).toBe(18)
  })

  it('期初余额、台账外还债与专项支出豁免能联动自动重算实时余额与风险缺口', () => {
    const vault = createEmptyVault()
    vault.settings.monthlyIncomeEstimate = 10000
    vault.settings.dailyCapOverride = 40
    vault.settings.openingDate = '2026-12-25'
    vault.settings.openingCash = 0

    vault.debts.push({
      id: 'd_jd',
      name: '京东白条',
      platform: '京东金融',
      category: 'huabei_baitiao',
      repaymentMethod: 'equal_installment',
      totalPrincipal: 20000,
      remainingPrincipal: 20000,
      apr: 0,
      monthlyPayment: 9000,
      dueDay: 20,
      totalPeriods: 12,
      paidPeriods: 0,
      autoDeduct: false,
      status: 'active',
      createdAt: '2026-12-29T00:00:00Z',
      updatedAt: '2026-12-29T00:00:00Z'
    })

    // 期初前的历史消费不应影响期初后余额与红线
    vault.transactions.push(
      {
        id: 'tx_old',
        type: 'expense',
        amount: 500,
        date: '2026-12-20',
        category: '餐饮美食',
        platform: '微信支付',
        merchant: '期初前餐饮',
        source: 'manual',
        createdAt: '2026-12-20T12:00:00Z'
      },
      {
        id: 'tx_salary',
        type: 'income',
        amount: 10000,
        date: '2026-12-25',
        category: '工资薪金',
        platform: '主力工资卡',
        merchant: '12月工资',
        source: 'auto_recurring',
        createdAt: '2026-12-25T10:00:00Z'
      },
      // 台账外还朋友 4000：不应触发今日消费红线 -3960，也不应冲抵京东白条 9000 待还，但应自动扣减余额并触发现金缺口预警
      {
        id: 'tx_friend',
        type: 'debt_payment',
        amount: 4000,
        date: '2026-12-29',
        category: '债务还款',
        platform: '亲友借款',
        merchant: '还朋友借款',
        source: 'manual',
        createdAt: '2026-12-29T16:00:00Z'
      },
      // 标记为不计入每日红线的专项支出
      {
        id: 'tx_special',
        type: 'expense',
        amount: 200,
        date: '2026-12-29',
        category: '人情往来',
        platform: '微信支付',
        merchant: '随礼',
        excludeFromDailyLimit: true,
        source: 'manual',
        createdAt: '2026-12-29T16:30:00Z'
      }
    )

    const report1 = analyzeFinancialHealth(vault, new Date('2026-12-29T17:00:00'))
    expect(report1.todayExpense).toBe(0)
    expect(report1.todayRemainingBudget).toBe(40)
    expect(report1.paidLinkedDebtThisMonth).toBe(0)
    expect(report1.extraDebtPaidThisMonth).toBe(4000)
    expect(report1.remainingDebtDueThisMonth).toBe(9000)
    // 实时可用余额 = 0 + 10000 - 4000 - 200 = 5800（已忽略期初前 500）
    expect(report1.currentCashBalance).toBe(5800)
    // 资金缺口 = 5800 - 9000 = -3200，自动触发高危缺口预警
    expect(report1.cashCoverageGap).toBe(-3200)
    expect(report1.riskLevel).toBe('critical')
    expect(report1.advices.some((a) => a.id === 'cash_coverage_gap')).toBe(true)

    // 补填期初可用现金 5000 后，实时余额变为 10800，缺口自动消除
    vault.settings.openingCash = 5000
    const report2 = analyzeFinancialHealth(vault, new Date('2026-12-29T17:00:00'))
    expect(report2.currentCashBalance).toBe(10800)
    expect(report2.cashCoverageGap).toBe(1800)
    expect(report2.advices.some((a) => a.id === 'cash_coverage_gap')).toBe(false)
  })

  it('发薪日之后才设期初日期与余额时，绝不把当月已发工资重复叠加进覆盖余量', () => {
    const vault = createEmptyVault()
    vault.settings.monthlyIncomeEstimate = 10035.46
    vault.settings.openingDate = '2026-12-29'
    vault.settings.openingCash = 5352.94
    vault.settings.includeOpeningCashInBudget = true

    vault.debts.push({
      id: 'd_all',
      name: '全部月度账单',
      platform: '京东金融',
      category: 'huabei_baitiao',
      repaymentMethod: 'credit_bill',
      totalPrincipal: 73181.36,
      remainingPrincipal: 73181.36,
      apr: 4.27,
      monthlyPayment: 14112.14,
      dueDay: 20,
      totalPeriods: 12,
      paidPeriods: 0,
      autoDeduct: false,
      status: 'active',
      createdAt: '2026-12-29T00:00:00Z',
      updatedAt: '2026-12-29T00:00:00Z'
    })

    // 12月25日已发工资（期初前，已经包含在 5352.94 期初余额内）
    vault.transactions.push({
      id: 'tx_dec_salary',
      type: 'income',
      amount: 10035.46,
      date: '2026-12-25',
      category: '工资薪金',
      platform: '中兴银行',
      merchant: '每月实发工资',
      source: 'auto_recurring',
      createdAt: '2026-12-25T13:57:00Z'
    })

    const report = analyzeFinancialHealth(vault, new Date('2026-12-29T17:46:00'))
    expect(report.currentCashBalance).toBe(5352.94)
    expect(report.cashCoverageGap).toBe(-8759.2)
    expect(report.freeCashflowBudget).toBe(-8759.2)
    expect(report.advices.some((a) => a.id === 'cash_coverage_gap')).toBe(true)
  })

  it('按月还款总表能准确按月汇总各平台还款日、当月金额、剩余月数、结清节点与先息后本标识', () => {
    const vault = createEmptyVault()
    vault.debts.push(
      {
        id: 'd_short',
        name: '美团月付',
        platform: '美团',
        category: 'huabei_baitiao',
        repaymentMethod: 'equal_installment',
        totalPrincipal: 1000,
        remainingPrincipal: 850,
        apr: 0,
        monthlyPayment: 425,
        dueDay: 3,
        totalPeriods: 3,
        paidPeriods: 1,
        autoDeduct: false,
        status: 'active',
        createdAt: '2026-12-29T00:00:00Z',
        updatedAt: '2026-12-29T00:00:00Z'
      },
      {
        id: 'd_long',
        name: '京东白条',
        platform: '京东金融',
        category: 'huabei_baitiao',
        repaymentMethod: 'equal_installment',
        totalPrincipal: 3000,
        remainingPrincipal: 2500,
        apr: 0,
        monthlyPayment: 1000,
        dueDay: 20,
        totalPeriods: 3,
        paidPeriods: 0,
        autoDeduct: false,
        status: 'active',
        createdAt: '2026-12-29T00:00:00Z',
        updatedAt: '2026-12-29T00:00:00Z'
      },
      {
        id: 'd_fenfu',
        name: '微信分付',
        platform: '微信',
        category: 'consumer_loan',
        repaymentMethod: 'interest_first',
        totalPrincipal: 10000,
        remainingPrincipal: 10000,
        apr: 16,
        monthlyPayment: 133.33,
        dueDay: 10,
        totalPeriods: 12,
        paidPeriods: 0,
        autoDeduct: false,
        status: 'active',
        createdAt: '2026-12-29T00:00:00Z',
        updatedAt: '2026-12-29T00:00:00Z'
      }
    )

    const sched = buildMonthlyRepaymentSchedule(vault, new Date('2026-12-29T20:00:00'))
    // 美团月付 2 期、京东白条 3 期（1000 + 1000 + 500），故分期总清零月数为 3 个月（2027-01 ~ 2027-03）
    expect(sched.totalMonthsToClear).toBe(3)
    expect(sched.clearMonthLabel).toBe('2027年03月')
    expect(sched.interestOnlyDebts.length).toBe(1)
    expect(sched.interestOnlyDebts[0].name).toBe('微信分付')
    expect(sched.months.length).toBe(3)

    // 2027年01月：按日期排序应为 03日 美团月付(425, 剩2月) -> 10日 微信分付(133.33, 先息后本) -> 20日 京东白条(1000, 剩3月)
    const m1 = sched.months[0]
    expect(m1.monthKey).toBe('2027-01')
    expect(m1.debtCount).toBe(3)
    expect(m1.totalAmount).toBe(1558.33)
    expect(m1.remainingMonthsToAllClear).toBe(3)
    expect(m1.items.map((i) => i.dueDay)).toEqual([3, 10, 20])
    expect(m1.items[0].remainingMonths).toBe(2)
    expect(m1.items[1].isInterestOnly).toBe(true)
    expect(m1.items[2].remainingMonths).toBe(3)

    // 2027年02月：美团月付结清
    const m2 = sched.months[1]
    expect(m2.paidOffNames).toEqual(['美团月付'])
    expect(m2.items[0].isFinalMonth).toBe(true)

    // 2027年03月：美团月付已退出，京东白条最后一期 500 结清，月总计明显下降
    const m3 = sched.months[2]
    expect(m3.debtCount).toBe(2)
    expect(m3.totalAmount).toBe(633.33)
    expect(m3.diffFromPrevMonth).toBeLessThan(0)
    expect(m3.paidOffNames).toEqual(['京东白条'])
  })

  it('配置按月精确账单 customMonthlyPlan 时，按月总表与当期应还精准按真实变动金额汇总', () => {
    const vault = createEmptyVault()
    vault.debts.push({
      id: 'd_baitiao',
      name: '京东白条',
      platform: '京东金融',
      category: 'huabei_baitiao',
      repaymentMethod: 'custom',
      totalPrincipal: 8143.44,
      remainingPrincipal: 8143.44,
      apr: 0,
      monthlyPayment: 2902.69,
      dueDay: 20,
      totalPeriods: 3,
      paidPeriods: 0,
      autoDeduct: false,
      status: 'active',
      customMonthlyPlan: {
        '2027-01': 2902.69,
        '2027-02': 2778.06,
        '2027-03': 2462.69
      },
      createdAt: '2026-12-29T00:00:00Z',
      updatedAt: '2026-12-29T00:00:00Z'
    })

    const sched = buildMonthlyRepaymentSchedule(vault, new Date('2026-12-29T21:00:00'))
    expect(sched.totalMonthsToClear).toBe(3)
    expect(sched.months.map((m) => m.totalAmount)).toEqual([2902.69, 2778.06, 2462.69])
    expect(sched.months[0].items[0].isCustomPlan).toBe(true)
    expect(sched.months[0].items[0].remainingMonths).toBe(3)
    expect(sched.months[2].items[0].isFinalMonth).toBe(true)
  })
})

describe('微信 / 支付宝账单离线解析与短信智能识别', () => {
  it('能正确解析微信支付账单 CSV 并自动去重与关联债务', () => {
    const csv = [
      '微信支付账单明细,,,,,,,,',
      '微信昵称：测试,,,,,,,,',
      '----------------------微信支付账单明细列表--------------------,,,,,,,,',
      '交易时间,交易类型,交易对方,商品,收/支,金额(元),支付方式,当前状态,备注',
      '2026-12-12 12:15:00,商户消费,瑞幸咖啡,拿铁,支出,¥18.90,零钱,支付成功,/',
      '2026-12-18 10:00:00,还款,微信微粒贷,微粒贷还款,支出,¥2200.00,招商银行,支付成功,/'
    ].join('\n')
    const buf = new TextEncoder().encode(csv).buffer
    const demo = createDemoVault()
    const first = parseBillFile('微信账单.csv', buf, new Set(), demo.debts)

    expect(first.detectedKind).toBe('wechat')
    expect(first.parsedItems.length).toBe(2)
    expect(first.parsedItems[0].category).toBe('餐饮美食')
    expect(first.parsedItems[1].type).toBe('debt_payment')
    expect(first.parsedItems[1].suggestedDebtId).toBe('debt_weilidai')

    // 二次导入同文件触发去重
    const fps = new Set(first.parsedItems.map((i) => i.fingerprint))
    const second = parseBillFile('微信账单.csv', buf, fps, demo.debts)
    expect(second.parsedItems.every((i) => i.isDuplicate && !i.selected)).toBe(true)
  })

  it('能从银行动账短信和一句话自动提取金额、平台与商户', () => {
    const demo = createDemoVault()
    const parsedSms = parseQuickText(
      '您尾号8821的招商银行卡于12月29日10:25消费人民币68.50元（星巴克咖啡）',
      demo.debts
    )
    expect(parsedSms?.amount).toBe(68.5)
    expect(parsedSms?.platform).toBe('招商银行')
    expect(parsedSms?.category).toBe('餐饮美食')
    expect(parsedSms?.type).toBe('expense')

    const parsedDebt = parseQuickText('还花呗 1350', demo.debts)
    expect(parsedDebt?.amount).toBe(1350)
    expect(parsedDebt?.type).toBe('debt_payment')
    expect(parsedDebt?.linkedDebtId).toBe('debt_huabei')

    // 模拟 iPhone 截屏 OCR 微信支付成功页（含状态栏时间/5G/电量噪声）
    const wechatOcr = [
      '13:25',
      '5G',
      '86',
      '支付成功',
      '瑞幸咖啡',
      '￥18.90',
      '支付方式 招商银行储蓄卡',
      '完成'
    ].join('\n')
    const parsedOcr = parseQuickText(wechatOcr, demo.debts)
    expect(parsedOcr?.amount).toBe(18.9)
    expect(parsedOcr?.merchant).toBe('瑞幸咖啡')
    expect(parsedOcr?.category).toBe('餐饮美食')
    expect(parsedOcr?.type).toBe('expense')

    // 模拟真实 iPhone 微信账单详情页 OCR（"-50.00" 无货币符号 + "支付时间 2026年12月30日" 噪声）
    const wechatBillDetailOcr = [
      '16:44',
      '5G',
      '76',
      '全部账单',
      '手机充值-中国移动',
      '-50.00',
      '当前状态 支付成功',
      '支付时间 2026年12月30日 09:53:51',
      '商品 50元手机话费-15925840782',
      '商户全称 财付通支付科技有限公司',
      '支付方式 农业银行储蓄卡(0674)',
      '交易单号 4500000629202612304248340474'
    ].join('\n')
    const parsedDetail = parseQuickText(wechatBillDetailOcr, demo.debts)
    expect(parsedDetail?.amount).toBe(50)
    expect(parsedDetail?.merchant).toBe('手机充值-中国移动')
    expect(parsedDetail?.category).toBe('通讯订阅')
    expect(parsedDetail?.platform).toBe('农业银行')
    expect(parsedDetail?.date).toBe('2026-12-30')
    expect(parsedDetail?.type).toBe('expense')
  })
})

describe('防剁手自律引擎（买前冷静期代价 + 连续打卡统计）', () => {
  it('能精准量化一笔冲动消费透支几天生活费以及拿去还高息债可省年息', () => {
    const refDate = new Date('2026-12-22T10:00:00')
    const demo = createDemoVault(refDate)
    const health = analyzeFinancialHealth(demo, refDate)

    const impact = evaluatePurchaseImpact(500, demo, health)
    expect(impact.highestAprDebt?.id).toBe('debt_cmb_cc')
    expect(impact.estimatedAnnualInterestSaved).toBeCloseTo(91.25, 1)
    expect(impact.daysOfLivingConsumed).toBeGreaterThan(2)
    expect(['warning', 'critical']).toContain(impact.verdictLevel)
  })

  it('能正确统计连续控费达标天数与累计忍住没买金额', () => {
    const refDate = new Date('2026-12-22T10:00:00')
    const demo = createDemoVault(refDate)
    const stats = computeDisciplineStats(demo, refDate)

    expect(stats.currentStreak).toBe(3)
    expect(stats.totalResistedAmount).toBe(218)
    expect(stats.activeCoolingCount).toBe(1)
    expect(stats.last14Days.length).toBe(14)
  })
})

describe('个人人生财务规划与 30 年推演引擎', () => {
  it('能正确判定债务止血期、推演双轨净资产并校验人生里程碑可行性', () => {
    const refDate = new Date('2026-12-22T10:00:00')
    const demo = createDemoVault(refDate)
    const health = analyzeFinancialHealth(demo, refDate)
    const report = buildLifePlanReport(demo, health, refDate)

    expect(report.stage.index).toBe(1)
    expect(report.currentNetWorth).toBeLessThan(0)
    expect(report.projections.length).toBeGreaterThanOrEqual(20)
    expect(report.tenYearDiff).toBeGreaterThan(0)
    expect(report.debtFreeAgeDisciplined).toBeLessThanOrEqual(report.debtFreeAgeBaseline)
    expect(report.milestoneEvaluations.length).toBe(demo.lifeProfile.milestones.length)
    expect(report.roadmap.length).toBe(3)
    expect(report.careerReport.survivalSalaryLine).toBeGreaterThan(10000)
    expect(report.careerReport.comfortSalaryLine).toBeGreaterThan(report.careerReport.survivalSalaryLine)
    expect(report.careerReport.monthsSavedIfTargetReached).toBeGreaterThan(0)
    expect(report.careerReport.totalActions).toBeGreaterThan(0)
  })
})
