/**
 * 时间文字格式的测试。
 *
 * 数据库里存 UTC，页面上一律显示北京时间。换算错一小时，用户看到的截止时间就是错的。
 */
import { describe, expect, it } from 'vitest'
import { formatDateTime } from '../../../src/design/format/datetime'

describe('formatDateTime', () => {
  it('把存储格式的时间写成北京时间，精确到分钟', () => {
    expect(formatDateTime('2026-12-12T13:30:00.000Z')).toBe('2026-12-12 21:30')
    expect(formatDateTime('2026-06-01T00:00:00.000Z')).toBe('2026-06-01 08:00')
  })

  it('换算后跨到第二天、跨月、跨年都对', () => {
    expect(formatDateTime('2026-12-12T16:00:00.000Z')).toBe('2026-12-13 00:00')
    expect(formatDateTime('2026-12-12T15:59:59.999Z')).toBe('2026-12-12 23:59')
    expect(formatDateTime('2026-11-30T20:15:00.000Z')).toBe('2026-12-01 04:15')
    expect(formatDateTime('2026-12-31T16:05:00.000Z')).toBe('2027-01-01 00:05')
  })

  it('闰年的二月二十九日', () => {
    expect(formatDateTime('2028-02-28T16:00:00.000Z')).toBe('2028-02-29 00:00')
    expect(formatDateTime('2028-02-29T16:00:00.000Z')).toBe('2028-03-01 00:00')
    expect(formatDateTime('2027-02-28T16:00:00.000Z')).toBe('2027-03-01 00:00')
  })

  it('月、日、时、分不足两位的补零', () => {
    expect(formatDateTime('2026-01-02T01:04:00.000Z')).toBe('2026-01-02 09:04')
    expect(formatDateTime('2026-03-04T16:05:00.000Z')).toBe('2026-03-05 00:05')
  })

  it('秒和毫秒不显示，也不四舍五入到下一分钟', () => {
    expect(formatDateTime('2026-12-12T13:30:59.999Z')).toBe('2026-12-12 21:30')
  })

  it('北京时间没有夏令时：夏天和冬天都是加 8 小时', () => {
    expect(formatDateTime('2026-01-15T04:00:00.000Z')).toBe('2026-01-15 12:00')
    expect(formatDateTime('2026-07-15T04:00:00.000Z')).toBe('2026-07-15 12:00')
  })

  it('带时区写法的时间按它表示的那一刻换算', () => {
    expect(formatDateTime('2026-12-12T21:30:00+08:00')).toBe('2026-12-12 21:30')
    expect(formatDateTime('2026-12-12T08:30:00-05:00')).toBe('2026-12-12 21:30')
  })

  it('结果与运行环境的时区无关', () => {
    const original = process.env.TZ
    try {
      for (const zone of ['America/New_York', 'Asia/Tokyo', 'UTC', 'Pacific/Kiritimati']) {
        process.env.TZ = zone
        expect(formatDateTime('2026-12-31T16:05:00.000Z'), zone).toBe('2027-01-01 00:05')
      }
    } finally {
      if (original === undefined) {
        delete process.env.TZ
      } else {
        process.env.TZ = original
      }
    }
  })

  it('不是合法的时间时报错，而不是显示一个可能不对的时间', () => {
    for (const value of ['', 'not-a-date', '2026-13-40T00:00:00.000Z', 'undefined']) {
      expect(() => formatDateTime(value), value).toThrow(RangeError)
    }
    expect(() => formatDateTime('昨天')).toThrow('不是合法的时间：昨天')
  })
})
