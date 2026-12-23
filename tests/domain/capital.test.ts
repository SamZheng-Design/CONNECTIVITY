/**
 * 三类投资权益引擎的实测。纯计算，不需要数据库。
 *
 * 规则在 docs/PRE-SETTING.md 第 4.5 节（DR-052、DR-053、DR-057）。这一份逐条核对：
 *
 *   一期的顺序：经营成本和旧欠 → 债权 → 收入分成 → 股东。
 *   可分配收入 = 营业收入 − 经营成本 − 排在前面的旧欠和债务，小于零按零算。
 *   收入分成：当期结当期。没有就不分，不结转上一期的亏损，比例按份算。
 *   股东：归股东的钱记进留存、留在项目里，每期不自动分。分红另外提，分的只能是留存，动不到本金。
 *   债权：每个人照同一份条款按自己的本金算，还回来的本金严格等于出的本金。
 *
 * 每一组期望的数都是先手算出来的，不是照着引擎的输出抄的。
 */
import { describe, expect, it } from 'vitest'
import {
  debtSchedule,
  declareDividend,
  liquidate,
  isRepaymentMethod,
  REPAYMENT_METHOD_LABELS,
  REPAYMENT_METHODS,
  settleCapitalPeriod
} from '../../src/domain/terms'
import type { CapitalPeriodInput, DebtTerms, Holding, ShareClass } from '../../src/domain/terms'

/** 万元换成分。 */
function wan(value: number): number {
  return Math.round(value * 10000 * 100)
}

const MONTHLY_8: DebtTerms = { annualRateBp: 800, periodsPerYear: 12, periods: 3, method: 'bullet' }

