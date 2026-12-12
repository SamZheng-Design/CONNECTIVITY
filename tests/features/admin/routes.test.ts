/**
 * 运营后台的网址测试：从应用入口发真实的请求，数据库是 wrangler 在本机启动的真实 D1。
 *
 * 要紧的几条：没登录的人被带去登录；登录了但不是运营人员的，一律是“页面不存在”，
 * 与随便写一个不存在的网址得到的结果一样；自己提交的不能自己审。
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ADMIN_SECTIONS } from '../../../src/features/admin/sections'
import { sampleCreditCode, sampleIdNumber } from '../../../src/features/verification/samples'
import { maskIdNumber } from '../../../src/features/verification/schema'
import { listAuditRecords } from '../../../src/platform/repo'
import { createMigratedDatabase } from '../../support/database'
import type { TestDatabase } from '../../support/database'
import { countOccurrences } from '../../support/render'
import { getPage, postForm, signIn } from '../../support/session'
import type { TestEnv } from '../../support/session'
import {
  addCompanyAndSwitch,
  approve,
  latestRequestIdOf,
  reject,
  signInStaff,
  signInVerifiedPerson,
  submitCompany,
  submitPerson,
  viewerFor
} from '../../support/verification'

let testDatabase: TestDatabase
let env: TestEnv
let staffCookie: string
let secondStaffCookie: string
const STAFF_PHONE = '13300000001'
const SECOND_STAFF_PHONE = '13300000002'

beforeAll(async () => {
  testDatabase = await createMigratedDatabase()
  env = { DB: testDatabase.database }
  staffCookie = await signInStaff(env, STAFF_PHONE)
  secondStaffCookie = await signInStaff(env, SECOND_STAFF_PHONE)
})

afterAll(async () => {
  await testDatabase.dispose()
})

let phoneCounter = 0
function nextPhone(): string {
  phoneCounter += 1
  return `130${String(phoneCounter).padStart(8, '0')}`
}

function masked(phone: string): string {
  return `${phone.slice(0, 3)}****${phone.slice(-4)}`
}

type Applicant = { phone: string; cookie: string; requestId: string; idNumber: string }

/** 注册一个人并提交个人实名。 */
async function applicant(legalName = '张三'): Promise<Applicant> {
  const phone = nextPhone()
  const cookie = await signIn(env, phone)
  const idNumber = sampleIdNumber()
  const response = await submitPerson(env, cookie, { legalName, idNumber })
  expect(response.status).toBe(303)
  return { phone, cookie, requestId: await latestRequestIdOf(env, phone), idNumber }
}

/** 以运营人员的身份打开一页，确认是 200，返回页面内容。 */
async function adminPage(path: string, cookie = staffCookie): Promise<string> {
  const response = await getPage(env, path, cookie)
  expect(response.status, path).toBe(200)
  return response.text()
}

async function requestStatus(id: string): Promise<string | undefined> {
  const row = await env.DB.prepare('SELECT status FROM verification_requests WHERE id = ?')
    .bind(id)
    .first<{ status: string }>()
  return row?.status
}

async function levelOf(phone: string): Promise<string | undefined> {
  const row = await env.DB.prepare(
    `SELECT subjects.level AS level FROM subjects
       JOIN accounts ON accounts.id = subjects.owner_account_id
      WHERE subjects.kind = 'person' AND accounts.phone = ?`
  )
    .bind(phone)
    .first<{ level: string }>()
  return row?.level
}

/** 页签：名称、数目、是不是当前。 */
function tabsOn(page: string): { href: string; current: boolean; label: string; count: number }[] {
  const start = page.indexOf('data-tabs')
  const nav = page.slice(start, page.indexOf('</nav>', start))
  return [...nav.matchAll(/<a href="([^"]+)"([^>]*)>([^<]+)<span[^>]*>(\d+)<\/span>/g)].map((match) => ({
    href: (match[1] ?? '').replaceAll('&amp;', '&'),
    current: (match[2] ?? '').includes('aria-current="page"'),
    label: (match[3] ?? '').trim(),
    count: Number(match[4])
  }))
}

