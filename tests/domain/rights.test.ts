/**
 * 「一个角色的一份带着哪几种权益」的实测。纯计算，不需要数据库。
 *
 * 规则在 docs/PRE-SETTING.md 第 4.5 节（DR-054、DR-055）。这一份核对：
 *
 *   三类权益是可选的：只有股东、收入分成加股东、三类都有，都说得通。
 *   一份投资可以同时带收入分成和股权——既是股东，又另有一份收入分成。
 *   不出钱也可以持股。
 *   同类同权：条款挂在项目上，角色只说带几份。
 *   债权这一版不和别的合在一份里；至少要有一个角色持股。
 *
 * 期望的数都是先手算的。
 */
import { describe, expect, it } from 'vitest'
import {
  capitalHoldings,
  debtDue,
  declareDividend,
  rightsBlockers,
  seatLabel,
  settleCapitalPeriod
} from '../../src/domain/terms'
import type { CapitalClasses, DebtTerms, RightsParticipation, RoleRights } from '../../src/domain/terms'

/** 万元换成分。 */
function wan(value: number): number {
  return Math.round(value * 10000 * 100)
}

function role(roleName: string, rights: Partial<RoleRights> = {}): RoleRights {
  return { roleId: roleName, roleName, lends: false, shareUnits: 0, equityUnits: 0, ...rights }
}

const DEBT: DebtTerms = { annualRateBp: 800, periodsPerYear: 12, periods: 3, method: 'bullet' }
const NO_CLASSES: CapitalClasses = { debt: null, share: null }

describe('既是股东、又有收入分成：一份投资带两种权益', () => {
  // 投资人每一份带 1 份收入分成和 1 股，一共 44 份；发起方不出钱，持 56 股。
  // 收入分成全部认满时合计分可分配收入的 20%。
  const classes: CapitalClasses = { debt: null, share: { perMille: 200, totalUnits: 44 } }
  const roles = [
    role('场地方'),
    role('投资人', { shareUnits: 1, equityUnits: 1 }),
    role('发起方', { equityUnits: 56 })
  ]
  const participations: RightsParticipation[] = [
    { id: 'landlord', roleId: '场地方', units: 1, paidCents: 0 },
    { id: 'small', roleId: '投资人', units: 14, paidCents: wan(14) },
    { id: 'big', roleId: '投资人', units: 30, paidCents: wan(30) },
    { id: 'owner', roleId: '发起方', units: 1, paidCents: 0 }
  ]

  it('这个结构说得通', () => {
    expect(rightsBlockers(classes, roles)).toEqual([])
  })

  it('两个投资人同时出现在收入分成和股权两类里；发起方只在股权里；拿成本的场地方哪一类都不在', () => {
    expect(capitalHoldings(classes, roles, participations)).toEqual({
      lenders: [],
      share: {
        perMille: 200,
        totalUnits: 44,
        holders: [
          { id: 'small', units: 14 },
          { id: 'big', units: 30 }
        ]
      },
      equity: [
        { id: 'small', units: 14 },
        { id: 'big', units: 30 },
        { id: 'owner', units: 56 }
      ]
    })
  })

  it('接上引擎算一期：收入 100 万、成本 60 万。先分 8 万收入分成，剩 32 万归股东；拿出来分红时按 14:30:56', () => {
    const holdings = capitalHoldings(classes, roles, participations)
    const result = settleCapitalPeriod({
      revenueCents: wan(100),
      costCents: wan(60),
      costArrearsCents: 0,
      debtDueCents: 0,
      debtArrearsCents: 0,
      accountCents: wan(44),
      retainedCents: 0,
      share: holdings.share
    })
    expect(result.distributableCents).toBe(wan(40))
    // 8 万按 14:30 分：25,454.55 元和 54,545.45 元。
    expect(result.shareLines).toEqual([
      { id: 'small', amountCents: 2_545_455 },
      { id: 'big', amountCents: 5_454_545 }
    ])
    // 剩下的 32 万归股东，留在项目里，这一期不分红（DR-057）。
    expect(result.toEquityCents).toBe(wan(32))
    expect(result.retainedAfterCents).toBe(wan(32))
    // 股东决定全部分掉：32 万的 14%、30%、56%。
    const dividend = declareDividend({
      retainedCents: result.retainedAfterCents,
      amountCents: result.dividendableCents,
      equity: holdings.equity
    })
    expect(dividend.lines).toEqual([
      { id: 'small', amountCents: wan(4.48) },
      { id: 'big', amountCents: wan(9.6) },
      { id: 'owner', amountCents: wan(17.92) }
    ])
    expect(dividend.retainedAfterCents).toBe(0)
    // 收入分成加分红正好是可分配收入，一分不多一分不少（R7）。
    expect(result.shareCents + wan(32)).toBe(wan(40))
  })
})

