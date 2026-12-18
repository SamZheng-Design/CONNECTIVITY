/**
 * 认证功能的网址测试：从应用入口发真实的请求，数据库是 wrangler 在本机启动的真实 D1。
 * 审核经由运营后台的真实网址，不绕过。
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { MAX_OPERATORS_PER_COMPANY } from '../../../src/features/auth/subjects.service'
import { VerifyPage } from '../../../src/features/verification/pages/VerifyPage'
import { sampleCreditCode, sampleIdNumber } from '../../../src/features/verification/samples'
import {
  creditCodeSchema,
  idNumberSchema,
  maskIdNumber,
  VERIFICATION_WINDOW_LIMIT
} from '../../../src/features/verification/schema'
import { getOnboardingState } from '../../../src/features/verification/onboard.service'
import { getVerificationState } from '../../../src/features/verification/service'
import { parseField } from '../../../src/platform/forms'
import type { Viewer } from '../../../src/platform/viewer'
import { createMigratedDatabase } from '../../support/database'
import type { TestDatabase } from '../../support/database'
import { countOccurrences, render } from '../../support/render'
import { getPage, postForm, signIn } from '../../support/session'
import type { TestEnv } from '../../support/session'
import {
  addCompanyAndSwitch,
  addVerifiedCompany,
  approve,
  latestRequestIdOf,
  reject,
  signInStaff,
  signInVerifiedPerson,
  submitCompany,
  submitPerson,
  switchTo,
  viewerFor
} from '../../support/verification'

let testDatabase: TestDatabase
let env: TestEnv
let staffCookie: string

beforeAll(async () => {
  testDatabase = await createMigratedDatabase()
  env = { DB: testDatabase.database }
  staffCookie = await signInStaff(env, '13300000001')
})

afterAll(async () => {
  await testDatabase.dispose()
})

let phoneCounter = 0
function nextPhone(): string {
  phoneCounter += 1
  return `131${String(phoneCounter).padStart(8, '0')}`
}

function masked(phone: string): string {
  return `${phone.slice(0, 3)}****${phone.slice(-4)}`
}

type Person = { phone: string; cookie: string }

async function newPerson(): Promise<Person> {
  const phone = nextPhone()
  return { phone, cookie: await signIn(env, phone) }
}

async function verifiedPerson(legalName = '张三'): Promise<Person> {
  const phone = nextPhone()
  const cookie = await signInVerifiedPerson(env, phone, staffCookie, {
    legalName,
    idNumber: sampleIdNumber()
  })
  return { phone, cookie }
}

let companyCounter = 0
function nextCompanyName(): string {
  companyCounter += 1
  return `认证页测试企业第${companyCounter}号`
}

/** 一个已经实名的人，名下有一家已经通过认证的企业，当前身份停在这家企业上。 */
async function verifiedCompany(): Promise<{ admin: Person; id: string; name: string }> {
  const admin = await verifiedPerson('管理员甲')
  const name = nextCompanyName()
  const id = await addVerifiedCompany(env, admin.phone, admin.cookie, staffCookie, {
    name,
    creditCode: sampleCreditCode()
  })
  return { admin, id, name }
}

/** 打开认证页，确认是 200，返回页面内容。 */
async function verifyPage(cookie: string, path = '/verify'): Promise<string> {
  const response = await getPage(env, path, cookie)
  expect(response.status, path).toBe(200)
  return response.text()
}

/** 页面上“办理”那一段现在是什么状态。 */
function stateOf(page: string): string | undefined {
  expect(countOccurrences(page, 'data-verify-state=')).toBe(1)
  return /data-verify-state="([^"]+)"/.exec(page)?.[1]
}

/** 取出页面上的某一张表单。没有时返回 null。 */
function formOf(page: string, name: 'person' | 'company' | 'operator'): string | null {
  const start = page.indexOf(`data-verify-form="${name}"`)
  return start === -1 ? null : page.slice(start, page.indexOf('</form>', start))
}

async function count(sql: string, ...values: string[]): Promise<number> {
  const row = await env.DB.prepare(sql)
    .bind(...values)
    .first<{ total: number }>()
  return row?.total ?? -1
}

function requestsOf(phone: string): Promise<number> {
  return count(
    `SELECT COUNT(*) AS total FROM verification_requests
      WHERE submitted_by_account_id = (SELECT id FROM accounts WHERE phone = ?)`,
    phone
  )
}

/** 一家企业的代表关系：编号和权限范围。 */
async function representationsOf(subjectId: string): Promise<{ id: string; scope: string }[]> {
  const rows = await env.DB.prepare('SELECT id, scope FROM representations WHERE subject_id = ?')
    .bind(subjectId)
    .all<{ id: string; scope: string }>()
  return rows.results
}

