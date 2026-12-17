/**
 * 账户功能的网址测试 · 登录之后：账户页、切换身份、添加企业、改称呼、退出登录。
 * 从应用入口发真实的请求，数据库是 wrangler 在本机启动的真实 D1。
 *
 * 登录流程本身在 routes.test.ts 里。
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { AccountPage } from '../../../src/features/auth/pages/AccountPage'
import app from '../../../src/index'
import { listAuditRecords } from '../../../src/platform/repo'
import { createMigratedDatabase } from '../../support/database'
import type { TestDatabase } from '../../support/database'
import { countOccurrences, render } from '../../support/render'
import { formBody, getPage, postForm, sessionCookieOf, signIn } from '../../support/session'
import type { TestEnv } from '../../support/session'

let testDatabase: TestDatabase
let env: TestEnv

beforeAll(async () => {
  testDatabase = await createMigratedDatabase()
  env = { DB: testDatabase.database }
})

afterAll(async () => {
  await testDatabase.dispose()
})

let phoneCounter = 0
function nextPhone(): string {
  phoneCounter += 1
  return `136${String(phoneCounter).padStart(8, '0')}`
}

function masked(phone: string): string {
  return `${phone.slice(0, 3)}****${phone.slice(-4)}`
}

async function count(sql: string, ...values: string[]): Promise<number> {
  const row = await env.DB.prepare(sql)
    .bind(...values)
    .first<{ total: number }>()
  return row?.total ?? -1
}

/** 打开账户页，返回页面内容。 */
async function accountPage(cookie: string, path = '/me/account'): Promise<string> {
  const response = await getPage(env, path, cookie)
  expect(response.status, path).toBe(200)
  return response.text()
}

/** 从账户页上读出身份列表：编号、是不是当前身份。 */
function identitiesOn(page: string): { id: string; current: boolean }[] {
  return [...page.matchAll(/data-identity="([^"]+)" data-identity-current="(true|false)"/g)].map((match) => ({
    id: match[1] ?? '',
    current: match[2] === 'true'
  }))
}

/** 添加一家企业，返回它的编号。 */
async function addCompany(cookie: string, name: string): Promise<string> {
  const before = identitiesOn(await accountPage(cookie)).map((identity) => identity.id)
  const response = await postForm(env, '/me/account/companies', { name }, cookie)
  expect(response.status, name).toBe(303)
  const added = identitiesOn(await accountPage(cookie)).find((identity) => !before.includes(identity.id))
  if (added === undefined) {
    throw new Error(`企业没有添加成功：${name}`)
  }
  return added.id
}

