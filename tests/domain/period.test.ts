/**
 * 「切换之后一期的分账单」的实测。纯计算，不需要数据库。
 *
 * 规则在 docs/PRE-SETTING.md 第 4.5 节（DR-052 到 DR-060）。这一份核对：
 *
 *   成本段的角色照旧拿经营成本；分配段的角色只按债权、收入分成、股权拿钱（DR-059）。
 *   每个股东在这一期都有一个待确认的数，但不付（DR-057、DR-060）。
 *   一行参与在一期里最多一行（R3）。
 *   说不通的时候报错，不算出一份少了人的单子。
 *
 * 期望的数都是先手算的。
 */
import { describe, expect, it } from 'vitest'
import { computeCapitalPeriod, periodBlockers, previewPeriod, splitDebtPayment } from '../../src/domain/terms'
import type {
  CapitalClasses,
  PeriodInput,
  PeriodParticipation,
  PeriodPreview,
  PeriodRole
} from '../../src/domain/terms'

/** 元换成分。 */
function yuan(value: number): number {
  return Math.round(value * 100)
}

function role(id: string, name: string, fields: Partial<PeriodRole>): PeriodRole {
  return {
    id,
    name,
    stage: 'distribution',
    reward: 'residual',
    priority: 30,
    lends: false,
    shareUnits: 0,
    equityUnits: 0,
    ...fields
  }
}

function party(id: string, roleId: string, units: number, loanCents = 0): PeriodParticipation {
  return { id: `p-${id}`, roleId, subjectId: `s-${id}`, subjectName: `主体${id}`, units, loanCents }
}

const LANDLORD = role('land', '房东', {
  stage: 'cost',
  reward: 'fixed',
  amountCents: yuan(80_000),
  priority: 10
})

/** 不设债权；收入分成全部认满时合计分可分配收入的 20%，一共 10 份。 */
const SHARE_ONLY: CapitalClasses = { debt: null, share: { perMille: 200, totalUnits: 10 } }

/**
 * 第一种结构：没有债务。
 *   房东      成本段，每期固定 8 万
 *   投资人    每一份带 1 份收入分成、1 股；甲 6 份、乙 4 份
 *   发起方    不出钱，持 10 股
 */
const PLAIN_ROLES = [
  LANDLORD,
  role('inv', '投资人', { priority: 20, shareUnits: 1, equityUnits: 1 }),
  role('spon', '发起方', { priority: 30, equityUnits: 10 })
]
const PLAIN_PARTIES = [
  party('land', 'land', 1),
  party('a', 'inv', 6),
  party('b', 'inv', 4),
  party('spon', 'spon', 1)
]

function plain(fields: Partial<PeriodInput> = {}): PeriodInput {
  return {
    periodId: 'period-1',
    sequence: 1,
    revenueCents: yuan(300_000),
    costCents: yuan(100_000),
    costArrearsCents: 0,
    debtArrearsCents: 0,
    accountCents: yuan(1_000_000),
    retainedCents: 0,
    classes: SHARE_ONLY,
    roles: PLAIN_ROLES,
    participations: PLAIN_PARTIES,
    ...fields
  }
}

/**
 * 第二种结构：三类都有。
 *   房东      成本段，每期固定 8 万
 *   出借人    借给项目 100 万，年利率 12%、按月、3 期、到期还本 → 每期利息 1 万
 *   投资人    每一份带 1 份收入分成、1 股；甲 6 份、乙 4 份。股东只有他们
 */
const THREE_CLASSES: CapitalClasses = {
  debt: { annualRateBp: 1200, periodsPerYear: 12, periods: 3, method: 'bullet' },
  share: { perMille: 200, totalUnits: 10 }
}
const FULL_ROLES = [
  LANDLORD,
  role('lend', '出借人', { priority: 20, lends: true, reward: 'fixed', amountCents: 0 }),
  role('inv', '投资人', { priority: 30, shareUnits: 1, equityUnits: 1 })
]
const FULL_PARTIES = [
  party('land', 'land', 1),
  party('lend', 'lend', 1, yuan(1_000_000)),
  party('a', 'inv', 6),
  party('b', 'inv', 4)
]

function full(fields: Partial<PeriodInput> = {}): PeriodInput {
  return {
    periodId: 'period-1',
    sequence: 1,
    revenueCents: yuan(300_000),
    costCents: yuan(100_000),
    costArrearsCents: 0,
    debtArrearsCents: 0,
    accountCents: yuan(2_000_000),
    retainedCents: 0,
    classes: THREE_CLASSES,
    roles: FULL_ROLES,
    participations: FULL_PARTIES,
    ...fields
  }
}