describe('GET /verify 认证页', () => {
  it('没登录：带去登录，并记下原处，连“办完回到哪里”一起', async () => {
    const plain = await getPage(env, '/verify')
    expect(plain.status).toBe(302)
    expect(plain.headers.get('location')).toBe('/login?next=%2Fverify')

    const withNext = await getPage(env, '/verify?next=%2Fprojects%2Fnew')
    expect(withNext.status).toBe(302)
    expect(withNext.headers.get('location')).toBe('/login?next=%2Fverify%3Fnext%3D%252Fprojects%252Fnew')
  })

  it('刚注册的人：套在整页骨架里，写着当前身份和级别，可以办个人实名', async () => {
    const person = await newPerson()
    const page = await verifyPage(person.cookie)
    expect(page).toContain('<title>认证 · DeepConnect</title>')
    expect(page).toContain('data-block="layouts/SiteHeader"')
    expect(countOccurrences(page, '<h1')).toBe(1)
    expect(page).toContain('data-block="verification/Summary"')
    expect(page).toContain(`用户${person.phone.slice(-4)}`)
    expect(page).toContain('data-verify-level="registered"')
    expect(stateOf(page)).toBe('open')
    expect(page).toContain('个人实名</h2>')

    const form = formOf(page, 'person')
    expect(form).not.toBeNull()
    expect(page).toContain('action="/verify/person"')
    expect(form).toContain('name="legalName"')
    expect(form).toContain('name="idNumber"')
    expect(formOf(page, 'company')).toBeNull()
    // 个人身份没有“代表与经办人”这一段。
    expect(page).not.toContain('data-block="verification/OperatorsPanel"')
    expect(page).not.toContain('data-page-notice')
  })

  it('实名核验是模拟的：页面上标着“示意”，并给出一个过得了核对的示例号码', async () => {
    const page = await verifyPage((await newPerson()).cookie)
    expect(page).toContain('data-simulated')
    expect(page).toContain('实名核验是模拟的')
    expect(countOccurrences(page, 'data-sample-number')).toBe(1)
    const sample = /data-sample-number[^>]*>\s*([0-9X]+)\s*</.exec(page)?.[1] ?? ''
    expect(parseField(idNumberSchema, sample)).toEqual({ ok: true, value: sample })
  })

  it('三个级别都列着：达到了哪一级、每一级能做什么', async () => {
    const page = await verifyPage((await newPerson()).cookie)
    const levels = [...page.matchAll(/data-level="([^"]+)" data-level-reached="(true|false)"/g)].map(
      (match) => [match[1], match[2]]
    )
    expect(levels).toEqual([
      ['registered', 'true'],
      ['verified', 'false'],
      ['onboarded', 'false']
    ])
    expect(page).toContain('可以做：发起项目、确认方案、看 Marketplace 上项目的详情、认购')
    expect(page).toContain('可以做：签约、出资、收款')
  })

  it('带着“办完回到哪里”来的：表单里带着它；不是站内路径的、指向认证页自己的都丢掉', async () => {
    const person = await newPerson()
    const kept = formOf(await verifyPage(person.cookie, '/verify?next=%2Fprojects%2Fnew'), 'person')
    expect(kept).toContain('<input type="hidden" name="next" value="/projects/new"/>')

    for (const next of ['https://evil.example/', '//evil.example/', '/verify', '/verify?notice=submitted']) {
      const form = formOf(
        await verifyPage(person.cookie, `/verify?next=${encodeURIComponent(next)}`),
        'person'
      )
      expect(form, next).not.toBeNull()
      expect(form, next).not.toContain('name="next"')
    }
  })

  it('网址里的提示名字不在表里：不显示任何提示', async () => {
    const person = await newPerson()
    expect(await verifyPage(person.cookie, '/verify?notice=no-such-notice')).not.toContain('data-page-notice')
    expect(await verifyPage(person.cookie, '/verify?notice=%3Cscript%3E')).not.toContain('data-page-notice')
  })

  it('已经实名、又被带来认证：不显示页面，直接回到原处；没带原处就照常显示', async () => {
    const person = await verifiedPerson()
    const back = await getPage(env, '/verify?next=%2Fprojects%2Fnew', person.cookie)
    expect(back.status).toBe(302)
    expect(back.headers.get('location')).toBe('/projects/new')

    const page = await verifyPage(person.cookie)
    expect(stateOf(page)).toBe('verified')
    // 指向认证页自己的“原处”不算数，不会原地打转。
    expect((await getPage(env, '/verify?next=%2Fverify', person.cookie)).status).toBe(200)
  })
})

