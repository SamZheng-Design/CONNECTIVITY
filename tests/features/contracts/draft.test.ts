/**
 * 合约正文的实测。纯计算，不碰数据库。
 *
 * 合约正文是整个平台里最该一字不差的东西：它是各方签字时看着的那段文字。
 * 所以这一份盯得细——金额、份数、依据哪一版，一个都不能写错或者写漏。
 *
 * 守两条：
 *   R6  经济条款取自方案版本。正文里必须写明依据第几版，以及「要改走新版本」。
 *   R3  一行参与一份合约。所以一份正文里只出现一个角色，不把同一个人的几个角色并进来。
 */
import { describe, expect, it } from 'vitest'
import { draftContract } from '../../../src/features/contracts'
import type { ProposalSnapshot } from '../../../src/features/proposal'

function yuan(value: number): number {
  return Math.round(value * 100)
}

type Line = ProposalSnapshot['lines'][number]

/** 一项由一方独占。 */
function soloLine(): Line {
  return {
    roleId: 'r-1',
    roleName: '房租',
    stageLabel: '成本段',
    rewardLabel: '固定金额',
    basis: '每期固定 8 万',
    totalCents: yuan(80_000),
    parties: [
      { subjectId: 's-1', subjectName: '建邺物业', units: 1, amountCents: yuan(80_000), equityCents: null }
    ]
  }
}

/** 一项由两方六四分。 */
function sharedLine(): Line {
  return {
    roleId: 'r-1',
    roleName: '房租',
    stageLabel: '成本段',
    rewardLabel: '固定金额',
    basis: '每期固定 8 万',
    totalCents: yuan(80_000),
    parties: [
      { subjectId: 's-1', subjectName: '房东老张', units: 6, amountCents: yuan(48_000), equityCents: null },
      { subjectId: 's-2', subjectName: '房东老李', units: 4, amountCents: yuan(32_000), equityCents: null }
    ]
  }
}

/** 分配段的一项：一方只持股，这一期不付，按持股对应 7 万。 */
function equityLine(): Line {
  return {
    roleId: 'r-2',
    roleName: '发起方',
    stageLabel: '分配段',
    rewardLabel: '股权',
    basis: '持 1 股（共 1 股）：这一期不付，归股东的钱留在项目里',
    totalCents: 0,
    parties: [
      { subjectId: 's-3', subjectName: '发起人', units: 1, amountCents: 0, equityCents: yuan(70_000) }
    ]
  }
}

describe('合约正文写清这一份是什么', () => {
  it('项目名、依据哪一版、当事方、角色，一样不少', () => {
    const line = soloLine()
    const text = draftContract({
      projectName: '建邺网球中心',
      version: 3,
      subjectName: '建邺物业',
      line,
      party: line.parties[0]!
    })
    expect(text).toContain('项目：建邺网球中心')
    expect(text).toContain('方案 v3')
    expect(text).toContain('乙方：建邺物业')
    expect(text).toContain('承担「房租」')
    expect(text).toContain('成本段')
    expect(text).toContain('固定金额')
  })

  it('一方独占时写明金额是该项全额', () => {
    const line = soloLine()
    const text = draftContract({
      projectName: '建邺网球中心',
      version: 1,
      subjectName: '建邺物业',
      line,
      party: line.parties[0]!
    })
    expect(text).toContain('独自承担')
    expect(text).toContain('¥80,000.00')
    // 独占时不该出现「份」这个说法：没有分担就谈不上份数。
    expect(text).not.toContain('份，计')
  })

  it('几方分担时写清总额、共几份、自己占几份、分到多少', () => {
    const line = sharedLine()
    const text = draftContract({
      projectName: '建邺网球中心',
      version: 1,
      subjectName: '房东老张',
      line,
      party: line.parties[0]!
    })
    // 事后看这份合约，要能看出 4.8 万是怎么算出来的。
    expect(text).toContain('本项总额 ¥80,000.00')
    expect(text).toContain('由 2 方按份数分担')
    expect(text).toContain('共 10 份')
    expect(text).toContain('乙方占 6 份')
    expect(text).toContain('¥48,000.00')
  })

  it('同一项的两方各拿到自己那一份正文，金额不串', () => {
    const line = sharedLine()
    const zhang = draftContract({
      projectName: '建邺网球中心',
      version: 1,
      subjectName: '房东老张',
      line,
      party: line.parties[0]!
    })
    const li = draftContract({
      projectName: '建邺网球中心',
      version: 1,
      subjectName: '房东老李',
      line,
      party: line.parties[1]!
    })
    expect(zhang).toContain('乙方：房东老张')
    expect(zhang).toContain('乙方占 6 份')
    expect(li).toContain('乙方：房东老李')
    expect(li).toContain('乙方占 4 份')
    expect(li).toContain('¥32,000.00')
  })
})

describe('这一项的钱怎么算，和每一期结算写的是同一句', () => {
  it('写明计算依据；不持股的一方没有「乙方持股」那一句', () => {
    const line = soloLine()
    const text = draftContract({
      projectName: '建邺网球中心',
      version: 1,
      subjectName: '建邺物业',
      line,
      party: line.parties[0]!
    })
    expect(text).toContain('计算依据：每期固定 8 万。')
    expect(text).not.toContain('乙方持股')
    expect(text).toContain('金额（乙方本项，每期应付）：¥80,000.00')
  })

  it('只持股的一方：每期应付是 0，但写明按持股对应多少、这笔钱留在项目里', () => {
    const line = equityLine()
    const text = draftContract({
      projectName: '建邺网球中心',
      version: 1,
      subjectName: '发起人',
      line,
      party: line.parties[0]!
    })
    expect(text).toContain('收益形式为股权')
    expect(text).toContain('计算依据：持 1 股（共 1 股）：这一期不付，归股东的钱留在项目里。')
    expect(text).toContain('按乙方的持股对应 ¥70,000.00')
    expect(text).toContain('留在项目里，不在当期支付')
    expect(text).toContain('金额（乙方本项，每期应付）：¥0.00')
  })
})

describe('正文把两条规矩写在纸面上', () => {
  it('R6：要改经济条款，走新方案版本，不在合约上直接改', () => {
    const line = soloLine()
    const text = draftContract({
      projectName: '建邺网球中心',
      version: 2,
      subjectName: '建邺物业',
      line,
      party: line.parties[0]!
    })
    expect(text).toContain('经济条款取自方案 v2')
    expect(text).toContain('新的方案版本')
    expect(text).toContain('不在本合约上直接改动')
  })

  it('签字是分水岭：签了之后不得单方面变更', () => {
    const line = soloLine()
    const text = draftContract({
      projectName: '建邺网球中心',
      version: 1,
      subjectName: '建邺物业',
      line,
      party: line.parties[0]!
    })
    expect(text).toContain('签署之后任何一方不得单方面变更或撤销')
    expect(text).toContain('授权')
  })
})
