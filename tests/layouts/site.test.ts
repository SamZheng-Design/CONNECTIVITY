/**
 * 页头、页脚、整页骨架的测试。
 */
import { describe, expect, it } from 'vitest'
import { IdentityMenu } from '../../src/layouts/IdentityMenu'
import type { NavigationEntry, SiteSection } from '../../src/layouts/navigation'
import {
  ACCOUNT_PATHS,
  DEVELOPMENT_ENTRIES,
  LOGIN_ENTRY,
  MESSAGES_ENTRY,
  SITE_NAVIGATION
} from '../../src/layouts/navigation'
import { SiteFooter } from '../../src/layouts/SiteFooter'
import { SiteHeader } from '../../src/layouts/SiteHeader'
import { MENU_SCRIPT, SiteShell } from '../../src/layouts/SiteShell'
import type { Viewer, Visit } from '../../src/platform/viewer'
import { countOccurrences, render } from '../support/render'

/** 一份全部开放的导航，用来检查入口开放之后的样子。 */
const OPEN_NAVIGATION: NavigationEntry<SiteSection>[] = SITE_NAVIGATION.map((entry) => ({
  ...entry,
  available: true
}))
const OPEN_LOGIN: NavigationEntry = { ...LOGIN_ENTRY, available: true }
const CLOSED_LOGIN: NavigationEntry = { ...LOGIN_ENTRY, available: false }

/** 没登录的一次访问。 */
const ANONYMOUS: Visit = { viewer: null, location: '/', unreadCount: 0 }

/** 一个登录了的访问者：一个个人身份，代表两家企业，现在代表第一家。 */
const VIEWER: Viewer = {
  accountId: 'account-1',
  sessionId: 'session-1',
  phoneMasked: '139****0001',
  sessionExpiresAt: '2027-01-11T13:30:00.000Z',
  staff: false,
  acting: { id: 'company-1', kind: 'company', name: '测试企业甲', level: 'verified', scope: 'admin' },
  subjects: [
    { id: 'person-1', kind: 'person', name: '测试用户', level: 'registered', scope: 'owner' },
    { id: 'company-1', kind: 'company', name: '测试企业甲', level: 'verified', scope: 'admin' },
    { id: 'company-2', kind: 'company', name: '测试企业乙', level: 'onboarded', scope: 'operator' }
  ]
}