describe('POST /verify/person 提交个人实名', () => {
  it('没登录：带去登录，登录之后到认证页；什么都不存', async () => {
    const before = await count('SELECT COUNT(*) AS total FROM verification_requests')
    const response = await postForm(env, '/verify/person', { legalName: '张三', idNumber: sampleIdNumber() })
    expect(response.status).toBe(303)
    expect(response.headers.get('location')).toBe('/login?next=%2Fverify')
    expect(await count('SELECT COUNT(*) AS total FROM verification_requests')).toBe(before)
  })

  it('提交成功：跳回认证页并说一句结果；页面换成“审核中”，证件号码是打了码的，表单不再出现', async () => {
    const person = await newPerson()
    const idNumber = sampleIdNumber()
    const response = await submitPerson(env, person.cookie, { legalName: ' 王 小明 ', idNumber })
    expect(response.status).toBe(303)
    expect(response.headers.get('location')).toBe('/verify?notice=submitted')

    const page = await verifyPage(person.cookie, '/verify?notice=submitted')
    expect(page).toContain('data-page-notice')
    expect(page).toContain('认证申请已提交。')
    expect(stateOf(page)).toBe('pending')
    expect(page).toContain('data-request-status="pending"')
    expect(page).toContain('王 小明')
    expect(page).toContain(maskIdNumber(idNumber))
    expect(page).not.toContain(idNumber)
    expect(formOf(page, 'person')).toBeNull()
    expect(page).not.toContain('data-sample-number')
    // 审核通过之前级别不变。
    expect(page).toContain('data-verify-level="registered"')
  })

  it('小写的 x 结尾、中间带空格的号码也收：整理之后再核对', async () => {
    const person = await newPerson()
    let idNumber = sampleIdNumber()
    while (!idNumber.endsWith('X')) {
      idNumber = sampleIdNumber()
    }
    const typed = `${idNumber.slice(0, 6)} ${idNumber.slice(6, 14)} ${idNumber.slice(14).toLowerCase()}`
    expect((await submitPerson(env, person.cookie, { legalName: '张三', idNumber: typed })).status).toBe(303)
    expect(await verifyPage(person.cookie)).toContain(maskIdNumber(idNumber))
  })

  it('填错了：422，原页重新显示，带着填过的内容和每一项的原因；什么都不存', async () => {
    const person = await newPerson()
    const response = await submitPerson(env, person.cookie, {
      legalName: '张',
      idNumber: '11010519900101123X'
    })
    expect(response.status).toBe(422)
    const page = await response.text()
    const form = formOf(page, 'person') ?? ''
    expect(countOccurrences(form, 'data-field="invalid"')).toBe(2)
    expect(form).toContain('姓名至少 2 个字。')
    expect(form).toContain('value="张"')
    expect(form).toContain('value="11010519900101123X"')
    expect(countOccurrences(form, 'aria-invalid="true"')).toBe(2)
    expect(stateOf(page)).toBe('open')
    expect(await requestsOf(person.phone)).toBe(0)

    // 只错一项时，只标那一项。
    const onlyName = await submitPerson(env, person.cookie, { legalName: '', idNumber: sampleIdNumber() })
    expect(onlyName.status).toBe(422)
    expect(countOccurrences(formOf(await onlyName.text(), 'person') ?? '', 'data-field="invalid"')).toBe(1)
    const onlyNumber = await submitPerson(env, person.cookie, { legalName: '张三', idNumber: '123' })
    expect(onlyNumber.status).toBe(422)
    expect(countOccurrences(formOf(await onlyNumber.text(), 'person') ?? '', 'data-field="invalid"')).toBe(1)
    expect(await requestsOf(person.phone)).toBe(0)
  })

  it('填的内容原样显示回去时是转义过的', async () => {
    const person = await newPerson()
    const response = await submitPerson(env, person.cookie, {
      legalName: '<script>alert(1)</script>',
      idNumber: '"><img src=x>'
    })
    expect(response.status).toBe(422)
    const page = await response.text()
    expect(page).not.toContain('<script>alert(1)</script>')
    expect(page).not.toContain('<img src=x>')
    expect(page).toContain('&lt;script&gt;alert(1)&lt;/script&gt;')
  })

  it('已经有一份在审核：第二次提交 422，页面顶部说明，只有一份申请', async () => {
    const person = await newPerson()
    await submitPerson(env, person.cookie, { legalName: '张三', idNumber: sampleIdNumber() })
    const again = await submitPerson(env, person.cookie, { legalName: '张三', idNumber: sampleIdNumber() })
    expect(again.status).toBe(422)
    const page = await again.text()
    expect(page).toContain('这个身份已经有一份申请正在审核，这一次没有提交。')
    expect(stateOf(page)).toBe('pending')
    expect(await requestsOf(person.phone)).toBe(1)
  })

  it('已经通过：再提交 422，说明不需要再提交', async () => {
    const person = await verifiedPerson()
    const again = await submitPerson(env, person.cookie, { legalName: '张三', idNumber: sampleIdNumber() })
    expect(again.status).toBe(422)
    expect(await again.text()).toContain('这个身份已经通过认证，不需要再提交。')
    expect(await requestsOf(person.phone)).toBe(1)
  })

  it('当前身份是企业：不能办个人实名，422，提示先切换', async () => {
    const person = await newPerson()
    await addCompanyAndSwitch(env, person.phone, person.cookie, nextCompanyName())
    const response = await submitPerson(env, person.cookie, { legalName: '张三', idNumber: sampleIdNumber() })
    expect(response.status).toBe(422)
    const page = await response.text()
    expect(page).toContain('当前身份是企业，不能办理个人实名。')
    expect(page).toContain('data-notice="error"')
    expect(await requestsOf(person.phone)).toBe(0)
  })

  it('这个号码已经认证过别人：422，原因标在号码那一项上', async () => {
    const idNumber = sampleIdNumber()
    await signInVerifiedPerson(env, nextPhone(), staffCookie, { legalName: '张三', idNumber })
    const person = await newPerson()
    const response = await submitPerson(env, person.cookie, { legalName: '李四', idNumber })
    expect(response.status).toBe(422)
    const form = formOf(await response.text(), 'person') ?? ''
    expect(form).toContain('这个身份证号码已经认证过另一个身份。')
    expect(countOccurrences(form, 'data-field="invalid"')).toBe(1)
    expect(form).toContain('value="李四"')
    expect(await requestsOf(person.phone)).toBe(0)
  })

  it(`一天最多提交 ${VERIFICATION_WINDOW_LIMIT} 次：再多就是 429，告诉他过一天再试`, async () => {
    const person = await newPerson()
    for (let round = 0; round < VERIFICATION_WINDOW_LIMIT; round += 1) {
      const response = await submitPerson(env, person.cookie, {
        legalName: '张三',
        idNumber: sampleIdNumber()
      })
      expect(response.status, String(round)).toBe(303)
      await reject(env, staffCookie, await latestRequestIdOf(env, person.phone), '资料不清楚')
    }
    const over = await submitPerson(env, person.cookie, { legalName: '张三', idNumber: sampleIdNumber() })
    expect(over.status).toBe(429)
    const page = await over.text()
    expect(page).toContain('这个身份提交认证太频繁了。')
    expect(page).toContain('请过一天再试。')
    // 填过的内容还在，不用重填。
    expect(formOf(page, 'person')).toContain('value="张三"')
    expect(await requestsOf(person.phone)).toBe(VERIFICATION_WINDOW_LIMIT)
  })
})

