/**
 * 经营账引擎的实测。纯计算，不需要数据库。
 *
 * 用的是 Sam 给的那份网球财务模型 SBU1 的真实数字，不是编出来的：
 *   月营业收入 686,000 元；教练课时费 240,000 元（35%）；租金 129,600 元（18.9%）；
 *   投资人分成 25,906 元（3.8%）；发起方 210,094 元（30.6%）。
 *
 * 最要紧的一条是 R7：任何一次分摊，各方之和必须严格等于总额。一分钱都不能多，也不能少。
 */
import { describe, expect, it } from 'vitest'
import { calculateAccount, perMilleOf, splitByWeights } from '../../src/domain/model'
import type { AccountParameter, AccountRole } from '../../src/domain/model'

/** 元转整数分。 */
function yuan(value: number): number {
  return Math.round(value * 100)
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

  it('一分钱分给三个人，只有一个人拿到，但总额对得上', () => {
    const shares = splitByWeights(1, [1, 1, 1])
    expect(shares.reduce((sum, value) => sum + value, 0)).toBe(1)
  })

  it('任意一组权重，分完之后总额都严格相等', () => {
    const cases: Array<[number, number[]]> = [
      [686_00000, [3, 5, 7]],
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
    const shares = splitByWeights(-100, [1, 1, 1])
    expect(shares.reduce((sum, value) => sum + value, 0)).toBe(-100)
  })

  it('权重全是 0 时谁都不分，钱留在账上，不是报错也不是平分', () => {
    expect(splitByWeights(1000, [0, 0])).toEqual([0, 0])
  })

  it('没有人可分时返回空，不报错', () => {
    expect(splitByWeights(1000, [])).toEqual([])
  })

  it('总额不是整数分时当场报错，不悄悄四舍五入', () => {
    expect(() => splitByWeights(10.5, [1, 1])).toThrow('整数分')
  })

  it('权重是负数时当场报错', () => {
    expect(() => splitByWeights(1000, [1, -1])).toThrow('负数')
  })

  it('按千分数取一部分，向下取整，不会把钱分超', () => {
    expect(perMilleOf(686_00000, 50)).toBe(3_430_000)
    expect(perMilleOf(999, 1)).toBe(0)
    expect(() => perMilleOf(1000, -1)).toThrow('负数')
  })
})

describe('网球 SBU1：按真实数字算一遍', () => {
  const parameters: AccountParameter[] = [
    { id: 'p1', label: '月营业收入', flow: 'revenue', amountCents: yuan(686_000), driver: 'courts' }
  ]

  const roles: AccountRole[] = [
    // 成本段：教练和房东都在平台上签约，每月从项目账户收钱。
    { id: 'coach', name: '教练', stage: 'cost', amountCents: yuan(240_000), priority: 10 },
    { id: 'landlord', name: '房东', stage: 'cost', amountCents: yuan(129_600), priority: 20 },
    { id: 'ops', name: '运营支出', stage: 'cost', amountCents: yuan(80_400), priority: 30 },
    // 分配段：投资人先拿固定分成，剩下的归发起方。
    { id: 'investor', name: '投资人', stage: 'distribution', amountCents: yuan(25_906), priority: 10 },
    { id: 'initiator', name: '发起方', stage: 'distribution', weight: 1, priority: 20 }
  ]

  it('营业收入、成本、可分配收入三个数分开算（核心规则 R9）', () => {
    const account = calculateAccount({ parameters, roles })
    expect(account.revenueCents).toBe(yuan(686_000))
    expect(account.costCents).toBe(yuan(240_000 + 129_600 + 80_400))
    expect(account.distributableCents).toBe(yuan(236_000))
  })

  it('发起方拿到的是真实模型里的 210,094 元', () => {
    const account = calculateAccount({ parameters, roles })
    const initiator = account.lines.find((line) => line.roleId === 'initiator')
    expect(initiator?.amountCents).toBe(yuan(210_094))
  })

  it('成本段加分配段，严格等于营业收入，一分不差（核心规则 R7）', () => {
    const account = calculateAccount({ parameters, roles })
    // 这一组里三项成本都是角色（教练、房东、运营支出），所以 lines 已经包含了全部去向。
    const everything = account.lines.reduce((sum, line) => sum + line.amountCents, 0) + account.retainedCents
    expect(everything).toBe(account.revenueCents)
  })

  it('换成参数式成本也一样对得上：参数成本 + 各方所得 + 结余 = 营业收入', () => {
    const withParameterCost = calculateAccount({
      parameters: [
        ...parameters,
        { id: 'p2', label: '水电杂费', flow: 'cost', amountCents: yuan(20_000), driver: 'none' }
      ],
      roles
    })
    const everything =
      withParameterCost.lines.reduce((sum, line) => sum + line.amountCents, 0) +
      yuan(20_000) +
      withParameterCost.retainedCents
    expect(everything).toBe(withParameterCost.revenueCents)
  })

  it('房东和教练在成本段，投资人和发起方在分配段', () => {
    const account = calculateAccount({ parameters, roles })
    const stageOf = (id: string) => account.lines.find((line) => line.roleId === id)?.stage
    expect(stageOf('landlord')).toBe('cost')
    expect(stageOf('coach')).toBe('cost')
    expect(stageOf('investor')).toBe('distribution')
    expect(stageOf('initiator')).toBe('distribution')
  })
})