/** 列表里每一行“查看”指向的申请编号，按页面上的先后。 */
function listedIds(page: string): string[] {
  return [...page.matchAll(/data-review-open="([^"]+)"/g)].map((match) => match[1] ?? '')
}

const ADMIN_GET_PATHS = (requestId: string): string[] => [
  '/admin',
  '/admin/verifications',
  '/admin/verifications?status=approved',
  `/admin/verifications/${requestId}`
]

describe('谁能进运营后台', () => {
  it('没登录：页面带去登录并记下原处；表单带去登录，登录之后到后台首页；什么都不执行', async () => {
    const target = await applicant()
    for (const path of ADMIN_GET_PATHS(target.requestId)) {
      const response = await getPage(env, path)
      expect(response.status, path).toBe(302)
      expect(response.headers.get('location'), path).toBe(`/login?next=${encodeURIComponent(path)}`)
    }
    for (const action of ['approve', 'reject']) {
      const response = await postForm(env, `/admin/verifications/${target.requestId}/${action}`, {
        note: '没登录的人写的'
      })
      expect(response.status, action).toBe(303)
      expect(response.headers.get('location'), action).toBe('/login?next=%2Fadmin')
    }
    expect(await requestStatus(target.requestId)).toBe('pending')
  })

  it('登录了但不是运营人员：一律 404，与一个不存在的网址得到的页面一模一样；什么都不执行', async () => {
    const target = await applicant()
    const outsider = await signIn(env, nextPhone())
    const missing = await getPage(env, '/no-such-page', outsider)
    expect(missing.status).toBe(404)
    const missingBody = (await missing.text()).replace(/请求编号 [0-9a-f-]+/, '')

    for (const path of ADMIN_GET_PATHS(target.requestId)) {
      const response = await getPage(env, path, outsider)
      expect(response.status, path).toBe(404)
      const body = (await response.text()).replace(/请求编号 [0-9a-f-]+/, '')
      expect(body, path).toBe(missingBody)
      expect(body, path).not.toContain('运营后台')
    }
    for (const action of ['approve', 'reject']) {
      const response = await postForm(
        env,
        `/admin/verifications/${target.requestId}/${action}`,
        { note: '不是运营人员写的' },
        outsider
      )
      expect(response.status, action).toBe(404)
    }
    // 申请人自己也进不去，哪怕是看自己的那一份。
    expect((await getPage(env, `/admin/verifications/${target.requestId}`, target.cookie)).status).toBe(404)
    expect(await requestStatus(target.requestId)).toBe('pending')
    expect(await listAuditRecords(env.DB, 'verification_request', target.requestId)).toHaveLength(1)
  })

  it('从名单里拿掉之后，下一次请求起就进不去了', async () => {
    const phone = '13300000077'
    const cookie = await signInStaff(env, phone)
    expect((await getPage(env, '/admin', cookie)).status).toBe(200)
    await env.DB.prepare('DELETE FROM staff WHERE phone = ?').bind(phone).run()
    expect((await getPage(env, '/admin', cookie)).status).toBe(404)
    expect((await getPage(env, '/admin/verifications', cookie)).status).toBe(404)
  })

  it('运营人员代表着企业身份时照样能进：认的是登录的这个人，不是当前身份', async () => {
    const phone = '13300000078'
    const cookie = await signInStaff(env, phone)
    await addCompanyAndSwitch(env, phone, cookie, '运营人员名下的企业')
    expect((await viewerFor(env, cookie)).acting.kind).toBe('company')
    expect((await getPage(env, '/admin', cookie)).status).toBe(200)
  })
})