describe('三类是可选的', () => {
  it('只有股东的项目：没有债权也没有收入分成的条款，照样说得通', () => {
    const roles = [role('房东'), role('合伙人', { equityUnits: 1 })]
    expect(rightsBlockers(NO_CLASSES, roles)).toEqual([])
    expect(
      capitalHoldings(NO_CLASSES, roles, [{ id: 'p', roleId: '合伙人', units: 3, paidCents: wan(30) }])
    ).toEqual({ lenders: [], share: null, equity: [{ id: 'p', units: 3 }] })
  })

  it('三类都有：出借人、买收入分成的、股东各是各的', () => {
    const classes: CapitalClasses = { debt: DEBT, share: { perMille: 150, totalUnits: 10 } }
    const roles = [
      role('出借人', { lends: true }),
      role('分成投资人', { shareUnits: 1 }),
      role('股东', { equityUnits: 1 })
    ]
    expect(rightsBlockers(classes, roles)).toEqual([])
    expect(
      capitalHoldings(classes, roles, [
        { id: 'l1', roleId: '出借人', units: 60, paidCents: wan(60) },
        { id: 'l2', roleId: '出借人', units: 40, paidCents: wan(40) },
        { id: 's1', roleId: '分成投资人', units: 4, paidCents: wan(20) },
        { id: 'e1', roleId: '股东', units: 7, paidCents: wan(70) }
      ])
    ).toEqual({
      lenders: [
        { id: 'l1', principalCents: wan(60) },
        { id: 'l2', principalCents: wan(40) }
      ],
      // 10 份里只认了 4 份：引擎只分 4 份对应的比例。
      share: { perMille: 150, totalUnits: 10, holders: [{ id: 's1', units: 4 }] },
      equity: [{ id: 'e1', units: 7 }]
    })
  })

  it('定了收入分成的条款、但还没有人认：名单是空的，不是没有这一类', () => {
    const classes: CapitalClasses = { debt: null, share: { perMille: 100, totalUnits: 5 } }
    const roles = [role('分成投资人', { shareUnits: 1 }), role('股东', { equityUnits: 1 })]
    expect(capitalHoldings(classes, roles, []).share).toEqual({ perMille: 100, totalUnits: 5, holders: [] })
  })
})

describe('债权：同一份条款，各人按自己的本金算', () => {
  const lenders = [
    { id: 'l1', principalCents: wan(60) },
    { id: 'l2', principalCents: wan(40) }
  ]

  it('前两期只付息：60 万每期 4000 元，40 万每期 2666.66 元', () => {
    const expected = [
      { id: 'l1', interestCents: 400_000, principalCents: 0 },
      { id: 'l2', interestCents: 266_666, principalCents: 0 }
    ]
    expect(debtDue(DEBT, lenders, 1)).toEqual(expected)
    expect(debtDue(DEBT, lenders, 2)).toEqual(expected)
  })

  it('最后一期连本带息', () => {
    expect(debtDue(DEBT, lenders, 3)).toEqual([
      { id: 'l1', interestCents: 400_000, principalCents: wan(60) },
      { id: 'l2', interestCents: 266_666, principalCents: wan(40) }
    ])
  })

  it('还完之后的期不再有应还的', () => {
    expect(debtDue(DEBT, lenders, 4)).toEqual([
      { id: 'l1', interestCents: 0, principalCents: 0 },
      { id: 'l2', interestCents: 0, principalCents: 0 }
    ])
  })

  it('没有债权人就没有应还的', () => {
    expect(debtDue(DEBT, [], 1)).toEqual([])
  })
})