/** 分账单上每一行：谁、凭什么、应付多少、持股对应多少、第几顺位。 */
function brief(result: ReturnType<typeof computeCapitalPeriod>) {
  return result.lines.map((line) => [
    line.participationId,
    line.claim,
    line.amountCents,
    line.equityCents,
    line.position
  ])
}

describe('没有债务：收入分成加股东', () => {
  // 收入 30 万，成本 10 万（房东 8 万 + 付给项目外 2 万）→ 经营结余 20 万 = 可分配收入。
  // 收入分成 20% = 4 万：甲 6 份 2.4 万，乙 4 份 1.6 万。
  // 归股东 16 万，一共 20 股：甲 6 股 4.8 万，乙 4 股 3.2 万，发起方 10 股 8 万。
  const result = computeCapitalPeriod(plain())

  it('一期的几个数各是各的：经营结余、可分配收入、收入分成、归股东', () => {
    expect(result).toMatchObject({
      costStageCents: yuan(80_000),
      expenseCents: yuan(20_000),
      costCents: yuan(100_000),
      surplusCents: yuan(200_000),
      debtDueCents: 0,
      seniorCents: 0,
      distributableCents: yuan(200_000),
      shareCents: yuan(40_000),
      toEquityCents: yuan(160_000),
      retainedAfterCents: yuan(160_000),
      neededCents: yuan(100_000),
      availableCents: yuan(1_300_000),
      shortfallCents: 0
    })
  })

  it('一行参与一行：房东拿成本，投资人拿收入分成并带着持股的数，发起方只持股、这一期不付', () => {
    expect(brief(result)).toEqual([
      ['p-land', 'cost', yuan(80_000), null, 1],
      ['p-a', 'share', yuan(24_000), yuan(48_000), 3],
      ['p-b', 'share', yuan(16_000), yuan(32_000), 3],
      ['p-spon', 'equity', 0, yuan(80_000), 4]
    ])
  })

  it('每一行写得清钱是怎么来的', () => {
    expect(result.lines.map((line) => line.basis)).toEqual([
      '固定金额',
      '收入分成：全部认满时合计分可分配收入的 20%，持 6 份（共 10 份）；另持 6 股（共 20 股）',
      '收入分成：全部认满时合计分可分配收入的 20%，持 4 份（共 10 份）；另持 4 股（共 20 股）',
      '持 10 股（共 20 股）：这一期不付，归股东的钱留在项目里'
    ])
    expect(result.lines[0]).toMatchObject({
      roleId: 'land',
      roleName: '房东',
      subjectId: 's-land',
      subjectName: '主体land',
      stage: 'cost',
      principalCents: 0
    })
  })

  it('分配段的角色原来怎么拿钱一概不看：改成按营业收入分成、固定金额、分剩下的，结果一样（DR-059）', () => {
    const rewritten = computeCapitalPeriod(
      plain({
        roles: [
          LANDLORD,
          role('inv', '投资人', {
            priority: 20,
            shareUnits: 1,
            equityUnits: 1,
            reward: 'share_of_base',
            perMille: 75,
            base: 'revenue'
          }),
          role('spon', '发起方', {
            priority: 30,
            equityUnits: 10,
            reward: 'fixed',
            amountCents: yuan(999_999),
            weight: 7
          })
        ]
      })
    )
    expect(rewritten).toEqual(result)
  })

  it('收入分成没认满时只分认掉的那几份，没认掉的留给股东', () => {
    // 只有甲的 6 份：分 20 万 × 20% × 6/10 = 2.4 万。归股东 17.6 万，16 股：甲 6.6 万，发起方 11 万。
    const partly = computeCapitalPeriod(
      plain({ participations: PLAIN_PARTIES.filter((item) => item.id !== 'p-b') })
    )
    expect(partly.shareCents).toBe(yuan(24_000))
    expect(partly.toEquityCents).toBe(yuan(176_000))
    expect(brief(partly)).toEqual([
      ['p-land', 'cost', yuan(80_000), null, 1],
      ['p-a', 'share', yuan(24_000), yuan(66_000), 3],
      ['p-spon', 'equity', 0, yuan(110_000), 4]
    ])
  })
})

