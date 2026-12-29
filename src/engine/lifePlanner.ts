import type {
  CareerProfile,
  FinancialHealthReport,
  LifeMilestone,
  LifeProfile,
  VaultData
} from '@/types/finance'
import { simulatePayoffStrategies } from '@/engine/financeCalc'

export type LifeStageIndex = 1 | 2 | 3 | 4 | 5

export interface LifeStageInfo {
  index: LifeStageIndex
  name: string
  summary: string
  nextStageName: string
  gapToNextStage: number
}

export interface MilestoneEvaluation {
  milestone: LifeMilestone
  yearsAway: number
  projectedBaselineNetWorth: number
  projectedDisciplinedNetWorth: number
  status: 'achievable' | 'tight' | 'shortfall'
  shortfallAmount: number
  extraMonthlyNeeded: number
}

export interface YearlyProjectionPoint {
  age: number
  year: number
  baselineNetWorth: number
  disciplinedNetWorth: number
}

export interface CareerAnalysisReport {
  survivalSalaryLine: number      // 止血底线薪资 = 刚需生活 + 全部月供
  comfortSalaryLine: number       // 舒适偿债薪资（偿债比压到 40% 以内）
  acceleratorSalaryLine: number   // 加速翻盘薪资（舒适偿债 + 每月可额外还债/攒钱 3000）
  gapToComfort: number            // 当前月薪距舒适线缺口
  targetSalaryJump: number        // 目标薪资相对当前增量
  actionCompletionRate: number    // 职业行动清单完成率 (0-100)
  completedActions: number
  totalActions: number
  monthsSavedIfTargetReached: number // 达成目标薪资后可提前几个月清零负债
  careerDiagnoses: Array<{
    title: string
    detail: string
    tone: 'critical' | 'warning' | 'positive'
  }>
}

export interface LifePlanReport {
  currentNetWorth: number
  liquidAssets: number
  totalDebt: number
  emergencyFundTarget: number
  freedomNumber: number
  debtFreeAgeBaseline: number
  debtFreeAgeDisciplined: number
  monthsSavedByDiscipline: number
  stage: LifeStageInfo
  careerReport: CareerAnalysisReport
  projections: YearlyProjectionPoint[]
  milestoneEvaluations: MilestoneEvaluation[]
  tenYearDiff: number
  roadmap: Array<{
    horizon: string
    title: string
    points: string[]
  }>
}

export function createDefaultCareerProfile(): CareerProfile {
  return {
    currentRole: '在职主力岗位（可修改为你的实际职业）',
    yearsExperience: 4,
    currentMonthlySalary: 10000,
    targetRole: '高级专员 / 团队骨干 / 高客单技能方向',
    targetMonthlySalary: 15000,
    targetMonthsToReach: 12,
    coreSkills: ['业务沟通', '项目推进', '数据分析'],
    gapSkills: ['体系化作品集/简历背书', '高价值专业证书', '可复制副业技能'],
    strengthsNote: '执行力强、能扛压，有真实业务一线经验。',
    bottleneckNote: '收入渠道单一，工作成果缺少量化沉淀，谈判议价筹码不足。',
    boundaryNote: '不碰需要提前交高额学费或借贷加盟的副业骗局；不裸辞导致现金流断裂。',
    actions: [
      {
        id: 'ca_1',
        title: '整理近 2 年 3 个可量化成果，重写简历与谈薪材料',
        category: 'promotion',
        horizon: '30d',
        expectedMonthlyGain: 2000,
        done: false,
        note: '用具体数据证明自己给公司省了多少钱或赚了多少钱'
      },
      {
        id: 'ca_2',
        title: '每周固定 6 小时攻克 1 项目标岗位核心硬技能',
        category: 'skill',
        horizon: '90d',
        expectedMonthlyGain: 3000,
        done: false,
        note: '只学招聘 JD 里反复出现的高薪技能，不盲目囤课'
      },
      {
        id: 'ca_3',
        title: '跑通 1 个零资金投入、靠时间/技能变现的小副业闭环',
        category: 'side_hustle',
        horizon: '90d',
        expectedMonthlyGain: 1500,
        done: false,
        note: '目标先赚到稳定第一笔 ¥1,000，全部用于冲抵最高息债务'
      },
      {
        id: 'ca_4',
        title: '调研同行业高薪公司薪资带宽，准备内部晋升或外部面试',
        category: 'transition',
        horizon: '180d',
        expectedMonthlyGain: 4000,
        done: false,
        note: '先拿 Offer 再谈去留，绝对不打无准备的仗'
      }
    ]
  }
}