describe('一个角色的一份带着什么、照什么条款：各处说的是同一句', () => {
  const classes: CapitalClasses = { debt: DEBT, share: { perMille: 100, totalUnits: 10 } }

  it('借款：写出利率、期数、还法；条款还没定时只说它是借款', () => {
    const lender = { lends: true, shareUnits: 0, equityUnits: 0 }
    expect(seatLabel(classes, lender)).toBe('借款：年利率 8%，分 3 期，按期付息，到期还本')
    expect(seatLabel(NO_CLASSES, lender)).toBe('借款：照债权的条款还本付息')
  })

  it('带收入分成：写出认满时合计分多少、共几份；条款还没定时只说带着什么', () => {
    const both = { lends: false, shareUnits: 1, equityUnits: 2 }
    expect(seatLabel(classes, both)).toBe(
      '每一份带 1 份收入分成、2 股；收入分成全部认满时合计分可分配收入的 10%，共 10 份'
    )
    expect(seatLabel(NO_CLASSES, both)).toBe('每一份带 1 份收入分成、2 股')
  })

  it('只持股、什么都不带', () => {
    expect(seatLabel(classes, { lends: false, shareUnits: 0, equityUnits: 3 })).toBe('每一份带 3 股')
    expect(seatLabel(classes, { lends: false, shareUnits: 0, equityUnits: 0 })).toBe('不带投资权益')
  })
})

describe('说不通的结构，逐条说清差什么', () => {
  const owner = role('股东', { equityUnits: 1 })

  it('角色是债权，项目却没有定债权的条款', () => {
    expect(rightsBlockers(NO_CLASSES, [role('出借人', { lends: true }), owner])).toEqual([
      '「出借人」是债权，但项目还没有定债权的条款（利率、期数、还法）。'
    ])
  })

  it('这一版债权不和收入分成、股权合在同一份投资里', () => {
    const classes: CapitalClasses = { debt: DEBT, share: { perMille: 100, totalUnits: 10 } }
    for (const mixed of [{ shareUnits: 1 }, { equityUnits: 1 }]) {
      expect(rightsBlockers(classes, [role('夹层', { lends: true, ...mixed }), owner])).toEqual([
        '「夹层」是债权，这一版债权不和收入分成、股权合在同一份投资里。'
      ])
    }
  })

  it('角色带收入分成，项目却没有定收入分成的条款', () => {
    expect(rightsBlockers(NO_CLASSES, [role('分成投资人', { shareUnits: 1 }), owner])).toEqual([
      '「分成投资人」带收入分成，但项目还没有定收入分成的条款（合计比例、总份数）。'
    ])
  })

  it('一个股东都没有：资产和剩余利益没有归属', () => {
    const classes: CapitalClasses = { debt: DEBT, share: null }
    expect(rightsBlockers(classes, [role('出借人', { lends: true }), role('房东')])).toEqual([
      '还没有哪个角色持股：项目的资产和剩余利益没有归属。'
    ])
    expect(rightsBlockers(NO_CLASSES, [])).toEqual(['还没有哪个角色持股：项目的资产和剩余利益没有归属。'])
  })

  it('权益和条款对不上时，不算出一份少了人的名单，直接报错', () => {
    expect(() => capitalHoldings(NO_CLASSES, [role('分成投资人', { shareUnits: 1 }), owner], [])).toThrow(
      '「分成投资人」带收入分成，但项目还没有定收入分成的条款'
    )
  })

  it('一行参与指向了不存在的角色', () => {
    expect(() =>
      capitalHoldings(NO_CLASSES, [owner], [{ id: 'p', roleId: '没有这个角色', units: 1, paidCents: 0 }])
    ).toThrow('有一行参与指向了不存在的角色')
  })

  it('份数必须是不小于零的整数', () => {
    expect(() => rightsBlockers(NO_CLASSES, [role('股东', { equityUnits: 1.5 })])).toThrow(
      '每一份带的股数必须是不小于零的整数'
    )
    expect(() => rightsBlockers(NO_CLASSES, [role('股东', { shareUnits: -1 })])).toThrow(
      '每一份带的收入分成份数必须是不小于零的整数'
    )
  })
})