describe('审核之后的认证页', () => {
  it('通过：页面换成“已通过”，级别是已实名，称呼换成认证的姓名；能回到提交之前那一页', async () => {
    const person = await newPerson()
    const submitted = await submitPerson(env, person.cookie, {
      legalName: '王小明',
      idNumber: sampleIdNumber(),
      next: '/projects/new?from=verify'
    })
    expect(submitted.status).toBe(303)
    // 审核期间没有“回到之前那一页”。
    expect(await verifyPage(person.cookie)).not.toContain('data-verify-resume')

    await approve(env, staffCookie, await latestRequestIdOf(env, person.phone), '核对无误')

    const page = await verifyPage(person.cookie)
    expect(stateOf(page)).toBe('verified')
    expect(page).toContain('data-verify-level="verified"')
    expect(page).toContain('“王小明”已经通过个人实名。')
    expect(page).toContain('data-request-status="approved"')
    expect(page).toContain('核对无误')
    expect(page).toMatch(/<a href="\/projects\/new\?from=verify"[^>]*data-verify-resume/)
    expect(formOf(page, 'person')).toBeNull()
    const levels = [...page.matchAll(/data-level-reached="(true|false)"/g)].map((match) => match[1])
    expect(levels).toEqual(['true', 'true', 'false'])
  })

  it('提交时没带原处、或者带的原处不能用：通过之后没有“回到之前那一页”，库里也不存', async () => {
    for (const next of [undefined, '/verify?notice=submitted', 'https://evil.example/', '//evil.example']) {
      const person = await newPerson()
      const fields = { legalName: '张三', idNumber: sampleIdNumber() }
      await submitPerson(env, person.cookie, next === undefined ? fields : { ...fields, next })
      const id = await latestRequestIdOf(env, person.phone)
      const row = await env.DB.prepare('SELECT return_to FROM verification_requests WHERE id = ?')
        .bind(id)
        .first<{ return_to: string | null }>()
      expect(row?.return_to, String(next)).toBeNull()
      await approve(env, staffCookie, id)
      expect(await verifyPage(person.cookie), String(next)).not.toContain('data-verify-resume')
    }
  })

  it('驳回：页面回到可以提交的样子，写着驳回的原因；原因是转义过的', async () => {
    const person = await newPerson()
    await submitPerson(env, person.cookie, { legalName: '王小明', idNumber: sampleIdNumber() })
    await reject(env, staffCookie, await latestRequestIdOf(env, person.phone), '姓名与证件 <b>不一致</b>')

    const page = await verifyPage(person.cookie)
    expect(stateOf(page)).toBe('open')
    expect(countOccurrences(page, 'data-verify-rejected')).toBe(1)
    expect(page).toContain('上一次申请被驳回，可以改了资料再提交。')
    expect(page).toContain('姓名与证件 &lt;b&gt;不一致&lt;/b&gt;')
    expect(page).not.toContain('<b>不一致</b>')
    expect(formOf(page, 'person')).not.toBeNull()
    expect(page).toContain('data-verify-level="registered"')

    // 改了再交，可以。
    const again = await submitPerson(env, person.cookie, { legalName: '王晓明', idNumber: sampleIdNumber() })
    expect(again.status).toBe(303)
    expect(stateOf(await verifyPage(person.cookie))).toBe('pending')
  })
})

