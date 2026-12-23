/**
 * 三类投资权益：债权、收入分成、股权各自怎么拿钱（docs/PRE-SETTING.md 第 4.5 节，DR-052、DR-053、DR-057）。
 *
 * 纯计算。不碰数据库、不碰界面，也不出现任何一个具体行业的词。
 *
 * **现在还没有接进结算。** 结算用的仍是 participation.ts 的旧算法；
 * 这一份先把规则算对、测对，接进去是后面几步的事。
 *
 * 项目当作一家项目公司来运作，一期的钱按固定的顺序走：
 *
 *   一、经营成本（含拿固定报酬的角色），以及以前欠着没付的费用。
 *   二、债权：以前没还上的本息，加本期照计划应还的本息。
 *   三、收入分成：可分配收入的一个比例。当期结当期——没有就不分，不欠、不退、不结转。
 *   四、股东：剩下的归股东，记进留存，留在项目里。**每期不自动分红**（DR-057）。
 *
 * 分红是另一件事（declareDividend）：发起方提出、股东确认之后，从留存里拿出一笔按持股比例分。
 * 以前亏掉的要先补上——留存是负数时没有东西可分。分红分的是干净的留存。
 *
 * 可分配收入 = 营业收入 − 经营成本 − 排在前面的旧欠和债务；小于零按零算。
 *
 * 亏损的一期，前两项照付，用项目账上的钱（包括本金）。亏掉的记在股东头上：
 * 留存变成负数，以后各期归股东的钱先把它补回零，之后才有得分。所以本金不会被拿去分红，
 * 也不会被拿去付收入分成——收入分成只在当期有可分配收入时才有。
 */
import { splitByWeights } from '../model/split'

/** 一年按月折合最多一百年。再长多半是填错了，也免得凭空造出一张极长的还款表。 */
const MAX_PERIODS = 1200

/** 这一项必须是不小于零、能精确表示的整数分。 */
function requireCents(name: string, value: number): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error(`${name}必须是不小于零的整数分`)
  }
}

/** 这一项必须是落在范围里的整数。 */
function requireCount(name: string, value: number, min: number, max: number): void {
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    throw new Error(`${name}必须是 ${min} 到 ${max} 之间的整数`)
  }
}

/**
 * 金额 × 分子 ÷ 分母，向下取整到分。
 *
 * 用大整数算：金额乘上利率之后可能超出普通数字能精确表示的范围，
 * 那时候算出来的利息会差一两分，而且没有人看得出来。
 * 向下取整是为了宁可少付一分，也不把钱付超。
 */
function portionOf(amountCents: number, numerator: number, denominator: number): number {
  return Number((BigInt(amountCents) * BigInt(numerator)) / BigInt(denominator))
}

/**
 * 还本的方式。
 *   bullet           按期付息，到期一次还本
 *   equal_principal  等额本金：每期还一样多的本金，利息随着本金减少而减少
 */
export const REPAYMENT_METHODS = ['bullet', 'equal_principal'] as const
export type RepaymentMethod = (typeof REPAYMENT_METHODS)[number]

export const REPAYMENT_METHOD_LABELS: Record<RepaymentMethod, string> = {
  bullet: '按期付息，到期还本',
  equal_principal: '等额本金'
}

export function isRepaymentMethod(value: string): value is RepaymentMethod {
  return (REPAYMENT_METHODS as readonly string[]).includes(value)
}

/**
 * 债权的条款。同一个项目里所有债权人用同一份（同类同权），只是本金不同。
 */
export type DebtTerms = {
  /** 年利率，万分数。8% 写成 800，4.35% 写成 435。 */
  annualRateBp: number
  /** 一年折合几期。按月结算是 12；一个四个月的项目只结一期，就是 3。 */
  periodsPerYear: number
  /** 分几期还清。 */
  periods: number
  method: RepaymentMethod
}

/** 还款计划上的一期。 */
export type Installment = {
  /** 第几期，从 1 开始。 */
  period: number
  interestCents: number
  principalCents: number
  /** 这一期还完之后，还剩多少本金没还。 */
  outstandingCents: number
}