export function createDefaultLifeProfile(): LifeProfile {
  return {
    currentAge: 28,
    targetFreedomAge: 50,
    monthlyEssentialCost: 3000,
    expectedSalaryGrowth: 5,
    expectedInvestReturn: 3.5,
    inflationRate: 2,
    sideIncomeMonthly: 1000,
    monthlySpendCut: 400,
    milestones: [
      {
        id: 'ms_emergency',
        title: '建立 6 个月应急备用金',
        targetAge: 30,
        targetAmount: 20000,
        category: 'safety',
        note: '应对突发失业或疾病时不借网贷的底线'
      },
      {
        id: 'ms_upgrade',
        title: '职业跃迁 / 结婚或购车储备',
        targetAge: 33,
        targetAmount: 150000,
        category: 'family',
        note: '无新增消费贷前提下的专项储蓄'
      },
      {
        id: 'ms_housing',
        title: '安家首付 / 长期核心资产',
        targetAge: 37,
        targetAmount: 400000,
        category: 'housing',
        note: '稳健积累首付或核心生息资产'
      },
      {
        id: 'ms_coast',
        title: '半退休底气资产（100 万）',
        targetAge: 45,
        targetAmount: 1000000,
        category: 'freedom',
        note: '被动收益覆盖基础生活，拥有随时换赛道的底气'
      }
    ],
    career: createDefaultCareerProfile()
  }
}

/**
 * 职业收入线与债务压力的联动分析
 */
function buildCareerReport(
  vault: VaultData,
  health: FinancialHealthReport,
  profile: LifeProfile
): CareerAnalysisReport {
  const career = profile.career ?? createDefaultCareerProfile()
  const currentSalary = Math.max(0, career.currentMonthlySalary || health.plannedMonthlyIncome)
  const survivalSalaryLine = round2(profile.monthlyEssentialCost + health.totalMonthlyDebtDue)
  // 偿债比 <= 40% 且覆盖刚需 + 20% 弹性生活
  const comfortByDti = health.totalMonthlyDebtDue > 0 ? Math.ceil(health.totalMonthlyDebtDue / 0.4) : 0
  const comfortSalaryLine = round2(Math.max(survivalSalaryLine + 1500, comfortByDti))
  const acceleratorSalaryLine = round2(comfortSalaryLine + 3000)

  const gapToComfort = round2(Math.max(0, comfortSalaryLine - currentSalary))
  const targetSalaryJump = round2(Math.max(0, career.targetMonthlySalary - currentSalary))

  const totalActions = career.actions.length
  const completedActions = career.actions.filter((a) => a.done).length
  const actionCompletionRate = totalActions > 0 ? Math.round((completedActions / totalActions) * 100) : 0

  // 计算达成目标月薪后（假设 70% 新增薪资投入还债）能提前几个月清零债务
  const baseSim = simulatePayoffStrategies(vault.debts, 0)
  const careerJumpSim = simulatePayoffStrategies(vault.debts, Math.round(targetSalaryJump * 0.7))
  const monthsSavedIfTargetReached = Math.max(
    0,
    baseSim.baseline.monthsToPayoff - careerJumpSim.avalanche.monthsToPayoff
  )

  const careerDiagnoses: CareerAnalysisReport['careerDiagnoses'] = []

  if (currentSalary < survivalSalaryLine) {
    careerDiagnoses.push({
      title: `当前月薪低于「生存+还债底线」¥${Math.round(survivalSalaryLine - currentSalary)}`,
      detail: `单靠省吃俭用已经很难覆盖每月 ¥${health.totalMonthlyDebtDue.toLocaleString('zh-CN')} 还款和 ¥${profile.monthlyEssentialCost} 刚需。未来 90 天必须把「增加现金收入（谈薪/跳槽/副业）」设为绝对头号任务，切忌裸辞。`,
      tone: 'critical'
    })
  } else if (gapToComfort > 0) {
    careerDiagnoses.push({
      title: `距离「轻松偿债薪资线」还差 ¥${gapToComfort.toLocaleString('zh-CN')}/月`,
      detail: `把月收入从 ¥${currentSalary.toLocaleString('zh-CN')} 提升至 ¥${comfortSalaryLine.toLocaleString('zh-CN')}，偿债占比将降到 40% 安全线附近，心理压力会大幅下降。`,
      tone: 'warning'
    })
  } else {
    careerDiagnoses.push({
      title: '当前薪资已站上舒适偿债线，具备主动职业筹码',
      detail: '无需为生存焦虑被迫接受低质工作，可以把精力聚焦在高壁垒技能沉淀与中长期职级跃迁上。',
      tone: 'positive'
    })
  }

  if (targetSalaryJump > 0 && health.totalDebt > 0) {
    careerDiagnoses.push({
      title: `若在 ${career.targetMonthsToReach} 个月内达成 ¥${career.targetMonthlySalary.toLocaleString('zh-CN')} 目标月薪`,
      detail: `把涨薪增量的 70%（约 ¥${Math.round(targetSalaryJump * 0.7)}/月）定向还高息债，预计可提前 ${monthsSavedIfTargetReached} 个月彻底清零债务，远比单纯节衣缩食见效快。`,
      tone: 'positive'
    })
  }

  return {
    survivalSalaryLine,
    comfortSalaryLine,
    acceleratorSalaryLine,
    gapToComfort,
    targetSalaryJump,
    actionCompletionRate,
    completedActions,
    totalActions,
    monthsSavedIfTargetReached,
    careerDiagnoses
  }
}