describe('企业认证', () => {
  it('本人还没实名：先办个人实名，页面上有一个切换到个人身份的按钮，切换之后回到认证页', async () => {
    const person = await newPerson()
    const personSubjectId = (await viewerFor(env, person.cookie)).acting.id
    const name = nextCompanyName()
    await addCompanyAndSwitch(env, person.phone, person.cookie, name)

    const page = await verifyPage(person.cookie)
    expect(stateOf(page)).toBe('person_first')
    expect(page).toContain('先完成你本人的个人实名，再办企业认证。')
    expect(page).toContain(name)
    expect(page).toContain('企业认证</h2>')
    expect(formOf(page, 'company')).toBeNull()
    const start = page.indexOf('data-verify-state="person_first"')
    const block = page.slice(start, page.indexOf('</form>', start))
    expect(block).toContain('action="/identity"')
    expect(block).toContain('<input type="hidden" name="next" value="/verify"/>')
    expect(block).toMatch(new RegExp(`name="subject" value="${personSubjectId}"[^>]*data-verify-switch`))

    const switched = await postForm(
      env,
      '/identity',
      { subject: personSubjectId, next: '/verify' },
      person.cookie
    )
    expect(switched.status).toBe(303)
    expect(switched.headers.get('location')).toBe('/verify')
    expect(stateOf(await verifyPage(person.cookie))).toBe('open')

    // 这个状态下硬提交企业认证也不收。
    await switchTo(env, person.cookie, (await viewerFor(env, person.cookie)).subjects[1]?.id ?? '')
    const forced = await submitCompany(env, person.cookie, {
      creditCode: sampleCreditCode(),
      legalRepresentative: '李四'
    })
    expect(forced.status).toBe(422)
    expect(await forced.text()).toContain('先完成你本人的个人实名，再办企业认证。')
    expect(await requestsOf(person.phone)).toBe(0)
  })

  it('本人已实名、是管理员：可以办。企业名称是添加时填的，表单里不能改；示例号码过得了核对', async () => {
    const person = await verifiedPerson()
    const name = nextCompanyName()
    await addCompanyAndSwitch(env, person.phone, person.cookie, name)

    const page = await verifyPage(person.cookie, '/verify?next=%2Fprojects%2Fnew')
    expect(stateOf(page)).toBe('open')
    expect(page).toContain('data-block="verification/CompanyForm"')
    const form = formOf(page, 'company') ?? ''
    expect(page).toContain('action="/verify/company"')
    expect(form).toContain('name="creditCode"')
    expect(form).toContain('name="legalRepresentative"')
    expect(form).not.toContain('name="legalName"')
    expect(form).toContain('<input type="hidden" name="next" value="/projects/new"/>')
    expect(formOf(page, 'person')).toBeNull()
    const sample = /data-sample-number[^>]*>\s*([0-9A-Z]+)\s*</.exec(page)?.[1] ?? ''
    expect(parseField(creditCodeSchema, sample)).toEqual({ ok: true, value: sample })

    // 企业身份有“代表与经办人”这一段；没通过认证之前不能授权。
    expect(page).toContain('data-block="verification/OperatorsPanel"')
    expect(countOccurrences(page, 'data-representative=')).toBe(1)
    expect(page).toContain('企业通过认证之后，才能授权经办人。')
    expect(formOf(page, 'operator')).toBeNull()
  })

  it('提交成功、通过：企业升为已实名，名称不变；信用代码完整显示；可以授权经办人了', async () => {
    const person = await verifiedPerson()
    const name = nextCompanyName()
    await addCompanyAndSwitch(env, person.phone, person.cookie, name)
    const creditCode = sampleCreditCode()

    const response = await submitCompany(env, person.cookie, {
      creditCode: creditCode.toLowerCase(),
      legalRepresentative: '李四'
    })
    expect(response.status).toBe(303)
    expect(response.headers.get('location')).toBe('/verify?notice=submitted')
    const pending = await verifyPage(person.cookie)
    expect(stateOf(pending)).toBe('pending')
    expect(pending).toContain(creditCode)
    expect(pending).toContain('李四')

    await approve(env, staffCookie, await latestRequestIdOf(env, person.phone))
    const page = await verifyPage(person.cookie)
    expect(stateOf(page)).toBe('verified')
    expect(page).toContain(`“${name}”已经通过企业认证。`)
    expect(page).toContain('data-verify-level="verified"')
    expect(formOf(page, 'operator')).not.toBeNull()
    expect(page).toContain('action="/verify/operators"')
  })

  it('填错了：422，各项的原因标在各自那一项上', async () => {
    const person = await verifiedPerson()
    await addCompanyAndSwitch(env, person.phone, person.cookie, nextCompanyName())
    const response = await submitCompany(env, person.cookie, { creditCode: '123', legalRepresentative: '李' })
    expect(response.status).toBe(422)
    const form = formOf(await response.text(), 'company') ?? ''
    expect(countOccurrences(form, 'data-field="invalid"')).toBe(2)
    expect(form).toContain('法定代表人姓名至少 2 个字。')
    expect(form).toContain('value="123"')

    const onlyCode = await submitCompany(env, person.cookie, {
      creditCode: '123',
      legalRepresentative: '李四'
    })
    expect(countOccurrences(formOf(await onlyCode.text(), 'company') ?? '', 'data-field="invalid"')).toBe(1)
    const onlyName = await submitCompany(env, person.cookie, {
      creditCode: sampleCreditCode(),
      legalRepresentative: ''
    })
    expect(onlyName.status).toBe(422)
    expect(countOccurrences(formOf(await onlyName.text(), 'company') ?? '', 'data-field="invalid"')).toBe(1)
    expect(await requestsOf(person.phone)).toBe(1)
  })

  it('这个信用代码已经认证过另一家企业：422，原因标在信用代码那一项上', async () => {
    const creditCode = sampleCreditCode()
    const first = await verifiedPerson()
    await addVerifiedCompany(env, first.phone, first.cookie, staffCookie, {
      name: nextCompanyName(),
      creditCode
    })

    const second = await verifiedPerson()
    await addCompanyAndSwitch(env, second.phone, second.cookie, nextCompanyName())
    const response = await submitCompany(env, second.cookie, { creditCode, legalRepresentative: '李四' })
    expect(response.status).toBe(422)
    const form = formOf(await response.text(), 'company') ?? ''
    expect(form).toContain('这个统一社会信用代码已经认证过另一家企业。')
    expect(countOccurrences(form, 'data-field="invalid"')).toBe(1)
  })

  it('当前身份是个人：不能办企业认证；没登录：带去登录', async () => {
    const person = await verifiedPerson()
    const response = await submitCompany(env, person.cookie, {
      creditCode: sampleCreditCode(),
      legalRepresentative: '李四'
    })
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('当前身份是个人，不能办理企业认证。')

    const anonymous = await postForm(env, '/verify/company', {
      creditCode: sampleCreditCode(),
      legalRepresentative: '李四'
    })
    expect(anonymous.status).toBe(303)
    expect(anonymous.headers.get('location')).toBe('/login?next=%2Fverify')
  })
})

