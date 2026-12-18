/**
 * 开户的测试：把一个身份从“已实名”升为“已开户”。
 *
 * 这一份守着五件事：
 *
 *   一、**这条路是通的。** 一个新注册的人不靠任何人改库，能自己走到“已开户”。
 *      在这之前，签约、出资、收款三件事全站没有一个人做得了。
 *
 *   二、**级别一级一级升。** 已注册的不能跳过实名直接开户。
 *
 *   三、**只有模拟的服务才允许点一下就办完。** 接入真实的电子签或支付机构之后，
 *      这个入口自己关上，不会继续把没开过户的人标成“已开户”。
 *
 *   四、**按身份办。** 个人开了户，他代表的企业并没有；企业只能由管理员办。
 *
 *   五、**页面上标着“示意”。** 看演示的人不能以为平台真的替他开了户。
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { VerifyPage } from '../../../src/features/verification/pages/VerifyPage'
import { completeOnboarding, getOnboardingState } from '../../../src/features/verification/onboard.service'
import type { OnboardingProviders } from '../../../src/features/verification/onboard.service'
import { sampleCreditCode, sampleIdNumber } from '../../../src/features/verification/samples'
import { getVerificationState } from '../../../src/features/verification/service'
import type { Operation } from '../../../src/platform/operation'
import { listAuditRecords } from '../../../src/platform/repo'
import type { Viewer } from '../../../src/platform/viewer'
import { createMigratedDatabase } from '../../support/database'
import type { TestDatabase } from '../../support/database'
import { render } from '../../support/render'
import { getPage, postForm, signIn } from '../../support/session'
import type { TestEnv } from '../../support/session'
import {
  addVerifiedCompany,
  signInStaff,
  signInVerifiedPerson,
  switchTo,
  viewerFor
} from '../../support/verification'

let testDatabase: TestDatabase
let database: D1Database
let env: TestEnv
let staffCookie: string

/** 两家服务都是模拟的：演示版本现在的样子。 */
const SIMULATED: OnboardingProviders = {
  esign: { name: 'simulated-esign', simulated: true },
  payment: { name: 'simulated-payment', simulated: true }
}

beforeAll(async () => {
  testDatabase = await createMigratedDatabase()
  database = testDatabase.database
  env = { DB: database }
  staffCookie = await signInStaff(env, '13300000061')
})

afterAll(async () => {
  await testDatabase.dispose()
})

let requestCounter = 0
function at(): Operation {
  requestCounter += 1
  return { requestId: `onboard-${requestCounter}`, now: new Date() }
}

type Person = { phone: string; cookie: string }

let phoneCounter = 0
function nextPhone(): string {
  phoneCounter += 1
  return `132${String(phoneCounter).padStart(8, '0')}`
}

/** 只注册、没实名的人。 */
async function registeredPerson(): Promise<Person> {
  const phone = nextPhone()
  return { phone, cookie: await signIn(env, phone) }
}

/** 已实名、还没开户的人。 */
async function verifiedPerson(legalName = '办开户的人'): Promise<Person> {
  const phone = nextPhone()
  const cookie = await signInVerifiedPerson(env, phone, staffCookie, {
    legalName,
    idNumber: sampleIdNumber()
  })
  return { phone, cookie }
}

let companyCounter = 0
/** 一个已实名的人，名下有一家通过了认证的企业，当前身份停在这家企业上。 */
async function verifiedCompany(): Promise<{ admin: Person; id: string }> {
  const admin = await verifiedPerson('企业管理员')
  companyCounter += 1
  const id = await addVerifiedCompany(env, admin.phone, admin.cookie, staffCookie, {
    name: `开户测试企业第${companyCounter}号`,
    creditCode: sampleCreditCode()
  })
  return { admin, id }
}

async function levelOf(subjectId: string): Promise<string | undefined> {
  const row = await database
    .prepare('SELECT level FROM subjects WHERE id = ?')
    .bind(subjectId)
    .first<{ level: string }>()
  return row?.level
}