describe('GET /me/account 账户与身份页', () => {
  it('没登录：带去登录，并记下原处，连网址参数一起', async () => {
    const plain = await getPage(env, '/me/account')
    expect(plain.status).toBe(302)
    expect(plain.headers.get('location')).toBe('/login?next=%2Fme%2Faccount')

    const withQuery = await getPage(env, '/me/account?notice=renamed')
    expect(withQuery.headers.get('location')).toBe('/login?next=%2Fme%2Faccount%3Fnotice%3Drenamed')
  })

  it('登录凭证不对、或者是空的：按没登录处理', async () => {
    for (const cookie of ['dc_session=no-such-token', 'dc_session=', 'other=1']) {
      const response = await getPage(env, '/me/account', cookie)
      expect(response.status, cookie).toBe(302)
      expect(response.headers.get('location'), cookie).toBe('/login?next=%2Fme%2Faccount')
    }
  })

  it('刚注册：显示打了码的手机号、默认的称呼、认证级别、登录保持到什么时候', async () => {
    const phone = nextPhone()
    const page = await accountPage(await signIn(env, phone))
    expect(page).toContain('<title>账户与身份 · DeepConnect</title>')
    expect(page).toContain('data-block="auth/AccountSummary"')
    expect(page).toContain(masked(phone))
    expect(page).not.toContain(phone)
    expect(page).toMatch(new RegExp(`data-acting-name[^>]*>用户${phone.slice(-4)}<`))
    expect(page).toContain('个人 · 本人')
    expect(page).toContain('已注册')
    expect(page).toMatch(/这次登录保持到[\s\S]*?\d{4}-\d{2}-\d{2} \d{2}:\d{2}</)
    expect(countOccurrences(page, '<h1')).toBe(1)
  })

  it('页面上有这几块：身份列表、改称呼、添加企业、去认证的入口、退出登录', async () => {
    const page = await accountPage(await signIn(env, nextPhone()))
    for (const block of ['auth/IdentityList', 'auth/RenameForm', 'auth/AddCompanyForm', 'auth/SignOutForm']) {
      expect(page, block).toContain(`data-block="${block}"`)
    }
    expect(page).toContain('<form method="post" action="/me/account/name"')
    expect(page).toContain('<form method="post" action="/me/account/companies"')
    expect(page).toContain('<form method="post" action="/logout" data-block="auth/SignOutForm"')
    expect(page).toContain('data-block="auth/VerificationEntry"')
    expect(page).toMatch(/<a href="\/verify"[^>]*data-verify-entry[^>]*>去办理认证<\/a>/)
    expect(page).toContain('是“已注册”级别。')
    expect(page).toContain('共 1 个身份：1 个个人身份，0 家企业。')
  })

  it('页头右侧是身份菜单，不再有“登录”；并加载菜单的脚本', async () => {
    const page = await accountPage(await signIn(env, nextPhone()))
    expect(page).toContain('data-block="layouts/IdentityMenu"')
    expect(page).toContain('data-menu')
    expect(page).toContain('/static/islands/layouts/menu.js?v=test')
    expect(page).not.toContain('data-nav-entry="login"')
    expect(page).toContain('<input type="hidden" name="next" value="/me/account"/>')
  })

  it('登录之后打开别的页面：页头同样是身份菜单，切换身份之后回到那一页', async () => {
    const cookie = await signIn(env, nextPhone())
    const page = await (await getPage(env, '/showcase?tab=model', cookie)).text()
    // 陈列页上还有一个展开着的样品，所以一共两个。
    expect(countOccurrences(page, 'data-block="layouts/IdentityMenu"')).toBe(2)
    expect(countOccurrences(page, 'data-menu')).toBe(1)
    expect(page).toContain('<input type="hidden" name="next" value="/showcase?tab=model"/>')
    expect(page).toContain('/static/islands/layouts/menu.js?v=test')
  })

  it('跳转之后的提示：只显示名单里有的', async () => {
    const cookie = await signIn(env, nextPhone())
    const welcome = await accountPage(cookie, '/me/account?notice=welcome')
    expect(welcome).toContain('data-page-notice')
    expect(welcome).toContain('注册成功，已经登录。')
    expect(await accountPage(cookie, '/me/account?notice=company_added')).toContain('企业已添加。')
    expect(await accountPage(cookie, '/me/account?notice=renamed')).toContain('称呼已修改。')
    expect(await accountPage(cookie)).not.toContain('data-page-notice')
    expect(await accountPage(cookie, '/me/account?notice=no-such-notice')).not.toContain('data-page-notice')
  })
})

describe('账户页的边界情况', () => {
  it('访问者的身份列表里没有个人身份（数据坏了）：称呼的输入框是空的，页面不崩', async () => {
    const company = {
      id: 'company-only',
      kind: 'company',
      name: '只有企业',
      level: 'registered',
      scope: 'admin'
    } as const
    const page = await render(
      AccountPage({
        unreadCount: 0,
        viewer: {
          accountId: 'account-odd',
          sessionId: 'session-odd',
          phoneMasked: '136****0000',
          sessionExpiresAt: '2027-01-11T13:30:00.000Z',
          staff: false,
          acting: company,
          subjects: [company]
        }
      })
    )
    expect(page).toMatch(/id="person-name"[^>]*value=""/)
    expect(page).toContain('共 1 个身份：1 个个人身份，1 家企业。')
  })
})