describe('债权的还款计划', () => {
  it('按期付息、到期还本：100 万、年息 8%、按月、三期', () => {
    // 每期利息 = 100 万 × 8% ÷ 12 = 6666.66 元，向下取整到分。
    expect(debtSchedule(MONTHLY_8, wan(100))).toEqual([
      { period: 1, interestCents: 666_666, principalCents: 0, outstandingCents: wan(100) },
      { period: 2, interestCents: 666_666, principalCents: 0, outstandingCents: wan(100) },
      { period: 3, interestCents: 666_666, principalCents: wan(100), outstandingCents: 0 }
    ])
  })

  it('等额本金：每期还一样多的本金，利息跟着没还的本金往下走', () => {
    const schedule = debtSchedule({ ...MONTHLY_8, method: 'equal_principal' }, wan(100))
    // 100 万分三期还，除不尽的那一分给第一期。
    expect(schedule.map((item) => item.principalCents)).toEqual([33_333_334, 33_333_333, 33_333_333])
    // 利息按期初没还的本金算：100 万、666,666.66 元、333,333.33 元。
    expect(schedule.map((item) => item.interestCents)).toEqual([666_666, 444_444, 222_222])
    expect(schedule.map((item) => item.outstandingCents)).toEqual([66_666_666, 33_333_333, 0])
  })

  it('只结一期的项目：四个月的项目一年折合三期，利息是年息的三分之一', () => {
    const schedule = debtSchedule(
      { annualRateBp: 800, periodsPerYear: 3, periods: 1, method: 'bullet' },
      wan(100)
    )
    expect(schedule).toEqual([
      { period: 1, interestCents: 2_666_666, principalCents: wan(100), outstandingCents: 0 }
    ])
  })

  it('不计息的借款：只还本', () => {
    const schedule = debtSchedule({ ...MONTHLY_8, annualRateBp: 0 }, wan(30))
    expect(schedule.map((item) => item.interestCents)).toEqual([0, 0, 0])
    expect(schedule.at(-1)?.principalCents).toBe(wan(30))
  })

  it('同类同权：几个债权人用同一份条款各算各的，每个人还回来的本金严格等于他出的（R7）', () => {
    const terms: DebtTerms = { annualRateBp: 735, periodsPerYear: 12, periods: 7, method: 'equal_principal' }
    // 故意取除不尽的数：整类算完再按份数摊的话，这里每一期都会差一两分。
    for (const principal of [1, 100_001, 33_333_333, wan(70) + 7]) {
      const schedule = debtSchedule(terms, principal)
      expect(schedule).toHaveLength(7)
      expect(schedule.reduce((sum, item) => sum + item.principalCents, 0)).toBe(principal)
      expect(schedule.at(-1)?.outstandingCents).toBe(0)
      for (const item of schedule) {
        expect(Number.isInteger(item.interestCents)).toBe(true)
        expect(item.interestCents).toBeGreaterThanOrEqual(0)
      }
    }
  })

  it('金额很大时利息也不差一分：用大整数算，不用小数', () => {
    // 这一组数用普通的小数乘除会算成 1,111,000,000,000,000，多出一分。
    const [first] = debtSchedule(
      { annualRateBp: 9999, periodsPerYear: 7, periods: 1, method: 'bullet' },
      7_777_777_777_777_777
    )
    expect(first?.interestCents).toBe(1_110_999_999_999_999)
  })

  it('条款或本金填得不对时直接报错，不算出一张看着像样的表', () => {
    expect(() => debtSchedule(MONTHLY_8, -1)).toThrow('本金必须是不小于零的整数分')
    expect(() => debtSchedule(MONTHLY_8, 100.5)).toThrow('本金必须是不小于零的整数分')
    expect(() => debtSchedule({ ...MONTHLY_8, annualRateBp: -1 }, wan(1))).toThrow('年利率必须是')
    expect(() => debtSchedule({ ...MONTHLY_8, annualRateBp: 8.5 }, wan(1))).toThrow('年利率必须是')
    expect(() => debtSchedule({ ...MONTHLY_8, periodsPerYear: 0 }, wan(1))).toThrow('一年折合的期数必须是')
    expect(() => debtSchedule({ ...MONTHLY_8, periods: 0 }, wan(1))).toThrow('还款期数必须是')
    expect(() => debtSchedule({ ...MONTHLY_8, periods: 1201 }, wan(1))).toThrow('还款期数必须是')
  })

  it('还本的方式只有两种，各有一个给人看的叫法', () => {
    expect(REPAYMENT_METHODS).toEqual(['bullet', 'equal_principal'])
    expect(REPAYMENT_METHOD_LABELS.bullet).toBe('按期付息，到期还本')
    expect(REPAYMENT_METHOD_LABELS.equal_principal).toBe('等额本金')
    expect(isRepaymentMethod('bullet')).toBe(true)
    expect(isRepaymentMethod('balloon')).toBe(false)
  })
})

/** 收入分成：全部认满时合计分可分配收入的 20%，一共 100 份，两方认了 60 份和 40 份。 */
const SHARE: ShareClass = {
  perMille: 200,
  totalUnits: 100,
  holders: [
    { id: 's1', units: 60 },
    { id: 's2', units: 40 }
  ]
}

/** 两个股东，六四开。 */
const EQUITY: Holding[] = [
  { id: 'e1', units: 6 },
  { id: 'e2', units: 4 }
]

/**
 * 第 4.5 节那张表里「正常的一期」：收入 100 万、成本 60 万、本期应还债务 10 万，账上有 200 万。
 * 各个测试在它上面改一两项。
 */
function period(overrides: Partial<CapitalPeriodInput> = {}): CapitalPeriodInput {
  return {
    revenueCents: wan(100),
    costCents: wan(60),
    costArrearsCents: 0,
    debtDueCents: wan(10),
    debtArrearsCents: 0,
    accountCents: wan(200),
    retainedCents: 0,
    share: SHARE,
    ...overrides
  }
}

