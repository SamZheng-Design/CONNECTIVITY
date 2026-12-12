/**
 * “回到原处”的测试。
 *
 * 回去的地址放在网址参数里，任何人都可以改写它。
 * 这里把“绝不把人送到别的网站”做成硬性检查。
 */
import { describe, expect, it } from 'vitest'
import { locationOf, RETURN_TO_PARAMETER, sanitizeReturnTo, withReturnTo } from '../../src/platform/return-to'

describe('sanitizeReturnTo', () => {
  it('本站内部的路径原样通过：带参数、带锚点、带中文都可以', () => {
    for (const path of [
      '/',
      '/showcase',
      '/showcase?tab=model',
      '/me/account#companies',
      '/projects/abc/roles?step=2&x=%E4%B8%AD',
      '/项目/一号'
    ]) {
      expect(sanitizeReturnTo(path), path).toBe(path)
    }
  })

  it('指向别的网站的写法一律不通过', () => {
    for (const value of [
      'https://evil.example/',
      'http://evil.example/',
      '//evil.example/',
      '//evil.example',
      '///evil.example',
      'evil.example',
      'javascript:alert(1)',
      'data:text/html,<script>alert(1)</script>',
      ' /showcase',
      'showcase',
      './showcase',
      '../showcase',
      '?next=/showcase',
      '#top'
    ]) {
      expect(sanitizeReturnTo(value), value).toBeNull()
    }
  })

  it('带反斜杠的不通过：有的浏览器把反斜杠当成斜杠，/\\evil.example 会被当成另一个网站', () => {
    for (const value of ['/\\evil.example', '/\\\\evil.example', '/a\\b', '\\/evil.example']) {
      expect(sanitizeReturnTo(value), value).toBeNull()
    }
  })

  it('带控制字符的不通过：换行、制表符可以用来拼出别的请求头或绕过检查', () => {
    for (const value of [
      '/a\nb',
      '/a\rb',
      '/a\tb',
      '/a\u0000b',
      '/a\u001fb',
      '/a\u007fb',
      '/\n/evil.example'
    ]) {
      expect(sanitizeReturnTo(value), JSON.stringify(value)).toBeNull()
    }
  })

  it('没有、空的、不是文字的都不通过', () => {
    expect(sanitizeReturnTo(null)).toBeNull()
    expect(sanitizeReturnTo(undefined)).toBeNull()
    expect(sanitizeReturnTo('')).toBeNull()
    expect(sanitizeReturnTo(42 as unknown as string)).toBeNull()
    expect(sanitizeReturnTo(['/a'] as unknown as string)).toBeNull()
  })

  it('长度到 512 为止可以，再长不通过', () => {
    const longest = `/${'a'.repeat(511)}`
    expect(longest).toHaveLength(512)
    expect(sanitizeReturnTo(longest)).toBe(longest)
    expect(sanitizeReturnTo(`${longest}a`)).toBeNull()
  })
})

describe('withReturnTo', () => {
  it('把回去的地址编码后拼到网址上，参数名是 next', () => {
    expect(RETURN_TO_PARAMETER).toBe('next')
    expect(withReturnTo('/login', '/showcase')).toBe('/login?next=%2Fshowcase')
    expect(withReturnTo('/login', '/showcase?tab=model&x=1#top')).toBe(
      '/login?next=%2Fshowcase%3Ftab%3Dmodel%26x%3D1%23top'
    )
  })

  it('网址上已经有参数时，接在后面', () => {
    expect(withReturnTo('/login/code?id=abc', '/me/account')).toBe('/login/code?id=abc&next=%2Fme%2Faccount')
  })

  it('回去的地址不安全或没有时，原样返回这个网址', () => {
    expect(withReturnTo('/login', null)).toBe('/login')
    expect(withReturnTo('/login', undefined)).toBe('/login')
    expect(withReturnTo('/login', '')).toBe('/login')
    expect(withReturnTo('/login', 'https://evil.example/')).toBe('/login')
    expect(withReturnTo('/login/code?id=abc', '//evil.example')).toBe('/login/code?id=abc')
  })

  it('拼上去的值，取出来解码之后还是原来的地址，并且仍然通过检查', () => {
    for (const path of ['/showcase?tab=model&x=1#top', '/项目/一号?名称=甲 乙', '/a?next=/b']) {
      const href = withReturnTo('/login', path)
      const parsed = new URL(href, 'https://example.com').searchParams.get(RETURN_TO_PARAMETER)
      expect(parsed, path).toBe(path)
      expect(sanitizeReturnTo(parsed), path).toBe(path)
    }
  })
})

describe('locationOf', () => {
  it('只取路径和参数，不带域名、端口和锚点', () => {
    expect(locationOf('https://example.com/showcase?tab=model')).toBe('/showcase?tab=model')
    expect(locationOf('http://localhost:3000/me/account')).toBe('/me/account')
    expect(locationOf('https://example.com/')).toBe('/')
    expect(locationOf('https://example.com')).toBe('/')
    expect(locationOf('https://example.com/a?b=1#c')).toBe('/a?b=1')
  })

  it('取出来的地址总能通过检查，包括网址里写着两个斜杠开头的路径这种怪情况', () => {
    for (const url of ['https://example.com/showcase?tab=model', 'https://example.com/a/b/c?x=%E4%B8%AD']) {
      expect(sanitizeReturnTo(locationOf(url)), url).toBe(locationOf(url))
    }
    // 路径本身以两个斜杠开头时，取出来的地址通不过检查，也就不会被带着走。
    expect(sanitizeReturnTo(locationOf('https://example.com//evil.example/x'))).toBeNull()
  })
})
