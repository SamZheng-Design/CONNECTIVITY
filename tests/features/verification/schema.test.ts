/**
 * 认证功能的入参结构：姓名、居民身份证号码、统一社会信用代码、审核意见；以及示例号码、取值名称、提示、网址。
 *
 * 两种号码的校验位按国家标准算。这里用几个已知格式正确的号码核对算法本身，再反过来用算法核对示例号码。
 */
import { describe, expect, it } from 'vitest'
import {
  DOCUMENT_LABELS,
  isProviderOutcome,
  isRequestKind,
  isRequestStatus,
  PROVIDER_OUTCOME_LABELS,
  PROVIDER_OUTCOMES,
  REQUEST_KIND_LABELS,
  REQUEST_KINDS,
  REQUEST_STATUS_LABELS,
  REQUEST_STATUS_SHAPES,
  REQUEST_STATUSES
} from '../../../src/features/verification/labels'
import { resolveVerifyNotice } from '../../../src/features/verification/notices'
import { VERIFY_PATHS } from '../../../src/features/verification/paths'
import { sampleCreditCode, sampleIdNumber } from '../../../src/features/verification/samples'
import {
  creditCodeCheckChar,
  creditCodeSchema,
  idNumberCheckChar,
  idNumberSchema,
  legalNameSchema,
  maskIdNumber,
  optionalNoteSchema,
  representativeNameSchema,
  reviewNoteSchema,
  VERIFICATION_WINDOW_LIMIT,
  VERIFICATION_WINDOW_SECONDS
} from '../../../src/features/verification/schema'
import { parseField } from '../../../src/platform/forms'

/** 格式正确的身份证号码：前 17 位加上算出来的校验位。 */
function idNumber(body: string): string {
  return `${body}${idNumberCheckChar(body)}`
}

function ok(result: ReturnType<typeof parseField>): string | null {
  return result.ok ? result.value : null
}

function message(result: ReturnType<typeof parseField>): string | null {
  return result.ok ? null : result.message
}

describe('居民身份证号码', () => {
  it('校验位的算法：已知格式正确的号码', () => {
    expect(idNumberCheckChar('11010519491231002')).toBe('X')
    expect(ok(parseField(idNumberSchema, '11010519491231002X'))).toBe('11010519491231002X')
  })

  it('空格去掉，末位的 x 统一成大写', () => {
    expect(ok(parseField(idNumberSchema, ' 110105 19491231 002x '))).toBe('11010519491231002X')
  })

  it('位数不对、含别的字符：说明要 18 位', () => {
    for (const input of [
      '',
      '1101051949123100',
      '11010519491231002XX',
      '11010519491231002A',
      'X1010519491231002X'
    ]) {
      expect(message(parseField(idNumberSchema, input)), input).toBe('请填写 18 位居民身份证号码。')
    }
  })

  it('校验位不对：说明可能抄错了', () => {
    for (const input of ['110105194912310021', '110105194912310020', '11010519491231012X']) {
      expect(message(parseField(idNumberSchema, input)), input).toBe(
        '身份证号码的校验位不对，请核对有没有抄错。'
      )
    }
  })

  it('出生日期不存在或者早于 1900 年：即使校验位对也不收', () => {
    for (const body of ['11010519491331002', '11010519900230002', '11010519910229002', '11010518991231002']) {
      expect(message(parseField(idNumberSchema, idNumber(body))), body).toBe(
        '身份证号码里的出生日期不对，请核对。'
      )
    }
  })

  it('闰年的 2 月 29 日是存在的', () => {
    expect(ok(parseField(idNumberSchema, idNumber('11010520000229002')))).not.toBeNull()
  })

  it('打码：留前 6 位和后 4 位，中间的出生日期遮住，长度不变', () => {
    expect(maskIdNumber('11010519491231002X')).toBe('110105********002X')
    expect(maskIdNumber('11010519491231002X')).toHaveLength(18)
    expect(maskIdNumber('11010519491231002X')).not.toContain('1949')
  })
})

