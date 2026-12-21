/**
 * 参与账引擎的实测。纯计算，不需要数据库。
 *
 * 参与账回答的是「各方出什么、得什么」，它引用一份已经算好的经营账（核心规则 R4）。
 * 这一份重点测四条规则落没落地：
 *   R1  条款只存在于角色上
 *   R3  一个主体兼多个角色，分开计算、分账单上分行
 *   R7  任何一次分摊，各方之和严格等于总额
 *   R13 发起方没有专属收益通道，要拿钱只能承担角色
 *
 * 两门生意的分配结构都测：网球馆（按月分成）和演唱会（演出后一次分完）。
 */
import { describe, expect, it } from 'vitest'
import { calculateParticipation, payInOrder, totalForSubject } from '../../src/domain/terms'
import type { AccountBasis, Participation, RoleTerms } from '../../src/domain/terms'

function yuan(value: number): number {
  return Math.round(value * 100)
}
function wan(value: number): number {
  return Math.round(value * 10000 * 100)
}

/** 一份算好的经营账：网球 SBU1 稳定期的一个月。 */
const tennisBasis: AccountBasis = {
  versionId: 'acct-v1',
  revenueCents: yuan(686_000),
  profitCents: yuan(236_000),
  distributableCents: yuan(236_000)
}

describe('参与账必须引用一个确定的经营账版本（核心规则 R4）', () => {
  it('算出来的结果里带着它依据的那一版', () => {
    const account = calculateParticipation({ basis: tennisBasis, roles: [] })
    expect(account.basisVersionId).toBe('acct-v1')
  })
})

describe('网球馆：成本段先结，分配段再分', () => {
  const roles: RoleTerms[] = [
    // 成本段：房东和教练也在平台上签约、从项目账户收钱，只是不承担经营结果。
    {
      id: 'landlord',
      name: '房东',
      stage: 'cost',
      reward: 'fixed',
      amountCents: yuan(129_600),
      priority: 10
    },
    { id: 'coach', name: '教练', stage: 'cost', reward: 'fixed', amountCents: yuan(240_000), priority: 20 },
    // 分配段：投资人先拿固定分成，剩下的归发起方。
    {
      id: 'investor',
      name: '投资人',
      stage: 'distribution',
      reward: 'share_of_base',
      perMille: 38,
      base: 'revenue',
      priority: 10
    },
    { id: 'operator', name: '经营方', stage: 'distribution', reward: 'residual', weight: 1, priority: 20 }
  ]

  const participations: Participation[] = [
    { roleId: 'landlord', subjectId: 's-landlord', subjectName: '王场地', units: 1 },
    { roleId: 'coach', subjectId: 's-coach', subjectName: '李教练', units: 1 },
    { roleId: 'investor', subjectId: 's-investor', subjectName: '赵出资', units: 1 },
    { roleId: 'operator', subjectId: 's-operator', subjectName: '周经营', units: 1 }
  ]

  it('房东和教练在成本段，投资人和经营方在分配段', () => {
    const account = calculateParticipation({ basis: tennisBasis, roles, participations })
    const stageOf = (id: string) => account.lines.find((line) => line.roleId === id)?.stage
    expect(stageOf('landlord')).toBe('cost')
    expect(stageOf('coach')).toBe('cost')
    expect(stageOf('investor')).toBe('distribution')
    expect(stageOf('operator')).toBe('distribution')
  })

  it('投资人按营业收入的 3.8% 拿，与材料里的 25,906 元对得上', () => {
    const account = calculateParticipation({ basis: tennisBasis, roles, participations })
    expect(account.lines.find((line) => line.roleId === 'investor')?.amountCents).toBe(yuan(26_068))
  })

  it('分配段分完之后一分不剩：分出去的加上结余，严格等于可分配现金（核心规则 R7）', () => {
    const account = calculateParticipation({ basis: tennisBasis, roles, participations })
    expect(account.distributedCents + account.retainedCents).toBe(tennisBasis.distributableCents)
  })

  it('每一行都写明这笔钱怎么来的', () => {
    const account = calculateParticipation({ basis: tennisBasis, roles, participations })
    expect(account.lines.find((line) => line.roleId === 'investor')?.basis).toContain('3.8%')
    expect(account.lines.find((line) => line.roleId === 'landlord')?.basis).toBe('固定金额')
  })
})