describe('三类都有：成本 → 债权 → 收入分成 → 股东', () => {
  it('第 1 期：先还 1 万利息，剩下的 19 万才是可分配收入', () => {
    // 经营结余 20 万 − 利息 1 万 = 19 万。收入分成 3.8 万：甲 2.28 万，乙 1.52 万。
    // 归股东 15.2 万，10 股：甲 9.12 万，乙 6.08 万。
    const result = computeCapitalPeriod(full())
    expect(result).toMatchObject({
      debtDueCents: yuan(10_000),
      seniorCents: yuan(10_000),
      distributableCents: yuan(190_000),
      shareCents: yuan(38_000),
      toEquityCents: yuan(152_000),
      retainedAfterCents: yuan(152_000),
      neededCents: yuan(110_000),
      availableCents: yuan(2_300_000),
      shortfallCents: 0
    })
    expect(brief(result)).toEqual([
      ['p-land', 'cost', yuan(80_000), null, 1],
      ['p-lend', 'debt', yuan(10_000), null, 2],
      ['p-a', 'share', yuan(22_800), yuan(91_200), 3],
      ['p-b', 'share', yuan(15_200), yuan(60_800), 3]
    ])
    expect(result.lines[1]).toMatchObject({
      principalCents: 0,
      stage: 'distribution',
      basis: '债权：年利率 12%，第 1 期（共 3 期），按期付息，到期还本'
    })
  })

  it('第 3 期到期还本：本息 101 万照付，用项目账上的钱；这一期没有可分配收入，亏的记在股东头上', () => {
    // 期初账上 230.4 万（本金 200 万 + 前两期留存 30.4 万）。
    // 经营结余 20 万 − 本息 101 万 = −81 万：收入分成是 0；归股东 −81 万，甲 −48.6 万，乙 −32.4 万。
    const result = computeCapitalPeriod(
      full({ sequence: 3, accountCents: yuan(2_304_000), retainedCents: yuan(304_000) })
    )
    expect(result).toMatchObject({
      debtDueCents: yuan(1_010_000),
      distributableCents: 0,
      shareCents: 0,
      toEquityCents: yuan(-810_000),
      retainedAfterCents: yuan(-506_000),
      neededCents: yuan(1_110_000),
      availableCents: yuan(2_604_000),
      shortfallCents: 0
    })
    expect(brief(result)).toEqual([
      ['p-land', 'cost', yuan(80_000), null, 1],
      ['p-lend', 'debt', yuan(1_010_000), null, 2],
      ['p-a', 'share', 0, yuan(-486_000), 3],
      ['p-b', 'share', 0, yuan(-324_000), 3]
    ])
    expect(result.lines[1]?.principalCents).toBe(yuan(1_000_000))
  })

  it('第 4 期还款计划已经走完：出借人不再出行，不用他确认', () => {
    // 没有债务要还了：可分配收入 20 万，收入分成 4 万，归股东 16 万。期初留存 −50.6 万，补回到 −34.6 万。
    const result = computeCapitalPeriod(
      full({ sequence: 4, accountCents: yuan(1_494_000), retainedCents: yuan(-506_000) })
    )
    expect(result.debtDueCents).toBe(0)
    expect(result.retainedAfterCents).toBe(yuan(-346_000))
    expect(brief(result)).toEqual([
      ['p-land', 'cost', yuan(80_000), null, 1],
      ['p-a', 'share', yuan(24_000), yuan(96_000), 3],
      ['p-b', 'share', yuan(16_000), yuan(64_000), 3]
    ])
  })

  it('以前欠着没付的费用、没还上的债务，同样排在收入分成之前', () => {
    // 旧欠费用 3 万 + 旧欠债务 2 万 + 本期利息 1 万 = 6 万。可分配收入 14 万，收入分成 2.8 万。
    // 归股东 = 经营结余 20 万 − 本期利息 1 万 − 收入分成 2.8 万 = 16.2 万：
    // 旧欠的 5 万在它发生的那一期已经记在股东头上了，这一期不再扣第二次。
    const result = computeCapitalPeriod(
      full({ costArrearsCents: yuan(30_000), debtArrearsCents: yuan(20_000) })
    )
    expect(result).toMatchObject({
      seniorCents: yuan(60_000),
      distributableCents: yuan(140_000),
      shareCents: yuan(28_000),
      toEquityCents: yuan(162_000),
      neededCents: yuan(160_000)
    })
    expect(brief(result).slice(2)).toEqual([
      ['p-a', 'share', yuan(16_800), yuan(97_200), 3],
      ['p-b', 'share', yuan(11_200), yuan(64_800), 3]
    ])
  })

  it('钱还没到位的出借人：本金是 0，这一期应还也是 0，但还在计划内，照样有他一行', () => {
    const result = computeCapitalPeriod(
      full({
        participations: FULL_PARTIES.map((item) => (item.id === 'p-lend' ? { ...item, loanCents: 0 } : item))
      })
    )
    expect(result.debtDueCents).toBe(0)
    expect(brief(result)[1]).toEqual(['p-lend', 'debt', 0, null, 2])
  })
})