describe('GET /admin 后台首页', () => {
  it('套在整页骨架里；列出全部栏目，开放的是链接，没开放的不是链接并写着“尚未开放”', async () => {
    const page = await adminPage('/admin')
    expect(page).toContain('<title>运营后台 · DeepConnect</title>')
    expect(page).toContain('data-block="layouts/SiteHeader"')
    expect(page).toContain('data-block="admin/Home"')
    expect(countOccurrences(page, '<h1')).toBe(1)
    expect(countOccurrences(page, 'data-admin-section=')).toBe(ADMIN_SECTIONS.length)

    const start = page.indexOf('data-block="admin/SectionList"')
    const list = page.slice(start, page.indexOf('</ul>', start))
    for (const section of ADMIN_SECTIONS) {
      const row = list.slice(list.indexOf(`data-admin-section="${section.key}"`))
      const item = row.slice(0, row.indexOf('</li>'))
      expect(item, section.key).toContain(`data-available="${section.available ? 'true' : 'false'}"`)
      expect(item, section.key).toContain(section.label)
      expect(item.includes('<a '), section.key).toBe(section.available)
      if (section.available) {
        expect(item, section.key).toContain(`<a href="${section.href}"`)
      } else {
        expect(item, section.key).not.toContain(section.href)
        expect(item, section.key).toContain('尚未开放')
      }
    }
    const open = ADMIN_SECTIONS.filter((section) => section.available).length
    expect(page).toContain(`共 ${ADMIN_SECTIONS.length} 个栏目，已开放 ${open} 个。`)
  })

  it('认证审核后面写着待处理的件数，跟着实际情况变', async () => {
    const waitingOn = async (): Promise<number> => {
      const page = await adminPage('/admin')
      const row = page.slice(page.indexOf('data-admin-section="verifications"'))
      return Number(/待处理 (\d+) 件/.exec(row.slice(0, row.indexOf('</li>')))?.[1] ?? -1)
    }
    const before = await waitingOn()
    const target = await applicant()
    expect(await waitingOn()).toBe(before + 1)
    await approve(env, staffCookie, target.requestId)
    expect(await waitingOn()).toBe(before)
  })

  it('没开放的栏目的网址打开是 404', async () => {
    for (const section of ADMIN_SECTIONS.filter((candidate) => !candidate.available)) {
      expect((await getPage(env, section.href, staffCookie)).status, section.key).toBe(404)
    }
  })

  it('运营人员的身份菜单里有“运营后台”；别人没有', async () => {
    expect(await adminPage('/')).toMatch(/<a href="\/admin"[^>]*data-account-link="admin"/)
    const outsider = await signIn(env, nextPhone())
    expect(await (await getPage(env, '/', outsider)).text()).not.toContain('data-account-link="admin"')
  })
})