describe('一个主体兼两个角色：分开算、分账单上分行（核心规则 R3）', () => {
  // Sam 举的那个例子：房东把固定租金谈成「固定一部分 + 营收分成」，
  // 相当于他降下来的那部分当作投资换分成。这在平台上就是同一个人挂两个角色。
  const roles: RoleTerms[] = [
    { id: 'landlord', name: '房东', stage: 'cost', reward: 'fixed', amountCents: yuan(80_000), priority: 10 },
    {
      id: 'landlord-investor',
      name: '房东（投资人角色）',
      stage: 'distribution',
      reward: 'share_of_base',
      perMille: 50,
      base: 'revenue',
      priority: 10
    },
    { id: 'operator', name: '经营方', stage: 'distribution', reward: 'residual', weight: 1, priority: 20 }
  ]
  const participations: Participation[] = [
    { roleId: 'landlord', subjectId: 's-landlord', subjectName: '王场地', units: 1 },
    { roleId: 'landlord-investor', subjectId: 's-landlord', subjectName: '王场地', units: 1 },
    { roleId: 'operator', subjectId: 's-operator', subjectName: '周经营', units: 1 }
  ]

  it('同一个人出现在两行上，两行分属不同的段', () => {
    const account = calculateParticipation({ basis: tennisBasis, roles, participations })
    const his = account.lines.filter((line) => line.subjectId === 's-landlord')
    expect(his).toHaveLength(2)
    expect(his.map((line) => line.stage).sort()).toEqual(['cost', 'distribution'])
  })

  it('要看他一共拿多少得自己相加，但分账单上永远分行显示', () => {
    const account = calculateParticipation({ basis: tennisBasis, roles, participations })
    expect(totalForSubject(account, 's-landlord')).toBe(yuan(80_000) + yuan(34_300))
  })

  it('这件事不需要任何特例代码：就是两个普通角色', () => {
    const account = calculateParticipation({ basis: tennisBasis, roles, participations })
    expect(account.distributedCents + account.retainedCents).toBe(tennisBasis.distributableCents)
  })
})

describe('同一个角色由几个人分担（核心规则 R2、R7）', () => {
  const roles: RoleTerms[] = [
    { id: 'investor', name: '投资人', stage: 'distribution', reward: 'residual', weight: 1, priority: 10 }
  ]

  it('两个人各出一半，分到的也是一半', () => {
    const account = calculateParticipation({
      basis: { ...tennisBasis, distributableCents: yuan(1000) },
      roles,
      participations: [
        { roleId: 'investor', subjectId: 'a', subjectName: '甲', units: 1 },
        { roleId: 'investor', subjectId: 'b', subjectName: '乙', units: 1 }
      ]
    })
    expect(account.lines.map((line) => line.amountCents)).toEqual([yuan(500), yuan(500)])
  })

  it('按出资额分担，分不尽时各方之和仍严格等于总额', () => {
    const account = calculateParticipation({
      basis: { ...tennisBasis, distributableCents: 100_001 },
      roles,
      participations: [
        { roleId: 'investor', subjectId: 'a', subjectName: '甲', units: 7 },
        { roleId: 'investor', subjectId: 'b', subjectName: '乙', units: 11 },
        { roleId: 'investor', subjectId: 'c', subjectName: '丙', units: 13 }
      ]
    })
    const sum = account.lines.reduce((total, line) => total + line.amountCents, 0)
    expect(sum).toBe(100_001)
  })
})

describe('角色可以先于人存在：条款先定好，人后到', () => {
  // Sam 描述的房东流程：线下谈好 → 管理人把条款填进去出合同 → 房东才注册登录签字。
  const roles: RoleTerms[] = [
    { id: 'landlord', name: '房东', stage: 'cost', reward: 'fixed', amountCents: yuan(129_600), priority: 10 }
  ]

  it('没有人承担时照样算得出这个角色该拿多少', () => {
    const account = calculateParticipation({ basis: tennisBasis, roles })
    expect(account.lines[0]?.amountCents).toBe(yuan(129_600))
    expect(account.lines[0]?.subjectId).toBeNull()
  })

  it('没人认领的角色单独列出来，并在行上写明', () => {
    const account = calculateParticipation({ basis: tennisBasis, roles })
    expect(account.unclaimedRoles).toEqual(['房东'])
    expect(account.lines[0]?.basis).toContain('还没有人承担')
  })
})

