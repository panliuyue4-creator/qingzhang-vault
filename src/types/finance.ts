export type DebtCategory =
  | 'credit_card'
  | 'huabei_baitiao'
  | 'consumer_loan'
  | 'mortgage'
  | 'car_loan'
  | 'personal'
  | 'other'

export type RepaymentMethod =
  | 'equal_installment' // 等额本息
  | 'equal_principal'   // 等额本金
  | 'interest_first'    // 先息后本
  | 'credit_bill'       // 信用卡账单/灵活还款
  | 'custom'            // 自定义月供

export type DebtStatus = 'active' | 'paid_off'

export interface DebtItem {
  id: string
  name: string              // 债务名称，如：招商银行信用卡、支付宝花呗
  platform: string          // 所属平台，如：支付宝、微信、招商银行、京东金融
  category: DebtCategory
  repaymentMethod: RepaymentMethod
  totalPrincipal: number    // 初始总本金
  remainingPrincipal: number // 当前剩余本金
  apr: number               // 年化利率 (%)，如 14.6 表示 14.6%
  monthlyPayment: number    // 本月/每期固定应还金额
  dueDay: number            // 每月还款日 (1-31)
  statementDay?: number     // 信用卡账单日 (可选)
  totalPeriods: number      // 总期数（信用卡可填 1 或 12）
  paidPeriods: number       // 已还期数
  creditLimit?: number      // 总额度（信用卡/花呗可选，用于计算额度使用率）
  autoDeduct: boolean       // 是否启用到期自动记账（自动入账还款记录）
  status: DebtStatus
  customMonthlyPlan?: Record<string, number> // 按月精确账单计划 YYYY-MM -> 当月真实应还（适合花呗/白条/金条等多笔分期叠加）
  note?: string
  createdAt: string
  updatedAt: string
}

export type TransactionType = 'income' | 'expense' | 'debt_payment'

export type TransactionSource =
  | 'manual'           // 手动记账
  | 'auto_recurring'   // 周期规则自动记账
  | 'auto_shortcut'    // 快捷指令/剪贴板自动捕获
  | 'import_wechat'    // 微信账单导入
  | 'import_alipay'    // 支付宝账单导入
  | 'import_bank'      // 银行卡账单导入

export interface TransactionItem {
  id: string
  type: TransactionType
  amount: number            // 正数金额（元）
  date: string              // YYYY-MM-DD
  time?: string             // HH:mm
  category: string          // 餐饮、交通、工资、还债等
  platform: string          // 微信支付、支付宝、招商银行等
  merchant: string          // 商户/摘要/对方
  note?: string
  linkedDebtId?: string     // 若为还债支出，可关联债务 ID
  principalDeducted?: number // 记录冲减了多少本金，删除流水时可精确回滚
  excludeFromDailyLimit?: boolean // 一次性/专项大额支出：不计入每日生活消费红线，但仍扣减实时余额并重算风险
  source: TransactionSource
  fingerprint?: string      // 防重复导入指纹
  createdAt: string
}

export interface RecurringRule {
  id: string
  name: string              // 如：每月工资、房租、宽带费
  type: TransactionType     // income / expense / debt_payment
  amount: number
  dayOfMonth: number        // 每月几号触发 (1-31)
  category: string
  platform: string
  linkedDebtId?: string     // 关联债务 ID（若关联，执行时自动扣减剩余本金）
  autoApply: boolean        // true: 打开 App 自动入账；false: 放入待确认队列
  enabled: boolean
  lastExecutedMonth?: string // YYYY-MM，防止同月重复执行
  note?: string
}

export interface AccountPlatform {
  id: string
  name: string              // 如：招商银行储蓄卡、支付宝余额、微信零钱
  type: 'bank' | 'alipay' | 'wechat' | 'cash' | 'other'
  balance: number           // 当前可用余额
  tailNumber?: string       // 卡号尾号
  color: string
  note?: string
}

export interface BankImportTemplate {
  id: string
  name: string
  dateCol: number
  amountCol: number
  directionCol?: number     // 收支方向列（可选）
  merchantCol: number
  categoryCol?: number
  skipRows: number
}

export interface VaultSettings {
  theme: 'light' | 'dark'
  themeVersion?: number
  privacyMode: boolean         // 一键脱敏遮罩 ****
  autoLockMinutes: number      // 0 = 不自动锁定；默认 10 分钟
  monthlyIncomeEstimate: number // 若无周期工资规则，兜底预计月收入
  emergencyReserveRatio: number // 建议预留应急比例 (%)，默认 10%
  dailyCapOverride?: number    // 用户自定义日消费硬上限（可选）
  openingDate?: string         // 账本期初启用日期 YYYY-MM-DD（早于该日期的流水仅归档，不干扰期初后余额与红线）
  openingCash?: number         // 期初可用现金余额（元），用于自动计算实时余额与资金缺口风险
  includeOpeningCashInBudget?: boolean // 是否将期初可用现金纳入本月可支配缓冲预算
  autoRunRecurring: boolean    // 打开 App 自动执行到期周期规则
  customBankTemplates: BankImportTemplate[]
}

export interface CoolingOffItem {
  id: string
  name: string
  amount: number
  category: string
  reason?: string
  createdAt: string
  unlockAt: string
  coolingHours: number
  status: 'cooling' | 'resisted' | 'bought'
  resolvedAt?: string
  savedInterestEstimate: number
}

export interface PaydayChecklistMonth {
  month: string
  steps: {
    isolateDebtFund: boolean
    leaveLivingBudget: boolean
    disableAutoCredit: boolean
    verifyDueDates: boolean
  }
  completedAt?: string
}