describe('Sam 的那个问题：把固定租金谈成固定加扣点', () => {
  const revenue = yuan(686_000)
  const parameters: AccountParameter[] = [
    { id: 'p1', label: '月营业收入', flow: 'revenue', amountCents: revenue, driver: 'courts' },
    { id: 'p2', label: '其他成本', flow: 'cost', amountCents: yuan(320_400), driver: 'none' }
  ]

  /** 原来的谈法：房东每月固定 129,600。 */
  const fixed: AccountRole[] = [
    { id: 'landlord', name: '房东', stage: 'cost', amountCents: yuan(129_600), priority: 20 },
    { id: 'initiator', name: '发起方', stage: 'distribution', weight: 1, priority: 20 }
  ]

  /** 谈成的新法：固定降到 80,000，房东另外以投资人的身份拿营收的 5%。 */
  const mixed: AccountRole[] = [
    { id: 'landlord', name: '房东', stage: 'cost', amountCents: yuan(80_000), priority: 20 },
    {
      id: 'landlord-investor',
      name: '房东（投资人角色）',
      stage: 'distribution',
      perMille: 50,
      priority: 10
    },
    { id: 'initiator', name: '发起方', stage: 'distribution', weight: 1, priority: 20 }
  ]

  it('同一个主体兼两个角色时，分开算、分开列行（核心规则 R3）', () => {
    const account = calculateAccount({ parameters, roles: mixed })
    const asLandlord = account.lines.find((line) => line.roleId === 'landlord')
    const asInvestor = account.lines.find((line) => line.roleId === 'landlord-investor')
    expect(asLandlord?.stage).toBe('cost')
    expect(asInvestor?.stage).toBe('distribution')
    expect(asLandlord?.amountCents).toBe(yuan(80_000))
    expect(asInvestor?.amountCents).toBe(perMilleOf(revenue, 50))
  })

  it('营收正常时，房东两项加起来比原来的固定租金多拿一点', () => {
    const before = yuan(129_600)
    const account = calculateAccount({ parameters, roles: mixed })
    const after =
      (account.lines.find((line) => line.roleId === 'landlord')?.amountCents ?? 0) +
      (account.lines.find((line) => line.roleId === 'landlord-investor')?.amountCents ?? 0)
    expect(after).toBe(yuan(80_000) + yuan(34_300))
    expect(after).toBeLessThan(before)
  })

  it('营收掉下来时房东跟着少拿，发起方的风险被摊薄了——这正是谈这个的理由', () => {
    const low: AccountParameter[] = [
      { id: 'p1', label: '月营业收入', flow: 'revenue', amountCents: yuan(500_000), driver: 'courts' },
      { id: 'p2', label: '其他成本', flow: 'cost', amountCents: yuan(320_400), driver: 'none' }
    ]
    const fixedAccount = calculateAccount({ parameters: low, roles: fixed })
    const mixedAccount = calculateAccount({ parameters: low, roles: mixed })

    const landlordFixed = fixedAccount.lines.find((line) => line.roleId === 'landlord')?.amountCents ?? 0
    const landlordMixed =
      (mixedAccount.lines.find((line) => line.roleId === 'landlord')?.amountCents ?? 0) +
      (mixedAccount.lines.find((line) => line.roleId === 'landlord-investor')?.amountCents ?? 0)
    expect(landlordMixed).toBeLessThan(landlordFixed)

    const initiatorFixed = fixedAccount.lines.find((line) => line.roleId === 'initiator')?.amountCents ?? 0
    const initiatorMixed = mixedAccount.lines.find((line) => line.roleId === 'initiator')?.amountCents ?? 0
    expect(initiatorMixed).toBeGreaterThan(initiatorFixed)
  })
})

