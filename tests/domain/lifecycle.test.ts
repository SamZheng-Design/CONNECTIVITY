/**
 * 项目生命周期的测试：阶段怎么走、各身份在各阶段能做什么。
 * 这是纯计算，不需要数据库。对应 docs/PRE-SETTING.md 第 4 节。
 */
import { describe, expect, it } from 'vitest'
import {
  allowedActions,
  canDo,
  canMoveTo,
  describeProjectState,
  entryBlockers,
  isActive,
  isFinal,
  isInsider,
  isProjectStage,
  isVisible,
  MAIN_LINE,
  nextStagesOf,
  primaryActionOf,
  PROJECT_ROLES,
  PROJECT_STAGES,
  PROJECT_STATE_LABELS,
  PROJECT_STATE_LINE,
  projectStateOf,
  STAGE_LABELS,
  STAGE_SUMMARIES,
  STAGE_WORKS,
  stageAllows,
  stageRefusal,
  stepOf
} from '../../src/domain/lifecycle'
import type {
  MainLineStage,
  ProjectStage,
  ProjectState,
  StageFacts,
  StageWork
} from '../../src/domain/lifecycle'

describe('阶段表与文档一致', () => {
  it('九个阶段，顺序与 PRE-SETTING 第 4.1 节一致', () => {
    expect([...PROJECT_STAGES]).toEqual([
      'draft',
      'forming',
      'confirming',
      'funding',
      'signing',
      'funded',
      'operating',
      'closed',
      'terminated'
    ])
  })

  it('主线是八步，不含已终止', () => {
    expect(MAIN_LINE).toHaveLength(8)
    expect(MAIN_LINE).not.toContain('terminated')
  })

  it('每个阶段都有名称、说明，名称各不相同', () => {
    const labels = PROJECT_STAGES.map((stage) => STAGE_LABELS[stage])
    expect(new Set(labels).size).toBe(PROJECT_STAGES.length)
    for (const stage of PROJECT_STAGES) {
      expect(STAGE_SUMMARIES[stage].length, stage).toBeGreaterThan(0)
    }
  })

  it('主线上第几步算得对；已终止不在主线上', () => {
    expect(stepOf('draft')).toBe(1)
    expect(stepOf('operating')).toBe(7)
    expect(stepOf('closed')).toBe(8)
    expect(stepOf('terminated')).toBeNull()
  })

  it('认得出合法的阶段', () => {
    expect(isProjectStage('forming')).toBe(true)
    expect(isProjectStage('nonsense')).toBe(false)
  })
})

describe('阶段落在平台的哪个项目状态上（DR-066）', () => {
  /** 主线八个阶段，各自落在哪个状态上。 */
  const EXPECTED: [MainLineStage, ProjectState][] = [
    ['draft', 'co_creating'],
    ['forming', 'co_creating'],
    ['confirming', 'co_creating'],
    ['funding', 'plan_ready'],
    ['signing', 'investment_confirmed'],
    ['funded', 'investment_confirmed'],
    ['operating', 'operating'],
    ['closed', 'completed']
  ]

  it('六个状态，先后是共创、方案就绪、投资参与确认、投入落地、经营、完成', () => {
    expect(PROJECT_STATE_LINE.map((state) => PROJECT_STATE_LABELS[state])).toEqual([
      '共创',
      '方案就绪',
      '投资参与确认',
      '投入落地',
      '经营',
      '完成'
    ])
  })

  it('主线八个阶段一个不落，各落在哪个状态上', () => {
    expect(EXPECTED.map(([stage]) => stage)).toEqual(MAIN_LINE)
    for (const [stage, state] of EXPECTED) {
      expect(projectStateOf(stage), stage).toBe(state)
    }
  })

  it('各方还在确认时不算方案就绪：确认阶段仍是共创，进了募资才是方案就绪', () => {
    expect(projectStateOf('confirming')).toBe('co_creating')
    expect(projectStateOf('funding')).toBe('plan_ready')
  })

  it('阶段往前走，状态不会往回退', () => {
    const positions = EXPECTED.map(([stage]) => PROJECT_STATE_LINE.indexOf(projectStateOf(stage)))
    expect(positions).toEqual([...positions].sort((a, b) => a - b))
  })

  it('没有哪个阶段停在「投入落地」上：进入运营那一步同时跨过它', () => {
    expect(EXPECTED.map(([stage]) => projectStateOf(stage))).not.toContain('inputs_landed')
    expect(PROJECT_STATE_LINE.indexOf('inputs_landed')).toBeLessThan(
      PROJECT_STATE_LINE.indexOf(projectStateOf('operating'))
    )
    expect(PROJECT_STATE_LINE.indexOf('inputs_landed')).toBeGreaterThan(
      PROJECT_STATE_LINE.indexOf(projectStateOf('funded'))
    )
  })

  it('每个状态都说得出现在是什么、下一个是什么；最后一个状态没有下一个', () => {
    expect(describeProjectState('co_creating')).toBe(
      '现在是「共创」：发起方在搭这门生意、找人、谈条件。下一个是「方案就绪」：非资金各方都确认了各自的责任。'
    )
    expect(describeProjectState('investment_confirmed')).toBe(
      '现在是「投资参与确认」：出资的人确认了金额和条件。下一个是「投入落地」：合约生效、投入全部到位。'
    )
    for (const state of PROJECT_STATE_LINE.slice(0, -1)) {
      expect(describeProjectState(state), state).toContain('下一个是「')
    }
    expect(describeProjectState('completed')).toBe('现在是「完成」：最后一期结完，账上的钱分完。')
  })
})