/** 页面上“开户”那一块现在是什么状态。 */
function onboardStateOf(page: string): string | undefined {
  return /data-onboard-state="([^"]+)"/.exec(page)?.[1]
}

/** 取出页面上办理开户的那张表单。没有时返回 null。 */
function onboardFormOf(page: string): string | null {
  const start = page.indexOf('data-verify-form="onboard"')
  return start === -1 ? null : page.slice(start, page.indexOf('</form>', start))
}

async function pageOf(cookie: string, path = '/verify'): Promise<string> {
  const response = await getPage(env, path, cookie)
  expect(response.status, path).toBe(200)
  return response.text()
}

describe('getOnboardingState 现在能不能办', () => {
  it('已注册：先实名。已实名：可以办。已开户：办过了', async () => {
    const fresh = await viewerFor(env, (await registeredPerson()).cookie)
    expect(getOnboardingState(fresh, SIMULATED)).toEqual({ block: 'unverified', simulated: true })

    const verified = await viewerFor(env, (await verifiedPerson()).cookie)
    expect(getOnboardingState(verified, SIMULATED)).toEqual({ block: null, simulated: true })

    const onboarded: Viewer = { ...verified, acting: { ...verified.acting, level: 'onboarded' } }
    expect(getOnboardingState(onboarded, SIMULATED)).toEqual({ block: 'done', simulated: true })
  })

  it('两家服务只要有一家不是模拟的：办不了，也不再说自己是模拟的', async () => {
    const verified = await viewerFor(env, (await verifiedPerson()).cookie)
    for (const providers of [
      { ...SIMULATED, esign: { name: 'real-esign', simulated: false } },
      { ...SIMULATED, payment: { name: 'real-payment', simulated: false } }
    ]) {
      expect(getOnboardingState(verified, providers)).toEqual({ block: 'unavailable', simulated: false })
    }
  })
})

describe('completeOnboarding 办理', () => {
  it('已实名的人：升为已开户，并记下一条操作记录，写明是模拟的、用的是哪两家服务', async () => {
    const person = await verifiedPerson()
    const viewer = await viewerFor(env, person.cookie)
    expect(viewer.acting.level).toBe('verified')

    expect(await completeOnboarding(database, viewer, SIMULATED, at())).toEqual({ status: 'onboarded' })
    expect(await levelOf(viewer.acting.id)).toBe('onboarded')
    // 下一个请求起他就是已开户了，不用重新登录。
    expect((await viewerFor(env, person.cookie)).acting.level).toBe('onboarded')

    const records = (await listAuditRecords(database, 'subject', viewer.acting.id)).filter(
      (record) => record.detail['to'] === 'onboarded'
    )
    expect(records).toHaveLength(1)
    expect(records[0]).toMatchObject({
      action: 'subject.level_changed',
      accountId: viewer.accountId,
      subjectId: viewer.acting.id,
      detail: {
        from: 'verified',
        to: 'onboarded',
        esign: 'simulated-esign',
        payment: 'simulated-payment',
        simulated: true
      }
    })
  })

  it('已注册的人不能跳级：什么都不变，什么都不记', async () => {
    const viewer = await viewerFor(env, (await registeredPerson()).cookie)
    expect(await completeOnboarding(database, viewer, SIMULATED, at())).toEqual({
      status: 'blocked',
      block: 'unverified'
    })
    expect(await levelOf(viewer.acting.id)).toBe('registered')
    // 注册时本来就记过一条；这里看的是没有多出一条「升级别」。
    const records = await listAuditRecords(database, 'subject', viewer.acting.id)
    expect(records.filter((record) => record.action === 'subject.level_changed')).toHaveLength(0)
  })

  it('服务不是模拟的：办不成。不会把没开过户的人标成已开户', async () => {
    const viewer = await viewerFor(env, (await verifiedPerson()).cookie)
    const real = { ...SIMULATED, payment: { name: 'real-payment', simulated: false } }
    expect(await completeOnboarding(database, viewer, real, at())).toEqual({
      status: 'blocked',
      block: 'unavailable'
    })
    expect(await levelOf(viewer.acting.id)).toBe('verified')
  })

  it('同一个人点了两次（第二次拿的还是办之前的身份）：只办一次，只记一条', async () => {
    const person = await verifiedPerson()
    const stale = await viewerFor(env, person.cookie)
    // 两次用同一个时刻：操作记录不能靠“时间对得上”来判断是不是这一次办成的。
    const operation = at()
    expect(await completeOnboarding(database, stale, SIMULATED, operation)).toEqual({ status: 'onboarded' })
    expect(await completeOnboarding(database, stale, SIMULATED, operation)).toEqual({
      status: 'blocked',
      block: 'done'
    })
    const records = (await listAuditRecords(database, 'subject', stale.acting.id)).filter(
      (record) => record.detail['to'] === 'onboarded'
    )
    expect(records).toHaveLength(1)
  })
})

