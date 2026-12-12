/**
 * 提示条、空状态、加载状态的测试。
 */
import { describe, expect, it } from 'vitest'
import { EmptyState } from '../../../src/design/ui/EmptyState'
import { Skeleton, Spinner } from '../../../src/design/ui/Loading'
import { Notice } from '../../../src/design/ui/Notice'
import type { NoticeTone } from '../../../src/design/ui/Notice'
import { countOccurrences, render } from '../../support/render'

describe('Notice', () => {
  it('四种语气各用一种形状，并把语气读给读屏软件', async () => {
    const expected: Record<NoticeTone, { shape: string; name: string }> = {
      info: { shape: 'hollow', name: '说明' },
      success: { shape: 'solid', name: '已完成' },
      warning: { shape: 'half', name: '请注意' },
      error: { shape: 'cross', name: '出错了' }
    }
    for (const [tone, { shape, name }] of Object.entries(expected)) {
      const page = await render(Notice({ tone: tone as NoticeTone, title: '标题' }))
      expect(page, tone).toContain(`data-notice="${tone}"`)
      expect(page, tone).toContain(`data-mark="${shape}"`)
      expect(page, tone).toContain(`<span class="sr-only">${name}</span>`)
    }
  })

  it('不写语气时是一般说明', async () => {
    expect(await render(Notice({ title: '标题' }))).toContain('data-notice="info"')
  })

  it('“请注意”和“出错了”用墨色边框，另外两种用浅边框', async () => {
    expect(await render(Notice({ tone: 'warning', title: 'T' }))).toContain('border-ink')
    expect(await render(Notice({ tone: 'error', title: 'T' }))).toContain('border-ink')
    expect(await render(Notice({ tone: 'info', title: 'T' }))).toContain('border-line-strong')
    expect(await render(Notice({ tone: 'success', title: 'T' }))).toContain('border-line-strong')
  })

  it('只有出错会打断读屏软件；其余等它读完当前内容', async () => {
    expect(await render(Notice({ tone: 'error', title: 'T' }))).toContain('role="alert"')
    expect(await render(Notice({ tone: 'warning', title: 'T' }))).toContain('role="status"')
  })

  it('补充说明和下一步的入口各自可有可无', async () => {
    const plain = await render(Notice({ title: '只有标题' }))
    expect(plain).toContain('只有标题')
    expect(plain).not.toContain('text-ink-soft')

    const full = await render(Notice({ title: '标题', children: '补充说明', action: '查看改动' }))
    expect(full).toContain('补充说明')
    expect(full).toContain('查看改动')
  })
})

describe('EmptyState', () => {
  it('只有一句话时不输出说明和入口', async () => {
    const page = await render(EmptyState({ title: '还没有项目' }))
    expect(page).toContain('data-empty-state')
    expect(page).toContain('还没有项目')
    expect(countOccurrences(page, '<p')).toBe(1)
    expect(page).not.toContain('mt-5')
  })

  it('说明和入口按传入的输出', async () => {
    const page = await render(
      EmptyState({ title: '还没有项目', description: '发起一个吧。', action: '发起项目' })
    )
    expect(page).toContain('发起一个吧。')
    expect(page).toContain('发起项目')
  })
})

describe('加载状态', () => {
  it('转圈必须带一句话；图形对读屏软件隐藏；关掉动画时保持静止', async () => {
    const page = await render(Spinner({ label: '正在计算' }))
    expect(page).toContain('role="status"')
    expect(page).toContain('<span>正在计算</span>')
    expect(page).toContain('aria-hidden="true"')
    expect(page).toContain('motion-reduce:animate-none')
  })

  it('占位条默认三条，说明只读给读屏软件', async () => {
    const page = await render(Skeleton({ label: '正在加载内容' }))
    expect(countOccurrences(page, 'animate-pulse')).toBe(3)
    expect(page).toContain('<span class="sr-only">正在加载内容</span>')
  })

  it('占位条的数量按传入的来，宽度循环取用', async () => {
    const page = await render(Skeleton({ label: '加载', lines: 6 }))
    expect(countOccurrences(page, 'animate-pulse')).toBe(6)
    expect(countOccurrences(page, 'w-full')).toBe(2)
  })

  it('数量不合理时至少一条，小数向下取整', async () => {
    expect(countOccurrences(await render(Skeleton({ label: '加载', lines: 0 })), 'animate-pulse')).toBe(1)
    expect(countOccurrences(await render(Skeleton({ label: '加载', lines: -3 })), 'animate-pulse')).toBe(1)
    expect(countOccurrences(await render(Skeleton({ label: '加载', lines: 2.9 })), 'animate-pulse')).toBe(2)
  })
})