describe('成本段的角色照旧', () => {
  it('拿管理费、同时以劳务入股：管理费照付，持股对应的数写在同一行上', () => {
    // 运营团队每期固定 3 万，持 2 股；投资人只持股，8 股。收入 10 万、成本 3 万 → 归股东 7 万。
    // 10 股：运营团队 1.4 万，投资人 5.6 万。
    const result = computeCapitalPeriod({
      periodId: 'period-1',
      sequence: 1,
      revenueCents: yuan(100_000),
      costCents: yuan(30_000),
      costArrearsCents: 0,
      debtArrearsCents: 0,
      accountCents: yuan(500_000),
      retainedCents: 0,
      classes: { debt: null, share: null },
      roles: [
        role('ops', '运营团队', {
          stage: 'cost',
          reward: 'fixed',
          amountCents: yuan(30_000),
          priority: 10,
          equityUnits: 2
        }),
        role('inv', '投资人', { equityUnits: 1 })
      ],
      participations: [party('ops', 'ops', 1), party('a', 'inv', 8)]
    })
    expect(brief(result)).toEqual([
      ['p-ops', 'cost', yuan(30_000), yuan(14_000), 1],
      ['p-a', 'equity', 0, yuan(56_000), 4]
    ])
    expect(result.lines.map((line) => line.basis)).toEqual([
      '固定金额；另持 2 股（共 10 股）',
      '持 8 股（共 10 股）：这一期不付，归股东的钱留在项目里'
    ])
    expect(result.shareCents).toBe(0)
    expect(result.toEquityCents).toBe(yuan(70_000))
  })

  it('按业务量提成、两方分担：按份数摊，各方之和等于总额', () => {
    // 教练拿营业收入的 10%：收入 20 万 → 2 万。两位教练 3 份和 1 份：1.5 万和 0.5 万。
    const result = computeCapitalPeriod({
      periodId: 'period-1',
      sequence: 1,
      revenueCents: yuan(200_000),
      costCents: yuan(20_000),
      costArrearsCents: 0,
      debtArrearsCents: 0,
      accountCents: 0,
      retainedCents: 0,
      classes: { debt: null, share: null },
      roles: [
        role('coach', '教练', {
          stage: 'cost',
          reward: 'share_of_base',
          perMille: 100,
          base: 'revenue',
          priority: 10
        }),
        role('owner', '股东', { equityUnits: 1 })
      ],
      participations: [party('c1', 'coach', 3), party('c2', 'coach', 1), party('e', 'owner', 1)]
    })
    expect(brief(result)).toEqual([
      ['p-c1', 'cost', yuan(15_000), null, 1],
      ['p-c2', 'cost', yuan(5_000), null, 1],
      ['p-e', 'equity', 0, yuan(180_000), 4]
    ])
    expect(result.lines.slice(0, 2).map((line) => line.basis)).toEqual([
      '营业收入的 10% × 3 份',
      '营业收入的 10% × 1 份'
    ])
    expect(result.expenseCents).toBe(0)
  })

  it('还没有人承担的成本角色不出行：那笔钱算在付给项目外的支出里，不凭空派给谁', () => {
    const result = computeCapitalPeriod(
      plain({
        roles: [
          ...PLAIN_ROLES,
          role('clean', '保洁', { stage: 'cost', reward: 'fixed', amountCents: yuan(5_000), priority: 5 })
        ]
      })
    )
    expect(result.lines.map((line) => line.roleName)).toEqual(['房东', '投资人', '投资人', '发起方'])
    expect(result.costStageCents).toBe(yuan(80_000))
    expect(result.expenseCents).toBe(yuan(20_000))
    // 房东仍然是第 1 顺位：顺位只在有人的角色里排。
    expect(result.lines[0]?.position).toBe(1)
  })

  it('录的成本比成本段角色拿的还少：成本照实际要付的算，不让经营结余虚高', () => {
    // 只录了 5 万，但房东就要拿 8 万：成本按 8 万算，经营结余 22 万，不是 25 万。
    const result = computeCapitalPeriod(plain({ costCents: yuan(50_000) }))
    expect(result).toMatchObject({
      costStageCents: yuan(80_000),
      expenseCents: 0,
      costCents: yuan(80_000),
      surplusCents: yuan(220_000)
    })
  })
})