describe('认证页上的开户', () => {
  it('已注册的人：开户那一块说先完成认证，没有办理的按钮', async () => {
    const page = await pageOf((await registeredPerson()).cookie)
    expect(onboardStateOf(page)).toBe('unverified')
    expect(onboardFormOf(page)).toBeNull()
  })

  it('已实名的人：有办理的按钮，整块标着“示意”，并说清没有联系任何机构', async () => {
    const page = await pageOf((await verifiedPerson()).cookie)
    expect(onboardStateOf(page)).toBe('open')
    expect(page).toContain('action="/verify/onboard"')
    expect(onboardFormOf(page)).toContain('data-verify-onboard')
    const region = page.slice(
      page.indexOf('data-onboard-state="open"'),
      page.indexOf('data-verify-form="onboard"')
    )
    expect(region).toContain('data-simulated="region"')
    expect(region).toContain('开户是模拟的')
    expect(page).toContain('签约、出资、收款还需要“已开户”，在下面办理。')
  })

  it('点一下办完：跳回认证页说一句结果，级别是已开户，按钮不再出现', async () => {
    const person = await verifiedPerson()
    const response = await postForm(env, '/verify/onboard', {}, person.cookie)
    expect(response.status).toBe(303)
    expect(response.headers.get('location')).toBe('/verify?notice=onboarded')

    const page = await pageOf(person.cookie, '/verify?notice=onboarded')
    expect(page).toContain('开户已办完。')
    expect(page).toContain('data-verify-level="onboarded"')
    expect(onboardStateOf(page)).toBe('done')
    expect(onboardFormOf(page)).toBeNull()
    expect(page).toContain('也已经开户：签约、出资、收款都可以做了。')
  })

  it('再点一次（例如另一个窗口里还留着按钮）：不报错，照样回到该去的地方', async () => {
    const person = await verifiedPerson()
    expect((await postForm(env, '/verify/onboard', {}, person.cookie)).status).toBe(303)
    const again = await postForm(env, '/verify/onboard', { next: '/p/some-project/contracts' }, person.cookie)
    expect(again.status).toBe(303)
    expect(again.headers.get('location')).toBe('/p/some-project/contracts')
  })

  it('没登录：带去登录，登录之后到认证页', async () => {
    const response = await postForm(env, '/verify/onboard', {})
    expect(response.status).toBe(303)
    expect(response.headers.get('location')).toBe('/login?next=%2Fverify')
  })

  it('已注册的人直接提交：422，说明先完成认证；级别不变', async () => {
    const person = await registeredPerson()
    const response = await postForm(env, '/verify/onboard', {}, person.cookie)
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('先完成认证，再办开户。')
    expect((await viewerFor(env, person.cookie)).acting.level).toBe('registered')
  })
})

