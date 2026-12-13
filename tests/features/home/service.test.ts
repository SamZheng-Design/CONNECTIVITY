/**
 * 首页业务流程的测试。
 *
 * 首页上“哪些入口开放了”直接取自全站导航。这里把两件事做成硬性检查：
 * 首页说的与导航一致；首页说开放的入口真的能打开。
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { getHome, PROJECT_FEED_ANCHOR } from '../../../src/features/home/service'
import app from '../../../src/index'
import { ACCOUNT_PATHS, LOGIN_ENTRY, SITE_NAVIGATION, VERIFY_ENTRY } from '../../../src/layouts/navigation'
import type { Viewer } from '../../../src/platform/viewer'
import { createMigratedDatabase } from '../../support/database'
import type { TestDatabase } from '../../support/database'

/** 首页上的入口里有要读数据库的（生意库）。给一个执行过迁移的空库。 */
let testDatabase: TestDatabase
let env: { DB: D1Database }

beforeAll(async () => {
  testDatabase = await createMigratedDatabase()
  env = { DB: testDatabase.database }
})

afterAll(async () => {
  await testDatabase.dispose()
})

const VIEWER: Viewer = {
  accountId: 'account-1',
  sessionId: 'session-1',
  phoneMasked: '138****0000',
  sessionExpiresAt: '2027-01-11T13:30:00.000Z',
  staff: false,
  acting: { id: 'company-1', kind: 'company', name: '测试企业甲', level: 'registered', scope: 'admin' },
  subjects: [
    { id: 'person-1', kind: 'person', name: '测试用户', level: 'registered', scope: 'owner' },
    { id: 'company-1', kind: 'company', name: '测试企业甲', level: 'registered', scope: 'admin' }
  ]
}

describe('首页顶部的主要动作', () => {
  it('没登录：去登录', () => {
    expect(getHome(null).action).toEqual({ kind: 'sign_in', href: LOGIN_ENTRY.href })
  })

  it('登录之后：去账户页，并带上现在代表的身份的名称、种类、级别；还没实名时另给去认证的网址', () => {
    expect(getHome(VIEWER).action).toEqual({
      kind: 'account',
      href: ACCOUNT_PATHS.account,
      actingName: '测试企业甲',
      actingKind: '企业',
      actingLevel: '已注册',
      verifyHref: VERIFY_ENTRY.href
    })
  })

  it('现在代表的是个人身份时，种类写的是“个人”', () => {
    const asPerson: Viewer = { ...VIEWER, acting: VIEWER.subjects[0] ?? VIEWER.acting }
    expect(getHome(asPerson).action).toMatchObject({ actingName: '测试用户', actingKind: '个人' })
  })

  it('当前身份已经实名或已开户：写出级别，不再给去认证的网址', () => {
    for (const level of ['verified', 'onboarded'] as const) {
      const viewer: Viewer = { ...VIEWER, acting: { ...VIEWER.acting, level } }
      expect(getHome(viewer).action, level).toMatchObject({
        actingLevel: level === 'verified' ? '已实名' : '已开户',
        verifyHref: null
      })
    }
  })
})

describe('协作怎样进行', () => {
  const { steps } = getHome(null)

  it('四步，序号从 1 连续编号，每一步都有名称和说明', () => {
    expect(steps.map((step) => step.number)).toEqual([1, 2, 3, 4])
    expect(steps.map((step) => step.title)).toEqual(['发起', '组局', '确认与签约', '到位与分账'])
    for (const step of steps) {
      expect(step.text.length, step.title).toBeGreaterThan(20)
    }
  })

  it('写明了产品定义里的几条要点：发起方只是职能角色；条款定在角色上；五种要素；四种收益；虚拟 SPV 和项目账户', () => {
    const text = steps.map((step) => step.text).join('')
    expect(text).toContain('发起方只是其中一个职能角色')
    expect(text).toContain('条款定在角色上')
    expect(text).toContain('每个角色分别计算')
    for (const word of ['资金', '人力', '时间', '渠道', '专业技能', '固定报酬', '债权', '收入分成', '股权']) {
      expect(text, word).toContain(word)
    }
    expect(text).toContain('虚拟 SPV 和项目账户')
    expect(text).toContain('标准合约')
  })

  it('不提任何具体项目，也不单独标 AI', () => {
    const text = steps.map((step) => `${step.title}${step.text}`).join('')
    expect(text).not.toMatch(/AI|人工智能|智能/)
    expect(text).not.toMatch(/万元|亿元|\d/)
  })
})

describe('平台入口', () => {
  const view = getHome(null)

  it('登录、账户、认证排在前面，后面是主导航的每一栏，顺序与页头一致', () => {
    expect(view.entries.map((entry) => entry.key)).toEqual([
      'login',
      'account',
      'verify',
      ...SITE_NAVIGATION.map((entry) => entry.key)
    ])
    expect(view.entries.slice(3).map((entry) => entry.label)).toEqual(
      SITE_NAVIGATION.map((entry) => entry.label)
    )
  })

  it('开没开与全站导航完全一致：首页不另记一份', () => {
    for (const navigation of SITE_NAVIGATION) {
      const entry = view.entries.find((candidate) => candidate.key === navigation.key)
      expect(entry?.available, navigation.key).toBe(navigation.available)
    }
    expect(view.entries.find((entry) => entry.key === 'login')?.available).toBe(LOGIN_ENTRY.available)
    expect(view.entries.find((entry) => entry.key === 'account')?.available).toBe(LOGIN_ENTRY.available)
    expect(view.entries.find((entry) => entry.key === 'verify')).toMatchObject({
      href: VERIFY_ENTRY.href,
      available: VERIFY_ENTRY.available
    })
    expect(view.openCount).toBe(view.entries.filter((entry) => entry.available).length)
  })

  it('“项目”指向首页上项目流的位置，而不是再指回首页自己；其余栏目的网址与导航一致', () => {
    expect(PROJECT_FEED_ANCHOR).toBe('projects')
    expect(view.entries.find((entry) => entry.key === 'projects')?.href).toBe('#projects')
    for (const navigation of SITE_NAVIGATION.filter((entry) => entry.key !== 'projects')) {
      expect(view.entries.find((entry) => entry.key === navigation.key)?.href, navigation.key).toBe(
        navigation.href
      )
    }
  })

  it('标识和网址都不重复，每个入口都写了里面有什么', () => {
    const keys = view.entries.map((entry) => entry.key)
    const hrefs = view.entries.map((entry) => entry.href)
    expect(new Set(keys).size).toBe(keys.length)
    expect(new Set(hrefs).size).toBe(hrefs.length)
    for (const entry of view.entries) {
      expect(entry.description.length, entry.key).toBeGreaterThan(8)
    }
  })

  it('首页说开放的入口都真的能打开（需要登录的会被带去登录）', async () => {
    const broken: string[] = []
    for (const entry of view.entries.filter((candidate) => candidate.available)) {
      const response = await app.request(entry.href.startsWith('#') ? '/' : entry.href, {}, env)
      if (response.status !== 200 && response.status !== 302) {
        broken.push(`${entry.href} → ${response.status}`)
      }
    }
    expect(broken).toEqual([])
  })

  it('入口清单与登录与否无关', () => {
    expect(getHome(VIEWER).entries).toEqual(view.entries)
    expect(getHome(VIEWER).steps).toEqual(view.steps)
  })
})