describe('GET /admin/verifications 认证审核列表', () => {
  it('默认看待审核的；三个页签各带数目，当前的那个标出来', async () => {
    const target = await applicant('王小明')
    const page = await adminPage('/admin/verifications')
    expect(page).toContain('<title>认证审核 · DeepConnect</title>')
    expect(page).toContain('data-review-status="pending"')
    const tabs = tabsOn(page)
    expect(tabs.map((tab) => [tab.label, tab.href, tab.current])).toEqual([
      ['待审核', '/admin/verifications', true],
      ['已通过', '/admin/verifications?status=approved', false],
      ['已驳回', '/admin/verifications?status=rejected', false]
    ])
    expect(tabs[0]?.count).toBe(listedIds(page).length)
    expect(listedIds(page)).toContain(target.requestId)
    // 名称和“查看”都指向这份申请：手机上“查看”要横向滑动才看得到，名称在第一屏。
    expect(countOccurrences(page, `href="/admin/verifications/${target.requestId}"`)).toBe(2)
  })

  it('每一行写着认证的名称、打了码的证件号码和打了码的手机号；原文不出现', async () => {
    const target = await applicant('王小明')
    const page = await adminPage('/admin/verifications')
    const end = page.indexOf(`data-review-open="${target.requestId}"`)
    const row = page.slice(page.lastIndexOf('<tr', end), end)
    expect(row).toContain('王小明')
    expect(row).toContain('个人实名')
    expect(row).toContain(maskIdNumber(target.idNumber))
    expect(row).toContain(masked(target.phone))
    expect(page).not.toContain(target.idNumber)
    expect(page).not.toContain(target.phone)
  })

  it('待审核的先来的排前面', async () => {
    const first = await applicant()
    const second = await applicant()
    const ids = listedIds(await adminPage('/admin/verifications'))
    expect(ids.indexOf(first.requestId)).toBeGreaterThanOrEqual(0)
    expect(ids.indexOf(first.requestId)).toBeLessThan(ids.indexOf(second.requestId))
  })

  it('通过或驳回之后，申请从“待审核”挪到对应的页签；审过的最近审的排前面', async () => {
    const approvedOne = await applicant()
    const rejectedOne = await applicant()
    const rejectedLater = await applicant()
    await approve(env, staffCookie, approvedOne.requestId)
    await reject(env, staffCookie, rejectedOne.requestId, '资料不清楚')
    await reject(env, staffCookie, rejectedLater.requestId, '照片不清楚')

    const pending = listedIds(await adminPage('/admin/verifications?status=pending'))
    for (const done of [approvedOne, rejectedOne, rejectedLater]) {
      expect(pending).not.toContain(done.requestId)
    }
    const approvedPage = await adminPage('/admin/verifications?status=approved')
    expect(approvedPage).toContain('data-review-status="approved"')
    expect(listedIds(approvedPage)).toContain(approvedOne.requestId)
    expect(tabsOn(approvedPage).map((tab) => tab.current)).toEqual([false, true, false])

    const rejectedIds = listedIds(await adminPage('/admin/verifications?status=rejected'))
    expect(rejectedIds.indexOf(rejectedLater.requestId)).toBeGreaterThanOrEqual(0)
    expect(rejectedIds.indexOf(rejectedLater.requestId)).toBeLessThan(
      rejectedIds.indexOf(rejectedOne.requestId)
    )
  })

  it('一份都没有的页签：写着“没有…的申请”', async () => {
    const empty = await createMigratedDatabase()
    try {
      const emptyEnv: TestEnv = { DB: empty.database }
      const cookie = await signInStaff(emptyEnv, STAFF_PHONE)
      for (const [status, text] of [
        ['pending', '没有待审核的申请。'],
        ['approved', '没有已通过的申请。'],
        ['rejected', '没有已驳回的申请。']
      ] as const) {
        const response = await getPage(emptyEnv, `/admin/verifications?status=${status}`, cookie)
        expect(response.status, status).toBe(200)
        const page = await response.text()
        expect(page, status).toContain(text)
        expect(listedIds(page), status).toEqual([])
        expect(page, status).not.toContain('data-review-truncated')
      }
    } finally {
      await empty.dispose()
    }
  })

  it('状态写的不是约定的值：404', async () => {
    for (const status of ['all', 'PENDING', '', "pending' OR '1'='1", '<script>']) {
      const response = await getPage(
        env,
        `/admin/verifications?status=${encodeURIComponent(status)}`,
        staffCookie
      )
      expect(response.status, status).toBe(404)
    }
  })

  it('自己提交的那一份在列表里标着“（你）”', async () => {
    const response = await submitPerson(env, secondStaffCookie, {
      legalName: '运营乙',
      idNumber: sampleIdNumber()
    })
    expect(response.status).toBe(303)
    const id = await latestRequestIdOf(env, SECOND_STAFF_PHONE)
    const rowOf = (page: string): string => {
      const end = page.indexOf(`data-review-open="${id}"`)
      return page.slice(page.lastIndexOf('<tr', end), end)
    }
    expect(rowOf(await adminPage('/admin/verifications', secondStaffCookie))).toContain('（你）')
    expect(rowOf(await adminPage('/admin/verifications', staffCookie))).not.toContain('（你）')
    await reject(env, staffCookie, id, '测试收尾')
  })

  it('申请多到一页列不完：只列前 200 份，并照实写着一共多少份', async () => {
    const full = await createMigratedDatabase()
    try {
      const fullEnv: TestEnv = { DB: full.database }
      const cookie = await signInStaff(fullEnv, STAFF_PHONE)
      const reviewer = await viewerFor(fullEnv, cookie)
      const someone = await viewerFor(fullEnv, await signIn(fullEnv, '13000008888'))
      const statement = full.database.prepare(
        `INSERT INTO verification_requests
           (id, subject_id, kind, status, legal_name, document_display, document_hash, provider_name,
            provider_outcome, submitted_by_account_id, submitted_at,
            review_id, reviewed_by_account_id, reviewed_at, review_note)
         VALUES (?, ?, 'person', 'rejected', '张三', '110105********0011', ?, 'simulated',
                 'needs_review', ?, ?, ?, ?, ?, '资料不清楚')`
      )
      const stamp = new Date().toISOString()
      await full.database.batch(
        Array.from({ length: 203 }, (_, index) =>
          statement.bind(
            crypto.randomUUID(),
            someone.acting.id,
            `hash-${index}`,
            someone.accountId,
            stamp,
            crypto.randomUUID(),
            reviewer.accountId,
            stamp
          )
        )
      )
      const page = await (await getPage(fullEnv, '/admin/verifications?status=rejected', cookie)).text()
      expect(listedIds(page)).toHaveLength(200)
      expect(page).toContain('data-review-truncated')
      expect(page).toContain('共 203 份，这里列出前 200 份。')
    } finally {
      await full.dispose()
    }
  })
})

