/**
 * 运营后台业务流程的实测：后台首页的栏目、认证审核列表的页签和数目。
 * 数据库是 wrangler 在本机启动的真实 D1。审核本身的测试在 tests/features/verification/review.test.ts。
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { SectionList } from '../../../src/features/admin/components/SectionList'
import { ADMIN_PATHS } from '../../../src/features/admin/paths'
import { resolveAdminNotice } from '../../../src/features/admin/notices'
import { ADMIN_SECTIONS } from '../../../src/features/admin/sections'
import { getAdminHome, getReviewList, reviewListHref } from '../../../src/features/admin/service'
import { REGISTRY } from '../../../src/features/blueprint/registry'
import { sampleIdNumber } from '../../../src/features/verification/samples'
import { ADMIN_ENTRY } from '../../../src/layouts/navigation'
import type { Viewer } from '../../../src/platform/viewer'
import { createMigratedDatabase } from '../../support/database'
import { render } from '../../support/render'
import type { TestDatabase } from '../../support/database'
import { signIn } from '../../support/session'
import type { TestEnv } from '../../support/session'
import {
  approve,
  latestRequestIdOf,
  reject,
  signInStaff,
  submitPerson,
  viewerFor
} from '../../support/verification'

let testDatabase: TestDatabase
let env: TestEnv
let database: D1Database
let staffCookie: string
let staff: Viewer

beforeAll(async () => {
  testDatabase = await createMigratedDatabase()
  database = testDatabase.database
  env = { DB: database }
  staffCookie = await signInStaff(env, '13300000001')
  staff = await viewerFor(env, staffCookie)
})

afterAll(async () => {
  await testDatabase.dispose()
})

let phoneCounter = 0
/** 注册一个人并提交个人实名，返回他的手机号和申请的编号。 */
async function submitOne(): Promise<{ phone: string; requestId: string }> {
  phoneCounter += 1
  const phone = `130${String(phoneCounter).padStart(8, '0')}`
  const cookie = await signIn(env, phone)
  const response = await submitPerson(env, cookie, { legalName: '张三', idNumber: sampleIdNumber() })
  expect(response.status).toBe(303)
  return { phone, requestId: await latestRequestIdOf(env, phone) }
}

describe('后台的网址', () => {
  it('都在 /admin 下面；后台首页的网址与身份菜单里的入口是同一个', () => {
    expect(ADMIN_PATHS.home).toBe('/admin')
    expect(ADMIN_PATHS.home).toBe(ADMIN_ENTRY.href)
    expect(ADMIN_PATHS.verifications).toBe('/admin/verifications')
    expect(ADMIN_PATHS.verification('r-1')).toBe('/admin/verifications/r-1')
    expect(ADMIN_PATHS.approve('r-1')).toBe('/admin/verifications/r-1/approve')
    expect(ADMIN_PATHS.reject('r-1')).toBe('/admin/verifications/r-1/reject')
  })
})

describe('ADMIN_SECTIONS 后台的栏目', () => {
  it('四个栏目，名字和网址都不重复，网址都在 /admin 下面', () => {
    expect(ADMIN_SECTIONS.map((section) => section.key)).toEqual([
      'verifications',
      'templates',
      'listings',
      'content'
    ])
    expect(new Set(ADMIN_SECTIONS.map((section) => section.label)).size).toBe(ADMIN_SECTIONS.length)
    expect(new Set(ADMIN_SECTIONS.map((section) => section.href)).size).toBe(ADMIN_SECTIONS.length)
    for (const section of ADMIN_SECTIONS) {
      expect(section.href.startsWith('/admin/'), section.key).toBe(true)
      expect(section.description.length, section.key).toBeGreaterThan(5)
    }
  })

  it('每个栏目写着由哪块积木建成，而且这块积木在登记表里', () => {
    const brickIds = REGISTRY.bricks.map((brick) => brick.id)
    expect(ADMIN_SECTIONS.filter((section) => !brickIds.includes(section.brick))).toEqual([])
  })

  /**
   * 原来这一条写的是「开放 ⟺ 积木已完成」。那个写法默认一块积木只建一个栏目。
   *
   * B15 一块积木建两个栏目（上架审核、内容管理），而当时它整块还没收尾
   * （关于页入口、首页两块、几个小项还没做完）。按原来的写法，
   * 这两个**已经能用**的栏目必须标成「尚未开放」——
   * 可它们的网址真的返回 200。另一条测试（没开放的栏目打开是 404）当场抓到了这个矛盾。
   *
   * 矛盾的根子是：**标签说的是「能不能用」，不是「那块积木做完没有」。**
   * 一个点进去能用的栏目标成尚未开放，那个标签本身就是假的。
   *
   * 所以这里改成真正要守的那条：**还没开工的积木，不许有开放的入口。**
   * 开工之后，哪个栏目建好了哪个就开——它反正要受「没开放的必须 404」那一条约束。
   */
  it('还没开工的积木，不许有开放的入口', () => {
    const premature = ADMIN_SECTIONS.filter((section) => {
      const brick = REGISTRY.bricks.find((candidate) => candidate.id === section.brick)
      return section.available && brick?.status === 'planned'
    })
    expect(premature.map((section) => section.key)).toEqual([])
  })

  it('现在四个栏目都开放了', () => {
    expect(ADMIN_SECTIONS.filter((section) => section.available).map((section) => section.key)).toEqual([
      'verifications',
      'templates',
      'listings',
      'content'
    ])
  })
})