export function buildLifePlanReport(
  vault: VaultData,
  health: FinancialHealthReport,
  now = new Date()
): LifePlanReport {
  const profile = vault.lifeProfile ?? createDefaultLifeProfile()
  const career = profile.career ?? createDefaultCareerProfile()
  const currentYear = now.getFullYear()
  const accountAssets = round2(vault.accounts.reduce((s, a) => s + a.balance, 0))
  const liquidAssets =
    vault.settings.openingCash !== undefined
      ? round2(Math.max(0, health.currentCashBalance))
      : round2(Math.max(accountAssets, health.currentCashBalance))
  const totalDebt = health.totalDebt
  const currentNetWorth = round2(liquidAssets - totalDebt)

  const emergencyFundTarget = round2(Math.max(10000, profile.monthlyEssentialCost * 6))
  const freedomNumber = round2(Math.max(300000, profile.monthlyEssentialCost * 12 * 25))

  const careerReport = buildCareerReport(vault, health, profile)

  // 职业跃迁 + 副业 + 控费共同构成「自律与职业成长」加速项
  const careerMonthlyBoost = Math.round(careerReport.targetSalaryJump * 0.5)
  const extraMonthlyForDebt = Math.max(0, profile.sideIncomeMonthly + profile.monthlySpendCut + careerMonthlyBoost)
  const sim = simulatePayoffStrategies(vault.debts, extraMonthlyForDebt)

  const debtFreeAgeBaseline = round1(profile.currentAge + sim.baseline.monthsToPayoff / 12)
  const debtFreeAgeDisciplined = round1(profile.currentAge + sim.avalanche.monthsToPayoff / 12)
  const monthsSavedByDiscipline = Math.max(0, sim.baseline.monthsToPayoff - sim.avalanche.monthsToPayoff)

  const stage = resolveLifeStage(currentNetWorth, totalDebt, liquidAssets, emergencyFundTarget, freedomNumber)

  const yearsHorizon = Math.min(30, Math.max(15, 70 - profile.currentAge))
  const baseMonthlyIncome = Math.max(
    profile.monthlyEssentialCost,
    career.currentMonthlySalary || health.plannedMonthlyIncome || 8000
  )
  const baseMonthlyExpense = Math.max(
    profile.monthlyEssentialCost,
    health.dailyExpenseThisMonth > 0
      ? Math.min(health.dailyExpenseThisMonth, baseMonthlyIncome * 0.6)
      : profile.monthlyEssentialCost
  )

  const realInvestMonthlyRate = Math.max(0, profile.expectedInvestReturn - profile.inflationRate * 0.5) / 100 / 12
  const avgDebtMonthlyRate = Math.max(0, health.weightedApr) / 100 / 12

  let baseCash = liquidAssets
  let baseDebt = totalDebt
  let discCash = liquidAssets
  let discDebt = totalDebt

  const projections: YearlyProjectionPoint[] = [
    {
      age: profile.currentAge,
      year: currentYear,
      baselineNetWorth: round2(baseCash - baseDebt),
      disciplinedNetWorth: round2(discCash - discDebt)
    }
  ]

  const careerJumpYear = Math.max(1, Math.round((career.targetMonthsToReach || 12) / 12))

  for (let y = 1; y <= yearsHorizon; y++) {
    const incomeFactor = Math.pow(1 + Math.max(0, profile.expectedSalaryGrowth) / 100, y - 1)
    const inflFactor = Math.pow(1 + Math.max(0, profile.inflationRate) / 100, y - 1)

    const yrIncomeBase = baseMonthlyIncome * incomeFactor
    const yrExpenseBase = baseMonthlyExpense * inflFactor

    // 达成目标职业节点后，薪资阶跃至 targetMonthlySalary 并按正常涨幅成长
    const discBaseSalary =
      y >= careerJumpYear && career.targetMonthlySalary > baseMonthlyIncome
        ? career.targetMonthlySalary * Math.pow(1 + Math.max(0, profile.expectedSalaryGrowth) / 100, y - careerJumpYear)
        : yrIncomeBase

    const yrIncomeDisc = discBaseSalary + profile.sideIncomeMonthly * Math.pow(1 + 0.03, y - 1)
    const yrExpenseDisc = Math.max(
      profile.monthlyEssentialCost * inflFactor,
      (baseMonthlyExpense - profile.monthlySpendCut) * inflFactor
    )

    for (let m = 0; m < 12; m++) {
      if (baseCash > 0) baseCash *= 1 + realInvestMonthlyRate * 0.6
      if (baseDebt > 0) baseDebt *= 1 + avgDebtMonthlyRate

      const baseSurplus = yrIncomeBase - yrExpenseBase
      if (baseDebt > 0) {
        const pay = Math.min(
          baseDebt,
          Math.max(0, Math.min(health.totalMonthlyDebtDue, Math.max(baseSurplus, health.totalMonthlyDebtDue)))
        )
        baseDebt = Math.max(0, baseDebt - pay)
        baseCash += baseSurplus - pay
      } else {
        baseCash += baseSurplus > 0 ? baseSurplus * 0.55 : baseSurplus
      }
      if (baseCash < 0) {
        baseDebt += Math.abs(baseCash)
        baseCash = 0
      }

      if (discCash > 0) discCash *= 1 + realInvestMonthlyRate
      if (discDebt > 0) discDebt *= 1 + avgDebtMonthlyRate

      const discSurplus = yrIncomeDisc - yrExpenseDisc
      if (discDebt > 0 && discSurplus > 0) {
        const pay = Math.min(discDebt, discSurplus)
        discDebt = Math.max(0, discDebt - pay)
        discCash += discSurplus - pay
      } else {
        discCash += discSurplus > 0 ? discSurplus * 0.85 : discSurplus
      }
      if (discCash < 0) {
        discDebt += Math.abs(discCash)
        discCash = 0
      }
    }

    projections.push({
      age: profile.currentAge + y,
      year: currentYear + y,
      baselineNetWorth: round2(baseCash - baseDebt),
      disciplinedNetWorth: round2(discCash - discDebt)
    })
  }

  const milestoneEvaluations: MilestoneEvaluation[] = [...profile.milestones]
    .sort((a, b) => a.targetAge - b.targetAge)
    .map((ms) => {
      const yearsAway = Math.max(1, ms.targetAge - profile.currentAge)
      const pt =
        projections.find((p) => p.age === ms.targetAge) ??
        projections[Math.min(projections.length - 1, yearsAway)]
      const baseNW = pt?.baselineNetWorth ?? currentNetWorth
      const discNW = pt?.disciplinedNetWorth ?? currentNetWorth

      let status: MilestoneEvaluation['status'] = 'shortfall'
      if (baseNW >= ms.targetAmount) status = 'achievable'
      else if (discNW >= ms.targetAmount) status = 'tight'

      const shortfallAmount = round2(Math.max(0, ms.targetAmount - discNW))
      const extraMonthlyNeeded =
        shortfallAmount > 0 ? Math.ceil(shortfallAmount / (yearsAway * 12)) : 0

      return {
        milestone: ms,
        yearsAway,
        projectedBaselineNetWorth: baseNW,
        projectedDisciplinedNetWorth: discNW,
        status,
        shortfallAmount,
        extraMonthlyNeeded
      }
    })

  const pt10 = projections[Math.min(10, projections.length - 1)]
  const tenYearDiff = round2((pt10?.disciplinedNetWorth ?? 0) - (pt10?.baselineNetWorth ?? 0))

  const roadmap = buildActionRoadmap(health, profile, totalDebt, emergencyFundTarget, sim.avalanche.monthsToPayoff)

  return {
    currentNetWorth,
    liquidAssets,
    totalDebt,
    emergencyFundTarget,
    freedomNumber,
    debtFreeAgeBaseline,
    debtFreeAgeDisciplined,
    monthsSavedByDiscipline,
    stage,
    careerReport,
    projections,
    milestoneEvaluations,
    tenYearDiff,
    roadmap
  }
}