describe('亏损的一期', () => {
  it('整个账户都不够付成本：说出差多少；收入分成是 0；亏的按持股记在每个股东头上', () => {
    // 账上没有钱，收入 5 万，房东要 8 万：差 3 万。归股东 −3 万，20 股：甲 −0.9 万，乙 −0.6 万，发起方 −1.5 万。
    const result = computeCapitalPeriod(
      plain({ revenueCents: yuan(50_000), costCents: yuan(80_000), accountCents: 0 })
    )
    expect(result).toMatchObject({
      surplusCents: yuan(-30_000),
      distributableCents: 0,
      shareCents: 0,
      toEquityCents: yuan(-30_000),
      neededCents: yuan(80_000),
      availableCents: yuan(50_000),
      shortfallCents: yuan(30_000)
    })
    expect(brief(result)).toEqual([
      ['p-land', 'cost', yuan(80_000), null, 1],
      ['p-a', 'share', 0, yuan(-9_000), 3],
      ['p-b', 'share', 0, yuan(-6_000), 3],
      ['p-spon', 'equity', 0, yuan(-15_000), 4]
    ])
  })

  it('账上有本金时成本照付，不算钱不够', () => {
    const result = computeCapitalPeriod(plain({ revenueCents: yuan(50_000), costCents: yuan(80_000) }))
    expect(result.shortfallCents).toBe(0)
    expect(result.retainedAfterCents).toBe(yuan(-30_000))
  })
})

describe('说不通的时候说清差什么', () => {
  it('权益结构本身说不通的那几条照样报：例如没有人持股', () => {
    expect(periodBlockers({ debt: null, share: null }, [LANDLORD], [party('land', 'land', 1)])).toEqual([
      '还没有哪个角色持股：项目的资产和剩余利益没有归属。'
    ])
  })

  it('成本段的角色不能同时是借款或者带收入分成', () => {
    const owner = role('owner', '股东', { equityUnits: 1 })
    const blockers = periodBlockers(
      THREE_CLASSES,
      [
        role('a', '甲方', { stage: 'cost', reward: 'fixed', amountCents: 1, lends: true }),
        role('b', '乙方', { stage: 'cost', reward: 'fixed', amountCents: 1, shareUnits: 1 }),
        owner
      ],
      [party('e', 'owner', 1)]
    )
    expect(blockers).toEqual([
      '「甲方」在成本段，拿的是经营成本，不能同时是借款或者带收入分成。要两样都有，分成两个角色。',
      '「乙方」在成本段，拿的是经营成本，不能同时是借款或者带收入分成。要两样都有，分成两个角色。'
    ])
  })

  it('分配段的角色一份什么权益都不带：切换之后它拿不到钱，要说出来', () => {
    const blockers = periodBlockers(
      { debt: null, share: null },
      [role('old', '老投资人', { reward: 'residual', weight: 1 }), role('owner', '股东', { equityUnits: 1 })],
      [party('e', 'owner', 1)]
    )
    expect(blockers).toEqual([
      '「老投资人」在分配段，但一份不带任何投资权益。分配段的角色只按债权、收入分成、股权拿钱，现在这样它拿不到钱。'
    ])
  })

  it('收入分成认掉的份数比总份数多', () => {
    const blockers = periodBlockers(SHARE_ONLY, PLAIN_ROLES, [...PLAIN_PARTIES, party('c', 'inv', 1)])
    expect(blockers).toEqual([
      '收入分成已经认掉 11 份，比总份数 10 份多。把总份数调大，或者减少各角色带的份数。'
    ])
  })

  it('持股的角色还没有人承担', () => {
    const blockers = periodBlockers(SHARE_ONLY, PLAIN_ROLES, [party('land', 'land', 1)])
    expect(blockers).toEqual(['持股的角色还没有人承担：本期归股东的结果没有人对应，也没有人确认。'])
  })

  it('结构说得通时一条都没有', () => {
    expect(periodBlockers(SHARE_ONLY, PLAIN_ROLES, PLAIN_PARTIES)).toEqual([])
    expect(periodBlockers(THREE_CLASSES, FULL_ROLES, FULL_PARTIES)).toEqual([])
  })

  it('说不通时算不了：直接报出第一条原因，不算出一份少了人的单子', () => {
    expect(() => computeCapitalPeriod(plain({ participations: [party('land', 'land', 1)] }))).toThrow(
      '持股的角色还没有人承担'
    )
    expect(() => computeCapitalPeriod(plain({ sequence: 0 }))).toThrow('期数必须是从 1 开始的整数')
    expect(() => computeCapitalPeriod(plain({ sequence: 1.5 }))).toThrow('期数必须是从 1 开始的整数')
    // 有一行参与指向了项目里没有的角色。
    expect(() =>
      computeCapitalPeriod(plain({ participations: [...PLAIN_PARTIES, party('ghost', 'nobody', 1)] }))
    ).toThrow('有一行参与指向了不存在的角色')
  })
})

