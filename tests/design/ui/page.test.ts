/**
 * 页面骨架部件、页签、面包屑的测试。
 */
import { describe, expect, it } from 'vitest'
import { Breadcrumbs } from '../../../src/design/ui/Breadcrumbs'
import { Container, PageHeading, Section } from '../../../src/design/ui/Page'
import { Tabs } from '../../../src/design/ui/Tabs'
import { countOccurrences, render } from '../../support/render'

describe('Container', () => {
  it('限制最大宽度并居中', async () => {
    const page = await render(Container({ children: '内容' }))
    expect(page).toContain('max-w-page')
    expect(page).toContain('mx-auto')
    expect(page).toContain('内容')
  })
})

describe('PageHeading', () => {
  it('只有标题时：一个 h1，没有别的', async () => {
    const page = await render(PageHeading({ title: '组件陈列' }))
    expect(countOccurrences(page, '<h1')).toBe(1)
    expect(page).toContain('>组件陈列</h1>')
    expect(countOccurrences(page, '<p')).toBe(0)
  })

  it('小字、标题旁的内容、导语、右侧内容各自可有可无', async () => {
    const page = await render(
      PageHeading({ eyebrow: '内部页面', title: '标题', badge: '状态', lead: '导语', aside: '右侧' })
    )
    expect(page).toContain('内部页面')
    expect(page).toContain('状态')
    expect(page).toContain('导语')
    expect(page).toContain('右侧')
    expect(countOccurrences(page, '<h1')).toBe(1)
  })
})

describe('Section', () => {
  it('一个 section、一个 h2；内容列可以收窄而不撑破页面', async () => {
    const page = await render(Section({ title: '按钮', children: '内容' }))
    expect(page).toMatch(/^<section /)
    expect(page).toContain('>按钮</h2>')
    expect(page).toContain('<div class="min-w-0">内容</div>')
    expect(page).not.toContain(' id=')
  })

  it('锚点、小字、说明、标题列的附加内容按传入的输出；data-* 透传', async () => {
    const page = await render(
      Section({
        id: 'buttons',
        eyebrow: '02',
        title: '按钮',
        description: '三种轻重。',
        aside: '附加',
        'data-block': 'showcase/ButtonsSection'
      })
    )
    expect(page).toContain('id="buttons"')
    expect(page).toContain('>02</p>')
    expect(page).toContain('三种轻重。')
    expect(page).toContain('附加')
    expect(page).toContain('data-block="showcase/ButtonsSection"')
  })
})

describe('Tabs', () => {
  const items = [
    { label: '概览', href: '/p/1', active: true },
    { label: '合约', href: '/p/1/contracts', count: 3 },
    { label: '账户', href: '/p/1/account' }
  ]

  it('每一项都是链接；只有当前项标为当前页', async () => {
    const page = await render(Tabs({ label: '项目页签', items }))
    expect(page).toContain('aria-label="项目页签"')
    expect(countOccurrences(page, '<a href=')).toBe(3)
    expect(countOccurrences(page, 'aria-current="page"')).toBe(1)
    expect(page).toMatch(/href="\/p\/1"[^>]*aria-current="page"/)
  })

  it('当前项用墨色下划线，其余没有下划线', async () => {
    const page = await render(Tabs({ label: '项目页签', items }))
    expect(countOccurrences(page, 'border-ink font-medium text-ink')).toBe(1)
    expect(countOccurrences(page, 'border-transparent text-ink-mute')).toBe(2)
  })

  it('有数量的项显示数量，没有的不显示', async () => {
    const page = await render(Tabs({ label: '项目页签', items }))
    expect(countOccurrences(page, 'tabular-nums')).toBe(1)
    expect(page).toContain('>3</span>')
  })

  it('放不下时在自己内部横向滚动', async () => {
    expect(await render(Tabs({ label: '项目页签', items }))).toContain('overflow-x-auto')
  })

  it('一项都没写组名时，是一排平铺，没有分组的结构', async () => {
    expect(await render(Tabs({ label: '项目页签', items }))).not.toContain('data-tab-group')
  })

  it('写了组名：相邻同组的排在一起，组名只写一次；没写组名的各自成一段', async () => {
    const page = await render(
      Tabs({
        label: '项目页签',
        items: [
          { label: '概览', href: '/p/1', active: true },
          { label: '各方', href: '/p/1/roles', group: '利益' },
          { label: '方案', href: '/p/1/proposal', group: '利益', count: 2 },
          { label: '合约', href: '/p/1/contracts', group: '合约' },
          { label: '动态', href: '/p/1/events' },
          { label: '讨论', href: '/p/1/talk' }
        ]
      })
    )
    // 每一项仍然是一个链接，当前项仍然只有一个。
    expect(countOccurrences(page, '<a href=')).toBe(6)
    expect(countOccurrences(page, 'aria-current="page"')).toBe(1)
    // 两个组，各有一个组名；三个没写组名的项各自一段，不带组名。
    expect(countOccurrences(page, 'data-tab-group="利益"')).toBe(1)
    expect(countOccurrences(page, 'data-tab-group="合约"')).toBe(1)
    expect(countOccurrences(page, '<li class="shrink-0"')).toBe(5)
    expect(countOccurrences(page, '>利益</p>')).toBe(1)
    expect(countOccurrences(page, '>合约</p>')).toBe(1)
    // 同组的两项在同一段里：从“利益”这一段开头到下一段开头之间，有两个链接。
    const start = page.indexOf('data-tab-group="利益"')
    const segment = page.slice(start, page.indexOf('data-tab-group="合约"'))
    expect(countOccurrences(segment, '<a href=')).toBe(2)
    expect(segment).toContain('>2</span>')
  })
})

describe('Breadcrumbs', () => {
  it('上级是链接；最后一级是本页，不带链接', async () => {
    const page = await render(
      Breadcrumbs({
        items: [{ label: '总览', href: '/blueprint' }, { label: '通用底座', href: '/x' }, { label: '本页' }]
      })
    )
    expect(page).toContain('aria-label="当前位置"')
    expect(countOccurrences(page, '<a href=')).toBe(2)
    expect(page).toContain('aria-current="page">本页</span>')
  })

  it('分隔符只出现在两级之间，并对读屏软件隐藏', async () => {
    const page = await render(Breadcrumbs({ items: [{ label: 'A', href: '/a' }, { label: 'B' }] }))
    expect(countOccurrences(page, 'aria-hidden="true">/</span>')).toBe(1)

    const single = await render(Breadcrumbs({ items: [{ label: '只有一级' }] }))
    expect(single).not.toContain('aria-hidden')
  })
})