/**
 * 一笔本金照条款算出来的还款计划。
 *
 * **按每个债权人自己的本金算，不按整类的合计算了再摊。**
 * 整类算完再按份数摊，每一期各差一两分，几期加起来一个人拿回的本金就和他出的对不上了。
 * 各人照同一份条款各算各的，每个人还回来的本金之和严格等于他出的本金（R7）。
 *
 * 每期利息 = 期初没还的本金 × 年利率 ÷ 一年的期数，向下取整到分。
 */
export function debtSchedule(terms: DebtTerms, principalCents: number): Installment[] {
  requireCents('本金', principalCents)
  requireCount('年利率', terms.annualRateBp, 0, 1_000_000)
  requireCount('一年折合的期数', terms.periodsPerYear, 1, MAX_PERIODS)
  requireCount('还款期数', terms.periods, 1, MAX_PERIODS)

  const repayments =
    terms.method === 'bullet'
      ? Array.from({ length: terms.periods }, (_, index) =>
          index === terms.periods - 1 ? principalCents : 0
        )
      : splitByWeights(
          principalCents,
          Array.from({ length: terms.periods }, () => 1)
        )

  let outstanding = principalCents
  return repayments.map((repayment, index) => {
    const interestCents = portionOf(outstanding, terms.annualRateBp, 10_000 * terms.periodsPerYear)
    outstanding -= repayment
    return {
      period: index + 1,
      interestCents,
      principalCents: repayment,
      outstandingCents: outstanding
    }
  })
}

/** 一方在某一类里持有多少份。id 是哪一行参与（R3：一行参与一行）。 */
export type Holding = {
  id: string
  units: number
}

/** 收入分成这一类的条款。同一个项目里只有一组。 */
export type ShareClass = {
  /** 这一类全部认满时，合计分走可分配收入的千分之几。20% 写成 200。 */
  perMille: number
  /** 这一类一共多少份。比例按份算：没认满时，只分已经认掉的那几份对应的比例。 */
  totalUnits: number
  holders: readonly Holding[]
}

/** 算一期要用到的数。金额都是整数分。 */
export type CapitalPeriodInput = {
  revenueCents: number
  /** 这一期的全部经营成本，含付给拿固定报酬的角色的钱。 */
  costCents: number
  /** 以前各期欠着没付的经营费用。 */
  costArrearsCents: number
  /** 本期照还款计划应还的本息，全体债权人合计。 */
  debtDueCents: number
  /** 以前各期没还上的本息。 */
  debtArrearsCents: number
  /** 期初项目账上一共有多少钱，本金和经营结余都算。 */
  accountCents: number
  /**
   * 期初的留存：以前各期归股东、还没分掉的累计。亏了是负数。
   * 它是经营那一本账的余额，所以不可能比账上的钱多——多出来的只能是本金。
   */
  retainedCents: number
  /** 收入分成这一类。项目里没有这一类时为 null。 */
  share: ShareClass | null
}

/** 分给一方多少。 */
export type ClassLine = {
  id: string
  amountCents: number
}

/** 一期算出来的结果。 */
export type CapitalPeriodResult = {
  /** 经营结余 = 营业收入 − 经营成本。可以是负数。 */
  surplusCents: number
  /** 排在收入分成之前要付的：以前欠的费用、以前没还上的债务、本期应还的债务。 */
  seniorCents: number
  /** 可分配收入 = 经营结余 − 排在前面的那些；小于零按零算。 */
  distributableCents: number
  /** 收入分成合计。 */
  shareCents: number
  shareLines: ClassLine[]
  /** 本期归股东的结果 = 经营结余 − 排在前面的那些 − 收入分成。亏了是负数。 */
  toEquityCents: number
  /** 本期归股东的钱里，拿去补以前的亏的那一部分。 */
  makeUpCents: number
  /** 期末的留存 = 期初的留存 + 本期归股东的结果。照「该付的都付了」算；这一期不分红。 */
  retainedAfterCents: number
  /** 期末最多可以拿多少出来分红：留存大于零的部分。亏着的时候是 0。 */
  dividendableCents: number
  /** 这一期必须付的：经营成本、旧欠、债务。 */
  neededCents: number
  /** 能拿来付的：期初账上的钱，加这一期的收入。 */
  availableCents: number
  /**
   * 整个账户都不够付必须付的那些时，差多少。够付时是 0。
   * 大于零时这份结果**不能照着付**：收入分成和分红都是 0，
   * 该怎么办由各方商量（DR-051），平台不替他们决定。
   */
  shortfallCents: number
}