describe('哪些阶段算在进行中、算结束了', () => {
  it('草稿、结束、终止都不算在进行中', () => {
    expect(isActive('draft')).toBe(false)
    expect(isActive('closed')).toBe(false)
    expect(isActive('terminated')).toBe(false)
    expect(isActive('forming')).toBe(true)
    expect(isActive('operating')).toBe(true)
  })

  it('结束和终止之后不能再改动', () => {
    expect(isFinal('closed')).toBe(true)
    expect(isFinal('terminated')).toBe(true)
    expect(isFinal('operating')).toBe(false)
  })
})

describe('阶段怎么走', () => {
  it('主线一步一步往前', () => {
    expect(canMoveTo('draft', 'forming')).toBe(true)
    expect(canMoveTo('forming', 'confirming')).toBe(true)
    expect(canMoveTo('signing', 'funded')).toBe(true)
    expect(canMoveTo('funded', 'operating')).toBe(true)
    expect(canMoveTo('operating', 'closed')).toBe(true)
  })

  it('不能跳步：草稿不能直接到签约', () => {
    expect(canMoveTo('draft', 'signing')).toBe(false)
    expect(canMoveTo('forming', 'operating')).toBe(false)
  })

  it('募资可以跳过：确认之后可以直接去签约', () => {
    expect(canMoveTo('confirming', 'funding')).toBe(true)
    expect(canMoveTo('confirming', 'signing')).toBe(true)
  })

  it('可以回退：确认退回组局、募资退回确认、签约退回组局或募资、到位退回签约（第 4.3 节）', () => {
    expect(canMoveTo('confirming', 'forming')).toBe(true)
    expect(canMoveTo('funding', 'confirming')).toBe(true)
    expect(canMoveTo('signing', 'forming')).toBe(true)
    expect(canMoveTo('signing', 'funding')).toBe(true)
    expect(canMoveTo('funded', 'signing')).toBe(true)
  })

  it('没结束的项目随时可以终止；结束和终止之后哪儿也去不了', () => {
    for (const stage of MAIN_LINE) {
      expect(canMoveTo(stage, 'terminated'), stage).toBe(stage !== 'closed')
    }
    expect(canMoveTo('terminated', 'forming')).toBe(false)
    expect(canMoveTo('closed', 'operating')).toBe(false)
    expect(nextStagesOf('terminated')).toEqual([])
    expect(nextStagesOf('closed')).toEqual([])
  })

  it('能走到的阶段里一定含终止（除非已经结束）', () => {
    expect(nextStagesOf('forming')).toContain('terminated')
    expect(nextStagesOf('draft')).toContain('terminated')
  })
})