describe('随便什么数，几条关系都成立', () => {
  /** 固定种子的伪随机数，每次跑出来的是同一批。 */
  function generator(seed: number): (max: number) => number {
    let state = seed
    return (max) => {
      state = (state * 1_103_515_245 + 12_345) % 2_147_483_648
      return state % (max + 1)
    }
  }

  it('两千组：各行之和对得上合计；收入分成不超过可分配收入；该付的钱不因为取整多出一分', () => {
    const next = generator(20_261_222)
    for (let round = 0; round < 2000; round += 1) {
      const accountCents = next(300_000_000)
      const input = full({
        sequence: 1 + next(4),
        revenueCents: next(50_000_000),
        costCents: next(40_000_000),
        costArrearsCents: next(3_000_000),
        debtArrearsCents: next(3_000_000),
        accountCents,
        retainedCents: accountCents - next(accountCents),
        classes: {
          debt: {
            annualRateBp: next(3000),
            periodsPerYear: 12,
            periods: 1 + next(3),
            method: 'equal_principal'
          },
          share: { perMille: next(1000), totalUnits: 10 + next(5) }
        },
        participations: [
          party('land', 'land', 1),
          party('lend1', 'lend', 1, next(90_000_000)),
          party('lend2', 'lend', 2, next(90_000_000)),
          party('a', 'inv', 1 + next(5)),
          party('b', 'inv', 1 + next(3))
        ]
      })
      const result = computeCapitalPeriod(input)
      const sum = (pick: (line: (typeof result.lines)[number]) => number): number =>
        result.lines.reduce((total, line) => total + pick(line), 0)

      expect(sum((line) => line.equityCents ?? 0)).toBe(result.toEquityCents)
      expect(sum((line) => (line.claim === 'share' ? line.amountCents : 0))).toBe(result.shareCents)
      expect(sum((line) => (line.claim === 'debt' ? line.amountCents : 0))).toBe(result.debtDueCents)
      expect(sum((line) => (line.claim === 'cost' ? line.amountCents : 0))).toBe(result.costStageCents)
      expect(result.costStageCents + result.expenseCents).toBe(result.costCents)
      expect(result.shareCents).toBeLessThanOrEqual(result.distributableCents)
      // 这一期的收入只有四个去处：成本、本期应还的债务、收入分成、归股东。
      expect(result.costCents + result.debtDueCents + result.shareCents + result.toEquityCents).toBe(
        input.revenueCents
      )
      for (const line of result.lines) {
        expect(line.amountCents).toBeGreaterThanOrEqual(0)
        expect(line.principalCents).toBeLessThanOrEqual(line.amountCents)
      }
      // 钱不够付的那一期一定没有收入分成。
      if (result.shortfallCents > 0) {
        expect(result.shareCents).toBe(0)
      }
    }
  })
})

