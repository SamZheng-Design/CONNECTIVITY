/**
 * “办完一件事之后页面顶部那句话”的通用做法。要紧的一点：网址参数别人可以随手改，页面只认表里有的名字。
 */
import { describe, expect, it } from 'vitest'
import { appendNotice, NOTICE_PARAMETER, pickNotice } from '../../src/platform/notices'

const TABLE = { saved: { title: '已保存。' }, removed: { title: '已删除。' } }

describe('pickNotice', () => {
  it('表里有的名字：取到那一条', () => {
    expect(pickNotice(TABLE, 'saved')).toEqual({ title: '已保存。' })
    expect(pickNotice(TABLE, 'removed')).toEqual({ title: '已删除。' })
  })

  it('没有带参数，或者名字不在表里：返回 null', () => {
    expect(pickNotice(TABLE, undefined)).toBeNull()
    expect(pickNotice(TABLE, '')).toBeNull()
    expect(pickNotice(TABLE, 'Saved')).toBeNull()
    expect(pickNotice(TABLE, '<script>alert(1)</script>')).toBeNull()
  })

  it('名字在表里、但那一条是空的：返回 null', () => {
    expect(pickNotice<string | undefined>({ empty: undefined }, 'empty')).toBeNull()
  })

  it('对象自带的那些名字不算表里的名字', () => {
    for (const key of ['constructor', 'toString', '__proto__', 'hasOwnProperty', 'valueOf']) {
      expect(pickNotice(TABLE, key), key).toBeNull()
    }
  })
})

describe('appendNotice', () => {
  it('参数的名字是 notice', () => {
    expect(NOTICE_PARAMETER).toBe('notice')
  })

  it('网址上还没有参数时用问号接，已经有了用 & 接', () => {
    expect(appendNotice('/verify', 'saved')).toBe('/verify?notice=saved')
    expect(appendNotice('/verify?next=%2Fme', 'saved')).toBe('/verify?next=%2Fme&notice=saved')
  })

  it('名字里的特殊字符会被转义，不会把网址截断或者多出一个参数', () => {
    expect(appendNotice('/verify', 'a&b=c#d')).toBe('/verify?notice=a%26b%3Dc%23d')
  })
})