describe('一期的账：成本 → 债权 → 收入分成 → 股东', () => {
  it('正常的一期：可分配收入 30 万，收入分成 6 万，归股东 24 万——记进留存，这一期不分红', () => {
    expect(settleCapitalPeriod(period())).toEqual({
      surplusCents: wan(40),
      seniorCents: wan(10),
      distributableCents: wan(30),
      shareCents: wan(6),
      shareLines: [
        { id: 's1', amountCents: wan(3.6) },
        { id: 's2', amountCents: wan(2.4) }
      ],
      toEquityCents: wan(24),
      makeUpCents: 0,
      retainedAfterCents: wan(24),
      dividendableCents: wan(24),
      neededCents: wan(70),
      availableCents: wan(300),
      shortfallCents: 0
    })
  })

  it('亏损的一期：成本和债务照付，用账上的钱；收入分成是零，亏的 20 万记在股东头上，没有东西可分红', () => {
    const result = settleCapitalPeriod(period({ revenueCents: wan(50) }))
    expect(result.surplusCents).toBe(-wan(10))
    // 算出来是 −20 万，按零算。
    expect(result.distributableCents).toBe(0)
    expect(result.shareCents).toBe(0)
    // 分到零的那几行也在：「这一期你分到 0」和「这一期没有你」是两件事。
    expect(result.shareLines).toEqual([
      { id: 's1', amountCents: 0 },
      { id: 's2', amountCents: 0 }
    ])
    expect(result.toEquityCents).toBe(-wan(20))
    expect(result.retainedAfterCents).toBe(-wan(20))
    expect(result.dividendableCents).toBe(0)
    // 必须付的 70 万，账上 200 万加这一期收的 50 万，够付。
    expect(result.neededCents).toBe(wan(70))
    expect(result.availableCents).toBe(wan(250))
    expect(result.shortfallCents).toBe(0)
  })

  it('以前欠的费用和没还上的债务排在收入分成之前：它们先扣，剩下的才是可分配收入', () => {
    const result = settleCapitalPeriod(period({ costArrearsCents: wan(5), debtArrearsCents: wan(8) }))
    expect(result.seniorCents).toBe(wan(23))
    expect(result.distributableCents).toBe(wan(17))
    expect(result.shareCents).toBe(wan(3.4))
    expect(result.toEquityCents).toBe(wan(13.6))
    expect(result.neededCents).toBe(wan(83))
  })

  it('整个账户都不够付成本和债务：报出差多少，这一期谁都不分', () => {
    const result = settleCapitalPeriod(period({ revenueCents: wan(50), accountCents: wan(5) }))
    expect(result.neededCents).toBe(wan(70))
    expect(result.availableCents).toBe(wan(55))
    expect(result.shortfallCents).toBe(wan(15))
    expect(result.shareCents).toBe(0)
    expect(result.dividendableCents).toBe(0)
  })
})

describe('收入分成：当期结当期', () => {
  it('不结转亏损：上一期亏了 20 万，这一期的可分配收入照当期的 30 万算，分成还是 6 万', () => {
    const first = settleCapitalPeriod(period({ revenueCents: wan(50) }))
    expect(first.retainedAfterCents).toBe(-wan(20))
    // 上一期付掉 70 万、收进 50 万，账上还剩 180 万。
    const second = settleCapitalPeriod(
      period({ accountCents: wan(180), retainedCents: first.retainedAfterCents })
    )
    expect(second.distributableCents).toBe(wan(30))
    expect(second.shareCents).toBe(wan(6))
  })

  it('比例按份算：100 份只认了 50 份，就只分 10%，没认掉的那一半留给股东', () => {
    const half: ShareClass = {
      ...SHARE,
      holders: [
        { id: 's1', units: 30 },
        { id: 's2', units: 20 }
      ]
    }
    const result = settleCapitalPeriod(period({ share: half }))
    expect(result.shareCents).toBe(wan(3))
    expect(result.shareLines).toEqual([
      { id: 's1', amountCents: wan(1.8) },
      { id: 's2', amountCents: wan(1.2) }
    ])
    expect(result.toEquityCents).toBe(wan(27))
  })

  it('这一类还没有人认：一分不分，全部归股东', () => {
    const result = settleCapitalPeriod(period({ share: { ...SHARE, holders: [] } }))
    expect(result.shareCents).toBe(0)
    expect(result.shareLines).toEqual([])
    expect(result.toEquityCents).toBe(wan(30))
  })

  it('项目里没有收入分成这一类：可分配收入全部归股东', () => {
    const result = settleCapitalPeriod(period({ share: null }))
    expect(result.shareCents).toBe(0)
    expect(result.shareLines).toEqual([])
    expect(result.toEquityCents).toBe(wan(30))
  })

  it('除不尽时向下取整，各方之和严格等于分出去的总额（R7）', () => {
    const thirds: Holding[] = ['a', 'b', 'c'].map((id) => ({ id, units: 1 }))
    const result = settleCapitalPeriod(
      period({
        revenueCents: 100_001,
        costCents: 0,
        debtDueCents: 0,
        accountCents: 0,
        share: { perMille: 333, totalUnits: 3, holders: thirds }
      })
    )
    // 1000.01 元的 33.3% 是 333.0033 元，向下取整到 333.00 元。
    expect(result.shareCents).toBe(33_300)
    expect(result.shareLines.map((line) => line.amountCents)).toEqual([11_100, 11_100, 11_100])
    // 剩下 667.01 元归股东。全部拿出来三个股东分，多出来的两分给排在前面的两位。
    expect(result.dividendableCents).toBe(66_701)
    const dividend = declareDividend({
      retainedCents: result.retainedAfterCents,
      amountCents: 66_701,
      equity: thirds
    })
    expect(dividend.lines.map((line) => line.amountCents)).toEqual([22_234, 22_234, 22_233])
    expect(dividend.retainedAfterCents).toBe(0)
  })
})