describe('POST /me/account/companies 添加企业', () => {
  it('添加成功：跳回账户页并说明；列表里多出这家企业，添加的人是管理员；当前身份不变', async () => {
    const cookie = await signIn(env, nextPhone())
    const response = await postForm(env, '/me/account/companies', { name: '  某某  科技有限公司 ' }, cookie)
    expect(response.status).toBe(303)
    expect(response.headers.get('location')).toBe('/me/account?notice=company_added')

    const page = await accountPage(cookie)
    const identities = identitiesOn(page)
    expect(identities).toHaveLength(2)
    expect(identities.map((identity) => identity.current)).toEqual([true, false])
    expect(page).toContain('某某 科技有限公司')
    expect(page).toContain('管理员')
    expect(page).toContain('共 2 个身份：1 个个人身份，1 家企业。')
    expect(countOccurrences(page, '切换到这个身份')).toBe(1)
    // 页头的菜单里也多出这一项。
    expect(countOccurrences(page, 'data-identity-option=')).toBe(2)
  })

  it('名称不合规：原页重新显示（422），带着填过的内容和出错提示，什么都不建', async () => {
    const cookie = await signIn(env, nextPhone())
    const tooShort = await postForm(env, '/me/account/companies', { name: '甲' }, cookie)
    const shortPage = await tooShort.text()
    expect(tooShort.status).toBe(422)
    expect(shortPage).toContain('企业名称至少 2 个字。')
    expect(shortPage).toContain('id="company-name"')
    expect(shortPage).toMatch(/id="company-name"[^>]*value="甲"/)

    const tooLong = await postForm(env, '/me/account/companies', { name: '甲'.repeat(61) }, cookie)
    expect(tooLong.status).toBe(422)
    expect(await tooLong.text()).toContain('企业名称最多 60 个字。')

    const missing = await postForm(env, '/me/account/companies', {}, cookie)
    expect(missing.status).toBe(422)

    expect(identitiesOn(await accountPage(cookie))).toHaveLength(1)
  })

  it('出错时页面其余部分照常：称呼的输入框里还是现在的称呼，不是填错的企业名称', async () => {
    const phone = nextPhone()
    const cookie = await signIn(env, phone)
    const page = await (await postForm(env, '/me/account/companies', { name: '甲' }, cookie)).text()
    expect(page).toMatch(new RegExp(`id="person-name"[^>]*value="用户${phone.slice(-4)}"`))
    expect(countOccurrences(page, 'data-field="invalid"')).toBe(1)
  })

  it('重名：原页重新显示（422），说明已经添加过', async () => {
    const cookie = await signIn(env, nextPhone())
    await addCompany(cookie, '重名测试企业')
    const response = await postForm(env, '/me/account/companies', { name: ' 重名测试企业 ' }, cookie)
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('你已经添加过同名的企业。')
    expect(identitiesOn(await accountPage(cookie))).toHaveLength(2)
  })

  it('到了上限：第 21 家添加不了，并说明上限是多少', async () => {
    const cookie = await signIn(env, nextPhone())
    for (let index = 0; index < 20; index += 1) {
      const response = await postForm(
        env,
        '/me/account/companies',
        { name: `上限测试企业 ${index + 1}` },
        cookie
      )
      expect(response.status, String(index)).toBe(303)
    }
    const response = await postForm(env, '/me/account/companies', { name: '第二十一家' }, cookie)
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('一个账户最多添加 20 家企业。')
    expect(identitiesOn(await accountPage(cookie))).toHaveLength(21)
  })

  it('名称里有页面代码：照样存、照样显示，但不会被当成代码执行', async () => {
    const cookie = await signIn(env, nextPhone())
    await addCompany(cookie, '<script>alert(1)</script>')
    const page = await accountPage(cookie)
    expect(page).not.toContain('<script>alert(1)</script>')
    expect(page).toContain('&lt;script&gt;alert(1)&lt;/script&gt;')
  })

  it('没登录就提交：带去登录，什么都不建', async () => {
    const before = await count("SELECT COUNT(*) AS total FROM subjects WHERE kind = 'company'")
    const response = await postForm(env, '/me/account/companies', { name: '没登录的人添加的企业' })
    expect(response.status).toBe(303)
    expect(response.headers.get('location')).toBe('/login?next=%2Fme%2Faccount')
    expect(await count("SELECT COUNT(*) AS total FROM subjects WHERE kind = 'company'")).toBe(before)
  })
})