describe('统一社会信用代码', () => {
  const VALID = ['91350100M000100Y43', '91110108551385082Q', '91440300708461136T']

  it('校验位的算法：已知格式正确的代码', () => {
    for (const code of VALID) {
      expect(creditCodeCheckChar(code.slice(0, 17)), code).toBe(code.charAt(17))
      expect(ok(parseField(creditCodeSchema, code)), code).toBe(code)
    }
  })

  it('空格去掉，字母统一成大写', () => {
    expect(ok(parseField(creditCodeSchema, ' 91350100m000100y43 '))).toBe('91350100M000100Y43')
  })

  it('位数不对，或者含有不会出现的字母 I、O、S、V、Z：说明要 18 位', () => {
    for (const input of [
      '',
      '91350100M000100Y4',
      '91350100M000100Y433',
      '9135010OM000100Y43',
      '91350100I000100Y43'
    ]) {
      expect(message(parseField(creditCodeSchema, input)), input).toBe('请填写 18 位统一社会信用代码。')
    }
  })

  it('校验位不对：说明可能抄错了', () => {
    for (const input of ['91350100M000100Y44', '91350100M000100Y34', '911100001000013428']) {
      expect(message(parseField(creditCodeSchema, input)), input).toBe(
        '统一社会信用代码的校验位不对，请核对有没有抄错。'
      )
    }
  })
})

describe('姓名', () => {
  it('收下常见的写法：汉字、间隔号、外文字母；连续的空白压成一个空格', () => {
    expect(ok(parseField(legalNameSchema, '张三'))).toBe('张三')
    expect(ok(parseField(legalNameSchema, '  欧阳   娜娜 '))).toBe('欧阳 娜娜')
    expect(ok(parseField(legalNameSchema, '阿卜杜拉·买买提'))).toBe('阿卜杜拉·买买提')
    expect(ok(parseField(legalNameSchema, 'Zhang San'))).toBe('Zhang San')
  })

  it('太短、太长', () => {
    expect(message(parseField(legalNameSchema, '张'))).toBe('姓名至少 2 个字。')
    expect(message(parseField(legalNameSchema, '   '))).toBe('姓名至少 2 个字。')
    expect(message(parseField(legalNameSchema, '张'.repeat(31)))).toBe('姓名最多 30 个字。')
  })

  it('数字、标点、页面代码都不收', () => {
    for (const input of ['张三3', '张三!', '<b>张三</b>', '张三; DROP TABLE', '张_三']) {
      expect(message(parseField(legalNameSchema, input)), input).toBe('姓名只能包含文字和间隔号。')
    }
  })

  it('法定代表人姓名用同样的规则，提示里写明是哪一项', () => {
    expect(ok(parseField(representativeNameSchema, '李四'))).toBe('李四')
    expect(message(parseField(representativeNameSchema, '李'))).toBe('法定代表人姓名至少 2 个字。')
    expect(message(parseField(representativeNameSchema, '李四4'))).toBe(
      '法定代表人姓名只能包含文字和间隔号。'
    )
  })
})

describe('审核意见', () => {
  it('驳回的原因必须写，至少 2 个字，最多 200 个字', () => {
    expect(ok(parseField(reviewNoteSchema, ' 姓名与证件  不符 '))).toBe('姓名与证件 不符')
    expect(message(parseField(reviewNoteSchema, ''))).toBe('请写明驳回的原因，至少 2 个字。')
    expect(message(parseField(reviewNoteSchema, ' 否 '))).toBe('请写明驳回的原因，至少 2 个字。')
    expect(message(parseField(reviewNoteSchema, '字'.repeat(201)))).toBe('原因最多 200 个字。')
    expect(ok(parseField(reviewNoteSchema, '字'.repeat(200)))).toHaveLength(200)
  })

  it('通过的备注可以不写，写的话最多 200 个字', () => {
    expect(ok(parseField(optionalNoteSchema, ''))).toBe('')
    expect(ok(parseField(optionalNoteSchema, '   '))).toBe('')
    expect(ok(parseField(optionalNoteSchema, ' 资料齐全 '))).toBe('资料齐全')
    expect(message(parseField(optionalNoteSchema, '字'.repeat(201)))).toBe('备注最多 200 个字。')
  })
})