describe('resolveAdminNotice 办完一件事之后的那句结果', () => {
  it('表里有的名字给出提示；没有的、没写的返回 null', () => {
    expect(resolveAdminNotice('approved')).toMatchObject({ tone: 'success', title: '已通过。' })
    expect(resolveAdminNotice('rejected')).toMatchObject({ tone: 'success', title: '已驳回。' })
    expect(resolveAdminNotice('deleted')).toBeNull()
    expect(resolveAdminNotice('toString')).toBeNull()
    expect(resolveAdminNotice('')).toBeNull()
    expect(resolveAdminNotice(undefined)).toBeNull()
  })
})

describe('reviewListHref 某个状态的列表的网址', () => {
  it('待审核是默认的，不带参数；其余的带着状态', () => {
    expect(reviewListHref('pending')).toBe('/admin/verifications')
    expect(reviewListHref('approved')).toBe('/admin/verifications?status=approved')
    expect(reviewListHref('rejected')).toBe('/admin/verifications?status=rejected')
  })
})

describe('getAdminHome 后台首页', () => {
  it('一份申请都没有：认证审核待处理 0 件；别的栏目没有“待处理”这个说法', async () => {
    const entries = await getAdminHome(database)
    expect(entries.map((entry) => [entry.key, entry.waiting])).toEqual([
      ['verifications', 0],
      ['templates', null],
      ['listings', null],
      ['content', null]
    ])
    // 栏目本身的内容原样带着。
    expect(entries.map(({ waiting: _waiting, ...section }) => section)).toEqual(ADMIN_SECTIONS)
  })

  it('待处理的件数只数待审核的：审过的不算', async () => {
    const first = await submitOne()
    const second = await submitOne()
    await submitOne()
    const waitingOf = async (): Promise<number | null | undefined> =>
      (await getAdminHome(database)).find((entry) => entry.key === 'verifications')?.waiting
    expect(await waitingOf()).toBe(3)

    await approve(env, staffCookie, first.requestId)
    expect(await waitingOf()).toBe(2)
    await reject(env, staffCookie, second.requestId, '资料不清楚')
    expect(await waitingOf()).toBe(1)
  })
})

describe('SectionList 栏目列表', () => {
  it('开放了、但没有“待处理”这个说法的栏目：是链接，后面写“已开放”', async () => {
    const page = await render(
      SectionList({
        entries: [
          {
            key: 'templates',
            label: '模板管理',
            description: '维护生意库里的模板。',
            href: '/admin/templates',
            available: true,
            brick: 'B04',
            waiting: null
          }
        ]
      })
    )
    expect(page).toContain('<a href="/admin/templates"')
    expect(page).toContain('已开放')
    expect(page).not.toContain('待处理')
    expect(page).not.toContain('尚未开放')
  })
})

describe('getReviewList 认证审核列表', () => {
  it('三个页签按“待审核、已通过、已驳回”排列，各带数目和网址；正在看的那一个标为当前', async () => {
    const view = await getReviewList(database, 'approved', staff)
    expect(view.status).toBe('approved')
    expect(view.tabs.map((tab) => [tab.status, tab.label, tab.href, tab.active])).toEqual([
      ['pending', '待审核', '/admin/verifications', false],
      ['approved', '已通过', '/admin/verifications?status=approved', true],
      ['rejected', '已驳回', '/admin/verifications?status=rejected', false]
    ])
    expect(view.tabs.map((tab) => tab.count)).toEqual([
      view.counts.pending,
      view.counts.approved,
      view.counts.rejected
    ])
  })

  it('列出来的只有正在看的那个状态的申请，份数与页签上的数目对得上', async () => {
    const extra = await submitOne()
    for (const status of ['pending', 'approved', 'rejected'] as const) {
      const view = await getReviewList(database, status, staff)
      expect(
        view.items.every((item) => item.status === status),
        status
      ).toBe(true)
      expect(view.items, status).toHaveLength(view.counts[status])
      expect(
        view.tabs.filter((tab) => tab.active).map((tab) => tab.status),
        status
      ).toEqual([status])
    }
    const pending = await getReviewList(database, 'pending', staff)
    expect(pending.items.map((item) => item.id)).toContain(extra.requestId)
  })

  it('不是运营人员：数目照旧，但一份申请都不列', async () => {
    const outsider = await viewerFor(env, await signIn(env, '13000009999'))
    const view = await getReviewList(database, 'pending', outsider)
    expect(view.items).toEqual([])
    expect(view.counts.pending).toBeGreaterThan(0)
  })
})
