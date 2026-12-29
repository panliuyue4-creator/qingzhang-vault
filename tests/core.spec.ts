import { describe, expect, it } from 'vitest'
import { decryptVaultData, encryptVaultData } from '@/security/crypto'
import { createDemoVault, createEmptyVault } from '@/data/demoVault'
import { analyzeFinancialHealth, calculateMonthlyPayment, simulatePayoffStrategies } from '@/engine/financeCalc'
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
