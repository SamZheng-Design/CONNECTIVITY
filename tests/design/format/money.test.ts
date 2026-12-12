/**
 * 金额文字格式的测试。金额显示错一位就是事故，所以边界逐个测。
 */
import { describe, expect, it } from 'vitest'
import { formatMoney, formatMoneyParts } from '../../../src/design/format/money'

describe('完整写法', () => {
  it('带千位分隔，固定两位小数', () => {
    expect(formatMoney(1234567)).toBe('¥12,345.67')
    expect(formatMoney(100)).toBe('¥1.00')
    expect(formatMoney(5)).toBe('¥0.05')
    expect(formatMoney(99999999999)).toBe('¥999,999,999.99')
  })

  it('零写成 ¥0.00，不带正负号', () => {
    expect(formatMoney(0)).toBe('¥0.00')
    expect(formatMoney(0, { signed: true })).toBe('¥0.00')
    expect(formatMoney(-0)).toBe('¥0.00')
  })

  it('负数的负号在货币符号前面', () => {
    expect(formatMoney(-50)).toBe('-¥0.50')
    expect(formatMoney(-1234567)).toBe('-¥12,345.67')
  })

  it('要求带号时，正数带加号', () => {
    expect(formatMoney(158335, { signed: true })).toBe('+¥1,583.35')
    expect(formatMoney(-158335, { signed: true })).toBe('-¥1,583.35')
  })
})

describe('紧凑写法', () => {
  it('不足一万元时与完整写法相同', () => {
    expect(formatMoney(999900, { compact: true })).toBe('¥9,999.00')
    expect(formatMoney(999999, { compact: true })).toBe('¥9,999.99')
  })

  it('一万元及以上写成“万”，最多两位小数，末尾的零去掉', () => {
    expect(formatMoney(1_000_000, { compact: true })).toBe('¥1 万')
    expect(formatMoney(1_500_000, { compact: true })).toBe('¥1.5 万')
    expect(formatMoney(500_000_000, { compact: true })).toBe('¥500 万')
    expect(formatMoney(123_456_700, { compact: true })).toBe('¥123.46 万')
    expect(formatMoney(123_454_900, { compact: true })).toBe('¥123.45 万')
    expect(formatMoney(1_234_500_000, { compact: true })).toBe('¥1,234.5 万')
  })

  it('一亿元及以上写成“亿”', () => {
    expect(formatMoney(10_000_000_000, { compact: true })).toBe('¥1 亿')
    expect(formatMoney(12_345_678_900, { compact: true })).toBe('¥1.23 亿')
    expect(formatMoney(123_456_789_000_000, { compact: true })).toBe('¥12,345.68 亿')
  })

  it('四舍五入后正好进到一亿时写成“1 亿”，而不是“10,000 万”', () => {
    expect(formatMoney(9_999_994_999, { compact: true })).toBe('¥9,999.99 万')
    expect(formatMoney(9_999_995_000, { compact: true })).toBe('¥1 亿')
  })

  it('负数和带号的写法同样适用', () => {
    expect(formatMoney(-500_000_000, { compact: true })).toBe('-¥500 万')
    expect(formatMoney(500_000_000, { compact: true, signed: true })).toBe('+¥500 万')
  })
})

describe('拆成各部分', () => {
  it('完整写法：小数部分带小数点，没有单位', () => {
    expect(formatMoneyParts(-1234567)).toEqual({
      sign: '-',
      symbol: '¥',
      integer: '12,345',
      fraction: '.67',
      unit: ''
    })
  })

  it('紧凑写法：整万时没有小数部分', () => {
    expect(formatMoneyParts(500_000_000, { compact: true })).toEqual({
      sign: '',
      symbol: '¥',
      integer: '500',
      fraction: '',
      unit: '万'
    })
  })
})

describe('拒绝不可靠的输入', () => {
  it('不是整数“分”时报错，而不是悄悄取整', () => {
    expect(() => formatMoney(1.5)).toThrow(RangeError)
    expect(() => formatMoney(0.1 + 0.2)).toThrow('金额必须是以分为单位的整数')
  })

  it('不是数、无穷大、超出可精确表示的范围时报错', () => {
    expect(() => formatMoney(Number.NaN)).toThrow(RangeError)
    expect(() => formatMoney(Number.POSITIVE_INFINITY)).toThrow(RangeError)
    expect(() => formatMoney(2 ** 53)).toThrow(RangeError)
  })
})