describe('拉参数：改一个数，整盘跟着变', () => {
  const parameters: AccountParameter[] = [
    { id: 'p1', label: '场租收入', flow: 'revenue', amountCents: yuan(100_000), driver: 'courts' },
    { id: 'p2', label: '房租', flow: 'cost', amountCents: yuan(40_000), driver: 'area' },
    { id: 'p3', label: '店长工资', flow: 'cost', amountCents: yuan(10_000), driver: 'none' }
  ]
  const roles: AccountRole[] = [
    { id: 'initiator', name: '发起方', stage: 'distribution', weight: 1, priority: 10 }
  ]
  const baseScale = { courts: 4, area: 1000 }

  it('场地从 4 片加到 6 片，场租收入跟着涨，店长工资不动', () => {
    const account = calculateAccount({
      parameters,
      roles,
      baseScale,
      scale: { courts: 6, area: 1000 }
    })
    expect(account.revenueCents).toBe(yuan(150_000))
    expect(account.costCents).toBe(yuan(40_000) + yuan(10_000))
  })

  it('面积翻倍，房租跟着翻倍，收入不动', () => {
    const account = calculateAccount({
      parameters,
      roles,
      baseScale,
      scale: { courts: 4, area: 2000 }
    })
    expect(account.revenueCents).toBe(yuan(100_000))
    expect(account.costCents).toBe(yuan(80_000) + yuan(10_000))
  })

  it('不给规模时就按原样算，不缩放', () => {
    const account = calculateAccount({ parameters, roles })
    expect(account.revenueCents).toBe(yuan(100_000))
  })

  it('跟着营收变的成本（平台抽成这类）按营收的比例走', () => {
    const withCut: AccountParameter[] = [
      ...parameters,
      { id: 'p4', label: '平台抽成', flow: 'cost', amountCents: yuan(5_000), driver: 'revenue' }
    ]
    const account = calculateAccount({
      parameters: withCut,
      roles,
      baseScale,
      scale: { courts: 8, area: 1000 }
    })
    // 场地翻倍 → 营收翻倍 → 抽成也翻倍。
    expect(account.revenueCents).toBe(yuan(200_000))
    expect(account.costCents).toBe(yuan(40_000) + yuan(10_000) + yuan(10_000))
  })

  it('规模类和备注类的参数不进收入也不进成本', () => {
    const extra: AccountParameter[] = [
      ...parameters,
      { id: 'p5', label: '场地数', flow: 'scale', amountCents: 4, driver: 'none' },
      { id: 'p6', label: '合同到期日', flow: 'info', amountCents: 0, driver: 'none' }
    ]
    const account = calculateAccount({ parameters: extra, roles })
    expect(account.revenueCents).toBe(yuan(100_000))
    expect(account.costCents).toBe(yuan(50_000))
  })

  it('基准规模是 0 时照原数算，不会除以零', () => {
    const account = calculateAccount({
      parameters,
      roles,
      baseScale: { courts: 0 },
      scale: { courts: 10 }
    })
    expect(Number.isFinite(account.revenueCents)).toBe(true)
    expect(account.revenueCents).toBe(yuan(100_000))
  })
})

