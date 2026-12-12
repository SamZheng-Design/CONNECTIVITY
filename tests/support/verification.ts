/**
 * 测试用的认证辅助：登记运营人员（直接写名单表，站点上本来就没有页面可以改它）；
 * 提交认证、后台审核都经由真实的网址，不绕过任何环节。
 */
import { resolveViewer } from '../../src/features/auth/service'
import type { Viewer } from '../../src/platform/viewer'
import { postForm, signIn } from './session'
import type { TestEnv } from './session'

/** 把一个手机号登记成运营人员。 */
export async function addStaff(env: TestEnv, phone: string): Promise<void> {
  await env.DB.prepare('INSERT INTO staff (phone, note, created_at) VALUES (?, ?, ?)')
    .bind(phone, '测试用运营人员', new Date().toISOString())
    .run()
}

/** 登记一个运营人员并登录，返回他的 cookie。 */
export async function signInStaff(env: TestEnv, phone: string): Promise<string> {
  await addStaff(env, phone)
  return signIn(env, phone)
}

/** 从 cookie 认出访问者，与站点每个请求开头做的是同一件事。 */
export async function viewerFor(env: TestEnv, cookie: string, now: Date = new Date()): Promise<Viewer> {
  const viewer = await resolveViewer(env.DB, cookie.replace('dc_session=', ''), now)
  if (viewer === null) {
    throw new Error('认不出访问者')
  }
  return viewer
}

/** 这个手机号最近提交的那份认证申请的编号。 */
export async function latestRequestIdOf(env: TestEnv, phone: string): Promise<string> {
  const row = await env.DB.prepare(
    `SELECT r.id AS id FROM verification_requests AS r
       JOIN accounts AS a ON a.id = r.submitted_by_account_id
      WHERE a.phone = ?
      ORDER BY r.submitted_at DESC, r.rowid DESC LIMIT 1`
  )
    .bind(phone)
    .first<{ id: string }>()
  if (row === null) {
    throw new Error(`这个手机号没有提交过认证申请：${phone}`)
  }
  return row.id
}

/** 提交个人实名。 */
export function submitPerson(
  env: TestEnv,
  cookie: string,
  fields: { legalName: string; idNumber: string; next?: string }
): Promise<Response> {
  const body: Record<string, string> = { legalName: fields.legalName, idNumber: fields.idNumber }
  if (fields.next !== undefined) {
    body['next'] = fields.next
  }
  return postForm(env, '/verify/person', body, cookie)
}

/** 提交企业认证。当前身份要先切换到那家企业。 */
export function submitCompany(
  env: TestEnv,
  cookie: string,
  fields: { creditCode: string; legalRepresentative: string; next?: string }
): Promise<Response> {
  const body: Record<string, string> = {
    creditCode: fields.creditCode,
    legalRepresentative: fields.legalRepresentative
  }
  if (fields.next !== undefined) {
    body['next'] = fields.next
  }
  return postForm(env, '/verify/company', body, cookie)
}

/** 运营人员在后台通过一份申请。 */
export async function approve(
  env: TestEnv,
  staffCookie: string,
  requestId: string,
  note = ''
): Promise<void> {
  const response = await postForm(env, `/admin/verifications/${requestId}/approve`, { note }, staffCookie)
  if (response.status !== 303) {
    throw new Error(`通过申请没有成功：${response.status}`)
  }
}

/** 运营人员在后台驳回一份申请。 */
export async function reject(
  env: TestEnv,
  staffCookie: string,
  requestId: string,
  note: string
): Promise<void> {
  const response = await postForm(env, `/admin/verifications/${requestId}/reject`, { note }, staffCookie)
  if (response.status !== 303) {
    throw new Error(`驳回申请没有成功：${response.status}`)
  }
}

/** 切换“我现在代表谁”。 */
export async function switchTo(env: TestEnv, cookie: string, subjectId: string): Promise<void> {
  const response = await postForm(env, '/identity', { subject: subjectId }, cookie)
  if (response.status !== 303) {
    throw new Error(`切换身份没有成功：${response.status}`)
  }
}

/**
 * 注册一个人并走完个人实名：登录、提交、运营人员通过。
 * @returns 他的 cookie
 */
export async function signInVerifiedPerson(
  env: TestEnv,
  phone: string,
  staffCookie: string,
  identity: { legalName: string; idNumber: string }
): Promise<string> {
  const cookie = await signIn(env, phone)
  const response = await submitPerson(env, cookie, identity)
  if (response.status !== 303) {
    throw new Error(`提交个人实名没有成功：${response.status}`)
  }
  await approve(env, staffCookie, await latestRequestIdOf(env, phone))
  return cookie
}

/**
 * 添加一家企业并切换过去。
 * @returns 这家企业的编号
 */
export async function addCompanyAndSwitch(
  env: TestEnv,
  phone: string,
  cookie: string,
  name: string
): Promise<string> {
  const added = await postForm(env, '/me/account/companies', { name }, cookie)
  if (added.status !== 303) {
    throw new Error(`添加企业没有成功：${added.status}`)
  }
  const row = await env.DB.prepare(
    `SELECT id FROM subjects
      WHERE kind = 'company' AND name = ?
        AND created_by_account_id = (SELECT id FROM accounts WHERE phone = ?)`
  )
    .bind(name, phone)
    .first<{ id: string }>()
  if (row === null) {
    throw new Error(`找不到刚添加的企业：${name}`)
  }
  await switchTo(env, cookie, row.id)
  return row.id
}

/**
 * 添加一家企业并走完企业认证。调用的人要已经实名。办完之后当前身份停在这家企业上。
 * @returns 这家企业的编号
 */
export async function addVerifiedCompany(
  env: TestEnv,
  phone: string,
  cookie: string,
  staffCookie: string,
  company: { name: string; creditCode: string }
): Promise<string> {
  const subjectId = await addCompanyAndSwitch(env, phone, cookie, company.name)
  const response = await submitCompany(env, cookie, {
    creditCode: company.creditCode,
    legalRepresentative: '法定代表人'
  })
  if (response.status !== 303) {
    throw new Error(`提交企业认证没有成功：${response.status}`)
  }
  await approve(env, staffCookie, await latestRequestIdOf(env, phone))
  return subjectId
}