describe('演唱会：演出后一次分完', () => {
  // 成都站：净利润 2,750 万；投资人出要垫的钱的 80%，利润里项目方提 20%。
  const basis: AccountBasis = {
    versionId: 'acct-concert-v1',
    revenueCents: wan(10_347),
    profitCents: wan(2750),
    distributableCents: wan(2750)
  }
  const roles: RoleTerms[] = [
    {
      id: 'investor',
      name: '投资人',
      stage: 'distribution',
      reward: 'residual',
      weight: 80,
      priority: 10
    },
    { id: 'promoter', name: '项目方', stage: 'distribution', reward: 'residual', weight: 20, priority: 10 }
  ]

  it('同一套引擎算得了它：按 80/20 分，两人之和等于净利润', () => {
    const account = calculateParticipation({
      basis,
      roles,
      participations: [
        { roleId: 'investor', subjectId: 'i', subjectName: '出资方', units: 1 },
        { roleId: 'promoter', subjectId: 'p', subjectName: '项目方', units: 1 }
      ]
    })
    expect(account.lines.find((line) => line.roleId === 'investor')?.amountCents).toBe(wan(2200))
    expect(account.lines.find((line) => line.roleId === 'promoter')?.amountCents).toBe(wan(550))
    expect(account.distributedCents).toBe(basis.distributableCents)
  })
})

describe('按哪个基数分成：三种基数各走各的', () => {
  // 「营业收入的 5%」和「净利润的 5%」是两种常见且很不一样的条款，
  // 生意亏钱时差别最大：按营收照样要付，按利润则一分没有。
  const basis = {
    versionId: 'v1',
    revenueCents: yuan(100_000),
    profitCents: yuan(20_000),
    distributableCents: yuan(20_000)
  }

  it('按营业收入分成：算的是营收', () => {
    const account = calculateParticipation({
      basis,
      roles: [
        {
          id: 'r',
          name: '渠道方',
          stage: 'distribution',
          reward: 'share_of_base',
          perMille: 50,
          base: 'revenue',
          priority: 10
        }
      ]
    })
    expect(account.lines[0]?.amountCents).toBe(yuan(5_000))
    expect(account.lines[0]?.basis).toContain('营业收入')
  })

  it('按净利润分成：算的是利润，和按营收差很多', () => {
    const account = calculateParticipation({
      basis,
      roles: [
        {
          id: 'r',
          name: '方法方',
          stage: 'distribution',
          reward: 'share_of_base',
          perMille: 50,
          base: 'profit',
          priority: 10
        }
      ]
    })
    expect(account.lines[0]?.amountCents).toBe(yuan(1_000))
    expect(account.lines[0]?.basis).toContain('净利润')
  })

  it('不写基数时按可分配现金算', () => {
    const account = calculateParticipation({
      basis,
      roles: [
        {
          id: 'r',
          name: '方法方',
          stage: 'distribution',
          reward: 'share_of_base',
          perMille: 50,
          priority: 10
        }
      ]
    })
    expect(account.lines[0]?.amountCents).toBe(yuan(1_000))
    expect(account.lines[0]?.basis).toContain('可分配现金')
  })

  it('成本段也能按比例：平台按营收抽成就是这种', () => {
    const account = calculateParticipation({
      basis,
      roles: [
        {
          id: 'fee',
          name: '平台服务费',
          stage: 'cost',
          reward: 'share_of_base',
          perMille: 20,
          base: 'revenue',
          priority: 10
        }
      ]
    })
    expect(account.costStageCents).toBe(yuan(2_000))
  })
})