describe('GET /admin/verifications/:id 一份申请', () => {
  it('待审核的个人实名：列出申请内容，证件号码是打了码的；有“通过”和“驳回”两张表单', async () => {
    const target = await applicant('王小明')
    const page = await adminPage(`/admin/verifications/${target.requestId}`)
    expect(page).toContain('<title>认证申请 · DeepConnect</title>')
    expect(page).toContain('data-block="admin/ReviewDetail"')
    expect(page).toContain('data-block="admin/RequestFacts"')
    expect(page).toContain('data-request-status="pending"')
    expect(page).toContain('>王小明</h1>')
    expect(page).toContain('申请认证的姓名')
    expect(page).toContain(maskIdNumber(target.idNumber))
    expect(page).not.toContain(target.idNumber)
    expect(page).toContain(masked(target.phone))
    expect(page).not.toContain(target.phone)
    // 身份现在的名称还是注册时的称呼，级别还是已注册。
    expect(page).toContain(`用户${target.phone.slice(-4)}`)
    expect(page).toContain('已注册')
    // 核验是模拟的，标着“示意”。
    expect(page).toContain('data-simulated')

    expect(page).toContain('data-block="admin/DecisionForms"')
    expect(page).toContain(`action="/admin/verifications/${target.requestId}/approve"`)
    expect(page).toContain(`action="/admin/verifications/${target.requestId}/reject"`)
    expect(countOccurrences(page, 'data-review-form=')).toBe(2)
    expect(page).not.toContain('data-review-closed')
    expect(page).not.toContain('data-review-own')
    expect(page).not.toContain('data-page-notice')
    // 面包屑能回到列表和后台首页。
    expect(page).toContain('href="/admin/verifications"')
    expect(page).toContain('href="/admin"')
  })

  it('企业认证：多一项法定代表人，信用代码完整显示', async () => {
    const phone = nextPhone()
    const cookie = await signInVerifiedPerson(env, phone, staffCookie, {
      legalName: '赵六',
      idNumber: sampleIdNumber()
    })
    await addCompanyAndSwitch(env, phone, cookie, '后台测试企业')
    const creditCode = sampleCreditCode()
    expect((await submitCompany(env, cookie, { creditCode, legalRepresentative: '李四' })).status).toBe(303)
    const id = await latestRequestIdOf(env, phone)

    const page = await adminPage(`/admin/verifications/${id}`)
    expect(page).toContain('>后台测试企业</h1>')
    expect(page).toContain('企业认证')
    expect(page).toContain('申请认证的企业名称')
    expect(page).toContain('统一社会信用代码')
    expect(page).toContain(creditCode)
    expect(page).toContain('法定代表人')
    expect(page).toContain('李四')
  })

  it('自己提交的：看得到内容，没有审核表单，写着要另一位运营人员处理', async () => {
    expect(
      (await submitPerson(env, secondStaffCookie, { legalName: '运营乙', idNumber: sampleIdNumber() })).status
    ).toBe(303)
    const id = await latestRequestIdOf(env, SECOND_STAFF_PHONE)

    const own = await adminPage(`/admin/verifications/${id}`, secondStaffCookie)
    expect(own).toContain('data-review-own')
    expect(own).toContain('这份申请是你自己提交的，不能自己审核。')
    expect(own).not.toContain('data-review-form=')

    const other = await adminPage(`/admin/verifications/${id}`, staffCookie)
    expect(other).not.toContain('data-review-own')
    expect(countOccurrences(other, 'data-review-form=')).toBe(2)
    await reject(env, staffCookie, id, '测试收尾')
  })

  it('编号写得不对、或者没有这份申请：404', async () => {
    for (const id of ['not-an-id', '123', crypto.randomUUID(), "x' OR '1'='1"]) {
      const response = await getPage(env, `/admin/verifications/${encodeURIComponent(id)}`, staffCookie)
      expect(response.status, id).toBe(404)
    }
  })
})