describe('股东：归股东的钱留在项目里，先补亏，分红另外提（DR-053、DR-057）', () => {
  it('每期不自动分红：连着两期各归股东 24 万，留存累到 48 万', () => {
    const first = settleCapitalPeriod(period())
    expect(first.retainedAfterCents).toBe(wan(24))
    // 第一期收 100 万，付掉成本和债务 70 万、收入分成 6 万，账上从 200 万变成 224 万。
    const second = settleCapitalPeriod(
      period({ accountCents: wan(224), retainedCents: first.retainedAfterCents })
    )
    expect(second.makeUpCents).toBe(0)
    expect(second.retainedAfterCents).toBe(wan(48))
    expect(second.dividendableCents).toBe(wan(48))
  })

  it('上一期亏了 20 万，这一期归股东 24 万：先补 20 万，留存剩 4 万；这 4 万可以分', () => {
    const result = settleCapitalPeriod(period({ accountCents: wan(180), retainedCents: -wan(20) }))
    expect(result.toEquityCents).toBe(wan(24))
    expect(result.makeUpCents).toBe(wan(20))
    expect(result.retainedAfterCents).toBe(wan(4))
    expect(result.dividendableCents).toBe(wan(4))

    expect(
      declareDividend({ retainedCents: result.retainedAfterCents, amountCents: wan(4), equity: EQUITY })
    ).toEqual({
      lines: [
        { id: 'e1', amountCents: wan(2.4) },
        { id: 'e2', amountCents: wan(1.6) }
      ],
      retainedAfterCents: 0
    })
  })

  it('亏的比这一期赚的多：全部拿去补亏，没有东西可分，还差的接着记着', () => {
    const result = settleCapitalPeriod(period({ accountCents: wan(150), retainedCents: -wan(50) }))
    expect(result.makeUpCents).toBe(wan(24))
    expect(result.retainedAfterCents).toBe(-wan(26))
    expect(result.dividendableCents).toBe(0)
    // 收入分成不受股东补亏的影响。
    expect(result.shareCents).toBe(wan(6))
  })

  it('连着亏：亏损累加，没有东西可补', () => {
    const result = settleCapitalPeriod(
      period({ revenueCents: wan(50), accountCents: wan(180), retainedCents: -wan(20) })
    )
    expect(result.makeUpCents).toBe(0)
    expect(result.retainedAfterCents).toBe(-wan(40))
    expect(result.dividendableCents).toBe(0)
  })

  it('只有股东、没有债务也没有收入分成：经营结余全部归股东', () => {
    const result = settleCapitalPeriod(period({ share: null, debtDueCents: 0 }))
    expect(result.distributableCents).toBe(wan(40))
    expect(result.toEquityCents).toBe(wan(40))
    expect(result.retainedAfterCents).toBe(wan(40))
  })
})