function resolveLifeStage(
  netWorth: number,
  totalDebt: number,
  liquidAssets: number,
  emergencyTarget: number,
  freedomNumber: number
): LifeStageInfo {
  if (totalDebt > 0 && netWorth < 0) {
    return {
      index: 1,
      name: '阶段 1 · 债务止血期',
      summary: '当前负债高于流动资产，首要目标是守住现金流底线、提升职业收入，并消灭高息债务。',
      nextStageName: '阶段 2 · 净资产转正与应急垫',
      gapToNextStage: round2(Math.abs(netWorth))
    }
  }
  if (totalDebt > 0 || liquidAssets < emergencyTarget) {
    return {
      index: 2,
      name: '阶段 2 · 安全垫构建期',
      summary: '已走出负资产区间，接下来是清零剩余消费贷并攒满 6 个月刚需应急金，获得择业底气。',
      nextStageName: '阶段 3 · 人生资本积累期',
      gapToNextStage: round2(totalDebt + Math.max(0, emergencyTarget - liquidAssets))
    }
  }
  if (netWorth < freedomNumber * 0.25) {
    return {
      index: 3,
      name: '阶段 3 · 人生资本积累期',
      summary: '无债且具备安全垫，重点放大主业核心竞争力与储蓄率，为安家或人生大事蓄力。',
      nextStageName: '阶段 4 · 复利加速期',
      gapToNextStage: round2(freedomNumber * 0.25 - netWorth)
    }
  }
  if (netWorth < freedomNumber) {
    return {
      index: 4,
      name: '阶段 4 · 复利加速期',
      summary: '资产开始形成规模效应，坚持稳健配置与克制消费，向被动收入覆盖基础开支推进。',
      nextStageName: '阶段 5 · 财务自主期',
      gapToNextStage: round2(freedomNumber - netWorth)
    }
  }
  return {
    index: 5,
    name: '阶段 5 · 财务自主期',
    summary: '净资产达到基础财务自主线，拥有自由选择工作与生活节奏的主动权。',
    nextStageName: '长期守成与配置',
    gapToNextStage: 0
  }
}