describe('草稿只有发起方看得见', () => {
  it('发起方之外的人，在草稿期什么都做不了，连摘要都看不到', () => {
    for (const role of PROJECT_ROLES) {
      const actions = allowedActions(role, 'draft', false)
      if (role === 'initiator') {
        expect(actions).toContain('view_detail')
        expect(actions).toContain('publish')
      } else {
        expect(actions, role).toEqual([])
        expect(isVisible(role, 'draft', false), role).toBe(false)
      }
    }
  })

  it('草稿就算标成公开，别人也看不到', () => {
    expect(isVisible('outsider', 'draft', true)).toBe(false)
  })
})

describe('项目外的人看得到什么（R12）', () => {
  it('公开的项目：项目外的人只看得到摘要，看不到全部内容', () => {
    const actions = allowedActions('outsider', 'forming', true)
    expect(actions).toContain('view_summary')
    expect(actions).not.toContain('view_detail')
  })

  it('仅邀请的项目：项目外的人当作没有这个项目', () => {
    expect(isVisible('outsider', 'forming', false)).toBe(false)
  })

  it('仅邀请的项目：关注过、申请过的人看得到摘要', () => {
    expect(isVisible('follower', 'forming', false)).toBe(true)
    expect(isVisible('applicant', 'forming', false)).toBe(true)
    expect(allowedActions('follower', 'forming', false)).not.toContain('view_detail')
  })

  it('成员看得到全部内容', () => {
    expect(allowedActions('member', 'forming', false)).toContain('view_detail')
    expect(allowedActions('initiator', 'forming', false)).toContain('view_detail')
  })
})

describe('谁能做什么', () => {
  it('只有发起方能邀请、审批、推进、终止', () => {
    const owner: ProjectAction[] = ['invite', 'review_application', 'advance', 'terminate']
    for (const action of owner) {
      expect(canDo('initiator', 'forming', true, action), action).toBe(true)
      expect(canDo('member', 'forming', true, action), action).toBe(false)
      expect(canDo('outsider', 'forming', true, action), action).toBe(false)
    }
  })

  it('已经在项目里的人不会再看到“申请加入”', () => {
    expect(canDo('member', 'forming', true, 'apply')).toBe(false)
    expect(canDo('initiator', 'forming', true, 'apply')).toBe(false)
    expect(canDo('outsider', 'forming', true, 'apply')).toBe(true)
    expect(canDo('follower', 'forming', true, 'apply')).toBe(true)
  })

  it('只有项目里的人能讨论', () => {
    expect(canDo('member', 'forming', true, 'discuss')).toBe(true)
    expect(canDo('follower', 'forming', true, 'discuss')).toBe(false)
  })

  it('结束和终止之后谁都只能看', () => {
    for (const stage of ['closed', 'terminated'] as ProjectStage[]) {
      for (const role of PROJECT_ROLES) {
        const actions = allowedActions(role, stage, true)
        expect(
          actions.every((action) => action.startsWith('view_')),
          `${role}/${stage}`
        ).toBe(true)
      }
    }
  })

  it('算不算项目里的人：发起方和成员算，申请中和关注不算', () => {
    expect(isInsider('initiator')).toBe(true)
    expect(isInsider('member')).toBe(true)
    expect(isInsider('applicant')).toBe(false)
    expect(isInsider('follower')).toBe(false)
    expect(isInsider('outsider')).toBe(false)
  })
})

describe('行动面板上的那一件事', () => {
  it('草稿期，发起方该做的是发布', () => {
    expect(primaryActionOf('initiator', 'draft', false)?.action).toBe('publish')
  })

  it('项目外的人，该做的是申请加入', () => {
    expect(primaryActionOf('outsider', 'forming', true)?.action).toBe('apply')
  })

  it('成员在组局期，该做的是讨论', () => {
    expect(primaryActionOf('member', 'forming', true)?.action).toBe('discuss')
  })

  it('结束之后没有待办', () => {
    expect(primaryActionOf('member', 'closed', true)).toBeNull()
    expect(primaryActionOf('initiator', 'terminated', true)).toBeNull()
  })

  it('每一件待办都写了一句说明', () => {
    for (const role of PROJECT_ROLES) {
      for (const stage of PROJECT_STAGES) {
        const primary = primaryActionOf(role, stage, true)
        if (primary !== null) {
          expect(primary.text.length, `${role}/${stage}`).toBeGreaterThan(0)
        }
      }
    }
  })
})