describe('钱不够的时候', () => {
  const parameters: AccountParameter[] = [
    { id: 'p1', label: '营业收入', flow: 'revenue', amountCents: yuan(100_000), driver: 'none' },
    { id: 'p2', label: '成本', flow: 'cost', amountCents: yuan(95_000), driver: 'none' }
  ]

  it('可分配收入不够付固定分成时，按顺序付到没有为止，不透支', () => {
    const roles: AccountRole[] = [
      { id: 'a', name: '先拿的', stage: 'distribution', amountCents: yuan(4_000), priority: 10 },
      { id: 'b', name: '后拿的', stage: 'distribution', amountCents: yuan(4_000), priority: 20 }
    ]
    const account = calculateAccount({ parameters, roles })
    expect(account.lines.find((line) => line.roleId === 'a')?.amountCents).toBe(yuan(4_000))
    expect(account.lines.find((line) => line.roleId === 'b')?.amountCents).toBe(yuan(1_000))
    expect(account.distributedCents).toBe(account.distributableCents)
    expect(account.retainedCents).toBe(0)
  })

  it('只付了一部分时，那一行写明原因', () => {
    const roles: AccountRole[] = [
      { id: 'a', name: '先拿的', stage: 'distribution', amountCents: yuan(4_000), priority: 10 },
      { id: 'b', name: '后拿的', stage: 'distribution', amountCents: yuan(4_000), priority: 20 }
    ]
    const account = calculateAccount({ parameters, roles })
    expect(account.lines.find((line) => line.roleId === 'b')?.basis).toContain('不够')
  })

  it('亏损时可分配收入是负数，分配段谁都不拿，亏损留在账上', () => {
    const loss: AccountParameter[] = [
      { id: 'p1', label: '营业收入', flow: 'revenue', amountCents: yuan(100_000), driver: 'none' },
      { id: 'p2', label: '成本', flow: 'cost', amountCents: yuan(120_000), driver: 'none' }
    ]
    const roles: AccountRole[] = [
      { id: 'initiator', name: '发起方', stage: 'distribution', weight: 1, priority: 10 }
    ]
    const account = calculateAccount({ parameters: loss, roles })
    expect(account.distributableCents).toBe(yuan(-20_000))
    expect(account.distributedCents).toBe(0)
    expect(account.retainedCents).toBe(yuan(-20_000))
  })

  it('没有设分配权重时钱留在账上，并写明为什么没分', () => {
    const roles: AccountRole[] = [{ id: 'initiator', name: '发起方', stage: 'distribution', priority: 10 }]
    const account = calculateAccount({ parameters, roles })
    expect(account.lines.find((line) => line.roleId === 'initiator')?.amountCents).toBe(0)
    expect(account.retainedCents).toBe(account.distributableCents)
    expect(account.lines.find((line) => line.roleId === 'initiator')?.basis).toContain('没有设分配权重')
  })
})

describe('待补的参数不当作零（核心规则 R10）', () => {
  it('标了待补的参数，名字单独列出来提醒', () => {
    const parameters: AccountParameter[] = [
      { id: 'p1', label: '营业收入', flow: 'revenue', amountCents: yuan(100_000), driver: 'none' },
      { id: 'p2', label: '水电费', flow: 'cost', amountCents: 0, driver: 'none', pending: true }
    ]
    const account = calculateAccount({ parameters, roles: [] })
    expect(account.pendingLabels).toEqual(['水电费'])
  })

  it('没有待补的参数时列表是空的', () => {
    const account = calculateAccount({
      parameters: [
        { id: 'p1', label: '营业收入', flow: 'revenue', amountCents: yuan(100_000), driver: 'none' }
      ],
      roles: []
    })
    expect(account.pendingLabels).toEqual([])
  })
})

describe('算出来的结果是确定的', () => {
  it('同样的输入算两次，结果完全一样', () => {
    const parameters: AccountParameter[] = [
      { id: 'p1', label: '收入', flow: 'revenue', amountCents: 100_001, driver: 'none' }
    ]
    const roles: AccountRole[] = [
      { id: 'a', name: '甲', stage: 'distribution', weight: 1, priority: 10 },
      { id: 'b', name: '乙', stage: 'distribution', weight: 1, priority: 10 },
      { id: 'c', name: '丙', stage: 'distribution', weight: 1, priority: 10 }
    ]
    const first = calculateAccount({ parameters, roles })
    const second = calculateAccount({ parameters, roles })
    expect(first).toEqual(second)
    expect(first.distributedCents).toBe(100_001)
  })

  it('什么都没有时是一份空账，不报错', () => {
    const account = calculateAccount({ parameters: [], roles: [] })
    expect(account.revenueCents).toBe(0)
    expect(account.costCents).toBe(0)
    expect(account.distributableCents).toBe(0)
    expect(account.lines).toEqual([])
  })
})