describe('POST /me/account/name 改称呼', () => {
  it('改了：跳回账户页并说明；页面和页头上都是新的称呼', async () => {
    const cookie = await signIn(env, nextPhone())
    const response = await postForm(env, '/me/account/name', { name: '  张   三 ' }, cookie)
    expect(response.status).toBe(303)
    expect(response.headers.get('location')).toBe('/me/account?notice=renamed')

    const page = await accountPage(cookie)
    expect(page).toMatch(/data-acting-name[^>]*>张 三</)
    expect(page).toMatch(/id="person-name"[^>]*value="张 三"/)
    expect(page.slice(page.indexOf('<summary'), page.indexOf('</summary>'))).toContain('张 三')
  })

  it('和现在的一样：跳回账户页，不说“已修改”', async () => {
    const phone = nextPhone()
    const cookie = await signIn(env, phone)
    const response = await postForm(env, '/me/account/name', { name: `用户${phone.slice(-4)}` }, cookie)
    expect(response.status).toBe(303)
    expect(response.headers.get('location')).toBe('/me/account')
  })

  it('不合规：原页重新显示（422），带着填过的内容和出错提示，称呼不变', async () => {
    const phone = nextPhone()
    const cookie = await signIn(env, phone)
    const empty = await postForm(env, '/me/account/name', { name: '   ' }, cookie)
    expect(empty.status).toBe(422)
    expect(await empty.text()).toContain('请填写称呼。')

    const tooLong = await postForm(env, '/me/account/name', { name: '甲'.repeat(31) }, cookie)
    const page = await tooLong.text()
    expect(tooLong.status).toBe(422)
    expect(page).toContain('称呼最多 30 个字。')
    expect(page).toMatch(new RegExp(`id="person-name"[^>]*value="${'甲'.repeat(31)}"`))

    expect(await accountPage(cookie)).toMatch(new RegExp(`data-acting-name[^>]*>用户${phone.slice(-4)}<`))
  })

  it('没登录就提交：带去登录', async () => {
    const response = await postForm(env, '/me/account/name', { name: '没登录的人' })
    expect(response.status).toBe(303)
    expect(response.headers.get('location')).toBe('/login?next=%2Fme%2Faccount')
  })
})

