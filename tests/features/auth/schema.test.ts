/**
 * 账户功能入参核对的测试：手机号、验证码、编号、企业名称、称呼。
 */
import { describe, expect, it } from 'vitest'
import type { z } from 'zod'
import {
  companyNameSchema,
  idSchema,
  LOGIN_CODE_LENGTH,
  LOGIN_CODE_MAX_ATTEMPTS,
  LOGIN_CODE_TTL_SECONDS,
  LOGIN_CODE_WINDOW_LIMIT,
  LOGIN_CODE_WINDOW_SECONDS,
  loginCodeSchema,
  maskPhone,
  parseField,
  personNameSchema,
  phoneSchema,
  SESSION_TTL_SECONDS
} from '../../../src/features/auth/schema'

/** 合规时取出整理后的值；不合规时返回 null。 */
function valueOf(schema: z.ZodType<string, string>, input: string): string | null {
  const result = parseField(schema, input)
  return result.ok ? result.value : null
}

/** 不合规时取出给用户看的原因；合规时返回 null。 */
function messageOf(schema: z.ZodType<string, string>, input: string): string | null {
  const result = parseField(schema, input)
  return result.ok ? null : result.message
}

describe('写死的限度', () => {
  it('验证码 6 位、10 分钟有效、最多试 5 次；同一手机号 10 分钟最多请求 5 次；登录保持 30 天', () => {
    expect(LOGIN_CODE_LENGTH).toBe(6)
    expect(LOGIN_CODE_TTL_SECONDS).toBe(600)
    expect(LOGIN_CODE_MAX_ATTEMPTS).toBe(5)
    expect(LOGIN_CODE_WINDOW_SECONDS).toBe(600)
    expect(LOGIN_CODE_WINDOW_LIMIT).toBe(5)
    expect(SESSION_TTL_SECONDS).toBe(2_592_000)
  })
})

describe('手机号', () => {
  it('11 位中国大陆手机号：第二位是 3 到 9', () => {
    for (const phone of ['13800000000', '14700000000', '15912345678', '16600000000', '19999999999']) {
      expect(valueOf(phoneSchema, phone), phone).toBe(phone)
    }
  })

  it('空格、连字符、开头的 +86 或 86 都去掉，整理成同一种写法', () => {
    for (const input of [
      '138 0000 0000',
      '138-0000-0000',
      ' 13800000000 ',
      '+8613800000000',
      '+86 138 0000 0000',
      '+86-138-0000-0000',
      '8613800000000',
      '86 138 0000 0000',
      '138\t0000\n0000'
    ]) {
      expect(valueOf(phoneSchema, input), JSON.stringify(input)).toBe('13800000000')
    }
  })

  it('位数不对、第二位不对、带别的字符的都不合规', () => {
    for (const input of [
      '',
      '   ',
      '1380000000',
      '138000000000',
      '12800000000',
      '10000000000',
      '23800000000',
      '1380000000a',
      '138.0000.0000',
      '１３８００００００００',
      '+8513800000000',
      '86138000000001',
      '+86',
      '0013800000000'
    ]) {
      expect(messageOf(phoneSchema, input), JSON.stringify(input)).toBe('请填写 11 位中国大陆手机号。')
    }
  })

  it('86 开头的 11 位号码本身不是合法的手机号，不会被误当成带了区号', () => {
    expect(valueOf(phoneSchema, '86138000000')).toBeNull()
  })
})

describe('验证码', () => {
  it('6 位数字，可以以 0 开头；中间和两头的空白去掉', () => {
    expect(valueOf(loginCodeSchema, '123456')).toBe('123456')
    expect(valueOf(loginCodeSchema, '000000')).toBe('000000')
    expect(valueOf(loginCodeSchema, ' 123 456 ')).toBe('123456')
    expect(valueOf(loginCodeSchema, '12\t34\n56')).toBe('123456')
  })

  it('位数不对、不是数字的都不合规', () => {
    for (const input of ['', '12345', '1234567', 'abcdef', '12345a', '12-34-56', '１２３４５６', '-12345']) {
      expect(messageOf(loginCodeSchema, input), JSON.stringify(input)).toBe('验证码是 6 位数字。')
    }
  })
})