describe('POST /admin/verifications/:id/approve 通过', () => {
  it('通过：跳回这份申请并说一句结果；页面只剩结果，没有表单；申请人升为已实名', async () => {
    const target = await applicant('王小明')
    const response = await postForm(
      env,
      `/admin/verifications/${target.requestId}/approve`,
      { note: ' 核对  无误 ' },
      staffCookie
    )
    expect(response.status).toBe(303)
    expect(response.headers.get('location')).toBe(`/admin/verifications/${target.requestId}?notice=approved`)

    const page = await adminPage(`/admin/verifications/${target.requestId}?notice=approved`)
    expect(page).toContain('data-page-notice')
    expect(page).toContain('已通过。')
    expect(page).toContain('data-request-status="approved"')
    expect(page).toContain('data-review-closed')
    expect(page).not.toContain('data-review-form=')
    expect(page).toContain('审核时间')
    expect(page).toContain('核对 无误')
    expect(page).toContain('>审核意见</dt>')
    expect(page).toContain('结果见上面的“状态”和“审核意见”。')
    // 身份现在的名称已经换成认证的姓名。
    expect(page).toContain('已实名')
    expect(await levelOf(target.phone)).toBe('verified')

    const records = await listAuditRecords(env.DB, 'verification_request', target.requestId)
    expect(records.map((record) => record.action)).toEqual([
      'verification.submitted',
      'verification.approved'
    ])
  })

  it('备注可以不写：存成空，页面上没有“审核意见”这一项', async () => {
    const target = await applicant()
    const response = await postForm(env, `/admin/verifications/${target.requestId}/approve`, {}, staffCookie)
    expect(response.status).toBe(303)
    const row = await env.DB.prepare('SELECT review_note FROM verification_requests WHERE id = ?')
      .bind(target.requestId)
      .first<{ review_note: string | null }>()
    expect(row?.review_note).toBeNull()
    const page = await adminPage(`/admin/verifications/${target.requestId}`)
    expect(page).not.toContain('审核意见')
    expect(page).toContain('结果见上面的“状态”。')
  })

  it('备注太长：422，原页重新显示，带着写过的内容和原因；申请没有被通过', async () => {
    const target = await applicant()
    const note = '备'.repeat(201)
    const response = await postForm(
      env,
      `/admin/verifications/${target.requestId}/approve`,
      { note },
      staffCookie
    )
    expect(response.status).toBe(422)
    const page = await response.text()
    const start = page.indexOf('data-review-form="approve"')
    const form = page.slice(start, page.indexOf('</form>', start))
    expect(form).toContain('备注最多 200 个字。')
    expect(form).toContain(note)
    expect(countOccurrences(page, 'data-field="invalid"')).toBe(1)
    expect(await requestStatus(target.requestId)).toBe('pending')
    expect(await levelOf(target.phone)).toBe('registered')
  })

  it('已经审过的再提交：422，说明这一次没有执行，显示的是先前的结果', async () => {
    const target = await applicant()
    await reject(env, staffCookie, target.requestId, '资料不清楚')
    const response = await postForm(
      env,
      `/admin/verifications/${target.requestId}/approve`,
      { note: '想改主意' },
      secondStaffCookie
    )
    expect(response.status).toBe(422)
    const page = await response.text()
    expect(page).toContain('这份申请已经被审过了，这一次没有执行。')
    expect(page).toContain('data-request-status="rejected"')
    expect(page).toContain('资料不清楚')
    expect(page).not.toContain('想改主意')
    expect(await levelOf(target.phone)).toBe('registered')
  })

  it('自己提交的硬要自己通过：403，什么都不变', async () => {
    expect(
      (await submitPerson(env, secondStaffCookie, { legalName: '运营乙', idNumber: sampleIdNumber() })).status
    ).toBe(303)
    const id = await latestRequestIdOf(env, SECOND_STAFF_PHONE)
    for (const action of ['approve', 'reject']) {
      const response = await postForm(
        env,
        `/admin/verifications/${id}/${action}`,
        { note: '自己审自己' },
        secondStaffCookie
      )
      expect(response.status, action).toBe(403)
      expect(await response.text(), action).toContain('这份申请是你自己提交的，不能自己审核。')
    }
    expect(await requestStatus(id)).toBe('pending')
    expect(await levelOf(SECOND_STAFF_PHONE)).toBe('registered')
    await reject(env, staffCookie, id, '测试收尾')
  })

  it('同一个证件已经认证过别人：422，说明不能通过、请驳回；表单还在', async () => {
    const idNumber = sampleIdNumber()
    const firstPhone = nextPhone()
    const first = await signIn(env, firstPhone)
    const secondPhone = nextPhone()
    const second = await signIn(env, secondPhone)
    await submitPerson(env, first, { legalName: '张三', idNumber })
    await submitPerson(env, second, { legalName: '张三', idNumber })
    await approve(env, staffCookie, await latestRequestIdOf(env, firstPhone))
    const secondId = await latestRequestIdOf(env, secondPhone)

    const response = await postForm(env, `/admin/verifications/${secondId}/approve`, {}, staffCookie)
    expect(response.status).toBe(422)
    const page = await response.text()
    expect(page).toContain('不能通过：同一个证件已经认证过另一个身份。')
    expect(page).toContain('data-notice="error"')
    expect(page).toContain('data-request-status="pending"')
    expect(countOccurrences(page, 'data-review-form=')).toBe(2)
    expect(await levelOf(secondPhone)).toBe('registered')
  })

  it('读到申请之后、执行之前它不见了：404，什么都不变', async () => {
    const target = await applicant()
    // 申请不会被删除，正常情况下走不到这里。用一个数据库外壳让第二次读取落空，确认这种情况按“页面不存在”处理。
    let lookups = 0
    const vanishing = new Proxy(env.DB, {
      get(database, property) {
        if (property === 'prepare') {
          return (sql: string) => {
            if (sql.includes('WHERE r.id = ?')) {
              lookups += 1
              if (lookups === 2) {
                return database.prepare(sql.replace('WHERE r.id = ?', 'WHERE r.id = ? AND 1 = 0'))
              }
            }
            return database.prepare(sql)
          }
        }
        const value: unknown = Reflect.get(database, property)
        return typeof value === 'function' ? value.bind(database) : value
      }
    })
    const response = await postForm(
      { DB: vanishing },
      `/admin/verifications/${target.requestId}/approve`,
      {},
      staffCookie
    )
    expect(response.status).toBe(404)
    expect(lookups).toBe(2)
    expect(await requestStatus(target.requestId)).toBe('pending')
  })

  it('编号写得不对、或者没有这份申请：404', async () => {
    for (const id of ['not-an-id', crypto.randomUUID()]) {
      for (const action of ['approve', 'reject']) {
        const response = await postForm(
          env,
          `/admin/verifications/${id}/${action}`,
          { note: '随便写写' },
          staffCookie
        )
        expect(response.status, `${id} ${action}`).toBe(404)
      }
    }
  })
})