describe('POST /verify/operators 授权经办人', () => {
  it('授权成功：跳回认证页并说一句结果；名单里多一位，带着“撤销”按钮；对方的身份菜单里有这家企业', async () => {
    const company = await verifiedCompany()
    const grantee = await verifiedPerson('经办人乙')

    const response = await postForm(env, '/verify/operators', { phone: grantee.phone }, company.admin.cookie)
    expect(response.status).toBe(303)
    expect(response.headers.get('location')).toBe('/verify?notice=operator_added')

    const page = await verifyPage(company.admin.cookie, '/verify?notice=operator_added')
    expect(page).toContain('经办人已授权。')
    const scopes = [...page.matchAll(/data-representative-scope="([^"]+)"/g)].map((match) => match[1])
    expect(scopes).toEqual(['admin', 'operator'])
    expect(page).toContain('经办人乙')
    expect(page).toContain(masked(grantee.phone))
    expect(page).not.toContain(grantee.phone)
    expect(page).toContain(`共 2 位代表，其中经办人 1 位，最多 ${MAX_OPERATORS_PER_COMPANY}`)
    expect(countOccurrences(page, 'action="/verify/operators/revoke"')).toBe(1)

    expect((await viewerFor(env, grantee.cookie)).subjects.map((subject) => subject.name)).toContain(
      company.name
    )
    expect(await getPage(env, '/', grantee.cookie).then((home) => home.text())).toContain(company.name)
  })

  it('手机号写成带空格、带 +86 的也收', async () => {
    const company = await verifiedCompany()
    const grantee = await verifiedPerson()
    const typed = `+86 ${grantee.phone.slice(0, 3)} ${grantee.phone.slice(3, 7)} ${grantee.phone.slice(7)}`
    const response = await postForm(env, '/verify/operators', { phone: typed }, company.admin.cookie)
    expect(response.status).toBe(303)
  })

  it('没登录：带去登录', async () => {
    const response = await postForm(env, '/verify/operators', { phone: '13100009999' })
    expect(response.status).toBe(303)
    expect(response.headers.get('location')).toBe('/login?next=%2Fverify')
  })

  it('手机号格式不对、对方没注册或没实名、已经是代表：422，原因标在手机号那一项上，填过的还在', async () => {
    const company = await verifiedCompany()
    const unverified = await newPerson()
    const cases: [string, string][] = [
      ['123', '请填写 11 位中国大陆手机号。'],
      ['13199999999', '这个手机号还没有注册，或者对方还没有完成个人实名。'],
      [unverified.phone, '这个手机号还没有注册，或者对方还没有完成个人实名。'],
      [company.admin.phone, '这个人已经是这家企业的代表。']
    ]
    for (const [phone, message] of cases) {
      const response = await postForm(env, '/verify/operators', { phone }, company.admin.cookie)
      expect(response.status, phone).toBe(422)
      const form = formOf(await response.text(), 'operator') ?? ''
      expect(form, phone).toContain(message)
      expect(form, phone).toContain(`value="${phone}"`)
      expect(countOccurrences(form, 'data-field="invalid"'), phone).toBe(1)
    }
    expect((await representationsOf(company.id)).map((row) => row.scope)).toEqual(['admin'])
  })

  it(`经办人满了：422，说明最多 ${MAX_OPERATORS_PER_COMPANY} 位`, async () => {
    const company = await verifiedCompany()
    const stamp = new Date().toISOString()
    const statements: D1PreparedStatement[] = []
    for (let index = 0; index < MAX_OPERATORS_PER_COMPANY; index += 1) {
      const accountId = crypto.randomUUID()
      statements.push(
        env.DB.prepare('INSERT INTO accounts (id, phone, created_at) VALUES (?, ?, ?)').bind(
          accountId,
          nextPhone(),
          stamp
        ),
        env.DB.prepare(
          "INSERT INTO representations (id, account_id, subject_id, scope, created_at) VALUES (?, ?, ?, 'operator', ?)"
        ).bind(crypto.randomUUID(), accountId, company.id, stamp)
      )
    }
    await env.DB.batch(statements)
    const grantee = await verifiedPerson()

    const response = await postForm(env, '/verify/operators', { phone: grantee.phone }, company.admin.cookie)
    expect(response.status).toBe(422)
    expect(formOf(await response.text(), 'operator')).toContain(
      `一家企业最多 ${MAX_OPERATORS_PER_COMPANY} 位经办人。`
    )
  })

  it('当前身份不是企业、企业还没通过认证、访问者只是经办人：403，各说各的原因', async () => {
    const grantee = await verifiedPerson()

    const person = await verifiedPerson()
    const asPerson = await postForm(env, '/verify/operators', { phone: grantee.phone }, person.cookie)
    expect(asPerson.status).toBe(403)
    expect(await asPerson.text()).toContain('当前身份不是企业，不能授权经办人。')

    await addCompanyAndSwitch(env, person.phone, person.cookie, nextCompanyName())
    const unverified = await postForm(env, '/verify/operators', { phone: grantee.phone }, person.cookie)
    expect(unverified.status).toBe(403)
    expect(await unverified.text()).toContain('企业通过认证之后，才能授权经办人。')

    const company = await verifiedCompany()
    await postForm(env, '/verify/operators', { phone: grantee.phone }, company.admin.cookie)
    await switchTo(env, grantee.cookie, company.id)
    const another = await verifiedPerson()
    const asOperator = await postForm(env, '/verify/operators', { phone: another.phone }, grantee.cookie)
    expect(asOperator.status).toBe(403)
    expect(await asOperator.text()).toContain('只有管理员可以授权经办人。')
    expect((await representationsOf(company.id)).map((row) => row.scope).sort()).toEqual([
      'admin',
      'operator'
    ])
  })
})

