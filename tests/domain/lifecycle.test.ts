/**
 * 项目生命周期的测试：阶段怎么走、各身份在各阶段能做什么。
 * 这是纯计算，不需要数据库。对应 docs/PRE-SETTING.md 第 4 节。
 */
import { describe, expect, it } from 'vitest'
import {
  allowedActions,
  canDo,
  canMoveTo,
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
  STAGE_LABELS,
  STAGE_SUMMARIES,
  stepOf
} from '../../src/domain/lifecycle'
import type { ProjectStage } from '../../src/domain/lifecycle'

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

/** 上面用到的动作类型，从模块里取，避免这里另写一份。 */
type ProjectAction = Parameters<typeof canDo>[3]