describe('POST /admin/verifications/:id/reject 驳回', () => {
  it('驳回：跳回这份申请并说一句结果；申请人的级别不变，认证页上看得到原因', async () => {
    const target = await applicant('王小明')
    const response = await postForm(
      env,
      `/admin/verifications/${target.requestId}/reject`,
      { note: '姓名与证件不一致' },
      staffCookie
    )
    expect(response.status).toBe(303)
    expect(response.headers.get('location')).toBe(`/admin/verifications/${target.requestId}?notice=rejected`)

    const page = await adminPage(`/admin/verifications/${target.requestId}?notice=rejected`)
    expect(page).toContain('已驳回。')
    expect(page).toContain('data-request-status="rejected"')
    expect(page).toContain('data-review-closed')
    expect(page).toContain('姓名与证件不一致')
    expect(await levelOf(target.phone)).toBe('registered')

    const applicantPage = await (await getPage(env, '/verify', target.cookie)).text()
    expect(applicantPage).toContain('data-verify-rejected')
    expect(applicantPage).toContain('姓名与证件不一致')
  })

  it('原因必须写：没写、只写了空白、只写一个字、写得太长，都是 422，申请没有被驳回', async () => {
    const target = await applicant()
    const cases: [Record<string, string>, string][] = [
      [{}, '请写明驳回的原因，至少 2 个字。'],
      [{ note: '   ' }, '请写明驳回的原因，至少 2 个字。'],
      [{ note: '差' }, '请写明驳回的原因，至少 2 个字。'],
      [{ note: '差'.repeat(201) }, '原因最多 200 个字。']
    ]
    for (const [fields, message] of cases) {
      const response = await postForm(
        env,
        `/admin/verifications/${target.requestId}/reject`,
        fields,
        staffCookie
      )
      expect(response.status, JSON.stringify(fields).slice(0, 30)).toBe(422)
      const page = await response.text()
      const start = page.indexOf('data-review-form="reject"')
      const form = page.slice(start, page.indexOf('</form>', start))
      expect(form, message).toContain(message)
      expect(countOccurrences(page, 'data-field="invalid"'), message).toBe(1)
      // 出错的是驳回那张表单，通过那张不受牵连。
      const approveStart = page.indexOf('data-review-form="approve"')
      expect(page.slice(approveStart, page.indexOf('</form>', approveStart))).not.toContain(
        'data-field="invalid"'
      )
    }
    expect(await requestStatus(target.requestId)).toBe('pending')
  })

  it('写的原因原样显示回去时是转义过的', async () => {
    const target = await applicant()
    const note = `<script>alert(1)</script>${'长'.repeat(200)}`
    const response = await postForm(
      env,
      `/admin/verifications/${target.requestId}/reject`,
      { note },
      staffCookie
    )
    expect(response.status).toBe(422)
    const page = await response.text()
    expect(page).not.toContain('<script>alert(1)</script>')
    expect(page).toContain('&lt;script&gt;alert(1)&lt;/script&gt;')
  })

  it('已经审过的再驳回：422，说明这一次没有执行', async () => {
    const target = await applicant()
    await approve(env, staffCookie, target.requestId)
    const response = await postForm(
      env,
      `/admin/verifications/${target.requestId}/reject`,
      { note: '想改主意' },
      secondStaffCookie
    )
    expect(response.status).toBe(422)
    const page = await response.text()
    expect(page).toContain('这份申请已经被审过了，这一次没有执行。')
    expect(page).toContain('data-request-status="approved"')
    expect(await levelOf(target.phone)).toBe('verified')
  })
})

describe('后台没有的网址和不支持的方法', () => {
  it('用 GET 打开通过和驳回的网址：404', async () => {
    const target = await applicant()
    for (const action of ['approve', 'reject']) {
      const response = await getPage(env, `/admin/verifications/${target.requestId}/${action}`, staffCookie)
      expect(response.status, action).toBe(404)
    }
    expect(await requestStatus(target.requestId)).toBe('pending')
  })
})