describe('被门槛带来办开户', () => {
  it('带着“办完回到哪里”来的：页面照常显示（不会因为已实名就被原路送回去），表单里带着它', async () => {
    const person = await verifiedPerson()
    const response = await getPage(env, '/verify?step=onboard&next=%2Fp%2Fabc%2Fcontracts', person.cookie)
    expect(response.status).toBe(200)
    expect(onboardFormOf(await response.text())).toContain('name="next" value="/p/abc/contracts"')
  })

  it('不带 step 的老路不变：已实名的人被带来认证，直接回原处', async () => {
    const person = await verifiedPerson()
    const response = await getPage(env, '/verify?next=%2Fprojects%2Fnew', person.cookie)
    expect(response.status).toBe(302)
    expect(response.headers.get('location')).toBe('/projects/new')
  })

  it('办完之后回到原处；已经开户的人再被带来，直接回原处', async () => {
    const person = await verifiedPerson()
    const response = await postForm(env, '/verify/onboard', { next: '/p/abc/contracts' }, person.cookie)
    expect(response.status).toBe(303)
    expect(response.headers.get('location')).toBe('/p/abc/contracts')

    const back = await getPage(env, '/verify?step=onboard&next=%2Fp%2Fabc%2Fcontracts', person.cookie)
    expect(back.status).toBe(302)
    expect(back.headers.get('location')).toBe('/p/abc/contracts')
  })

  it('回去的地址不是站内路径：不用它，留在认证页', async () => {
    const person = await verifiedPerson()
    const response = await postForm(env, '/verify/onboard', { next: '//evil.example/x' }, person.cookie)
    expect(response.status).toBe(303)
    expect(response.headers.get('location')).toBe('/verify?notice=onboarded')
  })
})

describe('按身份办：企业和个人各办各的', () => {
  it('管理员给企业办：企业升为已开户，他本人的级别不变', async () => {
    const company = await verifiedCompany()
    const before = await viewerFor(env, company.admin.cookie)
    expect(before.acting.id).toBe(company.id)

    expect((await postForm(env, '/verify/onboard', {}, company.admin.cookie)).status).toBe(303)
    expect(await levelOf(company.id)).toBe('onboarded')
    const person = before.subjects.find((subject) => subject.scope === 'owner')
    expect(await levelOf(person?.id ?? '')).toBe('verified')
  })

  it('经办人替企业办不了：422，页面说明要找管理员；企业的级别不变', async () => {
    const company = await verifiedCompany()
    const operator = await verifiedPerson('经办人')
    expect(
      (await postForm(env, '/verify/operators', { phone: operator.phone }, company.admin.cookie)).status
    ).toBe(303)
    await switchTo(env, operator.cookie, company.id)

    expect(onboardStateOf(await pageOf(operator.cookie))).toBe('operator')
    const response = await postForm(env, '/verify/onboard', {}, operator.cookie)
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('只有管理员可以替这家企业办理开户。')
    expect(await levelOf(company.id)).toBe('verified')
  })
})

describe('接入真实服务之后的样子（直接输出页面来看）', () => {
  it('服务不是模拟的：没有办理的按钮，也没有“示意”，照实说现在办不了', async () => {
    const viewer = await viewerFor(env, (await verifiedPerson()).cookie)
    const real: OnboardingProviders = {
      esign: { name: 'real-esign', simulated: false },
      payment: { name: 'real-payment', simulated: false }
    }
    const page = await render(
      VerifyPage({
        viewer,
        unreadCount: 0,
        state: await getVerificationState(database, viewer, { simulated: false }),
        onboarding: getOnboardingState(viewer, real),
        representatives: [],
        maxOperators: 5,
        returnTo: null,
        resumeHref: null
      })
    )
    expect(onboardStateOf(page)).toBe('unavailable')
    expect(onboardFormOf(page)).toBeNull()
    expect(page).toContain('开户现在办不了。')
    expect(page).not.toContain('开户是模拟的')
  })
})
