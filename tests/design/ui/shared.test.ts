import { describe, expect, it } from 'vitest'
import { cx, pickPassThrough } from '../../../src/design/ui/shared'

describe('cx', () => {
  it('用空格拼接，跳过空值和假值', () => {
    expect(cx('a', 'b')).toBe('a b')
    expect(cx('a', false, null, undefined, '', 'b')).toBe('a b')
    expect(cx()).toBe('')
  })
})

describe('pickPassThrough', () => {
  it('只挑出 data-* 和 aria-* 属性，其余一律不透传', () => {
    const picked = pickPassThrough({
      'data-step': 1,
      'aria-label': '说明',
      class: 'text-ink',
      style: 'color: red',
      onclick: 'alert(1)',
      children: '内容'
    })
    expect(picked).toEqual({ 'data-step': 1, 'aria-label': '说明' })
  })

  it('没有可透传的属性时返回空对象', () => {
    expect(pickPassThrough({ title: '标题' })).toEqual({})
  })
})