describe('POST /identity 切换身份', () => {
  it('切换到自己代表的企业：之后账户页和页头上的当前身份都是它', async () => {
    const cookie = await signIn(env, nextPhone())
    const companyId = await addCompany(cookie, '切换测试企业')
    const response = await postForm(env, '/identity', { subject: companyId }, cookie)
    expect(response.status).toBe(303)
    expect(response.headers.get('location')).toBe('/me/account')

    const page = await accountPage(cookie)
    expect(page).toMatch(/data-acting-name[^>]*>切换测试企业</)
    expect(page).toContain('企业 · 管理员')
    expect(page).toContain(`<summary`)
    expect(page).toContain(`data-identity-current="${companyId}"`)
    expect(identitiesOn(page).find((identity) => identity.current)?.id).toBe(companyId)
  })

  it('再切换回个人身份', async () => {
    const cookie = await signIn(env, nextPhone())
    const personId = identitiesOn(await accountPage(cookie))[0]?.id ?? ''
    const companyId = await addCompany(cookie, '来回切换的企业')
    await postForm(env, '/identity', { subject: companyId }, cookie)
    const response = await postForm(env, '/identity', { subject: personId }, cookie)
    expect(response.status).toBe(303)
    expect(identitiesOn(await accountPage(cookie)).find((identity) => identity.current)?.id).toBe(personId)
  })

  it('切换之后回到原处；回去的地址不安全时去账户页', async () => {
    const cookie = await signIn(env, nextPhone())
    const companyId = await addCompany(cookie, '带着原处切换的企业')
    const back = await postForm(env, '/identity', { subject: companyId, next: '/showcase?tab=model' }, cookie)
    expect(back.headers.get('location')).toBe('/showcase?tab=model')

    for (const next of ['https://evil.example/', '//evil.example', '/\\evil.example']) {
      const response = await postForm(env, '/identity', { subject: companyId, next }, cookie)
      expect(response.status, next).toBe(303)
      expect(response.headers.get('location'), next).toBe('/me/account')
    }
  })

  it('要切换到的就是现在的身份：照常跳转，不报错', async () => {
    const cookie = await signIn(env, nextPhone())
    const personId = identitiesOn(await accountPage(cookie))[0]?.id ?? ''
    const response = await postForm(env, '/identity', { subject: personId, next: '/showcase' }, cookie)
    expect(response.status).toBe(303)
    expect(response.headers.get('location')).toBe('/showcase')
  })

  it('别人的身份切换不过去：403，说明原因，当前身份不变', async () => {
    const mine = await signIn(env, nextPhone())
    const theirs = await signIn(env, nextPhone())
    const theirPerson = identitiesOn(await accountPage(theirs))[0]?.id ?? ''
    const theirCompany = await addCompany(theirs, '别人的企业')
    const myPerson = identitiesOn(await accountPage(mine))[0]?.id ?? ''

    for (const subject of [theirPerson, theirCompany, crypto.randomUUID()]) {
      const response = await postForm(env, '/identity', { subject, next: '/showcase' }, mine)
      const page = await response.text()
      expect(response.status, subject).toBe(403)
      expect(page, subject).toContain('data-block="layouts/ErrorPage"')
      expect(page, subject).toContain('不能切换到这个身份。')
      expect(page, subject).toContain('你只能切换到自己的个人身份，或者你所代表的企业。')
    }
    expect(identitiesOn(await accountPage(mine)).find((identity) => identity.current)?.id).toBe(myPerson)
  })

  it('编号没写、或者写得不对：同样是 403', async () => {
    const cookie = await signIn(env, nextPhone())
    for (const fields of [{}, { subject: '' }, { subject: 'not-an-id' }, { subject: "x' OR '1'='1" }]) {
      const response = await postForm(env, '/identity', fields as Record<string, string>, cookie)
      expect(response.status, JSON.stringify(fields)).toBe(403)
    }
  })

  it('没登录就提交：带去登录', async () => {
    const response = await postForm(env, '/identity', { subject: crypto.randomUUID() })
    expect(response.status).toBe(303)
    expect(response.headers.get('location')).toBe('/login?next=%2Fme%2Faccount')
  })

  it('操作记录里的请求编号，就是这次响应头里的请求编号', async () => {
    const cookie = await signIn(env, nextPhone())
    const companyId = await addCompany(cookie, '核对请求编号的企业')
    const response = await postForm(env, '/identity', { subject: companyId }, cookie)
    const session = await env.DB.prepare('SELECT id FROM sessions WHERE acting_subject_id = ?')
      .bind(companyId)
      .first<{ id: string }>()
    const records = await listAuditRecords(env.DB, 'session', session?.id ?? '')
    expect(records.map((record) => record.action)).toEqual(['session.started', 'session.identity_switched'])
    expect(records[1]?.requestId).toBe(response.headers.get('X-Request-Id'))
  })
})