function buildActionRoadmap(
  health: FinancialHealthReport,
  profile: LifeProfile,
  totalDebt: number,
  emergencyTarget: number,
  avalancheMonths: number
): LifePlanReport['roadmap'] {
  const highApr = health.weightedApr >= 10
  const career = profile.career ?? createDefaultCareerProfile()
  return [
    {
      horizon: '未来 90 天 · 止血与盘点',
      title: totalDebt > 0 ? '锁死支出漏洞，打磨职业筹码' : '稳定储蓄率，拉齐岗位核心技能',
      points: [
        totalDebt > 0
          ? `发薪当天将 ¥${health.totalMonthlyDebtDue.toLocaleString('zh-CN')} 转入独立还债卡，日常卡仅保留生活费。`
          : `优先补齐 ¥${emergencyTarget.toLocaleString('zh-CN')} 的 6 个月应急备用金。`,
        highApr
          ? `当前加权年化 ${health.weightedApr}%，高息债清零前不做高风险投资，还债即无风险高收益。`
          : '保持按期全额还款记录，避免任何逾期违约金。',
        `围绕目标方向「${career.targetRole}」完成至少 1 份可量化项目复盘或技能成果。`
      ]
    },
    {
      horizon: '未来 1 年 · 职业跃迁与减债',
      title: `向 ¥${career.targetMonthlySalary.toLocaleString('zh-CN')}/月 目标薪资推进`,
      points: [
        `以主业晋升/跳槽为主轴，辅以每月 ¥${profile.sideIncomeMonthly} 轻量副业增收，破除单一收入焦虑。`,
        totalDebt > 0
          ? `若结合职业涨薪与自律控费，预计约 ${avalancheMonths} 个月可彻底结清全部债务。`
          : '建立长期定投纪律，稳健跑赢通胀。'
      ]
    },
    {
      horizon: '未来 3~5 年 · 资产翻盘与择业自由',
      title: '将还债期的现金流纪律转化为净资产护城河',
      points: [
        totalDebt > 0
          ? `清债后把原每月 ¥${health.totalMonthlyDebtDue.toLocaleString('zh-CN')} 还款额转入储蓄与稳健配置，3 年即可积累可观底气。`
          : '每半年复盘职业护城河与家庭大额目标进度。',
        '守住「月固定负债不超过收入 30%」铁律，拥有随时说“不”的财务与职业底气。'
      ]
    }
  ]
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100
}

function round1(n: number): number {
  return Math.round((n + Number.EPSILON) * 10) / 10
}
