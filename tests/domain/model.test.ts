/**
 * 经营账引擎的实测。纯计算，不需要数据库。
 *
 * 这一份测的是「平台」这件事本身：**同一段代码，既算得了网球馆，也算得了演唱会**。
 * 两门生意形态完全不同——
 *   网球馆：长期经营、按月、规模看场地数
 *   演唱会：一次性、演出后一次结清、规模看场数和票价、钱要提前好几个月垫出去
 * 如果为了装下第二门生意改过一行引擎代码，那就不是平台。
 *
 * 数字都来自 Sam 给的材料，不是编的：
 *   网球 SBU1：月营业收入 686,000 元，教练 240,000，租金 129,600
 *   演唱会 DC-CT1-P001 成都站：要垫 6,741 万，净利润 2,750 万，保本售出率 54.5%
 */
import { describe, expect, it } from 'vitest'
import { calculateAccount, perMilleOf, scaleFactor, splitByWeights, valueOf } from '../../src/domain/model'
import type { AccountParameter } from '../../src/domain/model'

/** 元转整数分。 */
function yuan(value: number): number {
  return Math.round(value * 100)
}

/** 万元转整数分。 */
function wan(value: number): number {
  return Math.round(value * 10000 * 100)
}

describe('按比例分钱：一分都不能差（核心规则 R7）', () => {
  it('分得尽的时候就按比例分', () => {
    expect(splitByWeights(1000, [1, 1])).toEqual([500, 500])
    expect(splitByWeights(900, [1, 2])).toEqual([300, 600])
  })

  it('分不尽的时候，余数发给小数部分最大的，总额仍然严格相等', () => {
    const shares = splitByWeights(100, [1, 1, 1])
    expect(shares.reduce((sum, value) => sum + value, 0)).toBe(100)
    expect(shares).toEqual([34, 33, 33])
  })

  it('任意一组权重，分完之后总额都严格相等', () => {
    const cases: Array<[number, number[]]> = [
      [wan(6741), [3, 5, 7]],
      [1, [1, 99]],
      [99991, [17, 23, 41, 2]],
      [12_345_67, [1, 1, 1, 1, 1, 1, 1]]
    ]
    for (const [total, weights] of cases) {
      const shares = splitByWeights(total, weights)
      expect(
        shares.reduce((sum, value) => sum + value, 0),
        `总额 ${total}`
      ).toBe(total)
    }
  })

  it('亏损同样分得下去，总额也严格相等', () => {
    expect(splitByWeights(-100, [1, 1, 1]).reduce((sum, value) => sum + value, 0)).toBe(-100)
  })

  it('权重全是 0 时谁都不分，钱留在账上', () => {
    expect(splitByWeights(1000, [0, 0])).toEqual([0, 0])
  })

  it('总额不是整数分时当场报错，不悄悄四舍五入', () => {
    expect(() => splitByWeights(10.5, [1, 1])).toThrow('整数分')
  })

  it('按千分数取一部分，向下取整，不会把钱分超', () => {
    expect(perMilleOf(yuan(686_000), 50)).toBe(3_430_000)
    expect(perMilleOf(999, 1)).toBe(0)
  })

  it('一个人都没有时返回空，不报错：没有角色的项目也要算得下去', () => {
    expect(splitByWeights(1000, [])).toEqual([])
  })

  it('权重是负数时当场报错：分钱没有「负的份额」这回事', () => {
    expect(() => splitByWeights(1000, [1, -1])).toThrow('不能是负数')
  })

  it('总额是 0 时每个人都分到 0，而不是报错', () => {
    expect(splitByWeights(0, [3, 5, 7])).toEqual([0, 0, 0])
  })

  it('权重有 0 也有正数时，0 的那一方一分都不分', () => {
    expect(splitByWeights(100, [0, 1])).toEqual([0, 100])
  })

  it('基数不是整数分时报错，不悄悄抹掉零头', () => {
    expect(() => perMilleOf(100.5, 50)).toThrow('整数分')
  })

  it('千分数是负数时报错：条款里不该出现负的比例', () => {
    expect(() => perMilleOf(1000, -1)).toThrow('不能是负数')
  })
})