describe('经办人看到的认证页', () => {
  it('企业已通过认证：看得到名单，没有授权表单，也没有“撤销”按钮', async () => {
    const company = await verifiedCompany()
    const operator = await verifiedPerson('经办人乙')
    await postForm(env, '/verify/operators', { phone: operator.phone }, company.admin.cookie)
    await switchTo(env, operator.cookie, company.id)

    const page = await verifyPage(operator.cookie)
    expect(stateOf(page)).toBe('verified')
    expect(countOccurrences(page, 'data-representative=')).toBe(2)
    expect(page).toContain('只有管理员可以授权和撤销经办人。')
    expect(formOf(page, 'operator')).toBeNull()
    expect(page).not.toContain('action="/verify/operators/revoke"')
    expect(page).toContain('（你）')
  })

  it('企业还没通过认证、访问者只是经办人：不能替它提交，页面说明要找管理员', async () => {
    const admin = await verifiedPerson()
    const name = nextCompanyName()
    const companyId = await addCompanyAndSwitch(env, admin.phone, admin.cookie, name)
    const operator = await verifiedPerson()
    // 企业认证之前本来不能授权经办人。这里直接写库，摆出“只是经办人、企业还没认证”的局面。
    await env.DB.prepare(
      `INSERT INTO representations (id, account_id, subject_id, scope, created_at)
       SELECT ?, id, ?, 'operator', ? FROM accounts WHERE phone = ?`
    )
      .bind(crypto.randomUUID(), companyId, new Date().toISOString(), operator.phone)
      .run()
    await switchTo(env, operator.cookie, companyId)

    const page = await verifyPage(operator.cookie)
    expect(stateOf(page)).toBe('operator')
    expect(page).toContain('只有管理员可以替这家企业提交认证。')
    expect(formOf(page, 'company')).toBeNull()

    const forced = await submitCompany(env, operator.cookie, {
      creditCode: sampleCreditCode(),
      legalRepresentative: '李四'
    })
    expect(forced.status).toBe(422)
    expect(await forced.text()).toContain('只有管理员可以替这家企业提交认证。')
    expect(await requestsOf(operator.phone)).toBe(1)
  })
})