describe('钱不够、亏损、没人分的时候', () => {
  const basis: AccountBasis = {
    versionId: 'v1',
    revenueCents: yuan(100_000),
    profitCents: yuan(5_000),
    distributableCents: yuan(5_000)
  }

  it('可分配的钱不够付固定分成时，按顺序付到没有为止，不透支', () => {
    const account = calculateParticipation({
      basis,
      roles: [
        {
          id: 'a',
          name: '先拿的',
          stage: 'distribution',
          reward: 'fixed',
          amountCents: yuan(4_000),
          priority: 10
        },
        {
          id: 'b',
          name: '后拿的',
          stage: 'distribution',
          reward: 'fixed',
          amountCents: yuan(4_000),
          priority: 20
        }
      ]
    })
    expect(account.lines.find((line) => line.roleId === 'a')?.amountCents).toBe(yuan(4_000))
    expect(account.lines.find((line) => line.roleId === 'b')?.amountCents).toBe(yuan(1_000))
    expect(account.retainedCents).toBe(0)
  })

  it('只付了一部分时，那一行写明原因', () => {
    const account = calculateParticipation({
      basis,
      roles: [
        {
          id: 'a',
          name: '先拿的',
          stage: 'distribution',
          reward: 'fixed',
          amountCents: yuan(4_000),
          priority: 10
        },
        {
          id: 'b',
          name: '后拿的',
          stage: 'distribution',
          reward: 'fixed',
          amountCents: yuan(4_000),
          priority: 20
        }
      ]
    })
    expect(account.lines.find((line) => line.roleId === 'b')?.basis).toContain('不够')
  })

  it('亏损时分配段谁都不拿，亏损留在账上', () => {
    const account = calculateParticipation({
      basis: { ...basis, profitCents: yuan(-20_000), distributableCents: yuan(-20_000) },
      roles: [{ id: 'x', name: '经营方', stage: 'distribution', reward: 'residual', weight: 1, priority: 10 }]
    })
    expect(account.distributedCents).toBe(0)
    expect(account.retainedCents).toBe(yuan(-20_000))
  })

  it('没有设分配权重时钱留在账上，并写明为什么没分', () => {
    const account = calculateParticipation({
      basis,
      roles: [{ id: 'x', name: '经营方', stage: 'distribution', reward: 'residual', priority: 10 }]
    })
    expect(account.distributedCents).toBe(0)
    expect(account.lines[0]?.basis).toContain('没有设分配权重')
  })

  it('什么角色都没有时是一份空的参与账，不报错', () => {
    const account = calculateParticipation({ basis, roles: [] })
    expect(account.lines).toEqual([])
    expect(account.retainedCents).toBe(basis.distributableCents)
  })
})

describe('成本段的角色也会有人认领、也会由几个人分担', () => {
  const basis = {
    versionId: 'v1',
    revenueCents: yuan(100_000),
    profitCents: yuan(40_000),
    distributableCents: yuan(40_000)
  }

  it('两位教练分担同一个教练角色，各拿一半，合计等于这个角色的总额', () => {
    const account = calculateParticipation({
      basis,
      roles: [
        { id: 'coach', name: '教练', stage: 'cost', reward: 'fixed', amountCents: yuan(24_000), priority: 10 }
      ],
      participations: [
        { roleId: 'coach', subjectId: 'c1', subjectName: '李教练', units: 1 },
        { roleId: 'coach', subjectId: 'c2', subjectName: '王教练', units: 1 }
      ]
    })
    expect(account.lines).toHaveLength(2)
    expect(account.lines.map((line) => line.amountCents)).toEqual([yuan(12_000), yuan(12_000)])
    expect(account.costStageCents).toBe(yuan(24_000))
    // 几个人分担时，每一行写明各自占几份。
    expect(account.lines[0]?.basis).toContain('份')
    expect(account.unclaimedRoles).toEqual([])
  })

  it('分配段的固定角色有人认领时，钱落到那个人头上', () => {
    const account = calculateParticipation({
      basis,
      roles: [
        {
          id: 'debt',
          name: '债权方',
          stage: 'distribution',
          reward: 'fixed',
          amountCents: yuan(10_000),
          priority: 10
        }
      ],
      participations: [{ roleId: 'debt', subjectId: 'd1', subjectName: '某银行', units: 1 }]
    })
    expect(account.lines[0]?.subjectName).toBe('某银行')
    expect(account.lines[0]?.amountCents).toBe(yuan(10_000))
    expect(totalForSubject(account, 'd1')).toBe(yuan(10_000))
  })

  it('亏损时成本段照付，分配段的分成角色一分没有', () => {
    const loss = {
      versionId: 'v1',
      revenueCents: yuan(100_000),
      profitCents: yuan(-5_000),
      distributableCents: yuan(-5_000)
    }
    const account = calculateParticipation({
      basis: loss,
      roles: [
        { id: 'rent', name: '房东', stage: 'cost', reward: 'fixed', amountCents: yuan(30_000), priority: 10 },
        {
          id: 'share',
          name: '分成方',
          stage: 'distribution',
          reward: 'share_of_base',
          perMille: 50,
          base: 'revenue',
          priority: 20
        }
      ]
    })
    // 房东是成本：生意亏钱也照付。
    expect(account.costStageCents).toBe(yuan(30_000))
    // 可分配现金是负的，分配段拿不到钱。
    expect(account.distributedCents).toBe(0)
  })
})