describe('分红：从留存里拿出一笔，按持股比例分（DR-057）', () => {
  it('可以只分一部分：留存 48 万分 30 万，六四开是 18 万和 12 万，留存剩 18 万', () => {
    expect(declareDividend({ retainedCents: wan(48), amountCents: wan(30), equity: EQUITY })).toEqual({
      lines: [
        { id: 'e1', amountCents: wan(18) },
        { id: 'e2', amountCents: wan(12) }
      ],
      retainedAfterCents: wan(18)
    })
  })

  it('分的只能是留存：比留存多一分也不行；亏着的时候一分都分不了', () => {
    const more = () => declareDividend({ retainedCents: wan(48), amountCents: wan(48) + 1, equity: EQUITY })
    expect(more).toThrow('分红不能比留存多')
    expect(() => declareDividend({ retainedCents: -wan(20), amountCents: 1, equity: EQUITY })).toThrow(
      '分红不能比留存多'
    )
    expect(() => declareDividend({ retainedCents: 0, amountCents: 1, equity: EQUITY })).toThrow(
      '分红不能比留存多'
    )
  })

  it('金额、留存、股东说不通时直接报错', () => {
    const withAmount = (amountCents: number) => () =>
      declareDividend({ retainedCents: wan(10), amountCents, equity: EQUITY })
    expect(withAmount(0)).toThrow('分红必须是大于零的整数分')
    expect(withAmount(-1)).toThrow('分红必须是大于零的整数分')
    expect(withAmount(0.5)).toThrow('分红必须是大于零的整数分')
    expect(() => declareDividend({ retainedCents: 1.5, amountCents: 1, equity: EQUITY })).toThrow(
      '留存必须是整数分'
    )
    expect(() => declareDividend({ retainedCents: wan(10), amountCents: 1, equity: [] })).toThrow(
      '还没有股东，没有人可分'
    )
    expect(() =>
      declareDividend({ retainedCents: wan(10), amountCents: 1, equity: [{ id: 'e1', units: 1.5 }] })
    ).toThrow('份数必须是')
  })
})

describe('填得不对时直接报错', () => {
  it('金额必须是不小于零的整数分；留存可以是负数，但不能比账上的钱多', () => {
    expect(() => settleCapitalPeriod(period({ revenueCents: -1 }))).toThrow('营业收入必须是')
    expect(() => settleCapitalPeriod(period({ costCents: 0.5 }))).toThrow('经营成本必须是')
    expect(() => settleCapitalPeriod(period({ costArrearsCents: -1 }))).toThrow('欠着没付的费用必须是')
    expect(() => settleCapitalPeriod(period({ debtDueCents: -1 }))).toThrow('本期应还的债务必须是')
    expect(() => settleCapitalPeriod(period({ debtArrearsCents: -1 }))).toThrow('没还上的债务必须是')
    expect(() => settleCapitalPeriod(period({ accountCents: -1 }))).toThrow('账上的钱必须是')
    expect(() => settleCapitalPeriod(period({ retainedCents: 1.5 }))).toThrow('留存必须是整数分')
    expect(() => settleCapitalPeriod(period({ retainedCents: wan(201) }))).toThrow('留存不可能比账上的钱多')
  })

  it('比例和份数说不通', () => {
    const withShare = (share: ShareClass) => () => settleCapitalPeriod(period({ share }))
    expect(withShare({ ...SHARE, perMille: 1001 })).toThrow('分成比例必须是')
    expect(withShare({ ...SHARE, totalUnits: 0 })).toThrow('总份数必须是')
    expect(withShare({ ...SHARE, totalUnits: 99 })).toThrow('已认的份数不能比总份数多')
    expect(withShare({ ...SHARE, holders: [{ id: 's1', units: 0 }] })).toThrow('份数必须是')
  })
})