describe('提交次数的限度', () => {
  it('同一个身份一天最多提交 5 次', () => {
    expect(VERIFICATION_WINDOW_SECONDS).toBe(24 * 60 * 60)
    expect(VERIFICATION_WINDOW_LIMIT).toBe(5)
  })
})

describe('示例号码', () => {
  it('编出来的身份证号码都过得了核对，出生年份在 1960 到 1999 之间，每次不同', () => {
    const samples = Array.from({ length: 60 }, () => sampleIdNumber())
    for (const sample of samples) {
      expect(ok(parseField(idNumberSchema, sample)), sample).toBe(sample)
      const year = Number(sample.slice(6, 10))
      expect(year, sample).toBeGreaterThanOrEqual(1960)
      expect(year, sample).toBeLessThanOrEqual(1999)
    }
    expect(new Set(samples).size).toBeGreaterThan(50)
  })

  it('编出来的统一社会信用代码都过得了核对，每次不同', () => {
    const samples = Array.from({ length: 60 }, () => sampleCreditCode())
    for (const sample of samples) {
      expect(ok(parseField(creditCodeSchema, sample)), sample).toBe(sample)
    }
    expect(new Set(samples).size).toBeGreaterThan(50)
  })
})

describe('取值与名称', () => {
  it('每种取值都有中文名称', () => {
    expect(Object.keys(REQUEST_KIND_LABELS)).toEqual([...REQUEST_KINDS])
    expect(Object.keys(REQUEST_STATUS_LABELS)).toEqual([...REQUEST_STATUSES])
    expect(Object.keys(REQUEST_STATUS_SHAPES)).toEqual([...REQUEST_STATUSES])
    expect(Object.keys(PROVIDER_OUTCOME_LABELS)).toEqual([...PROVIDER_OUTCOMES])
    expect(Object.keys(DOCUMENT_LABELS)).toEqual([...REQUEST_KINDS])
  })

  it('状态的图形：待审核半实心，已通过实心，已驳回是叉', () => {
    expect(REQUEST_STATUS_SHAPES).toEqual({ pending: 'half', approved: 'solid', rejected: 'cross' })
  })

  it('把数据库里读出的文字收窄成取值：不认识的一律不收', () => {
    expect(isRequestKind('person')).toBe(true)
    expect(isRequestKind('Person')).toBe(false)
    expect(isRequestStatus('approved')).toBe(true)
    expect(isRequestStatus('done')).toBe(false)
    expect(isProviderOutcome('unavailable')).toBe(true)
    expect(isProviderOutcome('')).toBe(false)
  })
})

describe('提示与网址', () => {
  it('只认表里有的名字', () => {
    expect(resolveVerifyNotice('submitted')?.title).toBe('认证申请已提交。')
    expect(resolveVerifyNotice('operator_added')?.title).toBe('经办人已授权。')
    expect(resolveVerifyNotice('operator_removed')?.title).toBe('经办人已撤销。')
    for (const key of [undefined, '', 'approved', 'constructor', '<script>']) {
      expect(resolveVerifyNotice(key), String(key)).toBeNull()
    }
  })

  it('本功能的网址', () => {
    expect(VERIFY_PATHS).toEqual({
      verify: '/verify',
      person: '/verify/person',
      company: '/verify/company',
      operators: '/verify/operators',
      operatorRevoke: '/verify/operators/revoke',
      onboard: '/verify/onboard'
    })
  })
})