describe('POST /verify/operators/revoke 撤销经办人', () => {
  /** 一家已认证的企业，带一位经办人。 */
  async function companyWithOperator(): Promise<{
    company: Awaited<ReturnType<typeof verifiedCompany>>
    operator: Person
    representationId: string
  }> {
    const company = await verifiedCompany()
    const operator = await verifiedPerson('经办人乙')
    const added = await postForm(env, '/verify/operators', { phone: operator.phone }, company.admin.cookie)
    expect(added.status).toBe(303)
    const representationId =
      (await representationsOf(company.id)).find((row) => row.scope === 'operator')?.id ?? ''
    return { company, operator, representationId }
  }

  it('撤销成功：跳回认证页并说一句结果；名单里少一位；对方不能再代表这家企业', async () => {
    const { company, operator, representationId } = await companyWithOperator()
    await switchTo(env, operator.cookie, company.id)

    const response = await postForm(
      env,
      '/verify/operators/revoke',
      { representation: representationId },
      company.admin.cookie
    )
    expect(response.status).toBe(303)
    expect(response.headers.get('location')).toBe('/verify?notice=operator_removed')

    const page = await verifyPage(company.admin.cookie, '/verify?notice=operator_removed')
    expect(page).toContain('经办人已撤销。')
    expect(countOccurrences(page, 'data-representative=')).toBe(1)

    const after = await viewerFor(env, operator.cookie)
    expect(after.acting.kind).toBe('person')
    expect(after.subjects.map((subject) => subject.id)).not.toContain(company.id)
  })

  it('没登录：带去登录', async () => {
    const response = await postForm(env, '/verify/operators/revoke', { representation: crypto.randomUUID() })
    expect(response.status).toBe(303)
    expect(response.headers.get('location')).toBe('/login?next=%2Fverify')
  })

  it('编号没写、写得不对、没有这条关系、是管理员自己的、是别家企业的：一律 404，什么都不变', async () => {
    const { company, representationId } = await companyWithOperator()
    const other = await companyWithOperator()
    const adminRepresentation =
      (await representationsOf(company.id)).find((row) => row.scope === 'admin')?.id ?? ''

    const attempts: Record<string, string>[] = [
      {},
      { representation: '' },
      { representation: 'not-an-id' },
      { representation: "' OR 1=1 --" },
      { representation: crypto.randomUUID() },
      { representation: adminRepresentation },
      { representation: other.representationId }
    ]
    for (const fields of attempts) {
      const response = await postForm(env, '/verify/operators/revoke', fields, company.admin.cookie)
      expect(response.status, JSON.stringify(fields)).toBe(404)
    }
    expect((await representationsOf(company.id)).map((row) => row.id)).toContain(representationId)
    expect(await representationsOf(company.id)).toHaveLength(2)
    expect(await representationsOf(other.company.id)).toHaveLength(2)
  })

  it('当前身份不是企业、访问者只是经办人：403，撤不掉', async () => {
    const { company, operator, representationId } = await companyWithOperator()

    const asPerson = await postForm(
      env,
      '/verify/operators/revoke',
      { representation: representationId },
      operator.cookie
    )
    expect(asPerson.status).toBe(403)
    expect(await asPerson.text()).toContain('当前身份不是企业，不能撤销经办人。')

    await switchTo(env, operator.cookie, company.id)
    const asOperator = await postForm(
      env,
      '/verify/operators/revoke',
      { representation: representationId },
      operator.cookie
    )
    expect(asOperator.status).toBe(403)
    expect(await asOperator.text()).toContain('只有管理员可以撤销经办人。')
    expect(await representationsOf(company.id)).toHaveLength(2)
  })
})

describe('认证页的两种少见情况（直接输出页面来看）', () => {
  /** 按给定的访问者输出认证页。 */
  async function pageFor(viewer: Viewer, simulated: boolean): Promise<string> {
    return render(
      VerifyPage({
        viewer,
        unreadCount: 0,
        state: await getVerificationState(env.DB, viewer, { simulated }),
        onboarding: getOnboardingState(viewer, {
          esign: { name: 'test', simulated },
          payment: { name: 'test', simulated }
        }),
        representatives: [],
        maxOperators: MAX_OPERATORS_PER_COMPANY,
        returnTo: null,
        resumeHref: null
      })
    )
  }

  it('实名核验不是模拟的：个人和企业的表单都在，但都不给示例号码', async () => {
    const person = await newPerson()
    const personPage = await pageFor(await viewerFor(env, person.cookie), false)
    expect(formOf(personPage, 'person')).not.toBeNull()
    expect(personPage).not.toContain('data-sample-number')

    const admin = await verifiedPerson()
    await addCompanyAndSwitch(env, admin.phone, admin.cookie, nextCompanyName())
    const companyPage = await pageFor(await viewerFor(env, admin.cookie), false)
    expect(formOf(companyPage, 'company')).not.toBeNull()
    expect(companyPage).not.toContain('data-sample-number')
  })

  it('要先办个人实名、但账户下找不到个人身份（数据坏了才会这样）：照样说明原因，只是没有切换按钮', async () => {
    const person = await newPerson()
    await addCompanyAndSwitch(env, person.phone, person.cookie, nextCompanyName())
    const viewer = await viewerFor(env, person.cookie)
    const page = await pageFor(
      { ...viewer, subjects: viewer.subjects.filter((subject) => subject.scope !== 'owner') },
      true
    )
    expect(stateOf(page)).toBe('person_first')
    expect(page).toContain('先完成你本人的个人实名，再办企业认证。')
    expect(page).not.toContain('data-verify-switch')
  })
})

describe('认证功能没有的网址和不支持的方法', () => {
  it('用 GET 打开表单的网址：404', async () => {
    const person = await newPerson()
    for (const path of [
      '/verify/person',
      '/verify/company',
      '/verify/operators',
      '/verify/operators/revoke'
    ]) {
      expect((await getPage(env, path, person.cookie)).status, path).toBe(404)
    }
  })
})