describe('靠算式本身成立的几条性质：换两千组数逐条核对', () => {
  /** 固定种子的伪随机数：每次跑出来的两千组数都一样，失败了能复现。 */
  function generator(seed: number): (max: number) => number {
    let state = seed
    return (max) => {
      state = (state * 48_271) % 2_147_483_647
      return state % (max + 1)
    }
  }

  it('各方之和等于总额；收入分成不超过可分配收入；一期前后本金不变；分红不动本金；账户不会付成负数', () => {
    const next = generator(20261221)
    let shortfalls = 0
    let dividends = 0
    for (let index = 0; index < 2000; index += 1) {
      const accountCents = next(3_000_000)
      const input: CapitalPeriodInput = {
        revenueCents: next(2_000_000),
        costCents: next(2_000_000),
        costArrearsCents: next(200_000),
        debtDueCents: next(500_000),
        debtArrearsCents: next(200_000),
        accountCents,
        // 留存不超过账上的钱；可以是负数（以前亏过）。
        retainedCents: accountCents - next(4_000_000),
        share:
          index % 5 === 0
            ? null
            : {
                perMille: next(1000),
                totalUnits: 100,
                holders: [
                  { id: 's1', units: 1 + next(49) },
                  { id: 's2', units: 1 + next(49) }
                ]
              }
      }
      const equity: Holding[] = [
        { id: 'e1', units: 1 + next(8) },
        { id: 'e2', units: 1 + next(8) }
      ]
      const result = settleCapitalPeriod(input)
      const sum = (lines: { amountCents: number }[]) =>
        lines.reduce((total, line) => total + line.amountCents, 0)

      expect(sum(result.shareLines)).toBe(result.shareCents)
      expect(result.shareCents).toBeLessThanOrEqual(result.distributableCents)
      expect(result.makeUpCents).toBeGreaterThanOrEqual(0)

      if (result.shortfallCents > 0) {
        // 连必须付的都付不起的时候，收入分成一分都没有，也没有东西可分红。
        shortfalls += 1
        expect(result.shareCents).toBe(0)
        expect(result.dividendableCents).toBe(0)
        continue
      }
      // 该付的都付了、收入分成也分了之后，账上还剩多少。
      const accountAfter = input.accountCents + input.revenueCents - result.neededCents - result.shareCents
      expect(accountAfter).toBeGreaterThanOrEqual(0)
      // 本金 = 账上的钱 − 留存。一期前后它不变：收入分成动不到本金。
      const principal = input.accountCents - input.retainedCents
      expect(accountAfter - result.retainedAfterCents).toBe(principal)
      if (result.dividendableCents > 0) {
        // 能分的钱账上一定拿得出来；随便分多少（不超过留存），各方之和等于总额，本金照样不变。
        dividends += 1
        expect(result.dividendableCents).toBeLessThanOrEqual(accountAfter)
        const amountCents = 1 + next(result.dividendableCents - 1)
        const dividend = declareDividend({ retainedCents: result.retainedAfterCents, amountCents, equity })
        expect(sum(dividend.lines)).toBe(amountCents)
        expect(dividend.retainedAfterCents).toBeGreaterThanOrEqual(0)
        expect(accountAfter - amountCents - dividend.retainedAfterCents).toBe(principal)
      }
    }
    // 两种情形都确实走到了，上面的断言不是空转。
    expect(shortfalls).toBeGreaterThan(50)
    expect(dividends).toBeGreaterThan(50)
  })
})