describe('SiteHeader', () => {
  it('标志指向首页；主导航的每一项都在', async () => {
    const page = await render(SiteHeader({}))
    expect(page).toContain('data-block="layouts/SiteHeader"')
    expect(page).toContain('<a href="/"')
    expect(page).toContain('aria-label="DeepConnect 首页"')
    expect(page).toContain('aria-label="主导航"')
    for (const entry of SITE_NAVIGATION) {
      expect(page, entry.key).toContain(`data-nav-entry="${entry.key}"`)
      // 开放的入口是链接，名称直接放在 <a> 里；没开放的才包一层 <span>。
      expect(page, entry.key).toContain(entry.label)
    }
    expect(page).toContain(`data-nav-entry="${LOGIN_ENTRY.key}"`)
  })

  it('没开放的入口不是链接：没有 href，标明不可用，并写出“尚未开放”', async () => {
    const closed = SITE_NAVIGATION.map((entry) => ({ ...entry, available: false }))
    const page = await render(SiteHeader({ navigation: closed, login: CLOSED_LOGIN }))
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
    const closed = SITE_NAVIGATION.map((entry) => ({ ...entry, available: false }))
    const page = await render(SiteHeader({ navigation: closed, login: CLOSED_LOGIN }))
    const unavailable = [...page.matchAll(/<span class="([^"]*)" aria-disabled="true"/g)].map(
      (match) => match[1] ?? ''
    )
    expect(unavailable.length).toBe(closed.length + 1)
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

  it('只要还有一个入口没开放，图例就在：主导航里的一项，或者登录入口', async () => {
    const oneClosed = OPEN_NAVIGATION.map((entry, index) => ({ ...entry, available: index !== 2 }))
    const navigationCase = await render(SiteHeader({ navigation: oneClosed, login: OPEN_LOGIN }))
    expect(navigationCase).toContain('data-nav-legend')
    expect(countOccurrences(navigationCase, 'data-nav-available="false"')).toBe(1)

    const loginCase = await render(SiteHeader({ navigation: OPEN_NAVIGATION, login: CLOSED_LOGIN }))
    expect(loginCase).toContain('data-nav-legend')
    expect(countOccurrences(loginCase, 'data-nav-available="false"')).toBe(1)
  })

  it('点“登录”时带上当前页面，登录之后回到这一页', async () => {
    const page = await render(
      SiteHeader({ navigation: OPEN_NAVIGATION, login: OPEN_LOGIN, location: '/showcase?tab=model' })
    )
    expect(page).toContain('<a href="/login?next=%2Fshowcase%3Ftab%3Dmodel"')
  })

  it('已经在登录页上时，“登录”不带回去的地址，否则登录之后会回到登录页', async () => {
    for (const location of ['/login', '/login?notice=signed_out', '/login/code?id=abc']) {
      const page = await render(SiteHeader({ navigation: OPEN_NAVIGATION, login: OPEN_LOGIN, location }))
      expect(page, location).toContain('<a href="/login" ')
      expect(page, location).not.toContain('next=')
    }
  })

  it('回去的地址不是本站内部的路径时，不带它', async () => {
    const page = await render(
      SiteHeader({ navigation: OPEN_NAVIGATION, login: OPEN_LOGIN, location: '//evil.example/steal' })
    )
    expect(page).toContain('<a href="/login" ')
    expect(page).not.toContain('evil.example')
  })

  it('登录之后：右侧是身份菜单，不再有“登录”', async () => {
    const page = await render(
      SiteHeader({ navigation: OPEN_NAVIGATION, login: OPEN_LOGIN, viewer: VIEWER, location: '/showcase' })
    )
    expect(page).toContain('data-block="layouts/IdentityMenu"')
    expect(page).toContain(`data-identity-current="${VIEWER.acting.id}"`)
    expect(page).not.toContain(`data-nav-entry="${LOGIN_ENTRY.key}"`)
    expect(page).not.toContain(`href="${LOGIN_ENTRY.href}`)
    expect(page).toContain('<input type="hidden" name="next" value="/showcase"/>')
  })

  it('登录之后右侧有消息入口；没登录时没有', async () => {
    const signedIn = await render(
      SiteHeader({ navigation: OPEN_NAVIGATION, login: OPEN_LOGIN, viewer: VIEWER, location: '/' })
    )
    expect(signedIn).toContain(`data-nav-entry="${MESSAGES_ENTRY.key}"`)
    expect(signedIn).toContain(`href="${MESSAGES_ENTRY.href}"`)

    const anonymous = await render(SiteHeader({ navigation: OPEN_NAVIGATION, login: OPEN_LOGIN }))
    expect(anonymous).not.toContain(`data-nav-entry="${MESSAGES_ENTRY.key}"`)
    expect(anonymous).not.toContain(MESSAGES_ENTRY.href)
  })

  it('有未读时入口上写着条数', async () => {
    const page = await render(
      SiteHeader({ navigation: OPEN_NAVIGATION, viewer: VIEWER, location: '/', unreadCount: 3 })
    )
    expect(page).toContain('data-unread-count="3"')
    expect(page).toContain('data-unread-badge')
    expect(page).toMatch(/data-unread-badge[^>]*>3/)
  })

  // 常年挂着的“0”会被眼睛自动忽略，真有事的那天那个“1”也就一起被忽略了。
  it('没有未读时不写 0，只有入口本身', async () => {
    const zero = await render(
      SiteHeader({ navigation: OPEN_NAVIGATION, viewer: VIEWER, location: '/', unreadCount: 0 })
    )
    expect(zero).toContain(`data-nav-entry="${MESSAGES_ENTRY.key}"`)
    expect(zero).not.toContain('data-unread-badge')

    // 不传未读数时按 0 算，与明确传 0 完全一样。
    const omitted = await render(SiteHeader({ navigation: OPEN_NAVIGATION, viewer: VIEWER, location: '/' }))
    expect(omitted).toBe(zero)
  })

  it('整页骨架把这次访问的未读数交给页头', async () => {
    const page = await render(
      SiteShell({ title: '示例', visit: { viewer: VIEWER, location: '/plaza', unreadCount: 7 } })
    )
    expect(page).toContain('data-unread-count="7"')
  })

  it('登录之后没有传当前页面时，切换身份之后回首页', async () => {
    const page = await render(SiteHeader({ navigation: OPEN_NAVIGATION, viewer: VIEWER }))
    expect(page).toContain('<input type="hidden" name="next" value="/"/>')
  })

  it('登录之后，登录入口开没开都不影响图例：页面上已经没有这个入口了', async () => {
    const page = await render(
      SiteHeader({ navigation: OPEN_NAVIGATION, login: CLOSED_LOGIN, viewer: VIEWER, location: '/' })
    )
    expect(page).not.toContain('data-nav-legend')
    expect(page).not.toContain('data-nav-available="false"')
  })

  it('没登录的写法有两种：不传 viewer，或者传 null', async () => {
    const omitted = await render(SiteHeader({ navigation: OPEN_NAVIGATION, login: OPEN_LOGIN }))
    const explicit = await render(
      SiteHeader({ navigation: OPEN_NAVIGATION, login: OPEN_LOGIN, viewer: null })
    )
    expect(explicit).toBe(omitted)
    expect(omitted).not.toContain('data-block="layouts/IdentityMenu"')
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

describe('IdentityMenu', () => {
  it('开关上写的是当前身份的名称和种类', async () => {
    const page = await render(IdentityMenu({ viewer: VIEWER, location: '/showcase' }))
    const summary = page.slice(page.indexOf('<summary'), page.indexOf('</summary>'))
    expect(summary).toContain(`data-identity-current="${VIEWER.acting.id}"`)
    expect(summary).toContain('当前身份：')
    expect(summary).toContain('测试企业甲')
    expect(summary).toContain('企业')
    expect(summary).not.toContain('测试用户')
  })

  it('默认是收起的，并带上“点外面收起”的标记', async () => {
    const page = await render(IdentityMenu({ viewer: VIEWER, location: '/showcase' }))
    const opening = page.slice(0, page.indexOf('>') + 1)
    expect(opening).toContain('<details')
    expect(opening).toContain('data-menu')
    expect(opening).not.toContain('open')
    expect(page).toContain('absolute right-0')
  })

  it('列出可以代表的全部身份：每个一个按钮，各带种类、关系、认证级别', async () => {
    const page = await render(IdentityMenu({ viewer: VIEWER, location: '/showcase' }))
    expect(countOccurrences(page, 'data-identity-option=')).toBe(VIEWER.subjects.length)
    for (const subject of VIEWER.subjects) {
      expect(page, subject.id).toContain(`<button type="submit" name="subject" value="${subject.id}"`)
      expect(page, subject.id).toContain(`data-identity-option="${subject.id}"`)
    }
    expect(page).toContain('个人 · 本人 · 已注册')
    expect(page).toContain('企业 · 管理员 · 已实名')
    expect(page).toContain('企业 · 经办人 · 已开户')
  })

  it('只有当前身份标为当前', async () => {
    const page = await render(IdentityMenu({ viewer: VIEWER, location: '/showcase' }))
    expect(countOccurrences(page, 'aria-current="true"')).toBe(1)
    expect(page).toMatch(/aria-current="true" data-identity-option="company-1"/)
    expect(countOccurrences(page, '>当前</span>')).toBe(1)
    expect(countOccurrences(page, 'data-mark="solid"')).toBe(1)
    expect(countOccurrences(page, 'data-mark="hollow"')).toBe(VIEWER.subjects.length - 1)
  })

  it('切换身份是提交表单，并带上当前页面；页面地址里的特殊字符照样安全地写进去', async () => {
    const page = await render(IdentityMenu({ viewer: VIEWER, location: '/showcase?tab=a&b=<c>' }))
    expect(page).toContain(`<form method="post" action="${ACCOUNT_PATHS.identity}">`)
    expect(page).toContain('<input type="hidden" name="next" value="/showcase?tab=a&amp;b=&lt;c&gt;"/>')
    expect(page).not.toContain('<c>')
  })

  it('有去账户页的链接和退出登录的表单', async () => {
    const page = await render(IdentityMenu({ viewer: VIEWER, location: '/showcase' }))
    expect(page).toContain(`<a href="${ACCOUNT_PATHS.account}"`)
    expect(page).toContain(`<form method="post" action="${ACCOUNT_PATHS.logout}">`)
    expect(page).toContain('data-sign-out')
    expect(page).toContain('退出登录')
  })

  it('只显示打了码的手机号', async () => {
    const page = await render(IdentityMenu({ viewer: VIEWER, location: '/showcase' }))
    expect(page).toContain('139****0001')
    expect(page).toContain('登录手机号：')
  })

  it('陈列用的写法：保持展开，排在版面里，不受“点外面收起”的脚本控制', async () => {
    const page = await render(IdentityMenu({ viewer: VIEWER, location: '/showcase', preview: true }))
    const opening = page.slice(0, page.indexOf('>') + 1)
    expect(opening).toContain('open')
    expect(opening).not.toContain('data-menu')
    expect(page).not.toContain('absolute right-0')
  })

  it('名称里的特殊字符不会被当成页面代码', async () => {
    const tricky: Viewer = {
      ...VIEWER,
      acting: { ...VIEWER.acting, name: '<img src=x onerror=alert(1)>' },
      subjects: VIEWER.subjects.map((subject) =>
        subject.id === VIEWER.acting.id ? { ...subject, name: '<img src=x onerror=alert(1)>' } : subject
      )
    }
    const page = await render(IdentityMenu({ viewer: tricky, location: '/' }))
    expect(page).not.toContain('<img')
    expect(page).toContain('&lt;img src=x onerror=alert(1)&gt;')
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
    const page = await render(SiteShell({ title: '示例', visit: ANONYMOUS, children: '正文内容' }))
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
    const page = await render(SiteShell({ title: '示例', visit: ANONYMOUS }))
    expect(countOccurrences(page, '<main')).toBe(1)
    expect(page).toContain('<a href="#main"')
    expect(page).toContain('跳到正文')
    expect(page.indexOf('href="#main"')).toBeLessThan(page.indexOf('data-block="layouts/SiteHeader"'))
  })

  it('当前栏目和页面自己的交互块按传入的输出', async () => {
    const page = await render(SiteShell({ title: '示例', visit: ANONYMOUS, scripts: ['islands/a/b.js'] }))
    expect(page).toContain('/static/islands/a/b.js?v=test')
    expect(page).toContain('/static/islands/layouts/debug.js?v=test')
  })

  it('没登录：页头右侧是“登录”，并带上当前页面；不加载菜单的脚本', async () => {
    const page = await render(
      SiteShell({ title: '示例', visit: { viewer: null, location: '/showcase', unreadCount: 0 } })
    )
    expect(page).toContain(`<a href="${LOGIN_ENTRY.href}?next=%2Fshowcase"`)
    expect(page).not.toContain('data-block="layouts/IdentityMenu"')
    expect(page).not.toContain(MENU_SCRIPT)
  })

  it('登录之后：页头右侧是身份菜单，并加载菜单的脚本；页面自己的交互块照常加载', async () => {
    const page = await render(
      SiteShell({
        title: '示例',
        visit: { viewer: VIEWER, location: '/showcase', unreadCount: 0 },
        scripts: ['islands/a/b.js']
      })
    )
    expect(page).toContain('data-block="layouts/IdentityMenu"')
    expect(page).toContain(`/static/${MENU_SCRIPT}?v=test`)
    expect(page).toContain('/static/islands/a/b.js?v=test')
    expect(page.indexOf('/static/islands/a/b.js')).toBeLessThan(page.indexOf(`/static/${MENU_SCRIPT}`))
    expect(countOccurrences(page, `/static/${MENU_SCRIPT}`)).toBe(1)
  })

  it('当前栏目交给页头', async () => {
    const page = await render(SiteShell({ title: '示例', visit: ANONYMOUS, current: 'library' }))
    // 生意库现在还没开放，不是链接，所以这里不会有“当前页”的标记；开放之后由 SiteHeader 的测试覆盖。
    expect(page).toContain('data-nav-entry="library"')
  })
})