describe('编号', () => {
  it('标准写法的编号合规', () => {
    expect(valueOf(idSchema, '3f2504e0-4f89-41d3-9a0c-0305e82c3301')).toBe(
      '3f2504e0-4f89-41d3-9a0c-0305e82c3301'
    )
    expect(valueOf(idSchema, crypto.randomUUID())).not.toBeNull()
  })

  it('大写、缺段、多字符、带空白、夹带 SQL 的都不合规', () => {
    for (const input of [
      '',
      '3F2504E0-4F89-41D3-9A0C-0305E82C3301',
      '3f2504e0-4f89-41d3-9a0c',
      '3f2504e04f8941d39a0c0305e82c3301',
      ' 3f2504e0-4f89-41d3-9a0c-0305e82c3301',
      '3f2504e0-4f89-41d3-9a0c-0305e82c3301 ',
      '3f2504e0-4f89-41d3-9a0c-0305e82c3301\n',
      "3f2504e0-4f89-41d3-9a0c-0305e82c3301' OR '1'='1",
      'g f2504e0-4f89-41d3-9a0c-0305e82c3301'
    ]) {
      expect(messageOf(idSchema, input), JSON.stringify(input)).toBe('编号的格式不对。')
    }
  })
})

describe('企业名称', () => {
  it('2 到 60 个字；首尾的空白去掉，中间连续的空白压成一个空格', () => {
    expect(valueOf(companyNameSchema, '甲乙')).toBe('甲乙')
    expect(valueOf(companyNameSchema, '  某某科技有限公司  ')).toBe('某某科技有限公司')
    expect(valueOf(companyNameSchema, 'Acme   Trading\t\nCo.')).toBe('Acme Trading Co.')
    expect(valueOf(companyNameSchema, '甲'.repeat(60))).toBe('甲'.repeat(60))
  })

  it('太短：不足 2 个字，或者整理之后不足 2 个字', () => {
    for (const input of ['', '甲', '   ', ' 甲 ', '\t\n']) {
      expect(messageOf(companyNameSchema, input), JSON.stringify(input)).toBe('企业名称至少 2 个字。')
    }
  })

  it('太长：超过 60 个字', () => {
    expect(messageOf(companyNameSchema, '甲'.repeat(61))).toBe('企业名称最多 60 个字。')
  })

  it('长度按整理之后算：两头的空白不占名额', () => {
    expect(valueOf(companyNameSchema, `   ${'甲'.repeat(60)}   `)).toBe('甲'.repeat(60))
  })
})

describe('称呼', () => {
  it('1 到 30 个字，同样整理空白', () => {
    expect(valueOf(personNameSchema, '甲')).toBe('甲')
    expect(valueOf(personNameSchema, '  张  三  ')).toBe('张 三')
    expect(valueOf(personNameSchema, '甲'.repeat(30))).toBe('甲'.repeat(30))
  })

  it('空的、只有空白的不合规；超过 30 个字不合规', () => {
    expect(messageOf(personNameSchema, '')).toBe('请填写称呼。')
    expect(messageOf(personNameSchema, '   ')).toBe('请填写称呼。')
    expect(messageOf(personNameSchema, '甲'.repeat(31))).toBe('称呼最多 30 个字。')
  })
})

describe('parseField', () => {
  it('合规：给出整理后的值', () => {
    expect(parseField(phoneSchema, '138 0000 0000')).toEqual({ ok: true, value: '13800000000' })
  })

  it('不合规：给出写给用户看的原因', () => {
    expect(parseField(phoneSchema, 'abc')).toEqual({ ok: false, message: '请填写 11 位中国大陆手机号。' })
  })

  it('结构没有给出原因时，用一句通用的话，而不是空白', () => {
    const silent = {
      safeParse: () => ({ success: false, error: { issues: [] } })
    } as unknown as z.ZodType<string, string>
    expect(parseField(silent, '随便什么')).toEqual({ ok: false, message: '填写的内容不合规。' })
  })
})

describe('maskPhone', () => {
  it('只留前三位和后四位', () => {
    expect(maskPhone('13800001234')).toBe('138****1234')
    expect(maskPhone('19912345678')).toBe('199****5678')
  })

  it('打码之后中间四位不再出现', () => {
    expect(maskPhone('13856781234')).not.toContain('5678')
    expect(maskPhone('13856781234')).toHaveLength(11)
  })
})