describe('清算：先补欠款，再还借款的本金，剩下的按持股分（DR-063）', () => {
  const HOLDERS: Holding[] = [
    { id: 'a', units: 6 },
    { id: 'b', units: 4 }
  ]
  const LENDERS = [
    { id: 'x', principalCents: wan(30) },
    { id: 'y', principalCents: wan(10) }
  ]

  it('钱够：欠款补完、本金还清，剩下的按持股分，三部分加起来等于账上的钱', () => {
    // 账上 100 万。欠款 5 万；本金 40 万；剩 55 万，10 股：甲 33 万，乙 22 万。
    const result = liquidate({ cashCents: wan(100), arrearsCents: wan(5), lenders: LENDERS, equity: HOLDERS })
    expect(result).toEqual({
      arrearsPaidCents: wan(5),
      principalLines: [
        { id: 'x', amountCents: wan(30) },
        { id: 'y', amountCents: wan(10) }
      ],
      equityLines: [
        { id: 'a', amountCents: wan(33) },
        { id: 'b', amountCents: wan(22) }
      ],
      unpaidCents: 0
    })
  })

  it('本金还不完：债权人按各自没收回的本金比例分，股东是 0', () => {
    // 账上 25 万。欠款 5 万先补；剩 20 万还 40 万的本金，3:1：15 万和 5 万。还差 20 万。
    const result = liquidate({ cashCents: wan(25), arrearsCents: wan(5), lenders: LENDERS, equity: HOLDERS })
    expect(result.arrearsPaidCents).toBe(wan(5))
    expect(result.principalLines.map((line) => line.amountCents)).toEqual([wan(15), wan(5)])
    expect(result.equityLines.map((line) => line.amountCents)).toEqual([0, 0])
    expect(result.unpaidCents).toBe(wan(20))
  })

  it('连欠款都补不完：债权人和股东都是 0', () => {
    const result = liquidate({ cashCents: wan(3), arrearsCents: wan(5), lenders: LENDERS, equity: HOLDERS })
    expect(result.arrearsPaidCents).toBe(wan(3))
    expect(result.principalLines.map((line) => line.amountCents)).toEqual([0, 0])
    expect(result.equityLines.map((line) => line.amountCents)).toEqual([0, 0])
    expect(result.unpaidCents).toBe(wan(42))
  })

  it('没有借款、没有欠款：账上的钱全部按持股分；分不尽的那一分也有去处', () => {
    const result = liquidate({
      cashCents: 100,
      arrearsCents: 0,
      lenders: [],
      equity: [
        { id: 'a', units: 1 },
        { id: 'b', units: 1 },
        { id: 'c', units: 1 }
      ]
    })
    expect(result.principalLines).toEqual([])
    expect(result.equityLines.reduce((sum, line) => sum + line.amountCents, 0)).toBe(100)
    expect(result.unpaidCents).toBe(0)
  })

  it('随便什么数：三部分加起来严格等于账上的钱', () => {
    let seed = 20261222
    const next = (max: number): number => {
      seed = (seed * 1103515245 + 12345) % 2147483648
      return seed % max
    }
    for (let round = 0; round < 500; round += 1) {
      const cashCents = next(5_000_000)
      const result = liquidate({
        cashCents,
        arrearsCents: next(1_000_000),
        lenders: [
          { id: 'x', principalCents: next(2_000_000) },
          { id: 'y', principalCents: next(2_000_000) }
        ],
        equity: [
          { id: 'a', units: 1 + next(9) },
          { id: 'b', units: 1 + next(9) }
        ]
      })
      const out =
        result.arrearsPaidCents +
        result.principalLines.reduce((sum, line) => sum + line.amountCents, 0) +
        result.equityLines.reduce((sum, line) => sum + line.amountCents, 0)
      expect(out).toBe(cashCents)
    }
  })

  it('说不通的数：报错', () => {
    expect(() => liquidate({ cashCents: -1, arrearsCents: 0, lenders: [], equity: HOLDERS })).toThrow()
    expect(() => liquidate({ cashCents: 1, arrearsCents: -1, lenders: [], equity: HOLDERS })).toThrow()
    expect(() =>
      liquidate({
        cashCents: 1,
        arrearsCents: 0,
        lenders: [{ id: 'x', principalCents: 0.5 }],
        equity: HOLDERS
      })
    ).toThrow()
    expect(() => liquidate({ cashCents: 1, arrearsCents: 0, lenders: [], equity: [] })).toThrow(/没有股东/)
  })
})
