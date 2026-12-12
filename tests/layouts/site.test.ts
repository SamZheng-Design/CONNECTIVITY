/**
 * 页头、页脚、整页骨架的测试。
 */
import { describe, expect, it } from 'vitest'
import type { NavigationEntry, SiteSection } from '../../src/layouts/navigation'
import { DEVELOPMENT_ENTRIES, LOGIN_ENTRY, SITE_NAVIGATION } from '../../src/layouts/navigation'
import { SiteFooter } from '../../src/layouts/SiteFooter'
import { SiteHeader } from '../../src/layouts/SiteHeader'
import { SiteShell } from '../../src/layouts/SiteShell'
import { countOccurrences, render } from '../support/render'

/** 一份全部开放的导航，用来检查入口开放之后的样子。 */
const OPEN_NAVIGATION: NavigationEntry<SiteSection>[] = SITE_NAVIGATION.map((entry) => ({
  ...entry,
  available: true
}))
const OPEN_LOGIN: NavigationEntry = { ...LOGIN_ENTRY, available: true }

describe('SiteHeader', () => {
  it('标志指向首页；主导航的每一项都在', async () => {
    const page = await render(SiteHeader({}))
    expect(page).toContain('data-block="layouts/SiteHeader"')
    expect(page).toContain('<a href="/"')
    expect(page).toContain('aria-label="DeepConnect 首页"')
    expect(page).toContain('aria-label="主导航"')
    for (const entry of SITE_NAVIGATION) {
      expect(page, entry.key).toContain(`data-nav-entry="${entry.key}"`)
      expect(page, entry.key).toContain(`<span>${entry.label}</span>`)
    }
    expect(page).toContain(`data-nav-entry="${LOGIN_ENTRY.key}"`)
  })

  it('没开放的入口不是链接：没有 href，标明不可用，并写出“尚未开放”', async () => {
    const closed = SITE_NAVIGATION.map((entry) => ({ ...entry, available: false }))
    const page = await render(SiteHeader({ navigation: closed, login: { ...LOGIN_ENTRY, available: false } }))
    expect(countOccurrences(page, 'data-nav-available="false"')).toBe(closed.length + 1)
    expect(countOccurrences(page, '<a ')).toBe(1)
    for (const entry of closed) {
      expect(page, entry.key).not.toContain(`href="${entry.href}" class="whitespace-nowrap`)
    }
    expect(countOccurrences(page, 'aria-disabled="true"')).toBe(closed.length + 1)
    expect(countOccurrences(page, '（尚未开放）')).toBe(closed.length + 1)
    expect(page).toContain('data-nav-legend')
  })

  it('没开放的入口自带定位：只读给读屏软件的那段文字不会逃出可滑动的导航、把页面撑宽', async () => {
    const page = await render(SiteHeader({}))
    const unavailable = [...page.matchAll(/<span class="([^"]*)" aria-disabled="true"/g)].map(
      (match) => match[1] ?? ''
    )
    expect(unavailable.length).toBeGreaterThan(0)
    expect(unavailable.filter((classes) => !classes.split(' ').includes('relative'))).toEqual([])
  })

  it('开放的入口是链接；全部开放之后不再显示“尚未开放”的图例', async () => {
    const page = await render(SiteHeader({ navigation: OPEN_NAVIGATION, login: OPEN_LOGIN }))
    for (const entry of OPEN_NAVIGATION) {
      expect(page, entry.key).toContain(`<a href="${entry.href}"`)
    }
    expect(page).toContain(`<a href="${OPEN_LOGIN.href}"`)
    expect(page).not.toContain('data-nav-available="false"')
    expect(page).not.toContain('data-nav-legend')
    expect(page).not.toContain('尚未开放')
  })

  it('只要还有一个入口没开放，图例就在', async () => {
    const page = await render(SiteHeader({ navigation: OPEN_NAVIGATION, login: LOGIN_ENTRY }))
    expect(page).toContain('data-nav-legend')
    expect(countOccurrences(page, 'data-nav-available="false"')).toBe(LOGIN_ENTRY.available ? 0 : 1)
  })

  it('只有当前栏目标为当前页', async () => {
    const page = await render(
      SiteHeader({ navigation: OPEN_NAVIGATION, login: OPEN_LOGIN, current: 'library' })
    )
    expect(countOccurrences(page, 'aria-current="page"')).toBe(1)
    expect(page).toMatch(/href="\/library"[^>]*aria-current="page"/)

    const none = await render(SiteHeader({ navigation: OPEN_NAVIGATION, login: OPEN_LOGIN }))
    expect(none).not.toContain('aria-current')
  })
})

describe('SiteFooter', () => {
  it('写明这是演示版本、哪些环节是模拟的', async () => {
    const page = await render(SiteFooter())
    expect(page).toContain('data-block="layouts/SiteFooter"')
    expect(page).toContain('data-demo-notice')
    expect(page).toContain('演示版本')
    for (const simulated of ['短信验证码', '实名认证', '电子签', '支付与项目账户']) {
      expect(page, simulated).toContain(simulated)
    }
    expect(page).toContain('没有真实资金流动')
  })

  it('列出开发期入口，并显示构建编号', async () => {
    const page = await render(SiteFooter())
    for (const entry of DEVELOPMENT_ENTRIES) {
      expect(page, entry.href).toContain(`<a href="${entry.href}"`)
    }
    expect(page).toContain('构建 test')
  })
})

describe('SiteShell', () => {
  it('从上到下是页头、正文、页脚，套在完整的 HTML 文档里', async () => {
    const page = await render(SiteShell({ title: '示例', children: '正文内容' }))
    expect(page.startsWith('<!doctype html>')).toBe(true)
    expect(page).toContain('<title>示例 · DeepConnect</title>')
    const header = page.indexOf('data-block="layouts/SiteHeader"')
    const main = page.indexOf('<main id="main"')
    const footer = page.indexOf('data-block="layouts/SiteFooter"')
    expect(header).toBeGreaterThan(-1)
    expect(main).toBeGreaterThan(header)
    expect(footer).toBeGreaterThan(main)
    expect(page.slice(main, footer)).toContain('正文内容')
  })

  it('一个页面只有一个 main；键盘用户可以直接跳到正文', async () => {
    const page = await render(SiteShell({ title: '示例' }))
    expect(countOccurrences(page, '<main')).toBe(1)
    expect(page).toContain('<a href="#main"')
    expect(page).toContain('跳到正文')
    expect(page.indexOf('href="#main"')).toBeLessThan(page.indexOf('data-block="layouts/SiteHeader"'))
  })

  it('当前栏目和页面自己的交互块按传入的输出', async () => {
    const page = await render(SiteShell({ title: '示例', scripts: ['islands/a/b.js'] }))
    expect(page).toContain('/static/islands/a/b.js?v=test')
    expect(page).toContain('/static/islands/layouts/debug.js?v=test')
  })
})