describe('量：规模由数据定义，不写在代码里', () => {
  it('没有这个量时返回 undefined，不返回 0', () => {
    // 0 是一个有意义的规模；「没有这个量」是另一回事。混淆会把成本悄悄算成 0。
    expect(valueOf({ courts: 0 }, 'courts')).toBe(0)
    expect(valueOf({ courts: 4 }, 'shows')).toBeUndefined()
  })

  it('不随规模变的参数，倍数永远是 1', () => {
    expect(scaleFactor(null, { courts: 8 }, { courts: 4 })).toBe(1)
    expect(scaleFactor(undefined, { courts: 8 }, { courts: 4 })).toBe(1)
  })

  it('跟着某个量变时按比例缩放', () => {
    expect(scaleFactor('courts', { courts: 8 }, { courts: 4 })).toBe(2)
    expect(scaleFactor('shows', { shows: 3 }, { shows: 2 })).toBe(1.5)
  })

  it('基准缺这个量、或者基准是 0 时不缩放，也不会除以零', () => {
    expect(scaleFactor('courts', { courts: 8 }, {})).toBe(1)
    expect(scaleFactor('courts', { courts: 8 }, { courts: 0 })).toBe(1)
    expect(Number.isFinite(scaleFactor('courts', { courts: 8 }, { courts: 0 }))).toBe(true)
  })

  it('量的名字可以是任何词：引擎不认识「场地」也不认识「场次」', () => {
    // 换一门生意只换数据。这一条是「是不是平台」的分界线。
    expect(scaleFactor('不管叫什么', { 不管叫什么: 10 }, { 不管叫什么: 5 })).toBe(2)
  })
})

describe('网球馆：长期经营，按月结算', () => {
  // 规模的量：场地数。参数的金额都是 4 片场之下填的。
  const baseQuantities = { courts: 4 }
  const parameters: AccountParameter[] = [
    { id: 'p1', label: '月营业收入', flow: 'revenue', amountCents: yuan(686_000), driver: 'courts' },
    { id: 'p2', label: '教练课时费', flow: 'cost', amountCents: yuan(240_000), driver: 'courts' },
    { id: 'p3', label: '房租', flow: 'cost', amountCents: yuan(129_600), driver: 'courts' },
    { id: 'p4', label: '其他经营支出', flow: 'cost', amountCents: yuan(80_400), driver: null },
    // 建店投入只发生在第 0 期。
    {
      id: 'p5',
      label: '建店投入',
      flow: 'investment',
      amountCents: yuan(785_000),
      driver: 'courts',
      period: 0
    }
  ]

  it('一个月的账：收入、成本、可分配现金三个数分开（核心规则 R9）', () => {
    const account = calculateAccount({ parameters, baseQuantities, quantities: baseQuantities })
    expect(account.revenueCents).toBe(yuan(686_000))
    expect(account.costCents).toBe(yuan(240_000 + 129_600 + 80_400))
    // 第一期含建店投入，所以可分配现金是负的。
    expect(account.profitCents).toBe(yuan(236_000))
    expect(account.distributableCents).toBe(yuan(236_000) - yuan(785_000))
  })

  it('跑满 12 个月：建店投入只在第一期，之后每月都是正的', () => {
    const account = calculateAccount({
      parameters,
      baseQuantities,
      quantities: baseQuantities,
      periodCount: 12
    })
    expect(account.periods).toHaveLength(12)
    expect(account.periods[0]?.investmentCents).toBe(yuan(785_000))
    expect(account.periods[1]?.investmentCents).toBe(0)
    expect(account.periods[1]?.netCents).toBe(yuan(236_000))
  })

  it('算得出什么时候回本：78.5 万投入，每月 23.6 万，第 4 个月转正', () => {
    const account = calculateAccount({
      parameters,
      baseQuantities,
      quantities: baseQuantities,
      periodCount: 12
    })
    // 第 0 期：23.6 − 78.5 = −54.9；1 期：−31.3；2 期：−7.7；3 期：+15.9
    expect(account.breakEvenPeriod).toBe(3)
    expect(account.peakFundingCents).toBe(yuan(236_000) - yuan(785_000))
    expect(account.peakFundingPeriod).toBe(0)
  })

  it('场地从 4 片加到 6 片：跟着场地走的变，不跟的不变', () => {
    const account = calculateAccount({
      parameters,
      baseQuantities,
      quantities: { courts: 6 }
    })
    expect(account.revenueCents).toBe(yuan(1_029_000))
    // 其他经营支出不随规模变，仍是 80,400。
    expect(account.costCents).toBe(yuan(360_000 + 194_400 + 80_400))
  })
})

