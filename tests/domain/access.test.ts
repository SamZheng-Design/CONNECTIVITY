/**
 * 门槛的判定，以及“哪个动作需要哪个级别”的清单。对应 docs/PRE-SETTING.md 第 3.3 节的级别表。
 */
import { describe, expect, it } from 'vitest'
import { decideAccess } from '../../src/domain/permissions/access'
import type { AccessDecision } from '../../src/domain/permissions/access'
import {
  ACTION_LABELS,
  ACTION_LEVELS,
  actionsUnlockedAt,
  canPerform,
  GATED_ACTIONS,
  requiredLevelFor
} from '../../src/domain/permissions/actions'
import type { AccessLevel } from '../../src/domain/permissions/levels'

const LEVELS: AccessLevel[] = ['visitor', 'registered', 'verified', 'onboarded']

describe('decideAccess', () => {
  it('四个级别对四种要求，共十六种情况，逐一核对', () => {
    const expected: Record<AccessLevel, Record<AccessLevel, AccessDecision>> = {
      visitor: { visitor: 'allowed', registered: 'sign_in', verified: 'sign_in', onboarded: 'sign_in' },
      registered: { visitor: 'allowed', registered: 'allowed', verified: 'verify', onboarded: 'verify' },
      verified: { visitor: 'allowed', registered: 'allowed', verified: 'allowed', onboarded: 'onboard' },
      onboarded: { visitor: 'allowed', registered: 'allowed', verified: 'allowed', onboarded: 'allowed' }
    }
    for (const actual of LEVELS) {
      for (const required of LEVELS) {
        expect(decideAccess(actual, required), `${actual} → ${required}`).toBe(expected[actual][required])
      }
    }
  })

  it('级别一级一级升：已注册的人要做“已开户”才能做的事，下一步是先实名，不是直接开户', () => {
    expect(decideAccess('registered', 'onboarded')).toBe('verify')
  })

  it('没登录的人不管要做什么受限的事，下一步都是先登录', () => {
    for (const required of LEVELS.slice(1)) {
      expect(decideAccess('visitor', required), required).toBe('sign_in')
    }
  })
})

describe('动作与级别', () => {
  it('与 PRE-SETTING 第 3.3 节的级别表一致', () => {
    expect(ACTION_LEVELS).toEqual({
      'project.follow': 'registered',
      'project.discuss': 'registered',
      'plaza.post': 'registered',
      'project.create': 'verified',
      'proposal.confirm': 'verified',
      'marketplace.view_detail': 'verified',
      'funding.subscribe': 'verified',
      'rating.give': 'verified',
      'contract.sign': 'onboarded',
      'funding.pay': 'onboarded',
      'payout.receive': 'onboarded'
    })
  })

  it('每个动作都有中文名称，名称不重复', () => {
    const labels = GATED_ACTIONS.map((action) => ACTION_LABELS[action])
    expect(labels.every((label) => label.length > 0)).toBe(true)
    expect(new Set(labels).size).toBe(GATED_ACTIONS.length)
    expect(Object.keys(ACTION_LABELS).sort()).toEqual([...GATED_ACTIONS].sort())
  })

  it('requiredLevelFor 取的就是清单里的级别', () => {
    for (const action of GATED_ACTIONS) {
      expect(requiredLevelFor(action), action).toBe(ACTION_LEVELS[action])
    }
  })

  it('canPerform：够了才行，高的级别能做低级别的事', () => {
    expect(canPerform('visitor', 'project.follow')).toBe(false)
    expect(canPerform('registered', 'project.follow')).toBe(true)
    expect(canPerform('registered', 'project.create')).toBe(false)
    expect(canPerform('verified', 'project.create')).toBe(true)
    expect(canPerform('verified', 'contract.sign')).toBe(false)
    expect(canPerform('onboarded', 'contract.sign')).toBe(true)
    expect(canPerform('onboarded', 'plaza.post')).toBe(true)
  })

  it('actionsUnlockedAt：每个动作只在它要求的那一级出现一次，访客那一级没有', () => {
    expect(actionsUnlockedAt('visitor')).toEqual([])
    expect(actionsUnlockedAt('registered')).toEqual(['project.follow', 'project.discuss', 'plaza.post'])
    expect(actionsUnlockedAt('verified')).toEqual([
      'project.create',
      'proposal.confirm',
      'marketplace.view_detail',
      'funding.subscribe',
      'rating.give'
    ])
    expect(actionsUnlockedAt('onboarded')).toEqual(['contract.sign', 'funding.pay', 'payout.receive'])
    expect(LEVELS.flatMap((level) => actionsUnlockedAt(level)).sort()).toEqual([...GATED_ACTIONS].sort())
  })
})