describe('试算和结算是同一段算法（DR-061）', () => {
  /** 试算要的东西：一版经营账的收入和成本、条款、谁承担了哪个角色。 */
  function preview(
    fields: Partial<Parameters<typeof previewPeriod>[0]> = {},
    parties: readonly PeriodParticipation[] = PLAIN_PARTIES
  ): PeriodPreview {
    return previewPeriod({
      versionId: 'v-1',
      revenueCents: yuan(300_000),
      costCents: yuan(100_000),
      classes: SHARE_ONLY,
      roles: PLAIN_ROLES,
      // 试算时钱还没到：认购的金额就是到时候要打进来的本金。
      participations: parties.map(({ roleId, subjectId, subjectName, units, loanCents }) => ({
        roleId,
        subjectId,
        subjectName,
        units,
        pledgedCents: loanCents
      })),
      ...fields
    })
  }

  /** 试算的每一行：哪个角色、谁、凭什么、这一期付多少、持股对应多少。 */
  function rows(result: PeriodPreview) {
    return result.lines.map((line) => [
      line.roleId,
      line.subjectId,
      line.claim,
      line.amountCents,
      line.equityCents
    ])
  }

  it('人都到齐时，每一行的数和结算算出来的一分不差', () => {
    // 经营结余 20 万。收入分成 4 万：甲 2.4 万，乙 1.6 万。归股东 16 万，20 股：甲 4.8 万，乙 3.2 万，发起方 8 万。
    const result = preview()
    expect(rows(result)).toEqual([
      ['land', 's-land', 'cost', yuan(80_000), null],
      ['inv', 's-a', 'share', yuan(24_000), yuan(48_000)],
      ['inv', 's-b', 'share', yuan(16_000), yuan(32_000)],
      ['spon', 's-spon', 'equity', 0, yuan(80_000)]
    ])
    const settled = computeCapitalPeriod(plain())
    expect(result.lines.map((line) => [line.amountCents, line.equityCents, line.basis])).toEqual(
      settled.lines.map((line) => [line.amountCents, line.equityCents, line.basis])
    )
    expect(result).toMatchObject({
      basisVersionId: 'v-1',
      unclaimedRoles: [],
      costStageCents: yuan(80_000),
      distributedCents: yuan(40_000),
      blockers: [],
      capital: {
        distributableCents: settled.distributableCents,
        shareCents: settled.shareCents,
        toEquityCents: settled.toEquityCents
      }
    })
  })

  it('人还没到：成本角色的钱照条款算；分配段各有一行、付的数是 0；合计照认满算', () => {
    const result = preview({}, [])
    expect(rows(result)).toEqual([
      ['land', null, 'cost', yuan(80_000), null],
      ['inv', null, 'share', 0, null],
      ['spon', null, 'equity', 0, null]
    ])
    expect(result.lines.map((line) => line.basis.endsWith('（还没有人承担）'))).toEqual([true, true, true])
    expect(result.lines[1]?.basis).toBe(
      '每一份带 1 份收入分成、1 股；收入分成全部认满时合计分可分配收入的 20%，共 10 份（还没有人承担）'
    )
    expect(result.lines[2]?.basis).toBe('每一份带 10 股（还没有人承担）')
    expect(result).toMatchObject({
      unclaimedRoles: ['房东', '投资人', '发起方'],
      costStageCents: yuan(80_000),
      distributedCents: 0,
      blockers: [],
      capital: { distributableCents: yuan(200_000), shareCents: yuan(40_000), toEquityCents: yuan(160_000) }
    })
  })

  it('收入分成只认了一部分：各行照已经认掉的算，合计那一栏照认满算', () => {
    // 只有甲的 6 份：分 2.4 万。归股东 17.6 万，16 股：甲 6.6 万，发起方 11 万。认满时是 4 万和 16 万。
    const result = preview(
      {},
      PLAIN_PARTIES.filter((item) => item.id !== 'p-b')
    )
    expect(rows(result)).toEqual([
      ['land', 's-land', 'cost', yuan(80_000), null],
      ['inv', 's-a', 'share', yuan(24_000), yuan(66_000)],
      ['spon', 's-spon', 'equity', 0, yuan(110_000)]
    ])
    expect(result.distributedCents).toBe(yuan(24_000))
    expect(result.capital).toEqual({
      distributableCents: yuan(200_000),
      shareCents: yuan(40_000),
      toEquityCents: yuan(160_000)
    })
  })

  it('借款的角色：本金照认购的金额算，利息照填的年利率算，数和结算第 1 期一分不差', () => {
    // 认购 100 万，年利率 12%、按月：第 1 期利息 1 万。经营结余 20 万 − 1 万 = 可分配收入 19 万。
    // 收入分成 3.8 万：甲 2.28 万，乙 1.52 万。归股东 15.2 万，10 股：甲 9.12 万，乙 6.08 万。
    const result = preview({ classes: THREE_CLASSES, roles: FULL_ROLES }, FULL_PARTIES)
    expect(rows(result)).toEqual([
      ['land', 's-land', 'cost', yuan(80_000), null],
      ['lend', 's-lend', 'debt', yuan(10_000), null],
      ['inv', 's-a', 'share', yuan(22_800), yuan(91_200)],
      ['inv', 's-b', 'share', yuan(15_200), yuan(60_800)]
    ])
    const settled = computeCapitalPeriod(full())
    expect(result.lines.map((line) => [line.amountCents, line.equityCents])).toEqual(
      settled.lines.map((line) => [line.amountCents, line.equityCents])
    )
    expect(result.lines[1]?.basis).toBe(
      '债权：年利率 12%，第 1 期（共 3 期），按期付息，到期还本。本金照认购的金额算，结算时以实际到位的为准；以后各期照还款计划'
    )
    expect(result.distributedCents).toBe(yuan(48_000))
    expect(result.capital).toEqual({
      distributableCents: yuan(190_000),
      shareCents: yuan(38_000),
      toEquityCents: yuan(152_000)
    })
  })

  it('年利率填 0：借款那一行这一期是 0，可分配收入一分不少', () => {
    const interestFree: CapitalClasses = {
      debt: { annualRateBp: 0, periodsPerYear: 12, periods: 3, method: 'bullet' },
      share: THREE_CLASSES.share
    }
    const result = preview({ classes: interestFree, roles: FULL_ROLES }, FULL_PARTIES)
    expect(rows(result)[1]).toEqual(['lend', 's-lend', 'debt', 0, null])
    expect(result.capital).toEqual({
      distributableCents: yuan(200_000),
      shareCents: yuan(40_000),
      toEquityCents: yuan(160_000)
    })
  })

  it('出借人还没认购、或者还没到：本金是 0，本息也是 0，写的还是同一句条款', () => {
    const unpaid = preview(
      { classes: THREE_CLASSES, roles: FULL_ROLES },
      FULL_PARTIES.map((item) => ({ ...item, loanCents: 0 }))
    )
    expect(rows(unpaid)[1]).toEqual(['lend', 's-lend', 'debt', 0, null])
    expect(unpaid.capital?.distributableCents).toBe(yuan(200_000))

    const empty = preview({ classes: THREE_CLASSES, roles: FULL_ROLES }, [])
    expect(empty.lines[1]).toMatchObject({
      claim: 'debt',
      subjectId: null,
      amountCents: 0,
      basis: '借款：年利率 12%，分 3 期，按期付息，到期还本（还没有人承担）'
    })
  })

  it('投资权益没填齐：和结算报的是同一张单子；只算成本段，分配段不硬算，合计不给', () => {
    const roles = [LANDLORD, role('inv', '投资人', { priority: 20 }), PLAIN_ROLES[2] as PeriodRole]
    const result = preview({ roles })
    expect(result.blockers).toEqual(periodBlockers(SHARE_ONLY, roles, PLAIN_PARTIES))
    expect(result.blockers).toHaveLength(1)
    expect(rows(result)).toEqual([
      ['land', 's-land', 'cost', yuan(80_000), null],
      ['inv', 's-a', null, 0, null],
      ['inv', 's-b', null, 0, null],
      ['spon', 's-spon', null, 0, null]
    ])
    expect(result.lines[1]?.basis).toBe('投资权益还没有填齐，这一项算不了')
    expect(result).toMatchObject({ costStageCents: yuan(80_000), distributedCents: 0, capital: null })
  })

  it('持股的角色还没有人承担：结算算不了，试算照样算得出来', () => {
    const parties = PLAIN_PARTIES.filter((item) => item.roleId === 'land')
    expect(periodBlockers(SHARE_ONLY, PLAIN_ROLES, parties)).toHaveLength(1)
    expect(preview({}, parties).blockers).toEqual([])
  })
})

