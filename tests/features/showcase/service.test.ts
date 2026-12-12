import { describe, expect, it } from 'vitest'
import { CATALOG, COLOR_TOKENS } from '../../../src/features/showcase/catalog'
import { getShowcase, indexSections, resolveTab } from '../../../src/features/showcase/service'
import { LOGIN_ENTRY, SITE_NAVIGATION } from '../../../src/layouts/navigation'

describe('resolveTab', () => {
  it('认识的页签原样返回', () => {
    expect(resolveTab('contracts')).toBe('contracts')
    expect(resolveTab('account')).toBe('account')
  })

  it('没写或不认识时回到第一个页签', () => {
    expect(resolveTab(undefined)).toBe('overview')
    expect(resolveTab('')).toBe('overview')
    expect(resolveTab('no-such-tab')).toBe('overview')
  })
})

describe('getShowcase', () => {
  const view = getShowcase()

  it('分区与目录一致，序号从 1 连续编号', () => {
    expect(view.sections.map((section) => section.id)).toEqual(CATALOG.map((section) => section.id))
    expect(view.sections.map((section) => section.number)).toEqual(CATALOG.map((_, index) => index + 1))
    expect(view.fileCount).toBe(CATALOG.reduce((count, section) => count + section.files.length, 0))
  })

  it('按编号取到的分区就是列表里的那一个', () => {
    for (const section of view.sections) {
      expect(view.sectionById[section.id]).toBe(section)
    }
  })

  it('颜色分组加起来就是全部颜色变量，没有遗漏也没有重复', () => {
    const grouped = view.colorGroups.flatMap((group) => group.tokens.map((token) => token.variable))
    expect([...grouped].sort()).toEqual(COLOR_TOKENS.map((token) => token.variable).sort())
  })

  it('表格样品：每行的差额等于已付减应得', () => {
    expect(view.allocations.length).toBeGreaterThan(0)
    for (const row of view.allocations) {
      expect(row.differenceCents, row.role).toBe(row.paidCents - row.dueCents)
    }
  })

  it('表格样品：合计行等于各行之和，三个合计之间也对得上', () => {
    const sum = (pick: (row: (typeof view.allocations)[number]) => number): number =>
      view.allocations.reduce((total, row) => total + pick(row), 0)
    expect(view.allocationTotals.dueCents).toBe(sum((row) => row.dueCents))
    expect(view.allocationTotals.paidCents).toBe(sum((row) => row.paidCents))
    expect(view.allocationTotals.differenceCents).toBe(sum((row) => row.differenceCents))
    expect(view.allocationTotals.differenceCents).toBe(
      view.allocationTotals.paidCents - view.allocationTotals.dueCents
    )
  })

  it('表格样品的金额都是整数分', () => {
    for (const row of view.allocations) {
      expect(Number.isSafeInteger(row.dueCents) && Number.isSafeInteger(row.paidCents), row.role).toBe(true)
    }
  })

  it('页签样品：默认第一项是当前项，而且只有一项是当前项', () => {
    expect(view.tabs.filter((tab) => tab.active).map((tab) => tab.key)).toEqual(['overview'])
    expect(view.activeTabLabel).toBe('概览')
  })

  it('页签样品：按网址里的值切换；每一项都指回陈列页并带上自己的值', () => {
    const switched = getShowcase('contracts')
    expect(switched.tabs.filter((tab) => tab.active).map((tab) => tab.key)).toEqual(['contracts'])
    expect(switched.activeTabLabel).toBe('合约')
    for (const tab of switched.tabs) {
      expect(tab.href).toBe(`/showcase?tab=${tab.key}#navigation`)
    }
  })

  it('页签样品：不认识的值按第一项处理', () => {
    expect(getShowcase('no-such-tab').activeTabLabel).toBe('概览')
  })

  it('导航入口与全站导航一致，登录入口排在最后', () => {
    expect(view.navigation.map((entry) => entry.href)).toEqual(
      [...SITE_NAVIGATION, LOGIN_ENTRY].map((entry) => entry.href)
    )
    for (const [index, entry] of [...SITE_NAVIGATION, LOGIN_ENTRY].entries()) {
      expect(view.navigation[index]).toEqual({
        label: entry.label,
        href: entry.href,
        available: entry.available,
        brick: entry.brick
      })
    }
  })
})

describe('indexSections', () => {
  it('目录里缺了某个分区时报错，并说出缺的是哪个', () => {
    const withoutDebug = getShowcase().sections.filter((section) => section.id !== 'debug')
    expect(() => indexSections(withoutDebug)).toThrow('陈列页的目录里没有分区 debug')
  })
})
