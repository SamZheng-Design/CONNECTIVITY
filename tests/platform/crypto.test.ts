/**
 * 随机数、摘要、时间存储格式的测试。
 */
import { createHash } from 'node:crypto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { newId, randomDigits, randomToken, sha256Hex } from '../../src/platform/crypto'
import { addSeconds, toIso } from '../../src/platform/time'

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

afterEach(() => {
  vi.restoreAllMocks()
})

describe('newId', () => {
  it('是标准写法的编号，一千个里没有重复', () => {
    const ids = Array.from({ length: 1000 }, () => newId())
    expect(ids.every((id) => UUID_PATTERN.test(id))).toBe(true)
    expect(new Set(ids).size).toBe(ids.length)
  })
})

describe('randomToken', () => {
  it('32 个随机字节，写成 43 个可以直接放进网址和 Cookie 的字符', () => {
    const token = randomToken()
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/)
  })

  it('一千个里没有重复', () => {
    const tokens = Array.from({ length: 1000 }, () => randomToken())
    expect(new Set(tokens).size).toBe(tokens.length)
  })

  it('字节到文字的换算是对的：全 0 和全 255 各有固定的写法，不含 + / =', () => {
    const spy = vi.spyOn(crypto, 'getRandomValues')
    spy.mockImplementationOnce((array) => {
      ;(array as Uint8Array).fill(0)
      return array
    })
    expect(randomToken()).toBe('A'.repeat(43))
    spy.mockImplementationOnce((array) => {
      ;(array as Uint8Array).fill(255)
      return array
    })
    expect(randomToken()).toBe(`${'_'.repeat(42)}8`)
  })
})

describe('randomDigits', () => {
  it('位数正好，全是数字', () => {
    for (const length of [1, 6, 9, 40]) {
      const digits = randomDigits(length)
      expect(digits, String(length)).toMatch(new RegExp(`^\\d{${length}}$`))
    }
  })

  it('可以以 0 开头：验证码是一串数字，不是一个数', () => {
    const spy = vi.spyOn(crypto, 'getRandomValues')
    spy.mockImplementationOnce((array) => {
      ;(array as Uint8Array).set([0, 10, 20, 31, 42, 53])
      return array
    })
    expect(randomDigits(6)).toBe('000123')
  })

  it('不小于 250 的字节被丢掉重取，所以每个数字出现的机会相等', () => {
    const spy = vi.spyOn(crypto, 'getRandomValues')
    spy.mockImplementationOnce((array) => {
      ;(array as Uint8Array).set([255, 250, 251])
      return array
    })
    spy.mockImplementationOnce((array) => {
      ;(array as Uint8Array).set([13, 249, 20])
      return array
    })
    expect(randomDigits(3)).toBe('390')
    expect(spy).toHaveBeenCalledTimes(2)
  })

  it('一轮里凑够了就停，多出来的字节不用', () => {
    const spy = vi.spyOn(crypto, 'getRandomValues')
    spy.mockImplementationOnce((array) => {
      ;(array as Uint8Array).set([251, 7])
      return array
    })
    spy.mockImplementationOnce((array) => {
      ;(array as Uint8Array).set([8, 9])
      return array
    })
    expect(randomDigits(2)).toBe('78')
  })

  it('六千个数字里，0 到 9 每个都出现，且次数相差不大', () => {
    const counts = new Array<number>(10).fill(0)
    for (const digit of randomDigits(6000)) {
      const index = Number(digit)
      counts[index] = (counts[index] ?? 0) + 1
    }
    // 每个数字的期望是 600 次，标准差约 23。这里放到正负八个标准差以外才算失败。
    expect(counts.filter((count) => count < 400 || count > 800)).toEqual([])
    expect(counts.reduce((sum, count) => sum + count, 0)).toBe(6000)
  })

  it('位数不是正整数时报错，而不是返回一个空的验证码', () => {
    for (const length of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => randomDigits(length), String(length)).toThrow(RangeError)
    }
    expect(() => randomDigits(0)).toThrow('位数必须是正整数，实际收到 0')
  })
})

describe('sha256Hex', () => {
  it('与公开的标准结果一致', async () => {
    expect(await sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
    expect(await sha256Hex('')).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855')
  })

  it('中文按 UTF-8 计算，与 Node 自带的算法结果一致', async () => {
    const text = '登录验证码：038271'
    expect(await sha256Hex(text)).toBe(createHash('sha256').update(text, 'utf8').digest('hex'))
  })

  it('总是 64 个小写十六进制字符；同样的输入结果相同，差一个字结果就不同', async () => {
    const first = await sha256Hex('id-1:123456')
    expect(first).toMatch(/^[0-9a-f]{64}$/)
    expect(await sha256Hex('id-1:123456')).toBe(first)
    expect(await sha256Hex('id-1:123457')).not.toBe(first)
    expect(await sha256Hex('id-2:123456')).not.toBe(first)
  })
})

describe('时间的存储格式', () => {
  it('toIso：一律写成 UTC，精确到毫秒', () => {
    expect(toIso(new Date('2026-12-12T21:30:00+08:00'))).toBe('2026-12-12T13:30:00.000Z')
    expect(toIso(new Date(Date.UTC(2026, 0, 2, 3, 4, 5, 6)))).toBe('2026-01-02T03:04:05.006Z')
  })

  it('存储格式的先后顺序与文字的字典顺序一致，所以 SQL 里可以直接比较', () => {
    const moments = [
      new Date('2026-12-12T13:30:00.000Z'),
      new Date('2026-12-12T13:30:00.001Z'),
      new Date('2026-12-12T13:30:01.000Z'),
      new Date('2026-12-13T00:00:00.000Z'),
      new Date('2027-01-01T00:00:00.000Z')
    ]
    const written = moments.map(toIso)
    expect([...written].sort()).toEqual(written)
  })

  it('addSeconds：可以加，也可以减；跨天跨年都对', () => {
    const base = new Date('2026-12-31T23:59:30.000Z')
    expect(toIso(addSeconds(base, 30))).toBe('2027-01-01T00:00:00.000Z')
    expect(toIso(addSeconds(base, -30))).toBe('2026-12-31T23:59:00.000Z')
    expect(toIso(addSeconds(base, 0))).toBe('2026-12-31T23:59:30.000Z')
    expect(toIso(addSeconds(base, 30 * 24 * 60 * 60))).toBe('2027-01-30T23:59:30.000Z')
  })

  it('addSeconds：返回新的时间，不改动传入的那个', () => {
    const base = new Date('2026-12-12T13:30:00.000Z')
    const later = addSeconds(base, 600)
    expect(later).not.toBe(base)
    expect(toIso(base)).toBe('2026-12-12T13:30:00.000Z')
    expect(later.getTime() - base.getTime()).toBe(600_000)
  })
})