describe('付给债权人的一笔钱里，利息和本金各多少：先还利息', () => {
  const due = { interestCents: yuan(10_000), principalCents: yuan(100_000) }

  it('一次付足：利息和本金各是应还的数', () => {
    expect(splitDebtPayment({ ...due, paidBeforeCents: 0, payCents: yuan(110_000) })).toEqual({
      interestCents: yuan(10_000),
      principalCents: yuan(100_000)
    })
  })

  it('只付了一部分、还不够利息：全算利息', () => {
    expect(splitDebtPayment({ ...due, paidBeforeCents: 0, payCents: yuan(6_000) })).toEqual({
      interestCents: yuan(6_000),
      principalCents: 0
    })
  })

  it('付的钱够利息、不够全部本金：利息付清，其余算本金', () => {
    expect(splitDebtPayment({ ...due, paidBeforeCents: 0, payCents: yuan(50_000) })).toEqual({
      interestCents: yuan(10_000),
      principalCents: yuan(40_000)
    })
  })

  it('以后补付的时候接着上一次：之前付过 0.6 万，这次补 0.9 万——0.4 万是利息，0.5 万是本金', () => {
    expect(splitDebtPayment({ ...due, paidBeforeCents: yuan(6_000), payCents: yuan(9_000) })).toEqual({
      interestCents: yuan(4_000),
      principalCents: yuan(5_000)
    })
    // 利息早就付清了，后面补的都是本金。
    expect(splitDebtPayment({ ...due, paidBeforeCents: yuan(50_000), payCents: yuan(60_000) })).toEqual({
      interestCents: 0,
      principalCents: yuan(60_000)
    })
  })

  it('分几次付，利息之和、本金之和都等于应还的数', () => {
    const payments = [yuan(3_000), yuan(20_000), yuan(87_000)]
    let paid = 0
    let interest = 0
    let principal = 0
    for (const payCents of payments) {
      const part = splitDebtPayment({ ...due, paidBeforeCents: paid, payCents })
      interest += part.interestCents
      principal += part.principalCents
      paid += payCents
    }
    expect([interest, principal]).toEqual([yuan(10_000), yuan(100_000)])
  })

  it('付的比应还的多、或者给了负数和小数：报错', () => {
    expect(() => splitDebtPayment({ ...due, paidBeforeCents: 0, payCents: yuan(110_001) })).toThrow(
      '付的钱不能比这一期应还的本息多'
    )
    expect(() =>
      splitDebtPayment({ ...due, paidBeforeCents: yuan(100_000), payCents: yuan(20_000) })
    ).toThrow('付的钱不能比这一期应还的本息多')
    expect(() => splitDebtPayment({ ...due, paidBeforeCents: 0, payCents: -1 })).toThrow(
      '这一次付的必须是不小于零的整数分'
    )
    expect(() => splitDebtPayment({ ...due, paidBeforeCents: 0.5, payCents: 1 })).toThrow(
      '已经付的必须是不小于零的整数分'
    )
  })
})