export interface DisciplineCheckin {
  date: string // YYYY-MM-DD
  dailyLimit: number
  actualExpense: number
  status: 'passed' | 'overspent'
  note?: string
}

export interface LifeMilestone {
  id: string
  title: string          // 如：攒够 6 个月应急金、买车、买房首付、半退休
  targetAge: number      // 期望达成年龄
  targetAmount: number   // 所需资金（元）
  category: 'safety' | 'family' | 'housing' | 'career' | 'freedom'
  note?: string
}

export type CareerActionCategory = 'promotion' | 'transition' | 'side_hustle' | 'skill'

export interface CareerActionItem {
  id: string
  title: string
  category: CareerActionCategory
  horizon: '30d' | '90d' | '180d' | '1y'
  expectedMonthlyGain?: number // 完成后预计带来的月增收（可选）
  done: boolean
  note?: string
}

export interface CareerProfile {
  currentRole: string           // 当前岗位/行业，如：制造信息化实施 / 运营专员
  yearsExperience: number       // 工作年限
  currentMonthlySalary: number  // 当前税后月薪
  targetRole: string            // 目标岗位/转型方向
  targetMonthlySalary: number   // 目标税后月薪
  targetMonthsToReach: number   // 计划几个月内达成目标薪资
  coreSkills: string[]          // 当前核心技能标签
  gapSkills: string[]           // 待补齐的关键短板技能
  strengthsNote: string         // 个人核心优势复盘
  bottleneckNote: string        // 当前职业最大卡点
  boundaryNote: string          // 未来 1 年的职业底线/绝不碰的坑
  actions: CareerActionItem[]
}

export interface LifeProfile {
  currentAge: number             // 当前年龄
  targetFreedomAge: number       // 期望财务自由 / 半退休年龄
  monthlyEssentialCost: number   // 每月刚需生活底线（房租/吃饭/通勤）
  expectedSalaryGrowth: number   // 预期年均收入增长率 (%)
  expectedInvestReturn: number   // 上岸后稳健理财年化收益率 (%)
  inflationRate: number          // 通胀参考率 (%)
  sideIncomeMonthly: number      // 计划副业/兼职月增收（用于沙盘对比）
  monthlySpendCut: number        // 计划每月压降非必要开支（用于沙盘对比）
  milestones: LifeMilestone[]
  career: CareerProfile
}

export interface VaultData {
  schemaVersion: number
  updatedAt: string
  debts: DebtItem[]
  transactions: TransactionItem[]
  recurringRules: RecurringRule[]
  accounts: AccountPlatform[]
  settings: VaultSettings
  coolingOffItems: CoolingOffItem[]
  paydayChecklists: Record<string, PaydayChecklistMonth>
  disciplineCheckins: DisciplineCheckin[]
  lifeProfile: LifeProfile
}

export interface EncryptedEnvelope {
  format: 'QINGZHANG_VAULT_V1'
  kdf: 'PBKDF2-SHA256'
  iterations: number
  cipher: 'AES-256-GCM'
  salt: string      // Base64
  iv: string        // Base64
  ciphertext: string // Base64
  exportedAt: string
}

export type RiskLevel = 'healthy' | 'caution' | 'warning' | 'critical'

export interface FinancialHealthReport {
  month: string
  totalDebt: number
  totalMonthlyDebtDue: number     // 本月全部债务应还总额
  paidDebtThisMonth: number       // 本月已还债务总金额（含台账外还债）
  paidLinkedDebtThisMonth: number // 本月已还台账债务金额（用于本月账单还款进度条）
  extraDebtPaidThisMonth: number  // 本月台账外还债金额（如还朋友/亲友借款）
  remainingDebtDueThisMonth: number // 本月台账仍需还款金额
  plannedMonthlyIncome: number    // 本月预计/已到账总收入
  actualIncomeThisMonth: number   // 本月已实际入账收入
  dailyExpenseThisMonth: number   // 本月计入红线的日常消费支出（不含还债与专项豁免）
  excludedExpenseThisMonth: number // 本月不计入红线的专项/大额支出
  todayExpense: number            // 今日计入红线的日常消费
  freeCashflowBudget: number      // 本月自由可支配预算
  remainingDiscretionary: number  // 本月剩余可支配 = 自由可支配 - 本月日常已花
  remainingDaysInMonth: number    // 含今天在内的本月剩余天数
  dailySafeLimit: number          // 今日安全消费上限
  todayRemainingBudget: number    // 今日还剩可花额度（可为负数表示超支）
  openingCash: number             // 期初可用现金余额
  currentCashBalance: number      // 实时可用现金余额 = 期初余额 + 期初以来累计收入 - 支出 - 还债
  cashCoverageGap: number         // 实时现金兜底差额 = 当前可用余额 + 本月剩余预计收入 - 本月剩余待还台账
  dtiRatio: number                // 偿债收入比 (0 ~ 200+)
  weightedApr: number             // 加权平均年化利率 (%)
  riskLevel: RiskLevel
  riskLabel: string
  upcomingDebts: Array<{
    debt: DebtItem
    daysUntilDue: number
    nextDueDateLabel: string
    paidThisMonth: boolean
  }>
  advices: Array<{
    id: string
    level: 'critical' | 'warning' | 'info' | 'success'
    title: string
    detail: string
    actionLabel?: string
    actionTarget?: 'debts' | 'cashflow' | 'planner' | 'import'
  }>
}