describe('进入每个阶段要满足什么（第 4.1 节，DR-050）', () => {
  /** 样样齐备的项目。每个用例从它出发，只改要测的那一项。 */
  const READY: StageFacts = {
    hasProposal: true,
    memberCount: 3,
    confirmedCount: 3,
    capitalRoleCount: 1,
    vacantRoleCount: 0,
    vacantNonCapitalRoleCount: 0,
    openOfferCount: 0,
    participationCount: 3,
    unsignedParticipationCount: 0,
    hasAccount: true,
    contributionCount: 3,
    unverifiedContributionCount: 0,
    settledPeriodCount: 2,
    unsettledPeriodCount: 0,
    openDebtCount: 0,
    balanceCents: 0
  }
  /** 一无所有的项目。 */
  const EMPTY: StageFacts = {
    hasProposal: false,
    memberCount: 1,
    confirmedCount: 0,
    capitalRoleCount: 0,
    vacantRoleCount: 0,
    vacantNonCapitalRoleCount: 0,
    openOfferCount: 0,
    participationCount: 0,
    unsignedParticipationCount: 0,
    hasAccount: false,
    contributionCount: 0,
    unverifiedContributionCount: 0,
    settledPeriodCount: 0,
    unsettledPeriodCount: 0,
    openDebtCount: 0,
    balanceCents: 0
  }
  const FORWARD: [ProjectStage, ProjectStage][] = [
    ['forming', 'confirming'],
    ['confirming', 'funding'],
    ['confirming', 'signing'],
    ['funding', 'signing'],
    ['signing', 'funded'],
    ['funded', 'operating'],
    ['operating', 'closed']
  ]

  it('样样齐备时，主线上每一步都进得去', () => {
    for (const [from, to] of FORWARD) {
      expect(entryBlockers(from, to, READY), `${from} → ${to}`).toEqual([])
    }
  })

  it('一无所有时，主线上每一步都进不去——没有哪一道门是敞着的', () => {
    for (const [from, to] of FORWARD) {
      expect(entryBlockers(from, to, EMPTY).length, `${from} → ${to}`).toBeGreaterThan(0)
    }
  })

  it('进入确认：要有一版方案，非资金角色都有人承担', () => {
    expect(entryBlockers('forming', 'confirming', { ...READY, hasProposal: false }).join('')).toContain(
      '还没有发布方案版本'
    )
    expect(
      entryBlockers('forming', 'confirming', { ...READY, vacantNonCapitalRoleCount: 2 }).join('')
    ).toContain('还有 2 个非资金角色没有人承担')
    // 资金角色空着不拦：出钱的人要到募资那一步才找。
    expect(entryBlockers('forming', 'confirming', { ...READY, vacantRoleCount: 1 })).toEqual([])
  })

  it('进入募资：全员确认了当前方案，非资金角色都有人；没有资金角色就不用募资', () => {
    expect(entryBlockers('confirming', 'funding', { ...READY, hasProposal: false }).join('')).toContain(
      '还没有发布方案版本'
    )
    expect(entryBlockers('confirming', 'funding', { ...READY, confirmedCount: 1 }).join('')).toContain(
      '还有 2 方没有对当前这一版方案做完'
    )
    expect(
      entryBlockers('confirming', 'funding', { ...READY, vacantNonCapitalRoleCount: 1 }).join('')
    ).toContain('还有 1 个非资金角色没有人承担')
    expect(entryBlockers('confirming', 'funding', { ...READY, capitalRoleCount: 0 }).join('')).toContain(
      '不需要募资，可以直接进入签约'
    )
  })

  it('进入签约：全员确认，每个角色都有人，要约都停了', () => {
    for (const from of ['confirming', 'funding'] as const) {
      expect(entryBlockers(from, 'signing', { ...READY, confirmedCount: 2 }).join('')).toContain(
        '还有 1 方没有对当前这一版方案做完'
      )
      expect(entryBlockers(from, 'signing', { ...READY, vacantRoleCount: 1 }).join('')).toContain(
        '还有 1 个角色没有人承担'
      )
      expect(entryBlockers(from, 'signing', { ...READY, openOfferCount: 1 }).join('')).toContain(
        '还有 1 份募资要约在接受认购'
      )
    }
    // 没有资金角色的项目跳过募资直接签约，是允许的。
    expect(entryBlockers('confirming', 'signing', { ...READY, capitalRoleCount: 0 })).toEqual([])
  })

  it('进入到位：每一行参与都签了依据当前方案的合约', () => {
    expect(
      entryBlockers('signing', 'funded', { ...READY, unsignedParticipationCount: 3 }).join('')
    ).toContain('还有 3 行参与没有签完依据当前方案的合约')
    // 一行参与都没有时，「没签的是 0」不等于「签完了」。
    expect(
      entryBlockers('signing', 'funded', {
        ...READY,
        participationCount: 0,
        unsignedParticipationCount: 0
      }).join('')
    ).toContain('没有合约可签')
  })

  it('进入运营：开了账户、列了清单、每一项都核验了', () => {
    expect(entryBlockers('funded', 'operating', { ...READY, hasAccount: false }).join('')).toContain(
      '还没有开立项目账户'
    )
    expect(entryBlockers('funded', 'operating', { ...READY, contributionCount: 0 }).join('')).toContain(
      '还没有列出各方应到位的清单'
    )
    expect(
      entryBlockers('funded', 'operating', { ...READY, unverifiedContributionCount: 4 }).join('')
    ).toContain('还有 4 项出资或交付没有核验到位')
  })

  it('进入结束：至少分完一期，而且没有开着没分完的', () => {
    expect(entryBlockers('operating', 'closed', { ...READY, settledPeriodCount: 0 }).join('')).toContain(
      '还没有完成过一期结算'
    )
    expect(entryBlockers('operating', 'closed', { ...READY, unsettledPeriodCount: 1 }).join('')).toContain(
      '还有 1 期结算没有分完'
    )
    // 记了欠款、还没补完、本人也没放弃：项目不能就这么结束（DR-051）。
    expect(entryBlockers('operating', 'closed', { ...READY, openDebtCount: 2 }).join('')).toContain(
      '还有 2 笔欠款没有补付'
    )
    // 账上还有钱：先清算，不能直接结束（DR-063）。
    expect(entryBlockers('operating', 'closed', { ...READY, balanceCents: 1 }).join('')).toContain(
      '项目账上还有钱没有分掉'
    )
  })

  it('差几样就说几样，不是只报第一样', () => {
    expect(entryBlockers('funded', 'operating', EMPTY)).toHaveLength(2)
    expect(
      entryBlockers('confirming', 'signing', {
        ...READY,
        confirmedCount: 0,
        vacantRoleCount: 1,
        openOfferCount: 1
      })
    ).toHaveLength(3)
  })

  it('往回退不设条件：那是发起方处理意外的出口（第 4.3 节）', () => {
    const BACK: [ProjectStage, ProjectStage][] = [
      ['confirming', 'forming'],
      ['funding', 'confirming'],
      ['signing', 'forming'],
      ['signing', 'funding'],
      ['funded', 'signing']
    ]
    for (const [from, to] of BACK) {
      expect(canMoveTo(from, to), `${from} → ${to} 这条路在`).toBe(true)
      expect(entryBlockers(from, to, EMPTY), `${from} → ${to}`).toEqual([])
    }
  })
})

describe('募资、合约、到位、结算各在各的阶段办（DR-050）', () => {
  const HOME: Record<StageWork, ProjectStage> = {
    funding: 'funding',
    contracts: 'signing',
    ledger: 'funded',
    settlement: 'operating'
  }

  it('每一类事只在它自己的那个阶段办得了，别的阶段一律不行', () => {
    for (const work of STAGE_WORKS) {
      for (const stage of PROJECT_STAGES) {
        expect(stageAllows(stage, work), `${stage} / ${work}`).toBe(stage === HOME[work])
      }
    }
  })

  it('办不了时说得出现在在哪个阶段、这件事要到哪个阶段', () => {
    const refusal = stageRefusal('forming', 'settlement')
    expect(refusal.title).toBe('项目现在在「组局」阶段，结算和分配要到「运营」阶段才能办。')
    expect(refusal.text).not.toBe('')
    for (const work of STAGE_WORKS) {
      expect(stageRefusal('draft', work).title).toContain(`「${STAGE_LABELS[HOME[work]]}」`)
    }
  })
})

/** 上面用到的动作类型，从模块里取，避免这里另写一份。 */
type ProjectAction = Parameters<typeof canDo>[3]