/** 每一方的份数都得是正整数。 */
function requireHoldings(holders: readonly Holding[]): void {
  for (const holder of holders) {
    requireCount('份数', holder.units, 1, Number.MAX_SAFE_INTEGER)
  }
}

/** 把一笔钱按份数摊到各方头上。各方之和严格等于总额（R2、R7）。 */
function spread(totalCents: number, holders: readonly Holding[]): ClassLine[] {
  requireHoldings(holders)
  const shares = splitByWeights(
    totalCents,
    holders.map((holder) => holder.units)
  )
  // splitByWeights 的结果和传进去的权重一一对应，所以这一项必定在（DR-017）。
  return holders.map((holder, index) => ({ id: holder.id, amountCents: shares[index] as number }))
}

/** 收入分成这一类这一期分多少、各方各多少。 */
function shareOf(terms: ShareClass, distributableCents: number): ClassLine[] {
  requireCount('分成比例', terms.perMille, 0, 1000)
  requireCount('总份数', terms.totalUnits, 1, Number.MAX_SAFE_INTEGER)
  requireHoldings(terms.holders)
  const subscribed = terms.holders.reduce((sum, holder) => sum + holder.units, 0)
  if (subscribed > terms.totalUnits) {
    throw new Error('已认的份数不能比总份数多')
  }
  // 比例按份算：认掉几份，就分几份对应的比例。没认掉的那部分留给股东。
  const totalCents = portionOf(distributableCents, terms.perMille * subscribed, 1000 * terms.totalUnits)
  return spread(totalCents, terms.holders)
}

function sumOf(lines: readonly ClassLine[]): number {
  return lines.reduce((sum, line) => sum + line.amountCents, 0)
}

/**
 * 算一期：收入分成各方拿多少，归股东多少、补了多少亏，账上的钱够不够付。
 * 归股东的钱记进留存、留在项目里，这里不分红（DR-057）。
 *
 * 几条靠算式本身成立、不靠额外判断的性质（测试里逐条核对）：
 *   有可分配收入，账上就一定付得起前面各项——所以收入分成只要算得出来就付得出去。
 *   本金 = 账上的钱 − 留存，一期前后不变——收入分成动不到本金。
 *   上一期亏了，不影响这一期的可分配收入——收入分成不结转亏损。
 */
export function settleCapitalPeriod(input: CapitalPeriodInput): CapitalPeriodResult {
  requireCents('营业收入', input.revenueCents)
  requireCents('经营成本', input.costCents)
  requireCents('欠着没付的费用', input.costArrearsCents)
  requireCents('本期应还的债务', input.debtDueCents)
  requireCents('没还上的债务', input.debtArrearsCents)
  requireCents('账上的钱', input.accountCents)
  if (!Number.isSafeInteger(input.retainedCents)) {
    throw new Error('留存必须是整数分')
  }
  if (input.retainedCents > input.accountCents) {
    throw new Error('留存不可能比账上的钱多')
  }

  const surplusCents = input.revenueCents - input.costCents
  const seniorCents = input.costArrearsCents + input.debtArrearsCents + input.debtDueCents
  const net = surplusCents - seniorCents
  const distributableCents = Math.max(0, net)

  const shareLines = input.share === null ? [] : shareOf(input.share, distributableCents)
  const shareCents = sumOf(shareLines)

  const toEquityCents = net - shareCents
  const retainedAfterCents = input.retainedCents + toEquityCents

  const neededCents = input.costCents + seniorCents
  const availableCents = input.accountCents + input.revenueCents
  return {
    surplusCents,
    seniorCents,
    distributableCents,
    shareCents,
    shareLines,
    toEquityCents,
    makeUpCents: Math.max(0, Math.min(-input.retainedCents, toEquityCents)),
    retainedAfterCents,
    dividendableCents: Math.max(0, retainedAfterCents),
    neededCents,
    availableCents,
    shortfallCents: Math.max(0, neededCents - availableCents)
  }
}