describe('POST /logout 退出登录', () => {
  it('退出：跳到登录页并说明；浏览器丢掉登录凭证；原来的凭证从此无效', async () => {
    const cookie = await signIn(env, nextPhone())
    const response = await postForm(env, '/logout', {}, cookie)
    expect(response.status).toBe(303)
    expect(response.headers.get('location')).toBe('/login?notice=signed_out')
    const header = response.headers.get('set-cookie') ?? ''
    expect(header).toContain('dc_session=;')
    expect(header).toContain('Max-Age=0')
    expect(header).toContain('Path=/')
    expect(sessionCookieOf(response)).toBeNull()

    // 即使有人留着原来的凭证，也已经没用了。
    const after = await getPage(env, '/me/account', cookie)
    expect(after.status).toBe(302)
    expect(after.headers.get('location')).toBe('/login?next=%2Fme%2Faccount')

    const landing = await (await getPage(env, '/login?notice=signed_out')).text()
    expect(landing).toContain('已退出登录。')
  })

  it('只退出这一次登录：同一个账户在另一台设备上的登录不受影响', async () => {
    const phone = nextPhone()
    const laptop = await signIn(env, phone)
    const mobile = await signIn(env, phone)
    await postForm(env, '/logout', {}, laptop)
    expect((await getPage(env, '/me/account', laptop)).status).toBe(302)
    expect((await getPage(env, '/me/account', mobile)).status).toBe(200)
  })

  it('没登录、或者凭证已经失效时提交：照常跳到登录页，不报错', async () => {
    const anonymous = await postForm(env, '/logout', {})
    expect(anonymous.status).toBe(303)
    expect(anonymous.headers.get('location')).toBe('/login?notice=signed_out')

    const stale = await postForm(env, '/logout', {}, 'dc_session=no-such-token')
    expect(stale.status).toBe(303)
    expect(stale.headers.get('set-cookie') ?? '').toContain('Max-Age=0')
  })

  it('退出之后可以重新登录，身份和企业都还在', async () => {
    const phone = nextPhone()
    const first = await signIn(env, phone)
    await addCompany(first, '退出之后还在的企业')
    await postForm(env, '/logout', {}, first)
    const second = await signIn(env, phone)
    const page = await accountPage(second)
    expect(identitiesOn(page)).toHaveLength(2)
    expect(page).toContain('退出之后还在的企业')
  })
})

describe('从别的网站发来的提交', () => {
  it('带着有效的登录凭证也不执行：添加企业、改称呼、切换身份、退出登录，一律 403', async () => {
    const phone = nextPhone()
    const cookie = await signIn(env, phone)
    const companyId = await addCompany(cookie, '跨站测试用的企业')
    const attempts: [string, Record<string, string>][] = [
      ['/me/account/companies', { name: '别的网站替我添加的企业' }],
      ['/me/account/name', { name: '别的网站替我改的称呼' }],
      ['/identity', { subject: companyId }],
      ['/logout', {}]
    ]
    for (const [path, fields] of attempts) {
      const response = await app.request(
        path,
        { method: 'POST', body: formBody(fields), headers: { cookie, 'Sec-Fetch-Site': 'cross-site' } },
        env
      )
      expect(response.status, path).toBe(403)
      expect(await response.text(), path).toContain('这次提交不是从本站页面发出的，没有执行。')
    }

    // 什么都没变：还登录着，还是个人身份，称呼没改，企业没多。
    const page = await accountPage(cookie)
    expect(page).toMatch(new RegExp(`data-acting-name[^>]*>用户${phone.slice(-4)}<`))
    expect(identitiesOn(page)).toHaveLength(2)
    expect(page).not.toContain('别的网站替我')
  })

  it('本站页面自己发出的提交照常执行', async () => {
    const cookie = await signIn(env, nextPhone())
    const response = await app.request(
      '/me/account/name',
      {
        method: 'POST',
        body: formBody({ name: '本站提交' }),
        headers: { cookie, 'Sec-Fetch-Site': 'same-origin' }
      },
      env
    )
    expect(response.status).toBe(303)
    expect(await accountPage(cookie)).toMatch(/data-acting-name[^>]*>本站提交</)
  })
})