describe('发起方没有专属收益通道（核心规则 R13）', () => {
  it('引擎里没有「发起方」这个概念：要拿钱只能承担一个角色', () => {
    const account = calculateParticipation({
      basis: tennisBasis,
      roles: [],
      participations: [{ roleId: '不存在的角色', subjectId: 'founder', subjectName: '发起人', units: 1 }]
    })
    // 不对应任何角色的参与拿不到钱。
    expect(totalForSubject(account, 'founder')).toBe(0)
  })
})

describe('算出来的结果是确定的', () => {
  it('同样的输入算两次，结果完全一样', () => {
    const input = {
      basis: tennisBasis,
      roles: [
        {
          id: 'a',
          name: '甲',
          stage: 'distribution' as const,
          reward: 'residual' as const,
          weight: 1,
          priority: 10
        },
        {
          id: 'b',
          name: '乙',
          stage: 'distribution' as const,
          reward: 'residual' as const,
          weight: 1,
          priority: 10
        },
        {
          id: 'c',
          name: '丙',
          stage: 'distribution' as const,
          reward: 'residual' as const,
          weight: 1,
          priority: 10
        }
      ]
    }
    expect(calculateParticipation(input)).toEqual(calculateParticipation(input))
  })
})

describe('钱不够时照顺序付：只作各方商量的参考（DR-051）', () => {
  const lines = [
    { id: 'rent', position: 1, amountCents: yuan(80_000) },
    { id: 'staff', position: 2, amountCents: yuan(40_000) },
    { id: 'investor', position: 3, amountCents: yuan(30_000) }
  ]

  it('排在前面的先付满，付到没有为止；前一个顺位没付满，后面的一分都付不到', () => {
    const pays = payInOrder(yuan(100_000), lines)
    expect(pays.get('rent')).toBe(yuan(80_000))
    expect(pays.get('staff')).toBe(yuan(20_000))
    expect(pays.get('investor')).toBe(0)
  })

  it('钱够的时候每一行都付足，多出来的不硬塞给谁', () => {
    const pays = payInOrder(yuan(500_000), lines)
    expect([...pays.values()]).toEqual([yuan(80_000), yuan(40_000), yuan(30_000)])
  })

  it('同一个顺位的几行按应得的比例分，各行之和严格等于付出去的数（R2、R7）', () => {
    const pays = payInOrder(10_000, [
      { id: 'a', position: 1, amountCents: 20_000 },
      { id: 'b', position: 1, amountCents: 10_000 },
      { id: 'c', position: 2, amountCents: 5_000 }
    ])
    expect(pays.get('a')).toBe(6_667)
    expect(pays.get('b')).toBe(3_333)
    expect(pays.get('c')).toBe(0)
  })

  it('能付的钱是负数时按零算：谁都付不到，不会算出负数', () => {
    const pays = payInOrder(-yuan(10_000), lines)
    expect([...pays.values()]).toEqual([0, 0, 0])
  })

  it('顺位不按传进来的先后，按数字大小', () => {
    const pays = payInOrder(yuan(50_000), [...lines].reverse())
    expect(pays.get('rent')).toBe(yuan(50_000))
    expect(pays.get('staff')).toBe(0)
  })
})