/** 一次分红要用到的数。 */
export type DividendInput = {
  /** 分红之前的留存。 */
  retainedCents: number
  /** 这一次打算分多少。 */
  amountCents: number
  /** 股东各持多少份。 */
  equity: readonly Holding[]
}

/** 一次分红的结果。 */
export type DividendResult = {
  /** 每个股东分到多少。各方之和严格等于分红的总额（R7）。 */
  lines: ClassLine[]
  /** 分完之后的留存。 */
  retainedAfterCents: number
}

/**
 * 分一次红：从留存里拿出一笔，按持股比例分给股东（DR-057）。
 *
 * 分不分、分多少，是发起方提出、股东确认的事，这里只管算，并且守住一条：
 * **分的只能是留存。** 留存是以前各期归股东、还没分掉的钱；亏着的时候（留存不大于零）没有东西可分。
 * 留存不会比账上的钱多（见 settleCapitalPeriod），所以守住这一条，本金就不会被分掉。
 *
 * 说不通时直接报错，不算出一份少了人或者多了钱的名单。
 */
export function declareDividend(input: DividendInput): DividendResult {
  if (!Number.isSafeInteger(input.retainedCents)) {
    throw new Error('留存必须是整数分')
  }
  if (!Number.isSafeInteger(input.amountCents) || input.amountCents <= 0) {
    throw new Error('分红必须是大于零的整数分')
  }
  if (input.amountCents > input.retainedCents) {
    throw new Error('分红不能比留存多：分的只能是以前各期归股东、还没分掉的钱')
  }
  if (input.equity.length === 0) {
    throw new Error('还没有股东，没有人可分')
  }
  return {
    lines: spread(input.amountCents, input.equity),
    retainedAfterCents: input.retainedCents - input.amountCents
  }
}

/** 清算要用到的数。 */
export type LiquidationInput = {
  /** 项目账上现在的钱。 */
  cashCents: number
  /** 还欠着各方没付的款（以前各期约好以后补的），合计。 */
  arrearsCents: number
  /** 每个债权人还没收回的本金。 */
  lenders: readonly { id: string; principalCents: number }[]
  /** 股东各持多少份。 */
  equity: readonly Holding[]
}

/** 清算的结果。 */
export type LiquidationResult = {
  /** 拿多少钱补欠款。 */
  arrearsPaidCents: number
  /** 还给每个债权人多少本金。 */
  principalLines: ClassLine[]
  /** 每个股东分到多少。 */
  equityLines: ClassLine[]
  /** 钱不够时，欠款和本金合起来还有多少没付上。够付时是 0。 */
  unpaidCents: number
}

/**
 * 项目结束时把账上的钱分掉（DR-061 的最简清算，顺序见 DR-063）：
 * 先补欠着各方的款，再还借款的本金，剩下的按持股分给股东。
 *
 * 钱不够时排在前面的先拿：欠款没补完，债权人和股东都是 0；
 * 本金还不完，债权人按各自没收回的本金比例分，股东是 0。
 * 三部分加起来严格等于账上的钱（R7）：分完之后账上是 0。
 */
export function liquidate(input: LiquidationInput): LiquidationResult {
  requireCents('账上的钱', input.cashCents)
  requireCents('欠着没付的款', input.arrearsCents)
  for (const lender of input.lenders) {
    requireCents('没收回的本金', lender.principalCents)
  }
  if (input.equity.length === 0) {
    throw new Error('还没有股东，剩下的钱没有人可分')
  }
  const arrearsPaidCents = Math.min(input.cashCents, input.arrearsCents)
  const afterArrears = input.cashCents - arrearsPaidCents
  const principalCents = input.lenders.reduce((sum, lender) => sum + lender.principalCents, 0)
  const repayCents = Math.min(afterArrears, principalCents)
  const repays = splitByWeights(
    repayCents,
    input.lenders.map((lender) => lender.principalCents)
  )
  return {
    arrearsPaidCents,
    // splitByWeights 的结果和传进去的权重一一对应，所以这一项必定在（DR-017）。
    principalLines: input.lenders.map((lender, index) => ({
      id: lender.id,
      amountCents: repays[index] as number
    })),
    equityLines: spread(afterArrears - repayCents, input.equity),
    unpaidCents: input.arrearsCents - arrearsPaidCents + principalCents - repayCents
  }
}
