/**
 * 权限判断的测试：认证级别够不够；能不能以某个主体的身份操作。
 */
import { describe, expect, it } from 'vitest'
import {
  ACCESS_LEVEL_LABELS,
  isSubjectLevel,
  meetsLevel,
  SUBJECT_LEVELS
} from '../../src/domain/permissions/levels'
import type { AccessLevel } from '../../src/domain/permissions/levels'
import {
  canActAs,
  IDENTITY_SCOPE_LABELS,
  isIdentityScope,
  REPRESENTATION_SCOPES
} from '../../src/domain/permissions/representation'

/** 四个级别，从低到高。 */
const ALL_LEVELS: AccessLevel[] = ['visitor', 'registered', 'verified', 'onboarded']

describe('认证级别', () => {
  it('主体可以达到的级别是三个，从低到高：已注册、已实名、已开户', () => {
    expect(SUBJECT_LEVELS).toEqual(['registered', 'verified', 'onboarded'])
  })

  it('四个级别各有中文名称，互不相同', () => {
    expect(ACCESS_LEVEL_LABELS).toEqual({
      visitor: '访客',
      registered: '已注册',
      verified: '已实名',
      onboarded: '已开户'
    })
    expect(Object.keys(ACCESS_LEVEL_LABELS).sort()).toEqual([...ALL_LEVELS].sort())
  })
})

describe('meetsLevel', () => {
  it('四乘四的每一种组合：实际级别不低于要求的级别才算够', () => {
    for (const [actualIndex, actual] of ALL_LEVELS.entries()) {
      for (const [requiredIndex, required] of ALL_LEVELS.entries()) {
        expect(meetsLevel(actual, required), `${actual} 对 ${required}`).toBe(actualIndex >= requiredIndex)
      }
    }
  })

  it('和自己比总是够', () => {
    for (const level of ALL_LEVELS) {
      expect(meetsLevel(level, level), level).toBe(true)
    }
  })

  it('访客只够得着“访客”；已开户够得着全部', () => {
    expect(ALL_LEVELS.filter((required) => meetsLevel('visitor', required))).toEqual(['visitor'])
    expect(ALL_LEVELS.filter((required) => meetsLevel('onboarded', required))).toEqual(ALL_LEVELS)
  })

  it('PRE-SETTING 第 3.3 节的几条：发起项目要已实名，签约收款要已开户', () => {
    expect(meetsLevel('registered', 'verified')).toBe(false)
    expect(meetsLevel('verified', 'verified')).toBe(true)
    expect(meetsLevel('verified', 'onboarded')).toBe(false)
    expect(meetsLevel('onboarded', 'onboarded')).toBe(true)
  })
})

describe('isSubjectLevel', () => {
  it('三个主体级别是，访客和别的写法都不是', () => {
    for (const level of SUBJECT_LEVELS) {
      expect(isSubjectLevel(level), level).toBe(true)
    }
    for (const value of ['visitor', '', 'Registered', 'registered ', 'admin', 'toString', '__proto__']) {
      expect(isSubjectLevel(value), value).toBe(false)
    }
  })
})

describe('账户与主体的关系', () => {
  it('代表企业时的权限范围是两种：管理员、经办人', () => {
    expect(REPRESENTATION_SCOPES).toEqual(['admin', 'operator'])
  })

  it('三种关系各有中文名称', () => {
    expect(IDENTITY_SCOPE_LABELS).toEqual({ owner: '本人', admin: '管理员', operator: '经办人' })
  })

  it('isIdentityScope：三种关系是，别的写法都不是', () => {
    for (const scope of ['owner', 'admin', 'operator']) {
      expect(isIdentityScope(scope), scope).toBe(true)
    }
    for (const value of ['', 'Owner', 'root', 'admin ', 'constructor', '__proto__']) {
      expect(isIdentityScope(value), value).toBe(false)
    }
  })
})

describe('canActAs', () => {
  const subjects = [{ id: 'person-1' }, { id: 'company-1' }, { id: 'company-2' }]

  it('在自己可以代表的主体里：可以', () => {
    for (const subject of subjects) {
      expect(canActAs(subjects, subject.id), subject.id).toBe(true)
    }
  })

  it('不在里面：不可以', () => {
    expect(canActAs(subjects, 'company-3')).toBe(false)
    expect(canActAs(subjects, '')).toBe(false)
  })

  it('编号必须完全相同：大小写不同、多一个空格、只是开头相同，都不可以', () => {
    for (const id of ['Person-1', 'person-1 ', ' person-1', 'person-', 'person-11']) {
      expect(canActAs(subjects, id), JSON.stringify(id)).toBe(false)
    }
  })

  it('一个主体都不能代表时：什么都不可以', () => {
    expect(canActAs([], 'person-1')).toBe(false)
  })
})