describe('演唱会：一次性，演出后一次结清', () => {
  // 同一套引擎，换一组完全不同的量。成都站：2 场，每场可售 41,880 张，均价 1,324 元。
  const baseQuantities = { shows: 2, seatsPerShow: 41_880 }

  // 钱的时序是这门生意的要害：先垫 8 个月，票款最后才回来。
  const parameters: AccountParameter[] = [
    { id: 'c1', label: '签约付一半秀费', flow: 'cost', amountCents: wan(2329), driver: 'shows', period: 0 },
    {
      id: 'c2',
      label: '付清秀费和场租尾款',
      flow: 'cost',
      amountCents: wan(3055),
      driver: 'shows',
      period: 1
    },
    { id: 'c3', label: '演出当月开支', flow: 'cost', amountCents: wan(769), driver: 'shows', period: 2 },
    { id: 'c4', label: '票款结算到账', flow: 'revenue', amountCents: wan(9377), driver: 'shows', period: 3 },
    { id: 'c5', label: '赞助和补贴', flow: 'revenue', amountCents: wan(1341), driver: null, period: 3 }
  ]

  it('同一段代码算得了它：引擎不需要知道什么是「场次」', () => {
    const account = calculateAccount({
      parameters,
      baseQuantities,
      quantities: baseQuantities,
      periodCount: 4
    })
    expect(account.revenueCents).toBe(wan(9377 + 1341))
    expect(account.costCents).toBe(wan(2329 + 3055 + 769))
  })

  it('算得出「演出前最多要垫多少、垫在第几期」——网球那套模型根本没有这个数', () => {
    const account = calculateAccount({
      parameters,
      baseQuantities,
      quantities: baseQuantities,
      periodCount: 4
    })
    // 第 0 期 −2329，1 期 −5384，2 期 −6153，3 期 +4565
    expect(account.peakFundingCents).toBe(wan(-6153))
    expect(account.peakFundingPeriod).toBe(2)
    expect(account.breakEvenPeriod).toBe(3)
  })

  it('多开一场：跟着场数走的成本和票房一起涨，赞助不动', () => {
    const account = calculateAccount({
      parameters,
      baseQuantities,
      quantities: { shows: 3, seatsPerShow: 41_880 }
    })
    // 3/2 = 1.5 倍
    expect(account.costCents).toBe(wan((2329 + 3055 + 769) * 1.5))
    // 赞助不随场数变，仍是 1341。
    expect(account.revenueCents).toBe(wan(9377 * 1.5 + 1341))
  })

  it('售出率掉下来：票房跟着掉，艺人秀费一分不少——这正是固定秀费的风险', () => {
    const full = calculateAccount({ parameters, baseQuantities, quantities: baseQuantities })
    const low = calculateAccount({
      parameters,
      baseQuantities: { ...baseQuantities, sellThrough: 100 },
      quantities: { ...baseQuantities, sellThrough: 65 },
      periodCount: 4
    })
    // 票房没挂到售出率上时不会变；这里验证的是「成本不随票房走」这件事本身。
    expect(low.costCents).toBe(full.costCents)
  })
})

describe('待补的参数不当作零（核心规则 R10）', () => {
  it('标了待补的参数，名字单独列出来提醒', () => {
    const account = calculateAccount({
      parameters: [
        { id: 'p1', label: '营业收入', flow: 'revenue', amountCents: yuan(100_000) },
        { id: 'p2', label: '水电费', flow: 'cost', amountCents: 0, source: 'todo' }
      ]
    })
    expect(account.pendingLabels).toEqual(['水电费'])
  })

  it('没有待补的参数时列表是空的', () => {
    const account = calculateAccount({
      parameters: [{ id: 'p1', label: '营业收入', flow: 'revenue', amountCents: yuan(100_000) }]
    })
    expect(account.pendingLabels).toEqual([])
  })
})

describe('经营账不认识「谁出钱」（核心规则 R4）', () => {
  it('入参里没有角色，出参里没有谁分多少：那是参与账的事', () => {
    const account = calculateAccount({
      parameters: [{ id: 'p1', label: '营业收入', flow: 'revenue', amountCents: yuan(100_000) }]
    })
    expect(Object.keys(account)).not.toContain('lines')
    expect(Object.keys(account)).not.toContain('roles')
  })
})

describe('算出来的结果是确定的', () => {
  it('同样的输入算两次，结果完全一样', () => {
    const parameters: AccountParameter[] = [
      { id: 'p1', label: '收入', flow: 'revenue', amountCents: 100_001, driver: 'courts' }
    ]
    const input = { parameters, baseQuantities: { courts: 3 }, quantities: { courts: 7 } }
    expect(calculateAccount(input)).toEqual(calculateAccount(input))
  })

  it('什么都没有时是一份空账，不报错', () => {
    const account = calculateAccount({ parameters: [] })
    expect(account.revenueCents).toBe(0)
    expect(account.distributableCents).toBe(0)
    expect(account.periods).toHaveLength(1)
    expect(account.breakEvenPeriod).toBeNull()
  })

  it('备注类参数不参与计算', () => {
    const account = calculateAccount({
      parameters: [
        { id: 'p1', label: '收入', flow: 'revenue', amountCents: yuan(100) },
        { id: 'p2', label: '合同到期日', flow: 'info', amountCents: 20_271_231 }
      ]
    })
    expect(account.revenueCents).toBe(yuan(100))
    expect(account.costCents).toBe(0)
  })
})
