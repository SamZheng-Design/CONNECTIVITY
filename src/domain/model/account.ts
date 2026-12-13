/**
 * 经营账引擎：这门生意本身赚不赚钱。
 *
 * 纯计算。不碰数据库、不碰界面、不认识项目和成员。给它同样的输入，永远得到同样的输出。
 *
 * **这一层不认识「谁出钱」。** 核心规则 R4：先算经营账，再算参与账。
 * 房东的租金、教练的课时费、艺人的秀费，在这里统统只是「成本」，
 * 不区分谁是投资人、谁是发起方。各方分多少是参与账的事，见 src/domain/terms。
 *
 * 核心规则 R9：收入、利润、可分配现金是三个不同的数，分开算、分开显示。
 *   营业收入 revenue       这门生意收进来多少
 *   净利润   profit        扣掉成本和税之后剩多少
 *   可分配现金 distributable 真正可以拿去分的钱
 *
 * 规模用「量」描述，量由数据定义，不写在代码里（见 quantities.ts）。
 * 所以同一套引擎既算得了按月经营的网球馆，也算得了一次性结清的演唱会。
 */
import { scaleFactor } from './quantities'
import type { Quantities } from './quantities'
import type { ParameterFlow, ParameterSource } from './flows'

/** 算账用的一条参数。 */
export type AccountParameter = {
  id: string
  label: string
  /** 在账上是收入、成本、一次性投入还是备注。 */
  flow: ParameterFlow
  /** 金额，整数分。基准规模下的数。 */
  amountCents: number
  /**
   * 跟着哪个量变。写量的 key，例如 'courts'、'shows'。
   * null 表示不随规模变（店长工资、行政开支这类）。
   */
  driver?: string | null
  /** 来源。标着 todo 的不当作零，单独列出来提醒（核心规则 R10）。 */
  source?: ParameterSource
  /**
   * 这笔钱发生在第几期。不填表示每期都发生（按月的房租）。
   * 一次性的事件（签约付一半秀费）填具体期次。期次从 0 开始。
   */
  period?: number
}

/** 一期的账。 */
export type AccountPeriod = {
  /** 第几期，从 0 开始。 */
  index: number
  revenueCents: number
  costCents: number
  /** 这一期的一次性投入。 */
  investmentCents: number
  /** 这一期的净额：收入 − 成本 − 投入。可以是负数。 */
  netCents: number
  /** 从第 0 期到这一期的累计净额。看什么时候回本、最多要垫多少。 */
  cumulativeCents: number
}

/** 算出来的一份经营账。 */
export type Account = {
  /** 营业收入合计。 */
  revenueCents: number
  /** 成本合计。 */
  costCents: number
  /** 一次性投入合计。 */
  investmentCents: number
  /** 净利润 = 收入 − 成本。不扣一次性投入。 */
  profitCents: number
  /**
   * 可分配现金 = 收入 − 成本 − 一次性投入。
   * 这是参与账真正拿去分的那个数（核心规则 R9：和利润不是一个数）。
   */
  distributableCents: number
  /** 逐期的账。不分期时只有一期。 */
  periods: AccountPeriod[]
  /** 整个周期里累计净额最低的那个点：要垫的钱最多的时候。 */
  peakFundingCents: number
  /** 累计净额最低发生在第几期。 */
  peakFundingPeriod: number
  /** 累计净额第一次转正是第几期。一直没转正时为 null。 */
  breakEvenPeriod: number | null
  /** 标着「待补」的参数的名字。待补不当作零，要让人看见（核心规则 R10）。 */
  pendingLabels: string[]
}

/** 算一份经营账要给的东西。 */
export type AccountInput = {
  parameters: readonly AccountParameter[]
  /** 现在的规模。量的 key → 数值。 */
  quantities?: Quantities
  /** 基准规模：参数上的金额是在这个规模下填的。 */
  baseQuantities?: Quantities
  /**
   * 一共几期。不给或给 1 时就是一次性结清（演唱会）。
   * 给 12 就是按月经营一年（网球馆）。
   */
  periodCount?: number
}

/** 按倍数缩放一个金额，四舍五入到分。 */
function scaled(amountCents: number, factor: number): number {
  return factor === 1 ? amountCents : Math.round(amountCents * factor)
}

/**
 * 算一份经营账。
 *
 * 这里不出现任何一个具体行业的词。网球和演唱会走的是同一段代码，
 * 区别只在传进来的参数和量。
 */
export function calculateAccount(input: AccountInput): Account {
  const now = input.quantities ?? {}
  const base = input.baseQuantities ?? {}

  // 期数至少要盖住参数里提到的最后一期。
  // 不这样做的话，标了 period: 3 的那笔钱在 periodCount 为 1 时会被悄悄丢掉——
  // 账面上凭空少一笔钱，而且不报错。宁可多算几期空账，也不能让钱无声消失。
  const lastMentioned = input.parameters.reduce(
    (max, parameter) => (parameter.period === undefined ? max : Math.max(max, parameter.period)),
    0
  )
  const periodCount = Math.max(1, Math.floor(input.periodCount ?? 1), lastMentioned + 1)

  const periods: AccountPeriod[] = []
  let cumulative = 0

  for (let index = 0; index < periodCount; index += 1) {
    let revenue = 0
    let cost = 0
    let investment = 0

    for (const parameter of input.parameters) {
      if (parameter.flow === 'info') {
        continue
      }
      // 指定了期次的只在那一期发生；没指定的每期都发生。
      if (parameter.period !== undefined && parameter.period !== index) {
        continue
      }
      const amount = scaled(parameter.amountCents, scaleFactor(parameter.driver, now, base))
      if (parameter.flow === 'revenue') {
        revenue += amount
      } else if (parameter.flow === 'cost') {
        cost += amount
      } else {
        investment += amount
      }
    }

    const net = revenue - cost - investment
    cumulative += net
    periods.push({
      index,
      revenueCents: revenue,
      costCents: cost,
      investmentCents: investment,
      netCents: net,
      cumulativeCents: cumulative
    })
  }

  const revenueCents = periods.reduce((sum, period) => sum + period.revenueCents, 0)
  const costCents = periods.reduce((sum, period) => sum + period.costCents, 0)
  const investmentCents = periods.reduce((sum, period) => sum + period.investmentCents, 0)

  // 要垫的钱最多的那个点。全程为正时是 0：一分都不用垫。
  let peakFundingCents = 0
  let peakFundingPeriod = 0
  let breakEvenPeriod: number | null = null
  for (const period of periods) {
    if (period.cumulativeCents < peakFundingCents) {
      peakFundingCents = period.cumulativeCents
      peakFundingPeriod = period.index
    }
    if (breakEvenPeriod === null && period.cumulativeCents >= 0 && period.index > 0) {
      breakEvenPeriod = period.index
    }
  }

  return {
    revenueCents,
    costCents,
    investmentCents,
    profitCents: revenueCents - costCents,
    distributableCents: revenueCents - costCents - investmentCents,
    periods,
    peakFundingCents,
    peakFundingPeriod,
    breakEvenPeriod,
    pendingLabels: input.parameters
      .filter((parameter) => parameter.source === 'todo')
      .map((parameter) => parameter.label)
  }
}
